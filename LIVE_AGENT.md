# Dr. Dawa — Real-Time Live Voice AI Agent

Dr. Dawa is a **server-side, real-time, bidirectional voice agent** built on the
**Gemini Live API** (native audio in → native audio out), wired to the real
**Egyptian drug database (27,617 records)** through backend function calling.

There are now three clients:

1. **Dr. Dawa Voice** — the standalone tablet experience at `/` (React + canvas
   visualizer, Egyptian-Arabic UI, barge-in, live transcript). See
   [`VOICE_APP.md`](./VOICE_APP.md) for the product/setup guide.
2. **Classic kiosk** — the original dashboard at `/classic`; unchanged visually,
   now using the browser ticket flow.
3. **Terminal harness** — `tools/live-voice-client.ts` for diagnostics and
   microphone/speaker testing.

All browser clients fetch a short-lived ticket before opening `/live`; a direct
WebSocket upgrade is rejected with HTTP 401. Gemini credentials and
`LIVE_ACCESS_TOKEN` stay on the server.

---

## 1. Implemented architecture

```
Patient microphone / WAV file
        │  16 kHz 16-bit PCM, ~100 ms chunks
        ▼
┌───────────────────────────────┐  POST /api/live/ticket (Bearer)   ┌────────────────────────────┐
│ Terminal client               │ ──────────────────────────────────▶ │ Dr. Dawa server (Node)      │
│ tools/live-voice-client.ts    │ ◀──────────── {ticket} ──────────── │ src/server/liveAuth.ts      │
│                               │  ws(s)://<host>/live?ticket=…      │ src/server/liveAgent.ts     │
│ sox/arecord + aplay/play      │                                    │  • 1 Gemini session/client  │
└───────────────────────────────┘                                    │  • auto greeting            │
                                                                     │  • VAD barge-in handling    │
                                                                     │  • reconnect + resumption   │
                                                                     │  • emergency transcript scan│
                                                                     └──────────────┬─────────────┘
                                                                                    │ Gemini Live WebSocket
                                                                                    │ (@google/genai, server-side, API key)
                                                                                    ▼
                                                                     ┌────────────────────────────┐
                                                                     │ Gemini Live native audio   │
                                                                     │ 16 kHz in / 24 kHz out     │
                                                                     └──────────────┬─────────────┘
                                                                                    │ functionCall
                                                                                    ▼
                                                                     ┌────────────────────────────┐
                                                                     │ pharmacyTools.ts           │
                                                                     │ search_medicines           │
                                                                     │ get_drug_details           │
                                                                     │ check_drug_interactions    │
                                                                     │ get_otc_recommendations    │
                                                                     │ generate_medical_report    │
                                                                     │ evaluate_emergency_signs   │
                                                                     └──────────────┬─────────────┘
                                                                                    │
                                                                                    ▼
                                                                     eg_drugs_2ccf654e.json
                                                                     (27,617 Egyptian records)
```

Browser/tablet clients use a parallel path:

```
Tablet browser (/)
   │  GET  /api/live/browser/session        → paired / mode
   │  POST /api/live/browser/pair {code}    → HttpOnly device cookie (once)
   │  POST /api/live/browser/ticket         → one-time ticket
   ▼
ws(s)://<host>/live?ticket=…  →  the same liveAgent / Gemini Live / pharmacyTools stack
```

Flow: **access token or paired device → one-time ticket → WebSocket**, then
**patient voice → Gemini Live → function call → backend execution →
function response → Gemini → spoken answer → automatic listening again**.

---

## 2. Gemini Live engine

| Item | Value |
|---|---|
| SDK | `@google/genai` (server-side only) |
| API version | `v1beta` |
| Transport | Gemini Live WebSocket via `ai.live.connect()` |
| Model candidates (tried in order) | `GEMINI_LIVE_MODEL` → optional `GEMINI_LIVE_MODELS` list → `gemini-4-live` → `gemini-3.8-live` (GA) → `gemini-live-1` |
| Output modality | `AUDIO` only (native audio) |
| Input audio | raw 16-bit little-endian PCM, mono, 16 kHz |
| Output audio | raw 16-bit little-endian PCM, mono, 24 kHz |
| Voice | `Zephyr` (configurable with `GEMINI_LIVE_VOICE`) |
| Language hint | `ar` (configurable with `GEMINI_LIVE_LANGUAGE`) |
| Turn detection | server-side automatic VAD: start sensitivity high, end sensitivity high, 20 ms prefix padding, 500 ms silence |
| Barge-in | `activityHandling: START_OF_ACTIVITY_INTERRUPTS` (default), `interrupted` forwarded to clients |
| Transcription | input + output audio transcription enabled |
| Context | server-side Gemini session, sliding-window compression, session resumption |
| Tools | 6 function declarations, `BLOCKING` by default so the spoken answer is grounded in a real backend result |
| Reconnection | `goAway` and socket closes trigger automatic reconnect with the session-resumption handle and exponential backoff; an expired/rejected handle falls back once to a fresh session |
| Long calls | proactive session rotation (`LIVE_SESSION_ROTATE_MS`, default 8 min) before the provider's ~10-minute Live limit, resumed without a second greeting |

If a model candidate is unavailable, the agent moves to the next candidate; an
invalid/permission-denied API key stops the loop with a clear `auth_failed` error
instead of retrying forever.

### Session lifecycle

0. The client exchanges `LIVE_ACCESS_TOKEN` for a short-lived ticket, then
   connects to `/live?ticket=...`. The server authenticates the HTTP upgrade
   before creating any session.
1. The server opens one Gemini Live session.
2. On `setupComplete`, the server sends a non-spoken internal turn that makes the
   model greet the patient with the approved line:
   **«أهلاً بيك، أنا دكتور دواء. عامل إيه؟ اتفضل، سامعك.»**
3. Microphone PCM is streamed continuously; Gemini VAD decides turns automatically
   (no push-to-talk, no wake word).
4. When the patient speaks over the answer, Gemini emits `interrupted`; the server
   forwards it and every client flushes queued playback. The new utterance is then
   processed normally.
5. If the patient asks about a medicine, Gemini calls a backend tool. The server
   executes it against the 27,617-record database, returns a structured
   `functionResponse`, and Gemini speaks the answer.
6. On `goAway`/disconnect the server stores the resumption handle, reconnects, and
   flushes audio buffered during the gap — **without repeating the greeting**.
   Long calls are proactively rotated the same way before the provider limit.
7. Emergency red flags in either the patient transcript or tool arguments trigger
   a client `emergency` event, an emergency tool result, and a hard block on any
   OTC recommendation.

### Security

- `GEMINI_API_KEY` is read only from the server environment (`.env`).
- The browser/terminal never receives the key; the key appears only in the
  server-to-server Gemini WebSocket URL.
- Tested: the key is absent from every client message, from `/api/status`, and
  from server logs.
- `GEMINI_LIVE_BASE_URL` is optional and server-side only (proxy / offline tests).
  In production it is ignored unless `LIVE_ALLOW_BASE_URL_OVERRIDE=true`.

**`/live` authentication (enabled by default).** The long-lived secret is never
placed in a WebSocket URL (except the discouraged legacy `LIVE_ALLOW_QUERY_TOKEN`
mode):

1. Client: `POST /api/live/ticket` with `Authorization: Bearer <LIVE_ACCESS_TOKEN>`.
2. Server: returns an HMAC-SHA256-signed ticket (`jti`, `iat`, `exp`, `aud`),
   short-lived (default 60 s, max 5 min) and **single-use**.
3. Client: connects to `ws(s)://<host>/live?ticket=<ticket>`.

Rejections happen at the HTTP upgrade (the `ws` server uses `noServer: true`):

| Status | Code | Meaning |
|---|---|---|
| 401 | `missing_ticket` / `invalid_ticket` / `expired_ticket` / `ticket_already_used` | Obtain a new ticket |
| 403 | `origin_not_allowed` / `ticket_ip_mismatch` | Browser origin or IP does not match policy |
| 429 | `too_many_auth_failures` | Too many failed attempts from this IP (60 s window) |
| 503 | `live_auth_not_configured` | `LIVE_REQUIRE_AUTH=true` but `LIVE_ACCESS_TOKEN` is missing/too short — **fail closed** |

Additional controls:

- Token must be at least 16 characters; generate with `openssl rand -hex 32`.
- `LIVE_ALLOWED_ORIGINS` is a comma-separated allowlist. When empty, only
  same-host origins are accepted; non-browser clients without `Origin` pass.
- `LIVE_BIND_TICKET_TO_IP=true` binds a ticket to the requesting IP.
- `LIVE_TRUST_PROXY=true` is required behind a reverse proxy; otherwise
  `X-Forwarded-For` is ignored so it cannot be spoofed to bypass rate limits.
- `LIVE_ALLOW_QUERY_TOKEN=true` exists only for legacy clients and is off by
  default; it puts the long-lived token in a URL, so do not use it publicly.
- Tickets and failure buckets are in memory. Multiple instances need a shared
  `LIVE_TICKET_SECRET` and sticky routing, or a shared store (not included).
- Secrets are never logged, returned by `/api/status`, or sent to clients.
- The health endpoint `GET /api/live/auth-status` exposes only non-secret policy
  (`required`, `configured`, `allowQueryToken`, `allowedOriginsCount`, `ticketTtlMs`).

---

## 3. Pharmaceutical backend

Database: `public/assets/aistudio/eg_drugs_2ccf654e.json` — **27,617 records**,
loaded and indexed in memory by the existing `egyptianDrugDatabase.ts`. The whole
database is never sent to Gemini; only per-query tool results are returned.

| Tool | Purpose | Safety behaviour |
|---|---|---|
| `search_medicines` | Brand/ingredient/manufacturer/category search | Returns verified records only: Arabic/English name, ingredient, company, EGP price, package units, form, uses, warnings; `no_results` if not registered |
| `get_drug_details` | One record by id/slug/name | Same verified fields + OTC/prescription status; never fabricated |
| `check_drug_interactions` | Real backend audit for ≥ 2 medicines | Three explicit statuses: known interaction / none found in sources / information unavailable. Unresolved medicines can never be reported as “safe” |
| `get_otc_recommendations` | Safe OTC options after assessment | **Refuses** unless age, allergy status, chronic-condition status and pregnancy/breastfeeding status are explicit; blocks prescription-only products; filters hypertension, ulcer, asthma, kidney disease, pregnancy, breastfeeding, paediatric and elderly risks, allergies, and interactions with current medication; returns price/company/package/warnings/reason or `no_safe_otc_option` |
| `generate_medical_report` | Structured stored report | Includes the real interaction audit, guidance, warnings, disclaimer, retrieval URL `/api/medical-reports/:id` |
| `evaluate_emergency_signs` | Red-flag screening | Returns ambulance guidance (123) and stops OTC advice |

Backend guarantees:

- No dosages are generated. The tool response says the dose comes from the package
  leaflet / pharmacist and never invents one.
- Missing database fields are returned as `Not available in database`.
- Missing allergy information is **never** treated as “no allergies”.
- Emergency symptoms hard-stop recommendations even if the model asks for them.
- Every response includes `backendExecuted` and an explicit status, so the model
  cannot claim an interaction was checked unless the backend actually checked it.

Legacy tool names (`search_egyptian_drugs`, `search_medicine`,
`get_medicine_details`, `recommend_otc_medication`, `get_emergency_guidance`) are
accepted as aliases for backwards compatibility.

---

## 4. Personality and spoken behaviour

`src/server/liveAgent.ts` contains the live system instruction:

- Warm, professional Egyptian-Arabic pharmacist voice.
- 1–3 short sentences per turn; no lists, no markdown, no medical jargon.
- One or two questions at a time; remembers and never repeats answered questions.
- Must call `search_medicines` / `get_drug_details` before naming any Egyptian
  product, price, company or package.
- Must call `check_drug_interactions` before discussing combination safety.
- Must complete the assessment and call `get_otc_recommendations` before any OTC
  suggestion; asks the returned missing question when `needs_more_info`.
- Never prescribes prescription-only medicines, never invents a dosage.
- Emergency symptoms → `evaluate_emergency_signs` + ambulance 123.
- Reminds the patient this is educational, not a substitute for a doctor, and to
  see a pharmacist/doctor if symptoms persist 48–72 hours.

---

## 5. Client WebSocket protocol (`/live`)

### Authentication (required by default)

**Browser/tablet flow (recommended for the standalone app):**

```bash
# 1) am I paired?
curl -s http://127.0.0.1:3000/api/live/browser/session
# => {"authRequired":true,"paired":true,"mode":"same-origin",...}

# 2) pair once with the code configured on the server
curl -s -c cookies.txt -X POST http://127.0.0.1:3000/api/live/browser/pair \
  -H "Content-Type: application/json" -d '{"code":"<LIVE_BROWSER_PAIRING_CODE>"}'
# => {"ok":true,"paired":true,...} + HttpOnly SameSite=Strict cookie

# 3) exchange the cookie for a one-time ticket
curl -s -b cookies.txt -X POST http://127.0.0.1:3000/api/live/browser/ticket
# => {"ticket":"…","expiresInMs":60000,"wsPath":"/live",…}

# 4) open ws://127.0.0.1:3000/live?ticket=<ticket>
```

Browser code never sends `LIVE_ACCESS_TOKEN`. Routes:

| Route | Auth | Result |
|---|---|---|
| `GET /api/live/browser/session` | cookie optional | `{authRequired, paired, mode, pairingRequired, pairingConfigured, expiresAt}` |
| `POST /api/live/browser/pair` | pairing code | sets `dr_dawa_device` (HttpOnly, `SameSite=Strict`, `Secure` on HTTPS) |
| `POST /api/live/browser/ticket` | device cookie **or** trusted same-origin | `{ticket, expiresInMs, expiresAt, wsPath}` |
| `POST /api/live/browser/logout` | — | clears the cookie |

Modes: `open` (`LIVE_REQUIRE_AUTH=false`, local only), `device` (paired cookie),
`same-origin` (trusted kiosk, `LIVE_BROWSER_TRUST_SAME_ORIGIN=true`), `unpaired`.
The same-origin check uses `Origin` when present, then `Sec-Fetch-Site`, then
`Referer`; browsers omit `Origin` on same-origin GETs. Pairing failures are
rate-limited per IP (8 / 10 min). For any public deployment, disable
same-origin trust, set a long random pairing code, and serve over HTTPS.

**Terminal / trusted service flow:**

```bash
# 1) exchange the server-side access token for a one-time ticket
curl -s -X POST http://127.0.0.1:3000/api/live/ticket \
  -H "Authorization: Bearer $LIVE_ACCESS_TOKEN"
# => {"authRequired":true,"ticket":"…","expiresInMs":60000,"wsPath":"/live",…}

# 2) connect with the ticket (terminal client does this automatically)
#    ws://127.0.0.1:3000/live?ticket=<ticket>
```

A direct connection to `/live` returns HTTP 401. Tickets are single-use, so
request a fresh one for every reconnect/reload.

Client → server:

```jsonc
{"audio": "<base64 16kHz s16le mono PCM>"}        // legacy compatible
{"type":"audio","data":"<base64>"}                // same, typed form
{"type":"clientContent","text":"...","turnComplete":true} // typed/text input
{"type":"interrupt"}                              // flush local playback now
{"type":"activityStart"} / {"type":"activityEnd"}
{"type":"audioStreamEnd"}
{"type":"ping"}
{"type":"end"}
```

Server → client:

```jsonc
{"status":"connecting","model":"...","attempt":1}
{"status":"connected","mode":"gemini-live","model":"...","voice":"Zephyr","resumed":false}
{"status":"reconnecting","reason":"go_away","attempt":1,"delayMs":0}
{"status":"error","code":"live_connect_failed","retryable":true,...}
{"audio":"<base64 24kHz s16le mono PCM>","mimeType":"audio/pcm;rate=24000","sampleRate":24000}
{"interrupted":true,"reason":"server_vad_barge_in"}
{"inputTranscript":"...","languageCode":"ar-EG"}
{"outputTranscript":"...","languageCode":"ar-EG"}
{"turnComplete":true}
{"type":"toolCall","id":"...","name":"search_medicines","args":{...}}
{"type":"toolResult","id":"...","name":"search_medicines","status":"ok","summary":{...}}
{"type":"toolCancelled","id":"..."}
{"emergency":{"isEmergency":true,"warningSigns":[...],"immediateActionAr":"...","emergencyContact":"..."}}
```

The standalone voice app and the classic kiosk read `audio`, `interrupted`,
`inputTranscript`, `outputTranscript` and `status: connected`; the payloads stay
wire-compatible, only the ticket step before connecting is new.

### ESP32 / embedded client contract

The ESP32 is an **audio peripheral**, not a Gemini client. It must never hold
`GEMINI_API_KEY` or `LIVE_ACCESS_TOKEN` in firmware. Two supported shapes:

1. **Recommended: backend bridge.** The ESP32 talks to a small device endpoint on
   the Dr. Dawa server (or a local gateway) using a per-device credential. The
   gateway owns the ticket exchange and forwards raw PCM. This keeps the WebSocket
   ticket, Origin checks and rate limits server-side.
2. **Direct WebSocket with a device credential.** Provision a per-device token on
   the server, exchange it for a ticket, then open `ws(s)://host/live?ticket=…`.
   Do not reuse the browser pairing cookie on the device.

Audio contract:

| Direction | Format |
|---|---|
| ESP32 → server | mono, 16-bit little-endian PCM, 16 kHz, ~20–100 ms chunks, base64 in `{"audio":"…"}` |
| Server → ESP32 | mono, 16-bit little-endian PCM, 24 kHz, base64 in `{"audio":"…","mimeType":"audio/pcm;rate=24000"}` |

Recommended device sequence: connect → wait for `{"status":"connected"}` → stream
mic frames → play `audio` frames through an I2S DAC → on `interrupted`, stop and
flush the playback queue immediately → request a **new** ticket for every
reconnect. Send `{"type":"ping"}` every 20 s and `{"type":"end"}` before deep
sleep. Expect one server-side session per device; tickets are single-use and
expire after `LIVE_TICKET_TTL_MS` (60 s by default).

---

## 6. Files

### Created

| File | Purpose |
|---|---|
| `src/server/liveAgent.ts` | Gemini Live session manager: authenticated `/live` upgrade, setup, greeting, audio bridge, VAD/interruption, function calling, reconnect/resumption, proactive rotation, emergency screen |
| `src/server/liveAuth.ts` | Short-lived single-use ticket issuance/verification, Origin checks, per-IP failure rate limiting, fail-closed configuration |
| `src/server/pharmacyTools.ts` | Function declarations + verified backend execution + hard safety gates + in-memory medical reports |
| `tools/live-voice-client.ts` | Terminal live voice client (mic → WS, 24 kHz playback, WAV input/output, text mode, transcripts, tool/emergency display) |
| `tools/mock-gemini-live.ts` | Protocol-level Gemini Live mock used only by tests |
| `tools/test-live-agent.ts` | Offline end-to-end test suite (89 checks, including authentication) |
| `tools/test-browser-auth.ts` | 16 focused checks for pairing, device cookie, tickets and same-origin trust |
| `src/server/browserAuth.ts` | HttpOnly device session, pairing, trusted same-origin mode, `/api/live/browser/*` routes |
| `src/voice/DrDawaVoiceApp.tsx` | Standalone tablet UI: landing, live session, pairing, errors, emergency banner |
| `src/voice/useDrDawaLive.ts` | Browser session state machine and `/live` WebSocket client |
| `src/voice/audioEngine.ts` | 16 kHz mic capture/downsample and 24 kHz queued playback with barge-in flush |
| `src/voice/VoiceVisualizer.tsx` | Canvas spectrum + orbit visualization |
| `src/voice/voice.css` | Dr. Dawa visual system, safe-area and reduced-motion rules |
| `VOICE_APP.md` | Standalone app setup, tablet guide, API and honest test limitations |
| `tools/live-agent-test-report.json` | Generated machine-readable test report (latest run) |
| `LIVE_AGENT.md` | This document |

### Modified

| File | Change |
|---|---|
| `server.ts` | Replaced the old non-functional inline `/live` handler with `attachLiveVoiceServer`; added `/api/live/ticket` + `/api/live/auth-status`; removed the fake Live client; added `PORT`; extended `/api/status` with live-agent info/auth/metrics; added `/api/medical-reports/:id`; fixed `InteractionAuditResult` misuse in `/api/check-interactions`, `/api/chat` and demo responses |
| `package.json` | Added `agent:voice`, `agent:status`, `agent:test`, `agent:test:browser` scripts |
| `.env.example` | Documented every Live, authentication, model, VAD, rotation, browser-session and client variable |
| `server.ts` | Browser session routes and `auth.browser` in `/api/status` |
| `src/main.tsx` | `/` mounts the standalone voice app; `/classic` keeps the dashboard |
| `index.html` | Tablet/PWA viewport, theme color and Dr. Dawa metadata |
| `.gitignore` | Ignore terminal recordings and test temp files |

The classic dashboard was preserved at `/classic`; the new standalone voice app
is the default entry at `/`.

---

## 7. Running Dr. Dawa

### 7.1 Prerequisites

- Node.js 20+ (tested on 22.22)
- `GEMINI_API_KEY` with access to a Gemini Live native-audio model
- Optional microphone tool: `sox`, `rec` or `arecord`
- Optional playback tool: `aplay`, `play` (sox) or `ffplay`

### 7.2 Configure

Secrets are read by the Node server from the process environment and from a
**git-ignored `.env` file at the project root**. This repository has no
Arena-managed secrets file; if your Arena project dashboard offers an
Environment/Secrets panel, the same variable names work there because the app
reads `process.env`. Never commit `.env` or paste its values into chat.

```bash
cp .env.example .env
# edit .env and set at least:
#   GEMINI_API_KEY="..."                 (required for real voice)
#   LIVE_ACCESS_TOKEN="$(openssl rand -hex 32)"   (required by default)
```

The terminal client now also reads `.env`, so a local run can use the same
`LIVE_ACCESS_TOKEN` (copied to `DR_DAWA_ACCESS_TOKEN`) without exporting it in
the shell.

`LIVE_ACCESS_TOKEN` is the shared secret a trusted client exchanges for a
one-time ticket. If it is missing while `LIVE_REQUIRE_AUTH=true` (the default),
the server **fails closed**: `/live` returns HTTP 503 instead of running open.
For a local-only demo you may set `LIVE_REQUIRE_AUTH=false`, but never expose
that mode to a network. The full list with defaults is in
[Appendix A](#appendix-a--environment-variables).

### 7.3 Install & start the server

```bash
npm install --legacy-peer-deps   # this repo's Vite/React peer ranges need the flag with npm
# (or use the existing bun.lock: bun install)
npm run dev                      # tsx server.ts, HTTP + /live on port 3000 (PORT env to change)
```

Health check:

```bash
curl -s http://127.0.0.1:3000/api/status | head -c 800
npm run agent:status
```

The log should print the model chain and `Live voice agent: ready`.

### 7.4 Start a live voice conversation (terminal)

The terminal client fetches a ticket automatically from `--token` or
`DR_DAWA_ACCESS_TOKEN` (it must match the server's `LIVE_ACCESS_TOKEN`).

```bash
# preferred: keep the secret out of shell history
export DR_DAWA_ACCESS_TOKEN="$(grep '^LIVE_ACCESS_TOKEN=' .env | cut -d= -f2- | tr -d '\"')"
npm run agent:voice

# or pass it explicitly
npm run agent:voice -- --token "<same value as LIVE_ACCESS_TOKEN>"
```

Speak naturally in Egyptian Arabic. Press **Ctrl+C** to end. `/interrupt` flushes
the current answer. `/report REP-xxxxxxxx` fetches a generated medical report.

Other modes:

```bash
# check microphone / speaker tooling before the call
npm run agent:voice -- --audio-check

# no microphone / CI / headless: type instead of speaking
npm run agent:voice -- --text

# feed a recorded question, keep the reply as a WAV
npm run agent:voice -- --input question.wav --save-audio reply.wav

# don't play audio (inspect transcripts + WAV only)
npm run agent:voice -- --no-play --save-audio reply.wav

# one-shot text question with a live spoken answer
npm run agent:voice -- --say "عندي صداع بقاله يومين، أخد إيه؟" --save-audio reply.wav
```

If no audio device exists, the client automatically falls back to text mode; the
server-side agent and all tools still work identically.

#### Microphone and speaker check (exact steps)

1. **Inspect the machine** — run `npm run agent:voice -- --audio-check`. It prints
   the platform, whether the terminal is interactive, and which capture/playback
   tools exist (`sox`, `rec`, `arecord`; `aplay`, `play`, `ffplay`).
2. **Install missing tools** (Debian/Ubuntu):
   `sudo apt update && sudo apt install sox alsa-utils`
   (Fedora: `sudo dnf install sox alsa-utils`).
3. **Test the microphone outside Dr. Dawa**:
   `arecord -d 3 -f S16_LE -r 16000 -c 1 test.wav`
   (or `sox -d -r 16000 -c 1 -b 16 test.wav trim 0 3`), then play it back with
   `aplay test.wav` (or `play test.wav`). You should hear your own voice.
4. **Test Dr. Dawa end-to-end**:
   `npm run agent:voice -- --save-audio reply.wav`, say
   «عندي صداع بقاله يومين، أخد إيه؟», and confirm: your words appear in the
   terminal transcript, Dr. Dawa answers in Egyptian Arabic through the speaker,
   and `reply.wav` contains the spoken reply.
5. **No speaker/headless?** Use `--no-play --save-audio reply.wav`, then copy the
   WAV to a machine with audio. **No microphone?** Use
   `--input question.wav --save-audio reply.wav` or `--text`.
6. **Feedback/echo?** Wear headphones. The terminal client uses raw PCM without
   acoustic echo cancellation, so speakers can make Dr. Dawa interrupt itself.

`--audio-check` is a diagnostics command; it does not record, play, contact the
server, or need a token.

### 7.5 Run the automated test suite

```bash
npm run agent:test           # live agent / DB / protocol: 89 checks
npm run agent:test:browser   # browser pairing + ticket flow: 16 checks
```

`agent:test` starts the mock Gemini Live server plus the real Dr. Dawa server,
exercises the whole stack (including ticket authentication and scheduled
rotation), writes `tools/live-agent-test-report.json`, and exits non-zero on any
failure. `agent:test:browser` starts two isolated servers and checks pairing,
HttpOnly cookies, ticket gating, same-origin trust and Referer fallback. Both need
**no API key and no internet**. Each test server gets its own token/code so real
secrets are never involved.

### 7.6 Use the tablet voice app

1. Set `GEMINI_API_KEY`, `LIVE_ACCESS_TOKEN`, and either
   `LIVE_BROWSER_PAIRING_CODE` (recommended) or
   `LIVE_BROWSER_TRUST_SAME_ORIGIN=true` (local kiosk) in `.env`.
2. Start the server: `npm run dev`.
3. On the Android tablet, open the app in Chrome. Use an HTTPS URL or
   `adb reverse tcp:3000 tcp:3000` + `http://localhost:3000/`; a plain
   `http://<lan-ip>:3000/` loads the page but Chrome blocks the microphone
   (secure-context requirement). `/classic` still opens the old dashboard.
4. If pairing is on, enter the code once. The tablet keeps an HttpOnly device
   cookie for `LIVE_BROWSER_SESSION_TTL_MS` (30 days by default).
5. Allow the microphone when Chrome asks, then tap **ابدأ المحادثة**. Use
   headphones on a tablet to avoid echo; Chrome's echo cancellation usually
   handles it, but raw PCM has no WebRTC AEC.

Full product/setup notes: [`VOICE_APP.md`](./VOICE_APP.md).

---

## 8. Test results (latest run)

Commands: `npx tsx tools/test-live-agent.ts` and `npx tsx tools/test-browser-auth.ts`

**Results: 89/89 live-agent checks passed, 16/16 browser-auth checks passed, 0 failed.**

| Area | Checks |
|---|---|
| Server status / configuration (incl. auth policy, no secrets) | 8 |
| `/live` authentication: ticket issuance, wrong/missing token, forged/replayed/expired ticket, cross-origin rejection | 7 |
| WebSocket + Gemini Live handshake (native audio, system instruction, 6 tools, BLOCKING, voice, transcription, VAD, resumption) | 10 |
| Automatic greeting + 24 kHz audio downlink | 3 |
| Microphone 16 kHz PCM uplink | 2 |
| Pharmaceutical tools against the real 27,617-record DB (search, details, interaction) | 9 |
| Medical safety gates (incomplete assessment, OTC filtering, dosage policy, emergency hard-stop, transcript emergency screen) | 8 |
| Medical report generation + retrieval + disclaimer | 4 |
| Barge-in interruption + continued listening | 3 |
| Tool-call cancellation | 2 |
| Session resumption / automatic reconnection / no duplicate greeting | 6 |
| API-key **and access-token** protection (client, logs, server-to-server only, report hygiene) | 6 |
| Terminal client (text/tool display, WAV saving, recorded-WAV streaming) | 5 |
| Missing API key failure handling | 2 |
| Unreachable Gemini endpoint failure handling | 3 |
| Ticket expiry + fail-closed / no-auth configuration | 4 |
| Explicit local-only no-auth mode | 3 |
| Scheduled session rotation + resumed context, no duplicate greeting | 3 |
| Brute-force rate limiting (spoofed `X-Forwarded-For` cannot bypass) | 1 |

Browser/tablet suite (`tools/test-browser-auth.ts`):

| Area | Checks |
|---|---|
| Unpaired session, wrong pair code, correct pair + HttpOnly/SameSite cookie, secret-free response, Secure flag behind HTTPS, tampered cookie | 7 |
| No cookie → no ticket; paired cookie → ticket; ticket does not expose the server token | 3 |
| Ticket accepted by the real `/live` upgrade gate | 1 |
| Trusted same-origin kiosk, browser GET without Origin, foreign Referer | 3 |
| Cross-origin ticket rejection + same-origin ticket issuance | 2 |

UI verification: the standalone app was rendered in headless Chromium 158 at
1024×768 and 800×1280 (landscape/portrait tablet), with fake media devices. The
landing, session, pairing and missing-key error states were screenshotted; the
mock Gemini greeting produced a live transcript and a listening state. The
**قاطعني** control appeared during mock playback, sent one `interrupt` frame and
returned to listening. Pairing through the UI set an HttpOnly device cookie.

| Screenshot | State |
|---|---|
| ![Landing](docs/screenshots/voice-landing-tablet.jpg) | Tablet landing / CTA |
| ![Pairing](docs/screenshots/voice-pairing.jpg) | One-time device pairing |
| ![Landscape session](docs/screenshots/voice-session-landscape.jpg) | Mock Live listening + transcript (landscape) |
| ![Portrait session](docs/screenshots/voice-session-portrait.jpg) | Mock Live session (portrait) |
| ![Missing key](docs/screenshots/voice-missing-key.jpg) | Honest missing-key error state |

These are development screenshots from the mock/fake-media run, not evidence of
real Gemini audio quality.

Representative verified facts:

- `search_medicines("panadol")` returned real records, e.g.
  `panadol extra optizorb 48 f.c. tabs — 116 ج.م (EGP)`.
- `get_drug_details("concor 5mg")` returned `concor 5 mg 30 f.c. tabs — 72 ج.م`
  and correctly flagged it as **prescription-only**.
- `check_drug_interactions(["cataflam","aspirin"])` returned
  `known_interaction_found` with a **major** severity interaction.
- OTC recommendation with a missing allergy status was refused with
  `needs_more_info` and Arabic follow-up questions.
- A completed assessment returned only verified OTC records with prices.
- Chest pain hard-blocked OTC recommendations (`emergency`).
- The greeting nudge was sent exactly once, including across a reconnect and a
  scheduled rotation.
- Session resumption sent the stored handle to Gemini (`resume-away-2-1` after
  `goAway`; `resume-initial-6` after scheduled rotation).
- The test API key never appeared in any client payload, `/api/status`, server
  log or test report; the same is true for `LIVE_ACCESS_TOKEN` and ticket URLs.
- Unauthenticated, forged, expired and already-used tickets were all rejected at
  the HTTP upgrade (401); a cross-origin browser upgrade got 403; missing server
  configuration returned 503; repeated failures returned 429.

The machine-readable report is in `tools/live-agent-test-report.json`.

### What was **not** verified (honest limitations)

This sandbox has **no `GEMINI_API_KEY`** and outbound network access is restricted
to package registries, so a real Google Gemini connection could not be made. The
sandbox also has **no `/dev/snd`**, `sox`, `arecord`, `aplay` or `ffplay`, so
physical microphone capture and speaker playback could not be exercised.

Therefore:

- Gemini connection **mechanics** (SDK handshake, config, function calls,
  tool responses, audio framing, goAway, resumption) are verified against a
  protocol-accurate mock, not against Google servers.
- **Actual Egyptian-Arabic speech recognition, native-voice quality, latency,
  real barge-in timing, and the model's own decision to call tools** require a real
  API key and microphone. They have not been claimed as tested.
- The terminal client's microphone/playback code paths are implemented against
  standard `sox`/`arecord`/`aplay`/`play`/`ffplay` CLI contracts but were not run
  here; its WAV streaming and WAV saving paths **were** tested.
- The tablet UI's microphone capture and speaker playback were exercised only in
  headless Chromium with **fake media devices**, not on a physical Android
  tablet. Real acoustic echo, speaker/mic gain, Android Chrome permission UI and
  tactile barge-in timing still need a device pass.
- The UI screenshots with a live transcript use the **protocol mock**, not Google
  Gemini. No screenshot claims real model audio quality.
- `npm run agent:voice -- --audio-check` **was** run in this sandbox and correctly
  reported every capture/playback tool as missing, proving the diagnostics path.
  Its install/test instructions are in [§7.4](#74-start-a-live-voice-conversation-terminal),
  but the physical recording and playback steps still need a real audio device.

To close these gaps:

```bash
export GEMINI_API_KEY="..."
export LIVE_ACCESS_TOKEN="$(openssl rand -hex 32)"
npm run dev
npm run agent:voice -- --audio-check       # confirm mic/speaker tooling
npm run agent:voice -- --token "$LIVE_ACCESS_TOKEN"   # real mic + real Gemini
npm run agent:voice -- --text              # real Gemini, typed input, real audio back
```

---

## 9. Operational limitations

- `/live` is protected by a **shared access token → one-time ticket** scheme, not
  per-user accounts. Anyone with `LIVE_ACCESS_TOKEN` can open a voice session, so
  distribute it only to trusted kiosks/clients and serve the API over TLS.
- Tickets, failure buckets and reconnect state are per server process; there is
  no Redis/session store. Multiple instances need the same `LIVE_TICKET_SECRET`,
  sticky routing for tickets, and cannot resume a Gemini session across nodes.
- The standalone browser app and `/classic` must call the browser ticket route
  before opening `/live`; neither can connect directly anymore.
- Browser session cookies are stateless HMACs; logout clears the browser cookie
  but cannot revoke an already-issued cookie server-side before its TTL. Rotate
  `LIVE_BROWSER_COOKIE_SECRET` to invalidate all devices.
- `LIVE_BROWSER_TRUST_SAME_ORIGIN=true` is for a kiosk served from the same origin.
  It is not a per-user login; turn it off and use pairing for public deployments.
- Medical reports are stored in a bounded in-memory map (last 200), not a database.
- The Egyptian database contains company/price/package strings exactly as provided;
  missing values are surfaced as `Not available in database`, never guessed.
- Live model IDs change over time. The model-chain + `GEMINI_LIVE_MODEL` /
  `GEMINI_LIVE_MODELS` overrides are the supported way to adapt without code
  changes.
- Audio is raw PCM over WebSocket; there is no WebRTC path or echo cancellation in
  the terminal client. Headphones are recommended to avoid feedback.
- The assistant is educational and never replaces a physician or pharmacist.

---

## Appendix A — Environment variables

All are read from the server process environment (`.env` in development).
`required` means the feature refuses to run without it.

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | — (required for real voice) | Server-side Gemini key; never sent to clients |
| `GEMINI_LIVE_MODEL` | unset | First Live model to try |
| `GEMINI_LIVE_MODELS` | unset | Extra comma-separated fallback models, tried before built-ins |
| `GEMINI_LIVE_VOICE` | `Zephyr` | Prebuilt native-audio voice |
| `GEMINI_LIVE_LANGUAGE` | `ar` | Speech/transcription language hint |
| `GEMINI_LIVE_BASE_URL` | unset | Server-to-server proxy/test endpoint |
| `LIVE_ALLOW_BASE_URL_OVERRIDE` | `false` (non-production allows it) | Permit `GEMINI_LIVE_BASE_URL` in production |
| `LIVE_REQUIRE_AUTH` | `true` | Authenticate `/live`; `false` is local-only |
| `LIVE_ACCESS_TOKEN` | — (required when auth on, ≥16 chars) | Shared secret exchanged for tickets |
| `LIVE_TICKET_SECRET` | derived from access token | Separate HMAC key for multi-instance tickets |
| `LIVE_TICKET_TTL_MS` | `60000` | Ticket lifetime (clamped 500–300000 ms) |
| `LIVE_BIND_TICKET_TO_IP` | `false` | Bind ticket to requesting IP |
| `LIVE_TRUST_PROXY` | `false` | Honour `X-Forwarded-For` (trusted proxy only) |
| `LIVE_ALLOWED_ORIGINS` | unset → same host only | Comma-separated browser origin allowlist |
| `LIVE_ALLOW_QUERY_TOKEN` | `false` | Legacy `?access_token=` support (discouraged) |
| `LIVE_AUTH_MAX_FAILURES` | `12` | Failed auth attempts per IP per 60 s |
| `LIVE_BROWSER_PAIRING_CODE` | unset | One-time device pairing code; at least 6 chars. Recommended for tablets |
| `LIVE_BROWSER_TRUST_SAME_ORIGIN` | `false` | Trust same-origin browser requests without a cookie (local kiosk only) |
| `LIVE_BROWSER_SESSION_TTL_MS` | `2592000000` (30 d) | Device cookie lifetime, capped at 365 d |
| `LIVE_BROWSER_COOKIE_SECRET` | derived from ticket token | Separate HMAC key for device cookies; rotate to revoke all devices |
| `LIVE_AUTO_GREETING` | `true` | Send the approved greeting once per session |
| `LIVE_VAD_SILENCE_MS` | `500` | End-of-speech silence threshold |
| `LIVE_VAD_PREFIX_MS` | `20` | VAD prefix padding |
| `LIVE_MAX_RECONNECT_ATTEMPTS` | `4` | Reconnect attempts after a failure |
| `LIVE_CONNECT_TIMEOUT_MS` | `20000` | Initial Gemini Live connect timeout |
| `LIVE_SESSION_ROTATE_MS` | `480000` (8 min; `0` disables) | Proactive session rotation |
| `LIVE_TOOL_BLOCKING` | `true` | Use `BLOCKING` function calls on supported models |
| `LIVE_EMERGENCY_NUDGE` | `true` | Transcript red-flag screening/nudge |
| `PORT` | `3000` | HTTP + WebSocket port |
| `APP_URL` | — | Existing app/self-referential URL |
| `DR_DAWA_ACCESS_TOKEN` | unset | **Client only**: token used to fetch a ticket |
| `DR_DAWA_WS_URL` | `ws://127.0.0.1:3000/live` | **Client only**: alternate WebSocket URL |
| `VERBOSE_TESTS` | unset | Test harness: stream child-process output |
