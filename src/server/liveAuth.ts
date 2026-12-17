/**
 * Dr. Dawa – authentication for the real-time /live WebSocket.
 *
 * Design
 * ------
 * The long-lived secret (`LIVE_ACCESS_TOKEN`) is never placed in a WebSocket
 * URL. Clients exchange it over HTTP for a short-lived, single-use, HMAC-signed
 * ticket, then connect to `/live?ticket=...`.
 *
 *   patient client ──POST /api/live/ticket (Bearer LIVE_ACCESS_TOKEN)──▶ {ticket}
 *                  ──WS /live?ticket=<ticket>──────────────────────────▶ session
 *
 * Protections:
 *  - HMAC-SHA256 signature, constant-time token comparison
 *  - short TTL (default 60 s) + single-use tickets
 *  - optional single-use ticket binding to client IP
 *  - Origin / same-host check for browser clients
 *  - brute-force rate limiting per client IP
 *  - fail-closed when auth is required but no token is configured
 *  - secrets are never logged, returned, or sent to WebSocket clients
 */

import crypto from 'crypto';
import type { Duplex } from 'stream';
import type { IncomingMessage } from 'http';
import type { Express, Request, Response } from 'express';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

function envFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return !['0', 'false', 'no', 'off'].includes(raw.trim().toLowerCase());
}

function envNumber(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export interface LiveAuthConfig {
  required: boolean;
  configured: boolean;
  allowedOrigins: string[];
  allowQueryToken: boolean;
  bindTicketToIp: boolean;
  trustProxy: boolean;
  ticketTtlMs: number;
  maxFailures: number;
}

const TICKET_VERSION = 1;
const MAX_TICKET_TTL_MS = 5 * 60 * 1000;
const MIN_TICKET_TTL_MS = 500;

function readConfig(): LiveAuthConfig {
  const accessToken = (process.env.LIVE_ACCESS_TOKEN || '').trim();
  return {
    required: envFlag('LIVE_REQUIRE_AUTH', true),
    configured: accessToken.length >= 16,
    allowedOrigins: (process.env.LIVE_ALLOWED_ORIGINS || '')
      .split(',')
      .map((origin) => origin.trim().replace(/\/$/, ''))
      .filter(Boolean),
    allowQueryToken: envFlag('LIVE_ALLOW_QUERY_TOKEN', false),
    bindTicketToIp: envFlag('LIVE_BIND_TICKET_TO_IP', false),
    trustProxy: envFlag('LIVE_TRUST_PROXY', false),
    ticketTtlMs: Math.min(MAX_TICKET_TTL_MS, Math.max(MIN_TICKET_TTL_MS, envNumber('LIVE_TICKET_TTL_MS', 60000))),
    maxFailures: envNumber('LIVE_AUTH_MAX_FAILURES', 12)
  };
}

export function getLiveAuthConfig(): LiveAuthConfig {
  return readConfig();
}

/** Safe, secret-free information for /api/status. */
export function getLiveAuthInfo() {
  const config = readConfig();
  return {
    required: config.required,
    configured: config.configured,
    allowQueryToken: config.allowQueryToken,
    allowedOriginsCount: config.allowedOrigins.length,
    ticketTtlMs: config.ticketTtlMs
  };
}

function getAccessToken(): string {
  return (process.env.LIVE_ACCESS_TOKEN || '').trim();
}

function getSigningKey(): Buffer {
  const explicit = (process.env.LIVE_TICKET_SECRET || '').trim();
  if (explicit.length >= 16) {
    return crypto.createHash('sha256').update(`dr-dawa-ticket:${explicit}`).digest();
  }
  // Derive a separate HMAC key from the access token (domain separated).
  return crypto.createHash('sha256').update(`dr-dawa-ticket:${getAccessToken()}`).digest();
}

// ---------------------------------------------------------------------------
// Primitive helpers
// ---------------------------------------------------------------------------

function safeEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function base64UrlEncode(value: Buffer | string): string {
  return Buffer.from(value).toString('base64url');
}

function base64UrlDecode(value: string): Buffer {
  return Buffer.from(value, 'base64url');
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', getSigningKey()).update(payload).digest('base64url');
}

function clientIp(req: IncomingMessage | Request): string {
  // X-Forwarded-For is client-controlled unless a trusted reverse proxy sets
  // it. Only honour it when the deployment explicitly opts in, otherwise an
  // attacker could rotate the header to bypass rate limiting / IP binding.
  if (envFlag('LIVE_TRUST_PROXY', false)) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.split(',')[0]?.trim()) {
      return forwarded.split(',')[0].trim();
    }
  }
  const socketAddress = (req as IncomingMessage).socket?.remoteAddress;
  return socketAddress || 'unknown';
}

// ---------------------------------------------------------------------------
// Rate limiting (per IP, on authentication failures only)
// ---------------------------------------------------------------------------

interface FailureBucket {
  count: number;
  resetAt: number;
}

const failureBuckets = new Map<string, FailureBucket>();

function rateLimitKey(req: IncomingMessage | Request): string {
  return clientIp(req);
}

function isRateLimited(key: string): boolean {
  const bucket = failureBuckets.get(key);
  if (!bucket) return false;
  if (Date.now() > bucket.resetAt) {
    failureBuckets.delete(key);
    return false;
  }
  return bucket.count >= readConfig().maxFailures;
}

function recordAuthFailure(key: string): void {
  const now = Date.now();
  const bucket = failureBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    failureBuckets.set(key, { count: 1, resetAt: now + 60000 });
  } else {
    bucket.count += 1;
  }
  // Bound the map so a spoofed IP flood cannot grow memory without limit.
  if (failureBuckets.size > 5000) {
    for (const [existingKey, value] of failureBuckets) {
      if (now > value.resetAt) failureBuckets.delete(existingKey);
      if (failureBuckets.size <= 4000) break;
    }
  }
}

const rateLimitCleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of failureBuckets) {
    if (now > bucket.resetAt) failureBuckets.delete(key);
  }
}, 60000);
rateLimitCleanup.unref?.();

// ---------------------------------------------------------------------------
// Ticket issuance / consumption
// ---------------------------------------------------------------------------

interface TicketRecord {
  expiresAt: number;
  used: boolean;
  ip: string;
}

const tickets = new Map<string, TicketRecord>();

const ticketCleanup = setInterval(() => {
  const now = Date.now();
  for (const [id, record] of tickets) {
    if (now > record.expiresAt + 30000) tickets.delete(id);
  }
  if (tickets.size > 10000) {
    // Hard bound; drop oldest entries (Map preserves insertion order).
    for (const id of tickets.keys()) {
      tickets.delete(id);
      if (tickets.size <= 8000) break;
    }
  }
}, 30000);
ticketCleanup.unref?.();

export interface IssuedTicket {
  ticket: string;
  expiresInMs: number;
  expiresAt: string;
}

export function issueLiveTicket(ip: string): IssuedTicket | null {
  const config = readConfig();
  if (!config.required) return null;
  if (!config.configured) return null;

  const now = Date.now();
  const expiresAt = now + config.ticketTtlMs;
  const jti = crypto.randomBytes(18).toString('base64url');
  const payload = base64UrlEncode(
    JSON.stringify({
      v: TICKET_VERSION,
      jti,
      iat: Math.floor(now / 1000),
      exp: Math.ceil(expiresAt / 1000),
      aud: 'dr-dawa-live'
    })
  );
  const signature = sign(payload);
  const ticket = `${payload}.${signature}`;

  tickets.set(jti, {
    expiresAt,
    used: false,
    ip: config.bindTicketToIp ? ip : ''
  });

  return {
    ticket,
    expiresInMs: config.ticketTtlMs,
    expiresAt: new Date(expiresAt).toISOString()
  };
}

export type TicketFailure =
  | 'invalid_ticket'
  | 'expired_ticket'
  | 'ticket_already_used'
  | 'ticket_ip_mismatch'
  | 'live_auth_not_configured';

export function consumeLiveTicket(ticket: string, ip: string): { ok: true } | { ok: false; code: TicketFailure } {
  const config = readConfig();
  if (!config.configured) return { ok: false, code: 'live_auth_not_configured' };

  const parts = String(ticket || '').split('.');
  if (parts.length !== 2) return { ok: false, code: 'invalid_ticket' };
  const [payload, signature] = parts;

  const expected = sign(payload);
  if (!safeEqual(signature, expected)) return { ok: false, code: 'invalid_ticket' };

  let decoded: { v?: number; jti?: string; exp?: number; aud?: string };
  try {
    decoded = JSON.parse(base64UrlDecode(payload).toString('utf8'));
  } catch {
    return { ok: false, code: 'invalid_ticket' };
  }

  if (decoded.v !== TICKET_VERSION || decoded.aud !== 'dr-dawa-live' || !decoded.jti || !decoded.exp) {
    return { ok: false, code: 'invalid_ticket' };
  }

  if (Date.now() >= decoded.exp * 1000) return { ok: false, code: 'expired_ticket' };

  const record = tickets.get(decoded.jti);
  if (!record) return { ok: false, code: 'invalid_ticket' };
  if (record.used) return { ok: false, code: 'ticket_already_used' };
  if (Date.now() > record.expiresAt) return { ok: false, code: 'expired_ticket' };
  if (config.bindTicketToIp && record.ip && record.ip !== ip) {
    return { ok: false, code: 'ticket_ip_mismatch' };
  }

  record.used = true;
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Origin checks
// ---------------------------------------------------------------------------

export function checkOrigin(req: IncomingMessage | Request): { ok: boolean; reason?: string } {
  const origin = req.headers.origin;
  if (!origin) {
    // Non-browser clients (terminal, kiosk native app) do not send Origin.
    return { ok: true };
  }

  const config = readConfig();
  if (config.allowedOrigins.includes('*')) return { ok: true };
  if (config.allowedOrigins.length > 0) {
    return config.allowedOrigins.includes(origin.replace(/\/$/, ''))
      ? { ok: true }
      : { ok: false, reason: 'origin_not_allowed' };
  }

  // With no explicit allowlist, only same-host origins are accepted.
  const host = req.headers.host;
  if (!host) return { ok: false, reason: 'missing_host' };
  const sameHostOrigins = new Set([`http://${host}`, `https://${host}`]);
  return sameHostOrigins.has(origin.replace(/\/$/, ''))
    ? { ok: true }
    : { ok: false, reason: 'origin_not_allowed' };
}

// ---------------------------------------------------------------------------
// Express routes
// ---------------------------------------------------------------------------

function noStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export function registerLiveAuthRoutes(app: Express): void {
  app.get('/api/live/auth-status', (req: Request, res: Response) => {
    noStore(res);
    res.json(getLiveAuthInfo());
  });

  app.post('/api/live/ticket', (req: Request, res: Response) => {
    noStore(res);
    const config = readConfig();
    const ip = clientIp(req);

    if (!config.required) {
      return res.json({
        authRequired: false,
        wsPath: '/live',
        notice: 'LIVE_REQUIRE_AUTH=false: the /live endpoint is unauthenticated (local development only).'
      });
    }

    if (!config.configured) {
      return res.status(503).json({
        error: 'live_auth_not_configured',
        message:
          'LIVE_ACCESS_TOKEN is missing or too short (minimum 16 characters). Set it on the server and restart.'
      });
    }

    const origin = checkOrigin(req);
    if (!origin.ok) {
      recordAuthFailure(ip);
      return res.status(403).json({ error: 'origin_not_allowed' });
    }

    if (isRateLimited(ip)) {
      return res.status(429).json({ error: 'too_many_auth_failures', retryAfterSeconds: 60 });
    }

    const authorization = req.headers.authorization || '';
    const bearer = authorization.toLowerCase().startsWith('bearer ') ? authorization.slice(7).trim() : '';
    const bodyToken = typeof req.body?.accessToken === 'string' ? req.body.accessToken.trim() : '';
    const provided = bearer || bodyToken;

    if (!provided || !safeEqual(provided, getAccessToken())) {
      recordAuthFailure(ip);
      return res.status(401).json({
        error: 'invalid_access_token',
        message: 'Send Authorization: Bearer <LIVE_ACCESS_TOKEN>.'
      });
    }

    const issued = issueLiveTicket(ip);
    if (!issued) {
      return res.status(503).json({ error: 'live_auth_not_configured' });
    }

    return res.json({
      authRequired: true,
      ticket: issued.ticket,
      expiresInMs: issued.expiresInMs,
      expiresAt: issued.expiresAt,
      wsPath: '/live',
      usage: 'Connect to /live?ticket=<ticket>. Tickets are short-lived and single-use.'
    });
  });
}

// ---------------------------------------------------------------------------
// WebSocket upgrade authentication
// ---------------------------------------------------------------------------

export type UpgradeAuthResult =
  | { ok: true; mode: 'disabled' | 'ticket' | 'query_token'; jti?: string }
  | { ok: false; status: number; code: string; message: string };

export function authenticateWebSocketUpgrade(req: IncomingMessage, url: URL): UpgradeAuthResult {
  const config = readConfig();
  const ip = clientIp(req);

  if (!config.required) {
    return { ok: true, mode: 'disabled' };
  }

  if (!config.configured) {
    return {
      ok: false,
      status: 503,
      code: 'live_auth_not_configured',
      message: 'LIVE_ACCESS_TOKEN is missing or too short. Set it on the server and restart.'
    };
  }

  const origin = checkOrigin(req);
  if (!origin.ok) {
    recordAuthFailure(ip);
    return {
      ok: false,
      status: 403,
      code: 'origin_not_allowed',
      message: 'This Origin is not allowed to open Dr. Dawa voice sessions.'
    };
  }

  if (isRateLimited(ip)) {
    return {
      ok: false,
      status: 429,
      code: 'too_many_auth_failures',
      message: 'Too many failed authentication attempts. Try again in a minute.'
    };
  }

  const ticket = url.searchParams.get('ticket') || '';
  if (ticket) {
    const result = consumeLiveTicket(ticket, ip);
    if (result.ok) return { ok: true, mode: 'ticket' };
    recordAuthFailure(ip);
    return {
      ok: false,
      status: 401,
      code: result.code,
      message: 'The voice session ticket is invalid, expired or already used. Request a new ticket.'
    };
  }

  if (config.allowQueryToken) {
    const queryToken = url.searchParams.get('access_token') || '';
    if (queryToken && safeEqual(queryToken, getAccessToken())) {
      return { ok: true, mode: 'query_token' };
    }
    if (queryToken) recordAuthFailure(ip);
  }

  recordAuthFailure(ip);
  return {
    ok: false,
    status: 401,
    code: 'missing_ticket',
    message: 'Authentication required. POST /api/live/ticket with your access token first, then connect with ?ticket=.'
  };
}

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  429: 'Too Many Requests',
  503: 'Service Unavailable'
};

/** Reject a WebSocket upgrade with a small JSON HTTP response. */
export function rejectWebSocketUpgrade(
  socket: Duplex,
  status: number,
  code: string,
  message: string
): void {
  if ((socket as Duplex & { destroyed?: boolean }).destroyed) return;
  const body = JSON.stringify({ error: code, message });
  const response = [
    `HTTP/1.1 ${status} ${STATUS_TEXT[status] || 'Error'}`,
    'Connection: close',
    'Content-Type: application/json; charset=utf-8',
    `Content-Length: ${Buffer.byteLength(body)}`,
    'Cache-Control: no-store',
    'X-Content-Type-Options: nosniff',
    '',
    body
  ].join('\r\n');
  try {
    socket.write(response);
    socket.end();
  } catch {
    /* ignore */
  }
  setTimeout(() => {
    if (!(socket as Duplex & { destroyed?: boolean }).destroyed) socket.destroy();
  }, 50).unref?.();
}
