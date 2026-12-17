#!/usr/bin/env node
/**
 * Focused tests for the browser/tablet session flow:
 * pairing code -> HttpOnly device cookie -> short-lived /live ticket.
 *
 * No Gemini key, no internet, no microphone. Run: npm run agent:test:browser
 */

import { spawn, type ChildProcess } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket } from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TSX = path.join(ROOT, 'node_modules', '.bin', 'tsx');
const PAIR_PORT = 3121;
const TRUST_PORT = 3122;
const TOKEN = 'browser-test-access-token-4e7a1c9d';
const PAIR_CODE = '24681357';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    passed += 1;
    console.log(`✅ ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failed += 1;
    console.log(`❌ ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate: () => boolean | Promise<boolean>, timeoutMs = 15000, label = 'condition'): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      if (await predicate()) return;
    } catch {
      /* retry */
    }
    await sleep(120);
  }
  throw new Error(`Timeout waiting for ${label}`);
}

function startServer(port: number, extraEnv: Record<string, string>): ChildProcess {
  const child = spawn(TSX, ['server.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      GEMINI_API_KEY: '',
      LIVE_ACCESS_TOKEN: TOKEN,
      LIVE_REQUIRE_AUTH: 'true',
      LIVE_BROWSER_TRUST_SAME_ORIGIN: 'false',
      ...extraEnv
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout?.on('data', (data) => {
    if (process.env.VERBOSE_TESTS) process.stdout.write(`[server:${port}] ${data.toString()}`);
  });
  child.stderr?.on('data', (data) => {
    if (process.env.VERBOSE_TESTS) process.stderr.write(`[server:${port}] ${data.toString()}`);
  });
  return child;
}

async function waitForStatus(port: number): Promise<void> {
  await waitFor(async () => {
    const response = await fetch(`http://127.0.0.1:${port}/api/status`);
    return response.ok;
  }, 20000, `server ${port}`);
}

function cookieFrom(response: Response): string {
  const raw = response.headers.get('set-cookie') || '';
  return raw.split(';')[0];
}

async function main(): Promise<void> {
  console.log('\nDr. Dawa — browser session authentication tests\n');

  const pairServer = startServer(PAIR_PORT, {
    LIVE_BROWSER_PAIRING_CODE: PAIR_CODE,
    LIVE_BROWSER_SESSION_TTL_MS: '86400000'
  });
  const trustServer = startServer(TRUST_PORT, {
    LIVE_BROWSER_TRUST_SAME_ORIGIN: 'true',
    LIVE_BROWSER_PAIRING_CODE: ''
  });

  try {
    await Promise.all([waitForStatus(PAIR_PORT), waitForStatus(TRUST_PORT)]);
    const origin = `http://127.0.0.1:${PAIR_PORT}`;

    const initial = await fetch(`${origin}/api/live/browser/session`, { headers: { Origin: origin } });
    const initialJson: any = await initial.json();
    check('Browser session starts unpaired when pairing is configured', initial.status === 200 && initialJson.paired === false && initialJson.pairingConfigured === true, JSON.stringify(initialJson));

    const wrong = await fetch(`${origin}/api/live/browser/pair`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: '00000000' })
    });
    check('Wrong pairing code is rejected', wrong.status === 401, `HTTP ${wrong.status}`);

    const pair = await fetch(`${origin}/api/live/browser/pair`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: PAIR_CODE })
    });
    const pairJson: any = await pair.json();
    const cookie = cookieFrom(pair);
    const setCookie = pair.headers.get('set-cookie') || '';
    check('Correct pairing code creates a device session', pair.status === 200 && pairJson.ok === true, `HTTP ${pair.status}`);
    check('Device cookie is HttpOnly and SameSite=Strict', /HttpOnly/i.test(setCookie) && /SameSite=Strict/i.test(setCookie), setCookie.replace(/=.*/, '=<redacted>'));
    check('Pairing response does not contain the code or access token', !JSON.stringify(pairJson).includes(PAIR_CODE) && !JSON.stringify(pairJson).includes(TOKEN));

    const securePair = await fetch(`${origin}/api/live/browser/pair`, {
      method: 'POST',
      headers: { Origin: `https://${new URL(origin).host}`, 'X-Forwarded-Proto': 'https', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: PAIR_CODE })
    });
    const secureCookie = securePair.headers.get('set-cookie') || '';
    check('HTTPS/proxied pairing adds the Secure cookie flag', securePair.status === 200 && /;\s*Secure/i.test(secureCookie), secureCookie.replace(/=.*/, '=<redacted>'));

    const tampered = cookie.replace(/.$/, (character) => (character === 'A' ? 'B' : 'A'));
    const tamperedTicket = await fetch(`${origin}/api/live/browser/ticket`, {
      method: 'POST',
      headers: { Origin: origin, Cookie: tampered, 'Content-Type': 'application/json' },
      body: '{}'
    });
    check('Tampered device cookie is rejected', tamperedTicket.status === 401, `HTTP ${tamperedTicket.status}`);

    const noCookieTicket = await fetch(`${origin}/api/live/browser/ticket`, {
      method: 'POST',
      headers: { Origin: origin, 'Content-Type': 'application/json' },
      body: '{}'
    });
    check('Unpaired browser cannot get a voice ticket', noCookieTicket.status === 401, `HTTP ${noCookieTicket.status}`);

    const withCookie = await fetch(`${origin}/api/live/browser/ticket`, {
      method: 'POST',
      headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' },
      body: '{}'
    });
    const ticketJson: any = await withCookie.json();
    check('Paired device receives a short-lived ticket', withCookie.status === 200 && typeof ticketJson.ticket === 'string' && /^\/live$/.test(ticketJson.wsPath || ''), `HTTP ${withCookie.status}`);
    check('Ticket response does not expose the access token', !JSON.stringify(ticketJson).includes(TOKEN));

    if (ticketJson.ticket) {
      const wsResult = await new Promise<string>((resolve) => {
        const ws = new WebSocket(`ws://127.0.0.1:${PAIR_PORT}/live?ticket=${encodeURIComponent(ticketJson.ticket)}`);
        const timer = setTimeout(() => resolve('TIMEOUT'), 15000);
        ws.on('message', (raw) => {
          try {
            const message = JSON.parse(raw.toString());
            if (message.status === 'connected') {
              clearTimeout(timer);
              try { ws.close(); } catch { /* ignore */ }
              resolve(String(message.mode || 'connected'));
            }
          } catch {
            /* ignore */
          }
        });
        ws.on('error', (error) => {
          clearTimeout(timer);
          resolve(`ERROR ${error.message}`);
        });
      });
      check('Ticket is accepted by the /live upgrade gate', wsResult === 'fallback' || wsResult === 'gemini-live', wsResult);
    }

    const trustOrigin = `http://127.0.0.1:${TRUST_PORT}`;
    const trustSession = await fetch(`${trustOrigin}/api/live/browser/session`, { headers: { Origin: trustOrigin } });
    const trustJson: any = await trustSession.json();
    check('Trusted same-origin kiosk is paired without a cookie', trustJson.paired === true && trustJson.mode === 'same-origin', JSON.stringify(trustJson));

    // Browsers do not send Origin on same-origin GETs; Referer is the fallback.
    const refererSession = await fetch(`${trustOrigin}/api/live/browser/session`, {
      headers: { Referer: `${trustOrigin}/`, 'Sec-Fetch-Site': 'same-origin' }
    });
    const refererJson: any = await refererSession.json();
    check('Browser GET without Origin still detects the trusted kiosk', refererJson.paired === true && refererJson.mode === 'same-origin', JSON.stringify(refererJson));

    const foreignReferer = await fetch(`${trustOrigin}/api/live/browser/session`, {
      headers: { Referer: 'https://evil.example/page' }
    });
    const foreignJson: any = await foreignReferer.json();
    check('Foreign Referer is not treated as same-origin', foreignJson.paired === false && foreignJson.mode === 'unpaired', JSON.stringify(foreignJson));

    const evil = await fetch(`${trustOrigin}/api/live/browser/ticket`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: '{}'
    });
    check('Cross-origin browser ticket request is rejected', evil.status === 403, `HTTP ${evil.status}`);

    const trustTicket = await fetch(`${trustOrigin}/api/live/browser/ticket`, {
      method: 'POST',
      headers: { Origin: trustOrigin, 'Content-Type': 'application/json' },
      body: '{}'
    });
    check('Same-origin kiosk receives a ticket', trustTicket.status === 200, `HTTP ${trustTicket.status}`);
  } finally {
    pairServer.kill('SIGTERM');
    trustServer.kill('SIGTERM');
  }

  console.log(`\n════════ RESULT: ${passed}/${passed + failed} checks passed, ${failed} failed ════════\n`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
