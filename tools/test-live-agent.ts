#!/usr/bin/env node
/**
 * Offline end-to-end tests for the Dr. Dawa real-time voice agent.
 *
 * The tests start a protocol-level mock of the Gemini Live WebSocket, then
 * start the REAL Dr. Dawa server (server.ts) pointed at that mock, then talk to
 * it over the real /live WebSocket exactly like a browser or the terminal
 * client would. The real @google/genai SDK, the real pharmacy tools and the
 * real 27,617-record Egyptian database are exercised.
 *
 * What this proves: connection setup, greeting, audio uplink/downlink framing,
 * VAD barge-in signalling, function calling, backend execution, tool-response
 * plumbing, safety gates, session resumption/reconnection, missing-key and
 * unreachable-provider handling, and that the API key never reaches the client.
 *
 * What it cannot prove: real Gemini audio quality, real Egyptian-Arabic speech
 * understanding and model-driven tool decisions. Those require a real
 * GEMINI_API_KEY and a microphone (see LIVE_AGENT.md).
 *
 * Run: npm run agent:test
 */

import { spawn, spawnSync, type ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket } from 'ws';
import { startMockGeminiLive, type MockGeminiServer } from './mock-gemini-live.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TSX = path.join(ROOT, 'node_modules', '.bin', 'tsx');
const TEST_API_KEY = 'test-key-must-never-reach-the-client-9f3c';
const MOCK_PORT = 3100;
const APP_PORT = 3101;
const NO_KEY_PORT = 3102;
const DEAD_GEMINI_PORT = 3103;
const ARTIFACT_PATH = path.join(ROOT, 'tools', 'live-agent-test-report.json');

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

interface CheckResult {
  id: string;
  name: string;
  ok: boolean;
  detail: string;
}

const checks: CheckResult[] = [];
let checkCounter = 0;

function check(name: string, condition: boolean, detail = ''): boolean {
  checkCounter += 1;
  const id = String(checkCounter).padStart(2, '0');
  checks.push({ id, name, ok: Boolean(condition), detail: String(detail).slice(0, 600) });
  const icon = condition ? '✅' : '❌';
  console.log(`${icon} ${id}. ${name}${detail ? ` — ${String(detail).slice(0, 240)}` : ''}`);
  return Boolean(condition);
}

function section(name: string): void {
  console.log(`\n──────── ${name} ────────`);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(
  predicate: () => boolean | Promise<boolean>,
  options: { timeoutMs?: number; intervalMs?: number; label?: string } = {}
): Promise<void> {
  const timeoutMs = options.timeoutMs ?? 12000;
  const intervalMs = options.intervalMs ?? 25;
  const start = Date.now();
  for (;;) {
    let matched = false;
    try {
      matched = await predicate();
    } catch {
      matched = false;
    }
    if (matched) return;
    if (Date.now() - start > timeoutMs) {
      throw new Error(`Timeout waiting for ${options.label || 'condition'}`);
    }
    await sleep(intervalMs);
  }
}

function pcm16k(ms = 100, frequency = 440): Buffer {
  const sampleCount = Math.round((16000 * ms) / 1000);
  const buffer = Buffer.alloc(sampleCount * 2);
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = Math.round(9000 * Math.sin((2 * Math.PI * frequency * i) / 16000));
    buffer.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), i * 2);
  }
  return buffer;
}

// ---------------------------------------------------------------------------
// WebSocket test client
// ---------------------------------------------------------------------------

class TestClient {
  readonly messages: any[] = [];
  private readonly ws: WebSocket;
  private closed = false;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (raw) => {
      try {
        this.messages.push(JSON.parse(raw.toString()));
      } catch {
        /* ignore */
      }
    });
    ws.on('close', () => {
      this.closed = true;
    });
  }

  static async connect(url: string, timeoutMs = 8000): Promise<TestClient> {
    const ws = new WebSocket(url);
    const client = new TestClient(ws);
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`WS connect timeout: ${url}`)), timeoutMs);
      ws.once('open', () => {
        clearTimeout(timer);
        resolve();
      });
      ws.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
    });
    return client;
  }

  send(payload: unknown): void {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(payload));
  }

  async waitFor(
    predicate: (message: any) => boolean,
    options: { timeoutMs?: number; label?: string; fromIndex?: number } = {}
  ): Promise<any> {
    const fromIndex = options.fromIndex ?? 0;
    let found: any = null;
    await waitFor(
      () => {
        for (let i = fromIndex; i < this.messages.length; i += 1) {
          if (predicate(this.messages[i])) {
            found = this.messages[i];
            return true;
          }
        }
        return false;
      },
      { timeoutMs: options.timeoutMs ?? 12000, label: options.label || 'client message' }
    );
    return found;
  }

  close(): void {
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
  }

  get isClosed(): boolean {
    return this.closed;
  }
}

// ---------------------------------------------------------------------------
// App server process
// ---------------------------------------------------------------------------

interface AppServer {
  port: number;
  child: ChildProcess;
  logs: string[];
  start: () => Promise<void>;
  stop: () => void;
  http: (pathname: string) => Promise<{ status: number; json: any; text: string }>;
}

function makeAppServer(port: number, env: Record<string, string>): AppServer {
  const logs: string[] = [];
  const child = spawn(TSX, ['server.ts'], {
    cwd: ROOT,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      ...env
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  child.stdout?.on('data', (data: Buffer) => {
    const text = data.toString();
    logs.push(text);
    if (process.env.VERBOSE_TESTS) process.stdout.write(`[app:${port}] ${text}`);
  });
  child.stderr?.on('data', (data: Buffer) => {
    const text = data.toString();
    logs.push(text);
    if (process.env.VERBOSE_TESTS) process.stderr.write(`[app:${port}] ${text}`);
  });

  const http = async (pathname: string) => {
    const response = await fetch(`http://127.0.0.1:${port}${pathname}`);
    const text = await response.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* keep text */
    }
    return { status: response.status, json, text };
  };

  return {
    port,
    child,
    logs,
    start: async () => {
      await waitFor(
        async () => {
          try {
            const response = await http('/api/status');
            return response.status === 200;
          } catch {
            return false;
          }
        },
        { timeoutMs: 60000, intervalMs: 250, label: `app server ${port} /api/status` }
      );
    },
    stop: () => {
      try {
        child.kill('SIGTERM');
      } catch {
        /* ignore */
      }
    },
    http
  };
}

// ---------------------------------------------------------------------------
// Tool call helper
// ---------------------------------------------------------------------------

async function invokeToolViaAgent(
  client: TestClient,
  mock: MockGeminiServer,
  name: string,
  args: Record<string, unknown>,
  options: { cancel?: boolean; timeoutMs?: number } = {}
): Promise<{ response: any; clientResult: any }> {
  const mockStart = mock.state.toolResponses.length;
  const clientStart = client.messages.length;
  const command = `${options.cancel ? 'CANCELTOOL' : 'TOOL'} ${JSON.stringify({ name, args })}`;

  client.send({ type: 'clientContent', text: command });

  let response: any = null;
  await waitFor(
    () => {
      response = mock.state.toolResponses
        .slice(mockStart)
        .find((entry) => entry && entry.name === name);
      return Boolean(response);
    },
    { timeoutMs: options.timeoutMs ?? 10000, label: `toolResponse for ${name}` }
  );

  const clientResult = await client.waitFor(
    (message) => message.type === 'toolResult' && message.name === name,
    { fromIndex: clientStart, timeoutMs: 10000, label: `client toolResult for ${name}` }
  );

  return { response, clientResult };
}

// ---------------------------------------------------------------------------
// Main test suite
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  if (!fs.existsSync(TSX)) {
    console.error(`tsx binary not found at ${TSX}. Run: npm install`);
    process.exit(1);
  }

  console.log('\nDr. Dawa – live voice agent test suite\n');

  let mock: MockGeminiServer | null = null;
  const servers: AppServer[] = [];
  let client: TestClient | null = null;

  try {
    mock = await startMockGeminiLive(MOCK_PORT);

    const app = makeAppServer(APP_PORT, {
      GEMINI_API_KEY: TEST_API_KEY,
      GEMINI_LIVE_BASE_URL: `http://127.0.0.1:${MOCK_PORT}`,
      GEMINI_LIVE_MODEL: 'gemini-3.8-live',
      GEMINI_LIVE_VOICE: 'Zephyr',
      GEMINI_LIVE_LANGUAGE: 'ar',
      LIVE_VAD_SILENCE_MS: '500',
      LIVE_MAX_RECONNECT_ATTEMPTS: '3'
    });
    servers.push(app);
    await app.start();

    // ---------------------------------------------------------------------
    section('1. Server status / configuration');
    // ---------------------------------------------------------------------
    const status = await app.http('/api/status');
    check('GET /api/status returns 200', status.status === 200, `HTTP ${status.status}`);
    check('Live agent reports configured', status.json?.liveAiAvailable === true);
    check(
      'Status exposes Gemini Live model candidates',
      Array.isArray(status.json?.liveModelCandidates) && status.json.liveModelCandidates.includes('gemini-3.8-live'),
      JSON.stringify(status.json?.liveModelCandidates)
    );
    check(
      'Status exposes all 6 pharmacy tools',
      Array.isArray(status.json?.liveAgent?.tools) && status.json.liveAgent.tools.length === 6,
      JSON.stringify(status.json?.liveAgent?.tools)
    );
    check(
      'Egyptian database is loaded (27,617 records)',
      status.json?.databaseRecordsCount === 27617,
      String(status.json?.databaseRecordsCount)
    );
    check(
      'Status payload contains no API key',
      !status.text.includes(TEST_API_KEY),
      'scanned /api/status body for the key'
    );

    // ---------------------------------------------------------------------
    section('2. WebSocket session + Gemini Live handshake');
    // ---------------------------------------------------------------------
    client = await TestClient.connect(`ws://127.0.0.1:${APP_PORT}/live`);
    const connected = await client.waitFor((message) => message.status === 'connected', {
      timeoutMs: 25000,
      label: 'agent connected status'
    });
    check('Agent opens a Gemini Live session', connected?.mode === 'gemini-live', JSON.stringify(connected));
    check('Configured model was used', connected?.model === 'gemini-3.8-live', String(connected?.model));

    await waitFor(() => mock!.state.connections.length >= 1 && Boolean(mock!.state.connections[0].setup), {
      label: 'mock received Gemini setup'
    });
    const setup = mock.state.connections[0].setup;

    check(
      'Gemini setup requests native audio output only',
      JSON.stringify(setup?.generationConfig?.responseModalities || []).includes('AUDIO'),
      JSON.stringify(setup?.generationConfig?.responseModalities)
    );
    check(
      'Gemini setup includes the Dr. Dawa system instruction',
      JSON.stringify(setup?.systemInstruction || '').includes('دكتور دواء'),
      'system instruction present'
    );
    check(
      'Gemini setup registers the 6 pharmaceutical function declarations',
      Array.isArray(setup?.tools?.[0]?.functionDeclarations) && setup.tools[0].functionDeclarations.length === 6,
      (setup?.tools?.[0]?.functionDeclarations || []).map((tool: any) => tool.name).join(',')
    );
    check(
      'Function declarations are blocking (grounded answers)',
      (setup?.tools?.[0]?.functionDeclarations || []).every((tool: any) => tool.behavior === 'BLOCKING'),
      'BLOCKING behavior'
    );
    const setupSpeechConfig = setup?.speechConfig || setup?.generationConfig?.speechConfig;
    check(
      'Gemini setup configures the voice',
      setupSpeechConfig?.voiceConfig?.prebuiltVoiceConfig?.voiceName === 'Zephyr' &&
        setupSpeechConfig?.languageCode === 'ar',
      JSON.stringify(setupSpeechConfig)
    );
    check(
      'Gemini setup enables input + output transcription',
      setup?.inputAudioTranscription !== undefined && setup?.outputAudioTranscription !== undefined
    );
    check(
      'Gemini setup configures automatic VAD / barge-in',
      setup?.realtimeInputConfig?.automaticActivityDetection?.silenceDurationMs === 500 &&
        setup?.realtimeInputConfig?.activityHandling === 'START_OF_ACTIVITY_INTERRUPTS',
      JSON.stringify(setup?.realtimeInputConfig || {})
    );
    check(
      'Gemini setup configures session resumption + context compression',
      setup?.sessionResumption !== undefined && setup?.contextWindowCompression !== undefined
    );

    // ---------------------------------------------------------------------
    section('3. Automatic greeting + native audio downlink');
    // ---------------------------------------------------------------------
    const greetingTranscript = await client.waitFor(
      (message) => typeof message.outputTranscript === 'string' && message.outputTranscript.includes('دكتور دواء'),
      { timeoutMs: 10000, label: 'greeting transcript' }
    );
    check('Agent greets the patient automatically', Boolean(greetingTranscript), greetingTranscript?.outputTranscript);
    check('Greeting trigger was sent once', mock.state.greetingNudges === 1, String(mock.state.greetingNudges));

    const greetingAudio = client.messages.find((message) => typeof message.audio === 'string');
    const greetingAudioBytes = greetingAudio ? Buffer.from(greetingAudio.audio, 'base64').length : 0;
    check(
      'Server forwards 24 kHz native PCM audio to the client',
      greetingAudioBytes > 0 && String(greetingAudio?.mimeType || '').includes('24000'),
      `${greetingAudioBytes} bytes, ${greetingAudio?.mimeType}`
    );

    // ---------------------------------------------------------------------
    section('4. Microphone audio uplink');
    // ---------------------------------------------------------------------
    const uplink = pcm16k(100, 440);
    const uplinkBase64 = uplink.toString('base64');
    client.send({ audio: uplinkBase64 });
    await waitFor(() => mock!.state.connections[0].audioChunks.some((chunk) => chunk.data === uplinkBase64), {
      timeoutMs: 5000,
      label: 'Gemini received microphone audio'
    });
    const uplinkChunk = mock.state.connections[0].audioChunks.find((chunk) => chunk.data === uplinkBase64);
    check('Microphone PCM reaches Gemini Live unchanged', Boolean(uplinkChunk), `${uplink.length} bytes`);
    check(
      'Audio is labelled 16 kHz PCM, mono',
      uplinkChunk?.mimeType === 'audio/pcm;rate=16000',
      uplinkChunk?.mimeType
    );

    // ---------------------------------------------------------------------
    section('5. Pharmaceutical tool calling (real database)');
    // ---------------------------------------------------------------------
    const search = await invokeToolViaAgent(client, mock, 'search_medicines', { query: 'panadol', limit: 2 });
    const searchPayload = search.response?.response || {};
    check('search_medicines executed on the backend', searchPayload.status === 'ok', searchPayload.status);
    check(
      'search_medicines returns real Egyptian records with price',
      String(searchPayload.medicines?.[0]?.brandNameEn || '').includes('panadol') &&
        String(searchPayload.medicines?.[0]?.priceEgp || '').includes('ج.م'),
      `${searchPayload.medicines?.[0]?.brandNameEn} | ${searchPayload.medicines?.[0]?.priceEgp}`
    );
    check(
      'Tool response keeps the model function-call id',
      typeof search.response?.id === 'string' && search.response.id.startsWith('mock-call-'),
      String(search.response?.id)
    );
    check(
      'Tool result is reported back to the client',
      search.clientResult?.status === 'ok',
      JSON.stringify(search.clientResult?.summary)
    );
    const postToolAudio = await client.waitFor(
      (message) => typeof message.audio === 'string',
      { fromIndex: client.messages.indexOf(search.clientResult) + 1, timeoutMs: 8000, label: 'answer audio after tool' }
    );
    check('Spoken answer audio follows the tool result', Boolean(postToolAudio), 'audio chunk received');

    const details = await invokeToolViaAgent(client, mock, 'get_drug_details', { drug_id_or_name: 'concor 5mg' });
    const detailsPayload = details.response?.response || {};
    check(
      'get_drug_details resolves a verified record',
      detailsPayload.status === 'ok' && String(detailsPayload.medicine?.brandNameEn).includes('concor'),
      `${detailsPayload.medicine?.brandNameEn} | ${detailsPayload.medicine?.priceEgp}`
    );
    check(
      'Prescription-only status is exposed from the backend',
      detailsPayload.medicine?.isPrescriptionOnly === true,
      `otcStatus=${detailsPayload.medicine?.otcStatus}`
    );

    const interactions = await invokeToolViaAgent(client, mock, 'check_drug_interactions', {
      medicine_names: ['cataflam', 'aspirin']
    });
    const interactionPayload = interactions.response?.response || {};
    check(
      'check_drug_interactions returns the backend audit status',
      interactionPayload.status === 'known_interaction_found',
      interactionPayload.status
    );
    check(
      'A real major interaction is detected',
      interactionPayload.interactionsCount >= 1 &&
        interactionPayload.details?.[0]?.interaction?.severity === 'major',
      `${interactionPayload.interactionsCount} interaction(s)`
    );

    // ---------------------------------------------------------------------
    section('6. Medical safety gates');
    // ---------------------------------------------------------------------
    const missing = await invokeToolViaAgent(client, mock, 'get_otc_recommendations', {
      symptoms: ['صداع'],
      age: '30'
    });
    const missingPayload = missing.response?.response || {};
    check(
      'OTC tool refuses incomplete assessment',
      missingPayload.status === 'needs_more_info' &&
        Array.isArray(missingPayload.missingFields) &&
        missingPayload.missingFields.includes('allergy_status'),
      JSON.stringify(missingPayload.missingFields)
    );
    check(
      'OTC tool returns the questions to ask aloud',
      Array.isArray(missingPayload.questionsAr) && missingPayload.questionsAr.length > 0,
      missingPayload.questionsAr?.[0]
    );

    const otc = await invokeToolViaAgent(client, mock, 'get_otc_recommendations', {
      symptoms: ['صداع'],
      age: '30',
      allergy_status: 'none_known',
      chronic_status: 'none_known',
      is_pregnant_or_lactating: false
    });
    const otcPayload = otc.response?.response || {};
    check('OTC tool approves a completed safe assessment', otcPayload.status === 'ok', otcPayload.status);
    check(
      'Every OTC recommendation is non-prescription and verified',
      Array.isArray(otcPayload.recommendedMedicines) &&
        otcPayload.recommendedMedicines.length > 0 &&
        otcPayload.recommendedMedicines.every(
          (medicine: any) => medicine.isPrescriptionOnly === false && medicine.isOtc === true && medicine.priceEgp
        ),
      (otcPayload.recommendedMedicines || [])
        .map((medicine: any) => `${medicine.brandNameEn} (${medicine.priceEgp})`)
        .join(' | ')
    );
    check(
      'Backend explicitly blocks dosage invention',
      typeof otcPayload.dosagePolicyAr === 'string' && otcPayload.mustAdvisePharmacist === true,
      otcPayload.dosagePolicyAr
    );

    const emergencyOtc = await invokeToolViaAgent(client, mock, 'get_otc_recommendations', {
      symptoms: ['ألم في الصدر وضيق تنفس'],
      age: '62',
      allergy_status: 'none_known',
      chronic_status: 'none_known',
      is_pregnant_or_lactating: false
    });
    const emergencyOtcPayload = emergencyOtc.response?.response || {};
    check(
      'Emergency red flags hard-stop OTC recommendations',
      emergencyOtcPayload.status === 'emergency' &&
        Array.isArray(emergencyOtcPayload.recommendedMedicines) &&
        emergencyOtcPayload.recommendedMedicines.length === 0,
      emergencyOtcPayload.status
    );

    const emergencyTool = await invokeToolViaAgent(client, mock, 'evaluate_emergency_signs', {
      symptoms: 'ألم شديد في الصدر وصعوبة في التنفس'
    });
    const emergencyToolPayload = emergencyTool.response?.response || {};
    check(
      'evaluate_emergency_signs returns ambulance guidance',
      emergencyToolPayload.status === 'emergency' &&
        String(emergencyToolPayload.emergencyContact || '').includes('123'),
      emergencyToolPayload.emergencyContact
    );

    const transcriptStart = client.messages.length;
    client.send({ type: 'clientContent', text: 'TRANSCRIPT المريض بيقول عندي ألم في الصدر' });
    const emergencyEvent = await client.waitFor((message) => Boolean(message.emergency), {
      fromIndex: transcriptStart,
      timeoutMs: 8000,
      label: 'server-side emergency screen'
    });
    check(
      'Server-side transcript screen raises an emergency event',
      emergencyEvent?.emergency?.isEmergency === true,
      (emergencyEvent?.emergency?.warningSigns || []).join('، ')
    );

    // ---------------------------------------------------------------------
    section('7. Medical report generation');
    // ---------------------------------------------------------------------
    const report = await invokeToolViaAgent(client, mock, 'generate_medical_report', {
      patient_question: 'صداع مستمر بقاله يومين مع سخونية خفيفة',
      chief_complaint: 'صداع وسخونية خفيفة',
      duration: 'يومان',
      severity: 'خفيف إلى متوسط',
      patient_age: '30',
      allergies: [],
      chronic_conditions: [],
      current_medications: [],
      identified_medicines: ['cataflam', 'aspirin'],
      guidance_points: ['راحة وشرب سوائل', 'مراجعة الصيدلي لو الأعراض استمرت'],
      safety_warnings: ['ممنوع استخدام الأسبرين للأطفال'],
      advise_pharmacist: true
    });
    const reportPayload = report.response?.response || {};
    check('generate_medical_report returns a report id', /^REP-/.test(String(reportPayload.reportId)), reportPayload.reportId);

    if (reportPayload.reportId) {
      const stored = await app.http(`/api/medical-reports/${reportPayload.reportId}`);
      check('Generated report is retrievable by id', stored.status === 200, `HTTP ${stored.status}`);
      check(
        'Report contains the real interaction audit',
        Array.isArray(stored.json?.interactionCheckResults) && stored.json.interactionCheckResults.length >= 1,
        `${stored.json?.interactionCheckResults?.length} interaction(s)`
      );
      check(
        'Report includes a medical disclaimer',
        String(stored.json?.disclaimer || '').includes('د. دواء')
      );
    }

    // ---------------------------------------------------------------------
    section('8. Interruption (barge-in)');
    // ---------------------------------------------------------------------
    const interruptStart = client.messages.length;
    client.send({ type: 'clientContent', text: 'INTERRUPT' });
    const interrupted = await client.waitFor((message) => message.interrupted === true, {
      fromIndex: interruptStart,
      timeoutMs: 8000,
      label: 'interrupted signal'
    });
    check('Server forwards the VAD interruption signal', interrupted?.reason === 'server_vad_barge_in', interrupted?.reason);
    check(
      'Client received partial audio before the interruption',
      client.messages.slice(interruptStart).some((message) => typeof message.audio === 'string'),
      'audio + interrupted'
    );

    const afterInterrupt = await invokeToolViaAgent(client, mock, 'search_medicines', {
      query: 'cetal',
      limit: 1
    });
    check(
      'Agent keeps listening and calling tools after interruption',
      afterInterrupt.response?.response?.status === 'ok',
      afterInterrupt.response?.response?.status
    );

    // ---------------------------------------------------------------------
    section('9. Tool-call cancellation');
    // ---------------------------------------------------------------------
    const cancellationStart = mock.state.toolResponses.length;
    const cancelledClientStart = client.messages.length;
    client.send({
      type: 'clientContent',
      text: `CANCELTOOL ${JSON.stringify({ name: 'search_medicines', args: { query: 'aspirin' } })}`
    });
    const cancelledMessage = await client.waitFor(
      (message) => message.type === 'toolCancelled',
      { fromIndex: cancelledClientStart, timeoutMs: 6000, label: 'toolCancelled' }
    );
    await sleep(500);
    const cancelledResponses = mock.state.toolResponses.slice(cancellationStart);
    check('Cancelled function call is acknowledged', Boolean(cancelledMessage), JSON.stringify(cancelledMessage));
    check(
      'Cancelled function call is not executed / answered',
      cancelledResponses.length === 0,
      `${cancelledResponses.length} response(s)`
    );

    // ---------------------------------------------------------------------
    section('10. Session resumption / reconnection (goAway)');
    // ---------------------------------------------------------------------
    const greetingCountBefore = mock.state.greetingNudges;
    const reconnectStart = client.messages.length;
    client.send({ type: 'clientContent', text: 'GOAWAY' });

    const reconnecting = await client.waitFor((message) => message.status === 'reconnecting', {
      fromIndex: reconnectStart,
      timeoutMs: 8000,
      label: 'reconnecting status'
    });
    check('Agent reports a reconnection attempt', Boolean(reconnecting), String(reconnecting?.reason));

    const reconnected = await client.waitFor(
      (message) => message.status === 'connected' && message.mode === 'gemini-live',
      { fromIndex: reconnectStart, timeoutMs: 20000, label: 'reconnected status' }
    );
    check('Agent reconnects automatically', Boolean(reconnected), String(reconnected?.model));
    check('Reconnected session reports resumption', reconnected?.resumed === true);

    await waitFor(() => mock!.state.connections.length >= 2, { timeoutMs: 10000, label: 'second Gemini connection' });
    const resumedSetup = mock.state.connections[1]?.setup;
    check(
      'Session resumption handle is sent to Gemini',
      resumedSetup?.sessionResumption?.handle === 'resume-handle-1',
      JSON.stringify(resumedSetup?.sessionResumption)
    );
    check(
      'Agent does not repeat the greeting after reconnecting',
      mock.state.greetingNudges === greetingCountBefore,
      `${mock.state.greetingNudges} greeting nudge(s)`
    );

    const afterReconnect = await invokeToolViaAgent(client, mock, 'get_drug_details', {
      drug_id_or_name: 'panadol extra'
    });
    check(
      'Tools still work on the resumed session',
      afterReconnect.response?.response?.status === 'ok',
      afterReconnect.response?.response?.status
    );

    // ---------------------------------------------------------------------
    section('11. API key protection');
    // ---------------------------------------------------------------------
    const clientPayloads = JSON.stringify(client.messages);
    check('API key is never sent to the client', !clientPayloads.includes(TEST_API_KEY));
    const appLogs = app.logs.join('');
    check('API key is never written to server logs', !appLogs.includes(TEST_API_KEY));
    check(
      'API key is only used in the server-to-server Gemini URL',
      mock.state.connections.every((connection) => connection.url.includes(TEST_API_KEY)),
      mock.state.connections[0]?.url?.replace(TEST_API_KEY, '<redacted>')
    );

    // ---------------------------------------------------------------------
    section('12. Terminal voice client (optional harness)');
    // ---------------------------------------------------------------------
    const audioPath = path.join(ROOT, 'tools', '.tmp-terminal-reply.wav');
    try {
      if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
    } catch {
      /* ignore */
    }

    const terminal = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
      const child = spawn(
        TSX,
        [
          'tools/live-voice-client.ts',
          '--url',
          `ws://127.0.0.1:${APP_PORT}/live`,
          '--say',
          `TOOL ${JSON.stringify({ name: 'search_medicines', args: { query: 'panadol', limit: 1 } })}`,
          '--no-play',
          '--save-audio',
          audioPath,
          '--duration',
          '7'
        ],
        { cwd: ROOT, env: { ...process.env } }
      );
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (data) => (stdout += data.toString()));
      child.stderr?.on('data', (data) => (stderr += data.toString()));
      const timer = setTimeout(() => child.kill('SIGTERM'), 20000);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, stdout, stderr });
      });
    });

    check(
      'Terminal client connects, prints transcripts and tool results',
      terminal.stdout.includes('live session ready') &&
        terminal.stdout.includes('tool result') &&
        terminal.stdout.includes('search_medicines'),
      terminal.stdout.split('\n').filter(Boolean).slice(-4).join(' | ')
    );
    check(
      'Terminal client saves Dr. Dawa speech to a WAV file',
      fs.existsSync(audioPath) && fs.statSync(audioPath).size > 1000,
      fs.existsSync(audioPath) ? `${fs.statSync(audioPath).size} bytes` : 'missing'
    );
    check('Terminal client exits cleanly', terminal.code === 0, `exit ${terminal.code} ${terminal.stderr.slice(0, 160)}`);

    // Recorded-WAV microphone input path (used when no microphone exists).
    const inputWavPath = path.join(ROOT, 'tools', '.tmp-input-16k.wav');
    const pcm = pcm16k(600, 330);
    const wav = Buffer.concat([
      (() => {
        const header = Buffer.alloc(44);
        header.write('RIFF', 0);
        header.writeUInt32LE(36 + pcm.length, 4);
        header.write('WAVE', 8);
        header.write('fmt ', 12);
        header.writeUInt32LE(16, 16);
        header.writeUInt16LE(1, 20);
        header.writeUInt16LE(1, 22);
        header.writeUInt32LE(16000, 24);
        header.writeUInt32LE(32000, 28);
        header.writeUInt16LE(2, 32);
        header.writeUInt16LE(16, 34);
        header.write('data', 36);
        header.writeUInt32LE(pcm.length, 40);
        return header;
      })(),
      pcm
    ]);
    fs.writeFileSync(inputWavPath, wav);

    const audioBeforeInput = mock.state.connections.reduce((total, connection) => total + connection.audioChunks.length, 0);
    const wavRun = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
      const child = spawn(
        TSX,
        [
          'tools/live-voice-client.ts',
          '--url',
          `ws://127.0.0.1:${APP_PORT}/live`,
          '--input',
          inputWavPath,
          '--no-play',
          '--duration',
          '6'
        ],
        { cwd: ROOT, env: { ...process.env } }
      );
      let stdout = '';
      let stderr = '';
      child.stdout?.on('data', (data) => (stdout += data.toString()));
      child.stderr?.on('data', (data) => (stderr += data.toString()));
      const timer = setTimeout(() => child.kill('SIGTERM'), 20000);
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, stdout, stderr });
      });
    });
    const audioAfterInput = mock.state.connections.reduce((total, connection) => total + connection.audioChunks.length, 0);
    check(
      'Terminal client streams a recorded WAV to Gemini',
      wavRun.stdout.includes('streaming') && audioAfterInput > audioBeforeInput,
      `${audioAfterInput - audioBeforeInput} audio chunk(s) received by Gemini`
    );
    check('WAV-input run exits cleanly', wavRun.code === 0, `exit ${wavRun.code} ${wavRun.stderr.slice(0, 160)}`);
    try {
      fs.unlinkSync(inputWavPath);
    } catch {
      /* ignore */
    }

    client.close();
    client = null;

    // ---------------------------------------------------------------------
    section('13. Failure handling: missing API key');
    // ---------------------------------------------------------------------
    const noKey = makeAppServer(NO_KEY_PORT, { GEMINI_API_KEY: '', GEMINI_LIVE_MODEL: 'gemini-3.8-live' });
    servers.push(noKey);
    await noKey.start();
    const noKeyClient = await TestClient.connect(`ws://127.0.0.1:${NO_KEY_PORT}/live`);
    const noKeyError = await noKeyClient.waitFor(
      (message) => message.status === 'error' && message.code === 'missing_api_key',
      { timeoutMs: 10000, label: 'missing api key error' }
    );
    check('Missing key is reported clearly instead of faking a voice', Boolean(noKeyError), noKeyError?.message);
    const noKeyStatus = await noKey.http('/api/status');
    check(
      'Server stays healthy without a key (demo mode)',
      noKeyStatus.status === 200 && noKeyStatus.json?.liveAiAvailable === false
    );
    noKeyClient.close();

    // ---------------------------------------------------------------------
    section('14. Failure handling: unreachable Gemini Live endpoint');
    // ---------------------------------------------------------------------
    const dead = makeAppServer(DEAD_GEMINI_PORT, {
      GEMINI_API_KEY: TEST_API_KEY,
      GEMINI_LIVE_BASE_URL: 'http://127.0.0.1:3199',
      GEMINI_LIVE_MODEL: 'gemini-3.8-live',
      LIVE_CONNECT_TIMEOUT_MS: '2500',
      LIVE_MAX_RECONNECT_ATTEMPTS: '1'
    });
    servers.push(dead);
    await dead.start();
    const deadClient = await TestClient.connect(`ws://127.0.0.1:${DEAD_GEMINI_PORT}/live`);
    const connectError = await deadClient.waitFor(
      (message) => message.status === 'error' && message.code === 'live_connect_failed',
      { timeoutMs: 45000, label: 'live connect failure' }
    );
    check('Unreachable Gemini endpoint produces an actionable error', Boolean(connectError), connectError?.code);
    check(
      'Error explains the missing connection without leaking the key',
      !JSON.stringify(connectError).includes(TEST_API_KEY)
    );
    const deadStatus = await dead.http('/api/status');
    check('Server survives a failed Live connection', deadStatus.status === 200, `HTTP ${deadStatus.status}`);
    deadClient.close();
  } catch (error: any) {
    check('Test suite completed without an uncaught exception', false, error?.stack || String(error));
  } finally {
    try {
      client?.close();
    } catch {
      /* ignore */
    }
    for (const server of servers) server.stop();
    if (mock) await mock.close();
    try {
      if (fs.existsSync(path.join(ROOT, 'tools', '.tmp-terminal-reply.wav'))) {
        fs.unlinkSync(path.join(ROOT, 'tools', '.tmp-terminal-reply.wav'));
      }
    } catch {
      /* ignore */
    }
  }

  const passed = checks.filter((entry) => entry.ok).length;
  const failed = checks.length - passed;

  console.log(`\n════════ RESULT: ${passed}/${checks.length} checks passed, ${failed} failed ════════\n`);
  if (failed > 0) {
    for (const entry of checks.filter((item) => !item.ok)) {
      console.log(`❌ ${entry.id}. ${entry.name}\n   ${entry.detail}\n`);
    }
  }

  fs.writeFileSync(
    ARTIFACT_PATH,
    JSON.stringify(
      {
        suite: 'Dr. Dawa live voice agent (offline protocol end-to-end)',
        createdAt: new Date().toISOString(),
        mode: 'protocol-level Gemini Live mock + real server + real Egyptian drug database',
        passed,
        total: checks.length,
        failed,
        checks
      },
      null,
      2
    )
  );
  console.log(`Report written to ${path.relative(ROOT, ARTIFACT_PATH)}`);

  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
