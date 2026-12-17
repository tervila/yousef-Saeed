/**
 * Browser/tablet session authentication for the Dr. Dawa voice app.
 *
 * The Gemini key and LIVE_ACCESS_TOKEN never reach the browser. A tablet gets
 * an HttpOnly, signed device cookie after pairing (or, for a trusted kiosk
 * deployment, same-origin requests only), then exchanges that session for a
 * short-lived single-use /live ticket.
 *
 * Modes
 *  - LIVE_REQUIRE_AUTH=false ............ open local demo (no auth)
 *  - LIVE_BROWSER_TRUST_SAME_ORIGIN=true  kiosk on this origin, no pairing step
 *  - LIVE_BROWSER_PAIRING_CODE=... ....... device pairing code, recommended
 *
 * Public deployments should set:
 *   LIVE_BROWSER_TRUST_SAME_ORIGIN=false
 *   LIVE_BROWSER_PAIRING_CODE=<long random code>
 * and serve the app over HTTPS.
 */

import crypto from 'crypto';
import type { Express, Request, Response } from 'express';
import { checkOrigin, issueLiveTicket } from './liveAuth.ts';

const COOKIE_NAME = 'dr_dawa_device';
const COOKIE_VERSION = 1;
const MAX_SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000;
const MIN_PAIRING_CODE_LENGTH = 6;
const MAX_PAIR_FAILURES = 8;
const FAILURE_WINDOW_MS = 10 * 60 * 1000;

// If no server secret is available (open development mode), use a per-process
// random signing key. Device cookies then simply expire on restart.
const FALLBACK_SECRET = crypto.randomBytes(32);

interface BrowserSession {
  v: number;
  did: string;
  iat: number;
  exp: number;
}

interface FailureBucket {
  count: number;
  resetAt: number;
}

const failures = new Map<string, FailureBucket>();

const cleanup = setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of failures) {
    if (now > bucket.resetAt) failures.delete(key);
  }
}, 60_000);
cleanup.unref?.();

function envFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return !['0', 'false', 'no', 'off'].includes(raw.trim().toLowerCase());
}

function envDuration(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 1000 ? value : fallback;
}

function authRequired(): boolean {
  return envFlag('LIVE_REQUIRE_AUTH', true);
}

function pairingCode(): string {
  return (process.env.LIVE_BROWSER_PAIRING_CODE || '').trim();
}

function pairingConfigured(): boolean {
  return pairingCode().length >= MIN_PAIRING_CODE_LENGTH;
}

function trustSameOrigin(): boolean {
  return envFlag('LIVE_BROWSER_TRUST_SAME_ORIGIN', false);
}

function sessionTtlMs(): number {
  return Math.min(
    MAX_SESSION_TTL_MS,
    envDuration('LIVE_BROWSER_SESSION_TTL_MS', 30 * 24 * 60 * 60 * 1000)
  );
}

function signingKey(): Buffer {
  const source = (
    process.env.LIVE_BROWSER_COOKIE_SECRET ||
    process.env.LIVE_TICKET_SECRET ||
    process.env.LIVE_ACCESS_TOKEN ||
    ''
  ).trim();
  if (source.length >= 16) {
    return crypto.createHash('sha256').update(`dr-dawa-browser:${source}`).digest();
  }
  return FALLBACK_SECRET;
}

function sign(payload: string): string {
  return crypto.createHmac('sha256', signingKey()).update(payload).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const left = crypto.createHash('sha256').update(a).digest();
  const right = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(left, right);
}

function encodeSession(session: BrowserSession): string {
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function decodeSession(token: string): BrowserSession | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [payload, signature] = parts;
  if (!safeEqual(signature, sign(payload))) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as BrowserSession;
    if (parsed.v !== COOKIE_VERSION || !parsed.did || !parsed.exp) return null;
    if (Date.now() >= parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(header: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of String(header || '').split(';')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const index = trimmed.indexOf('=');
    if (index <= 0) continue;
    const key = trimmed.slice(0, index);
    const value = trimmed.slice(index + 1);
    result[key] = value;
  }
  return result;
}

function readSession(req: Request): BrowserSession | null {
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  return token ? decodeSession(token) : null;
}

function isSecureRequest(req: Request): boolean {
  const forwarded = req.headers['x-forwarded-proto'];
  return Boolean(
    req.secure ||
      (typeof forwarded === 'string' && forwarded.split(',')[0]?.trim().toLowerCase() === 'https')
  );
}

function setSessionCookie(req: Request, res: Response, ttlMs: number): void {
  const now = Date.now();
  const session: BrowserSession = {
    v: COOKIE_VERSION,
    did: crypto.randomBytes(18).toString('base64url'),
    iat: now,
    exp: now + ttlMs
  };
  const parts = [
    `${COOKIE_NAME}=${encodeSession(session)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.floor(ttlMs / 1000)}`
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=0'
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clientIp(req: Request): string {
  return req.socket?.remoteAddress || 'unknown';
}

function isRateLimited(ip: string): boolean {
  const bucket = failures.get(ip);
  if (!bucket) return false;
  if (Date.now() > bucket.resetAt) {
    failures.delete(ip);
    return false;
  }
  return bucket.count >= MAX_PAIR_FAILURES;
}

function recordFailure(ip: string): void {
  const now = Date.now();
  const bucket = failures.get(ip);
  if (!bucket || now > bucket.resetAt) {
    failures.set(ip, { count: 1, resetAt: now + FAILURE_WINDOW_MS });
  } else {
    bucket.count += 1;
  }
  if (failures.size > 2000) {
    for (const [key, value] of failures) {
      if (now > value.resetAt) failures.delete(key);
      if (failures.size <= 1500) break;
    }
  }
}

function isSameOrigin(req: Request): boolean {
  // Modern browsers omit Origin on same-origin GET requests, so trust the
  // Fetch Metadata header first. This is still opt-in (kiosk mode only).
  const site = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (site === 'same-origin') return true;

  const host = req.headers.host;
  if (!host) return false;

  const origin = req.headers.origin;
  if (origin) {
    try {
      return new URL(origin).host === host;
    } catch {
      return false;
    }
  }

  const referer = req.headers.referer;
  if (referer) {
    try {
      return new URL(referer).host === host;
    } catch {
      return false;
    }
  }

  return false;
}

function noStore(res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

export interface BrowserAuthInfo {
  authRequired: boolean;
  pairingConfigured: boolean;
  trustSameOrigin: boolean;
  sessionTtlMs: number;
}

export function getBrowserAuthInfo(): BrowserAuthInfo {
  return {
    authRequired: authRequired(),
    pairingConfigured: pairingConfigured(),
    trustSameOrigin: trustSameOrigin(),
    sessionTtlMs: sessionTtlMs()
  };
}

export function registerBrowserAuthRoutes(app: Express): void {
  app.get('/api/live/browser/session', (req: Request, res: Response) => {
    noStore(res);
    const required = authRequired();
    const configured = pairingConfigured();
    const trustedOrigin = trustSameOrigin() && isSameOrigin(req);
    const session = readSession(req);

    if (!required) {
      return res.json({
        authRequired: false,
        paired: true,
        mode: 'open',
        pairingRequired: false,
        pairingConfigured: configured,
        expiresAt: null
      });
    }

    if (session) {
      return res.json({
        authRequired: true,
        paired: true,
        mode: 'device',
        pairingRequired: false,
        pairingConfigured: configured,
        expiresAt: new Date(session.exp).toISOString()
      });
    }

    if (trustedOrigin) {
      return res.json({
        authRequired: true,
        paired: true,
        mode: 'same-origin',
        pairingRequired: false,
        pairingConfigured: configured,
        expiresAt: null
      });
    }

    return res.json({
      authRequired: true,
      paired: false,
      mode: 'unpaired',
      pairingRequired: true,
      pairingConfigured: configured,
      expiresAt: null
    });
  });

  app.post('/api/live/browser/pair', (req: Request, res: Response) => {
    noStore(res);
    if (!authRequired()) {
      return res.json({ ok: true, authRequired: false, paired: true });
    }
    if (!pairingConfigured()) {
      return res.status(503).json({
        error: 'browser_pairing_not_configured',
        message: 'Set LIVE_BROWSER_PAIRING_CODE on the server (at least 6 characters) and restart.'
      });
    }

    const origin = checkOrigin(req);
    if (!origin.ok) return res.status(403).json({ error: origin.reason || 'origin_not_allowed' });

    const ip = clientIp(req);
    if (isRateLimited(ip)) {
      return res.status(429).json({ error: 'too_many_pairing_attempts', retryAfterSeconds: 600 });
    }

    const provided = String((req.body as { code?: unknown } | undefined)?.code || '').trim();
    if (!provided || !safeEqual(provided, pairingCode())) {
      recordFailure(ip);
      return res.status(401).json({
        error: 'invalid_pairing_code',
        message: 'The device pairing code is incorrect.'
      });
    }

    setSessionCookie(req, res, sessionTtlMs());
    return res.json({
      ok: true,
      paired: true,
      authRequired: true,
      expiresAt: new Date(Date.now() + sessionTtlMs()).toISOString()
    });
  });

  app.post('/api/live/browser/ticket', (req: Request, res: Response) => {
    noStore(res);
    const required = authRequired();

    const origin = checkOrigin(req);
    if (!origin.ok) {
      return res.status(403).json({ error: origin.reason || 'origin_not_allowed' });
    }

    if (!required) {
      return res.json({ authRequired: false, wsPath: '/live' });
    }

    const session = readSession(req);
    const trustedOrigin = trustSameOrigin() && isSameOrigin(req);
    if (!session && !trustedOrigin) {
      if (!pairingConfigured() && !trustSameOrigin()) {
        return res.status(503).json({
          error: 'browser_pairing_not_configured',
          message: 'Browser sessions are not configured. Set LIVE_BROWSER_PAIRING_CODE or enable trusted same-origin kiosk mode.'
        });
      }
      return res.status(401).json({
        error: 'browser_not_paired',
        message: 'Pair this tablet before starting a voice session.'
      });
    }

    const issued = issueLiveTicket(clientIp(req));
    if (!issued) {
      return res.status(503).json({
        error: 'live_auth_not_configured',
        message: 'The server could not issue a voice ticket.'
      });
    }

    return res.json({
      authRequired: true,
      ticket: issued.ticket,
      expiresInMs: issued.expiresInMs,
      expiresAt: issued.expiresAt,
      wsPath: '/live'
    });
  });

  app.post('/api/live/browser/logout', (req: Request, res: Response) => {
    noStore(res);
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });
}
