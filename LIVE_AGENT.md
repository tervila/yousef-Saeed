# Dr. Dawa — Real-Time Live Voice AI Agent

Dr. Dawa is now a **server-side, real-time, bidirectional voice agent** built on the
**Gemini Live API** (native audio in → native audio out), wired to the real
**Egyptian drug database (27,617 records)** through backend function calling.

No website, dashboard, React screen or static prototype was added. The only client
is a **terminal voice harness** (`tools/live-voice-client.ts`) used to test and use
the live conversation. The existing kiosk UI is untouched and can keep using the
same `/live` WebSocket protocol.

---

## 1. Implemented architecture

```
Patient microphone / WAV file
        │  16 kHz 16-bit PCM, ~100 ms chunks
        ▼
┌───────────────────────────────┐        ws(s)://<host>/live        ┌────────────────────────────┐
│ Terminal client               │ ◀────────────────────────────────▶ │ Dr. Dawa server (Node)      │
│ tools/live-voice-client.ts    │   JSON audio in / audio + events out│ src/server/liveAgent.ts     │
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

Flow: **patient voice → Gemini Live → function call → backend execution →
function response → Gemini → spoken answer → automatic listening again**.

---

## 2. Gemini Live engine

| Item | Value |
|---|---|
| SDK | `@google/genai` (server-side only) |
| API version | `v1beta` |
| Transport | Gemini Live WebSocket via `ai.live.connect()` |
| Model candidates (tried in order) | `GEMINI_LIVE_MODEL` env override → `gemini-4-live` (model already configured in the project) → `gemini-3.8-live` (documented GA low-latency Live model) → `gemini-3.1-flash-live-preview` → `gemini-2.5-flash-native-audio-preview-12-2025` |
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
| Reconnection | `goAway` and socket closes trigger automatic reconnect with the session-resumption handle and exponential backoff |

If a model candidate is unavailable, the agent moves to the next candidate; an
invalid/permission-denied API key stops the loop with a clear `auth_failed` error
instead of retrying forever.

### Session lifecycle

1. Client connects to `/live`; the server opens one Gemini Live session.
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

The existing kiosk UI reads `audio`, `interrupted`, `inputTranscript`,
`outputTranscript` and `status: connected`, so it remains wire-compatible.

---

## 6. Files

### Created

| File | Purpose |
|---|---|
| `src/server/liveAgent.ts` | Gemini Live session manager: setup, greeting, audio bridge, VAD/interruption, function calling, reconnect/resumption, emergency screen, `/live` WebSocket attachment |
| `src/server/pharmacyTools.ts` | Function declarations + verified backend execution + hard safety gates + in-memory medical reports |
| `tools/live-voice-client.ts` | Terminal live voice client (mic → WS, 24 kHz playback, WAV input/output, text mode, transcripts, tool/emergency display) |
| `tools/mock-gemini-live.ts` | Protocol-level Gemini Live mock used only by tests |
| `tools/test-live-agent.ts` | Offline end-to-end test suite (66 checks) |
| `tools/live-agent-test-report.json` | Generated machine-readable test report (latest run) |
| `LIVE_AGENT.md` | This document |

### Modified

| File | Change |
|---|---|
| `server.ts` | Replaced the old non-functional inline `/live` handler with `attachLiveVoiceServer`; removed the fake Live client; added `PORT`; extended `/api/status` with live-agent info/metrics; added `/api/medical-reports/:id`; fixed `InteractionAuditResult` misuse in `/api/check-interactions`, `/api/chat` and demo responses |
| `package.json` | Added `agent:voice`, `agent:status`, `agent:test` scripts |
| `.env.example` | Documented Live model/voice/VAD/reconnect/tool env variables |
| `.gitignore` | Ignore terminal recordings and test temp files |

No frontend component was added or redesigned.

---

## 7. Running Dr. Dawa

### 7.1 Prerequisites

- Node.js 20+ (tested on 22.22)
- `GEMINI_API_KEY` with access to a Gemini Live native-audio model
- Optional microphone tool: `sox`, `rec` or `arecord`
- Optional playback tool: `aplay`, `play` (sox) or `ffplay`

### 7.2 Configure

```bash
cp .env.example .env
# edit .env:
# GEMINI_API_KEY="..."                 (required)
# GEMINI_LIVE_MODEL="gemini-3.8-live"  (optional override; default tries gemini-4-live then 3.8)
```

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

```bash
npm run agent:voice
```

Speak naturally in Egyptian Arabic. Press **Ctrl+C** to end. `/interrupt` flushes
the current answer. `/report REP-xxxxxxxx` fetches a generated medical report.

Other modes:

```bash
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

### 7.5 Run the automated test suite

```bash
npm run agent:test
```

It starts the mock Gemini Live server plus the real Dr. Dawa server, exercises the
whole stack, writes `tools/live-agent-test-report.json`, and exits non-zero on any
failure. It needs **no API key and no internet**.

---

## 8. Test results (latest run)

Command: `npx tsx tools/test-live-agent.ts`

**Result: 66/66 checks passed, 0 failed.**

| Area | Checks |
|---|---|
| Server status / configuration | 6 |
| WebSocket + Gemini Live handshake (native audio, system instruction, 6 tools, BLOCKING, voice, transcription, VAD, resumption) | 10 |
| Automatic greeting + 24 kHz audio downlink | 3 |
| Microphone 16 kHz PCM uplink | 2 |
| Pharmaceutical tools against the real 27,617-record DB (search, details, interaction) | 9 |
| Medical safety gates (incomplete assessment, OTC filtering, dosage policy, emergency hard-stop, transcript emergency screen) | 8 |
| Medical report generation + retrieval + disclaimer | 4 |
| Barge-in interruption + continued listening | 3 |
| Tool-call cancellation | 2 |
| Session resumption / automatic reconnection / no duplicate greeting | 6 |
| API-key protection (client, logs, server-to-server only) | 3 |
| Terminal client (text/tool display, WAV saving, recorded-WAV streaming) | 5 |
| Missing API key failure handling | 2 |
| Unreachable Gemini endpoint failure handling | 3 |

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
- The greeting nudge was sent exactly once, including across a reconnect.
- Session resumption sent `{"handle":"resume-handle-1"}` to Gemini.
- The test API key never appeared in any client payload or server log.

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

To close these gaps:

```bash
GEMINI_API_KEY=... npm run dev
npm run agent:voice            # real mic + real Gemini
npm run agent:voice -- --text  # real Gemini, typed input, real audio back
```

---

## 9. Operational limitations

- `/live` has no authentication. Suitable for a local kiosk/LAN; put it behind
  authentication/TLS before exposing it publicly.
- Reconnect state is per server process; there is no Redis/session store, so
  reconnect across server instances is not supported.
- Medical reports are stored in a bounded in-memory map (last 200), not a database.
- The Egyptian database contains company/price/package strings exactly as provided;
  missing values are surfaced as `Not available in database`, never guessed.
- Live model IDs change over time. The model-chain + `GEMINI_LIVE_MODEL` override
  is the supported way to adapt without code changes.
- Audio is raw PCM over WebSocket; there is no WebRTC path or echo cancellation in
  the terminal client. Headphones are recommended to avoid feedback.
- The assistant is educational and never replaces a physician or pharmacist.
