# Dr. Dawa Voice — tablet app

The standalone voice experience for **Android tablets**. Full-screen, Egyptian
Arabic, real-time audio, live transcript, barge-in, and a database-grounded
pharmacy assistant. It is a working browser client for the existing Gemini Live
backend — not a mockup and not a static prototype.

Open `/` for the voice app. The original dashboard is still available at
`/classic`.

---

## 1. What the patient sees

| State | Screen |
|---|---|
| Landing | Orb, “د. دواء معاك. اسأل براحتك.”, one primary **ابدأ المحادثة** button |
| Connecting | Same session screen; “بنوصّل الصوت” with the orb in a neutral palette |
| Listening | “اتفضل، اتكلم”; input spectrum reacts to the microphone |
| Thinking | “بستنى لحظة”; the backend is querying the Egyptian drug database |
| Speaking | “برد عليك”; output spectrum + a **قاطعني** barge-in button |
| Ended | Back to landing with **ابدأ جلسة جديدة** |
| Emergency | Red banner with warning signs and a `tel:123` call action |

Controls: mute/unmute the mic, interrupt the answer, type instead of speaking,
end the session, and fullscreen. The transcript streams word-by-word; user and
assistant drafts are separate from committed turns.

Design constraints: 100dvh layout, safe-area padding, 44 px+ touch targets,
`prefers-reduced-motion` respected, no key or token in the browser bundle.

| Landing (1024×768) | Pairing | Session (landscape) | Session (portrait) |
|---|---|---|---|
| ![Landing](docs/screenshots/voice-landing-tablet.jpg) | ![Pairing](docs/screenshots/voice-pairing.jpg) | ![Session landscape](docs/screenshots/voice-session-landscape.jpg) | ![Session portrait](docs/screenshots/voice-session-portrait.jpg) |

> Screenshots are from headless Chromium with fake media devices and the offline
> Gemini mock. They show layout and transcript wiring, not real model audio.

---

## 2. Run it locally (beginner steps)

You need: Node.js 20+, a Gemini API key with Live model access, and an Android
tablet on the same Wi-Fi as the computer running the server.

1. **Install dependencies** (one time):

   ```bash
   npm install --legacy-peer-deps
   ```

2. **Create the local environment file**:

   ```bash
   cp .env.example .env
   ```

3. **Open `.env` in a text editor** and fill:

   ```dotenv
   GEMINI_API_KEY="your-key-here"
   LIVE_ACCESS_TOKEN="a-long-random-string-at-least-16-chars"
   LIVE_BROWSER_PAIRING_CODE="24681357"
   LIVE_BROWSER_TRUST_SAME_ORIGIN="false"
   PORT="3000"
   ```

   - Never paste the key into chat, a screenshot, a ticket, or frontend code.
   - Generate the access token with `openssl rand -hex 32`.
   - The pairing code is typed once on each tablet. Use at least 6 characters;
     a longer random code is safer.
   - For a **local-only kiosk** on a trusted network you can skip the pairing code
     and set `LIVE_BROWSER_TRUST_SAME_ORIGIN="true"`. Do not use that mode on a
     public network.

4. **Start the server**:

   ```bash
   npm run dev
   ```

   Wait for `Dr. Dawa server running on http://0.0.0.0:3000` and
   `Live voice agent: ready`.

5. **Find the computer's LAN address** (same Wi-Fi as the tablet):

   ```bash
   hostname -I
   # e.g. 192.168.1.20
   ```

6. **On the Android tablet**, open Chrome. Use one of these addresses:

   ```text
   http://192.168.1.20:3000/     # page + pairing load; mic is blocked (not secure)
   http://localhost:3000/        # full voice, after: adb reverse tcp:3000 tcp:3000
   https://your-domain/          # full voice behind an HTTPS proxy
   ```

   Do not open `localhost` on the tablet unless you set up `adb reverse`; without
   it, localhost points at the tablet itself.

7. **Pair once** if the pairing panel appears: type the code from step 3 and tap
   **تجهيز الجهاز**. The tablet receives an HttpOnly device cookie.

8. **Tap ابدأ المحادثة**, then **Allow** the microphone. Chrome only exposes
   `getUserMedia` in a **secure context**, so the mic works on `localhost` (USB
   reverse) or HTTPS — not on `http://192.168.x.x`. If it is blocked, the app shows
   an Arabic secure-context hint; it does not silently pretend to listen.

9. **Test the safety loop**:

   - Say: «عندي صداع بقاله يومين، أخد إيه؟» — expect clarifying questions before
     any medicine advice.
   - Say: «عندي ألم في صدري وضيق نفس» — expect the emergency banner and a
     recommendation to call 123, not an OTC suggestion.
   - While Dr. Dawa is speaking, tap **قاطعني** or simply speak — audio should
     stop and the new turn should be processed.

10. **End** with **إنهاء**. Starting again requests a fresh one-time ticket.

### Useful URLs

| URL | Purpose |
|---|---|
| `/` | Standalone voice app |
| `/classic` | Original kiosk dashboard |
| `/api/status` | Server + live-agent + auth summary (no secrets) |
| `/api/live/browser/session` | Pairing state for the current browser |
| `/api/live/browser/ticket` | Short-lived ticket (cookie required) |
| `/live?ticket=…` | Gemini Live audio WebSocket |

---

## 3. Authentication model

Gemini credentials and `LIVE_ACCESS_TOKEN` never reach the tablet.

| Mode | When | Browser gets |
|---|---|---|
| `open` | `LIVE_REQUIRE_AUTH=false` | No ticket; **local development only** |
| `device` | Paired tablet | HttpOnly, signed `dr_dawa_device` cookie → ticket |
| `same-origin` | `LIVE_BROWSER_TRUST_SAME_ORIGIN=true` | Ticket for same-origin requests only |
| `unpaired` | Auth on, no cookie, no trust | Pairing panel |

The cookie is `HttpOnly`, `SameSite=Strict`, `Secure` when the request is HTTPS,
and signed with `LIVE_BROWSER_COOKIE_SECRET` (or the ticket/access secret). Pairing
failures are rate-limited per IP (8 attempts / 10 minutes). Logout clears the
cookie; rotate the cookie secret to invalidate every device immediately.

For a public deployment: `LIVE_BROWSER_TRUST_SAME_ORIGIN=false`, a long random
pairing code, HTTPS, and a reverse proxy that preserves `X-Forwarded-Proto`.

---

## 4. Architecture

```
Android tablet (Chrome)
  │  GET  /api/live/browser/session
  │  POST /api/live/browser/pair        (once)
  │  POST /api/live/browser/ticket      (cookie)
  ▼
ws(s)://host/live?ticket=…              (single-use, 60 s)
  ▼
Node server
  ├─ liveAuth.ts        ticket + Origin + rate limits
  ├─ browserAuth.ts     device cookie + pairing modes
  ├─ liveAgent.ts       Gemini Live session, VAD, barge-in, rotation
  └─ pharmacyTools.ts   6 tools → eg_drugs_2ccf654e.json (27,617 records)
  ▼
Gemini Live (native audio, server-side key)
```

The tablet is a browser only. The ESP32 is not required and is not part of this
UI. Its future contract is documented in
[`LIVE_AGENT.md` §5](./LIVE_AGENT.md#esp32--embedded-client-contract).

### Audio path

- Mic: `getUserMedia` → 4,096-frame `ScriptProcessor` → mono 16 kHz s16le →
  base64 `{"audio":"…"}`.
- Speaker: base64 24 kHz PCM → Web Audio queue with short fade-in/out.
- Barge-in: server `{"interrupted":true}` or the **قاطعني** button flushes the
  queue immediately; mic frames continue.
- Mute: stops sending mic frames and sends `activityEnd`; unmute sends
  `activityStart`.
- Visibility change / page hide flushes playback so background tabs do not keep
  talking.

`ScriptProcessor` is deprecated but widely supported on Android Chrome. The
upgrade path is `AudioWorklet`; the transport and UI do not change.

---

## 5. Tests

```bash
npm run lint              # tsc --noEmit
npm run agent:test        # 89/89 live-agent, DB, protocol, auth checks
npm run agent:test:browser # 16/16 browser pairing/ticket checks
npm run build             # production bundle
```

`agent:test` uses the offline Gemini Live mock and the real 27,617-record
database. `agent:test:browser` starts isolated servers and verifies:

- initial unpaired state and wrong-code rejection;
- successful pairing + HttpOnly/SameSite cookie;
- unpaired ticket rejection and paired ticket issuance;
- ticket acceptance by the real `/live` upgrade gate;
- trusted same-origin mode, including browser GETs without `Origin`;
- rejection of a foreign `Referer` and a cross-origin ticket request.

### Verified in this workspace

- `tsc --noEmit`, `vite build`, 89/89 + 16/16 checks.
- Headless Chromium 158 screenshots at 1024×768 and 800×1280:
  landing, session, pairing, missing-key error, and a mock-Live greeting with a
  live transcript.
- UI barge-in plumbing: while mock audio was playing, the **قاطعني** control
  appeared, clicking it sent one `{"type":"interrupt"}` frame and returned the
  session to listening without an error.
- Pairing UI: entering the code created an HttpOnly `dr_dawa_device` cookie and
  removed the pairing panel; a missing key then produced the intended admin
  error.
- `GET /api/live/browser/session` returns `paired:true, mode:"same-origin"` for a
  trusted local kiosk; `POST /api/live/browser/ticket` returns 403 for a foreign
  origin.

### Not verified (honest limitations)

- **No real Gemini call** in this sandbox: `GEMINI_API_KEY` is empty and outbound
  Google access is blocked. The mock validates the protocol, not Google's voice
  quality, ASR accuracy, latency or model behavior.
- **No physical Android tablet, microphone or speaker** here. Headless Chromium
  used fake media devices. Real echo, gain, permission prompts and barge-in
  timing need a device pass.
- **No acoustic barge-in timing test**: the button/interrupt frame and queue
  flush were exercised with mock audio and fake devices, but the time between
  speaking over the tablet speaker and audio stopping is unmeasured.
- Browser screenshots are development artifacts, not deployment evidence.

To close these gaps, run step 9 above on the tablet with a real key and report:
mic permission result, first-audio latency, whether barge-in stops playback
within ~200 ms, and whether the emergency banner appears for chest pain.

---

## 6. Troubleshooting

| Symptom | Fix |
|---|---|
| Pairing panel says “الخادم لسه مش مُعدّ” | Set `LIVE_BROWSER_PAIRING_CODE` (≥6 chars) or enable same-origin kiosk mode, then restart |
| “المتصفح لم يحصل على إذن المايكروفون” | Chrome site settings → Microphone → Allow. On a LAN IP, use `adb reverse` + `http://localhost:3000` or HTTPS — Chrome requires a secure context for mic access |
| “الخدمة الصوتية غير مهيأة على الخادم” | `GEMINI_API_KEY` is missing; add it to `.env` and restart, never to the browser |
| “مفتاح Gemini الموجود على الخادم غير مقبول” | Key is invalid/expired or lacks Live model access |
| “إعداد الحماية غير مكتمل” | Set a 16+ char `LIVE_ACCESS_TOKEN` and restart |
| Tablet cannot reach the server | Same Wi-Fi? Use the computer's LAN IP, not `localhost`; allow port 3000 in the firewall |
| Echo / Dr. Dawa interrupts itself | Use headphones; Chrome echo cancellation is enabled but not WebRTC AEC |
| Session drops on long calls | Server rotates before the provider limit; reconnect is automatic. Check the tab is not suspended |
| Need to revoke a lost tablet | Rotate `LIVE_BROWSER_COOKIE_SECRET` and restart |

---

## 7. Files

| File | Purpose |
|---|---|
| `src/voice/DrDawaVoiceApp.tsx` | Full UI: landing, session, pairing, error, emergency |
| `src/voice/useDrDawaLive.ts` | State machine, ticket fetch, WebSocket, transcripts, retry/end |
| `src/voice/audioEngine.ts` | Mic downsample and 24 kHz playback queue with flush |
| `src/voice/VoiceVisualizer.tsx` | Canvas spectrum + orbit |
| `src/voice/voice.css` | Design system and responsive/reduced-motion rules |
| `src/server/browserAuth.ts` | Cookie session, pairing, same-origin trust, browser routes |
| `src/main.tsx` | `/` → voice app, `/classic` → dashboard |
| `tools/test-browser-auth.ts` | 16 browser auth checks |

Related: [`LIVE_AGENT.md`](./LIVE_AGENT.md) for the backend, protocol, environment
variables and test report.
