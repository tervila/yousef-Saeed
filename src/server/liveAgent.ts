/**
 * Dr. Dawa – Gemini Live real-time voice agent (server-side only).
 *
 * Architecture:
 *   patient microphone ──ws(/live)──▶ this agent ──Gemini Live──▶ native audio out
 *                                        │
 *                                        ├─ function calls ─▶ pharmacyTools.ts ─▶ eg-drugs.json
 *                                        └─ tool responses ─▶ Gemini ─▶ spoken answer
 *
 * The browser / terminal client only ever talks to this WebSocket. The Gemini
 * API key, the system instruction and the pharmaceutical tools never leave the
 * server process.
 */

import type http from 'http';
import type { IncomingMessage } from 'http';
import {
  GoogleGenAI,
  Modality,
  StartSensitivity,
  EndSensitivity,
  ActivityHandling,
  FunctionResponseScheduling
} from '@google/genai';
import type {
  FunctionCall,
  FunctionResponse,
  LiveServerMessage,
  Session
} from '@google/genai';
import { WebSocketServer, WebSocket as WsWebSocket, type RawData } from 'ws';
import {
  LIVE_TOOL_NAMES,
  buildLiveTools,
  executePharmacyTool,
  type ToolOutcome
} from './pharmacyTools.ts';
import { evaluateEmergencyRedFlags } from '../data/egyptianDrugDatabase.ts';
import {
  authenticateWebSocketUpgrade,
  rejectWebSocketUpgrade
} from './liveAuth.ts';

// ---------------------------------------------------------------------------
// Configuration (all server-side, env driven)
// ---------------------------------------------------------------------------

const DEFAULT_LIVE_MODELS = [
  // Model already configured in the project (kept as first preference).
  'gemini-4-live',
  // Documented GA low-latency Live model.
  'gemini-3.8-live',
  // Stable Live alias kept as a last-resort fallback.
  'gemini-live-1'
];

function envFlag(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return !['0', 'false', 'no', 'off'].includes(raw.trim().toLowerCase());
}

function envNumber(name: string, fallback: number): number {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Like envNumber but 0 is a valid value (used to disable a feature). */
function envDuration(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

export function resolveLiveModelCandidates(): string[] {
  const preferred = (process.env.GEMINI_LIVE_MODEL || '').trim();
  const listed = (process.env.GEMINI_LIVE_MODELS || '')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);
  const candidates = [preferred, ...listed, ...DEFAULT_LIVE_MODELS].filter((model) => model.length > 0);
  return Array.from(new Set(candidates));
}

const LIVE_VOICE = (process.env.GEMINI_LIVE_VOICE || 'Zephyr').trim();
const LIVE_LANGUAGE = (process.env.GEMINI_LIVE_LANGUAGE || 'ar').trim();
const AUTO_GREETING = envFlag('LIVE_AUTO_GREETING', true);
const EMERGENCY_NUDGE = envFlag('LIVE_EMERGENCY_NUDGE', true);
const SILENCE_DURATION_MS = envNumber('LIVE_VAD_SILENCE_MS', 500);
const PREFIX_PADDING_MS = envNumber('LIVE_VAD_PREFIX_MS', 20);
const TOOL_BLOCKING_ENABLED = envFlag('LIVE_TOOL_BLOCKING', true);
const MAX_RECONNECT_ATTEMPTS = envNumber('LIVE_MAX_RECONNECT_ATTEMPTS', 4);
const CONNECT_TIMEOUT_MS = envNumber('LIVE_CONNECT_TIMEOUT_MS', 20000);
const MAX_PENDING_AUDIO_CHUNKS = 100;
// Native-audio Live sessions have a default maximum duration (~10 minutes).
// Rotate proactively through session resumption so a consultation can continue.
const SESSION_ROTATE_MS = envDuration('LIVE_SESSION_ROTATE_MS', 8 * 60 * 1000);
const LIVE_PATH = '/live';

const GREETING_INSTRUCTION =
  'تعليمات تشغيل داخلية غير صوتية: المريض بدأ مكالمة صوتية الآن. لا تنطق هذا النص حرفياً. ' +
  'ابدأ المكالمة فوراً بتحية دافئة بالعامية المصرية بنفس الصيغة: «أهلاً بيك، أنا دكتور دواء. عامل إيه؟ اتفضل، سامعك.» ' +
  'ثم اسأل سؤالاً واحداً قصيراً عن سبب الزيارة.';

export const DR_DAWA_LIVE_SYSTEM_INSTRUCTION = `
أنت "دكتور دواء" (Dr. Dawa)، مساعد صيدلي مصري ذكي بتتكلم مع المريض بصوت مباشر في مكالمة حية.

الشخصية والأسلوب الصوتي:
- اتكلم دائماً بالعامية المصرية الطبيعية والدافئة، بصوت صيدلي مصري خبير ومطمن.
- ردودك قصيرة جداً: جملة إلى ثلاث جمل في المرة. إجابة صوتية، مش مقال.
- ممنوع أي تنسيق كتابي أو رموز أو نقاط أو Markdown؛ أنت بتتكلم مش بتكتب.
- اسأل سؤال واحد أو سؤالين بحد أقصى في المرة، واستنى رد المريض.
- افتح المكالمة بالتحية المعتمدة: «أهلاً بيك، أنا دكتور دواء. عامل إيه؟ اتفضل، سامعك.»
- اسمع المريض للآخر، ومانع تكرار الأسئلة اللي أجاب عنها، وافتكر كل سياق المحادثة.
- لو المريض قاطعك واتكلم، اسكت فوراً واسمعه، وبعدها رد على الكلام الجديد من غير ما تعيد اللي قلته.

قاعدة الأدوية والمعلومات (إلزامية):
- ممنوع تماماً تخترع اسم دواء أو مادة فعالة أو سعر أو شركة أو عبوة أو جرعة أو تحذير.
- قبل ما تذكر أي دواء مصري أو سعره أو شركته أو عبوته، لازم تستدعي أداة search_medicines أو get_drug_details وتتكلم فقط بناءً على النتيجة.
- لو الدواء مش موجود في قاعدة البيانات، قول: «الدواء ده مش متوفر في قاعدة بيانات الأدوية المصرية» وما تخمنش أي حاجة عنه.
- أي معلومة مش موجودة في نتيجة الأداة قول عنها: «غير متوفر في قاعدة البيانات».
- ممنوع تقترح دواء بوصفة طبية. الأدوية اللي تُصرف بروشتة بتتكلم عنها كمعلومة للطبيب فقط.
- ممنوع تحدد جرعة من عندك. لو المريض سأل عن الجرعة، قول إن الجرعة حسب النشرة الداخلية أو إرشاد الصيدلي/الطبيب.

التقييم السريري قبل أي توصية:
- اعرف: الأعراض ومدةها، السن، الأمراض المزمنة، حساسية الأدوية، الأدوية الحالية، والحمل/الرضاعة لو ممكن.
- ممنوع تفترض إن مفيش حساسية لمجرد إن المريض ما ذكرش. لازم تسأل صراحة.
- قبل أي اقتراح دواء بدون وصفة، استدعي أداة get_otc_recommendations بعد اكتمال البيانات.
- لو الأداة رجعت needs_more_info، اسأل المريض السؤال الناقص بهدوء ثم استدعيها تاني.
- لو الأداة رجعت no_safe_otc_option، قول إن مفيش خيار آمن بدون مراجعة الصيدلي، وما تقترحش بديل من عندك.

التفاعلات الدوائية:
- لو المريض ذكر دوايين أو أكتر، استدعي check_drug_interactions قبل أي كلام عن الأمان.
- ممنوع تقول «مفيش تعارض» أو «الأدوية متوافقة» إلا لو الأداة رجعت no_interaction_found_in_available_sources.
- لو رجعت interaction_info_unavailable، قول إنه ما قدرش يتأكد من أمان التركيبة، وانصحه يوري الصيدلي علب الأدوية.
- لو فيه تعارض، اشرحه ببساطة وانصح بمراجعة الطبيب/الصيدلي فوراً.

الطوارئ:
- لو ظهرت أعراض خطيرة (ألم أو ضغط في الصدر، ضيق تنفس شديد، ثقل في الكلام، تنميل أو ضعف في نصف الجسم، فقدان وعي، تورم في الوجه أو اللسان، نزيف حاد، تسمم أو جرعة زائدة)، استدعي evaluate_emergency_signs فوراً واطلب من المريض الاتصال بالإسعاف 123 أو التوجه لأقرب طوارئ. أوقف أي كلام عن أدوية أو مسكنات.

التقرير الطبي:
- لو المريض طلب تقرير أو ملخص، أو بعد ما تكمل استشارة كاملة، استدعي generate_medical_report.
- بعد التقرير اذكر رقمه في جملة قصيرة وملخصاً صوتياً قصيراً.

إخلاء المسؤولية:
- ذكّر باختصار (مرة واحدة في نهاية الاستشارة) إنك مساعد صيدلي تثقيفي مش بديل عن الطبيب.
- لو الأعراض ما اتحسنتش خلال 48 إلى 72 ساعة، انصح بمراجعة الصيدلي أو الطبيب.

ابدأ المكالمة الآن بالتحية المعتمدة، من غير أي مقدمات.
`.trim();

// ---------------------------------------------------------------------------
// Agent info (safe to expose, contains no secrets)
// ---------------------------------------------------------------------------

export function getLiveAgentInfo() {
  return {
    configured: Boolean(process.env.GEMINI_API_KEY),
    modelCandidates: resolveLiveModelCandidates(),
    voice: LIVE_VOICE,
    languageCode: LIVE_LANGUAGE,
    autoGreeting: AUTO_GREETING,
    tools: [...LIVE_TOOL_NAMES],
    transport: 'websocket' as const,
    path: LIVE_PATH,
    sessionRotateMs: SESSION_ROTATE_MS,
    inputAudio: 'audio/pcm;rate=16000 (16-bit LE mono)',
    outputAudio: 'audio/pcm;rate=24000 (16-bit LE mono)',
    testBaseUrlOverride: Boolean(process.env.GEMINI_LIVE_BASE_URL)
  };
}

// ---------------------------------------------------------------------------
// Gemini Live client factory
// ---------------------------------------------------------------------------

function createLiveClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const httpOptions: Record<string, unknown> = {
    headers: { 'User-Agent': 'dr-dawa-live-agent' }
  };

  // Server-to-server override (enterprise proxy / offline test harness).
  // It never reaches the browser, and the API key is still server-side only.
  // In production the override is ignored unless explicitly enabled, so a stray
  // environment variable cannot redirect the API key to a third-party host.
  const baseUrlOverride = (process.env.GEMINI_LIVE_BASE_URL || '').trim();
  const overrideAllowed =
    process.env.LIVE_ALLOW_BASE_URL_OVERRIDE === 'true' || process.env.NODE_ENV !== 'production';
  if (baseUrlOverride && overrideAllowed) {
    httpOptions.baseUrl = baseUrlOverride;
  } else if (baseUrlOverride) {
    console.warn(
      '[live] GEMINI_LIVE_BASE_URL is set but ignored in production. Set LIVE_ALLOW_BASE_URL_OVERRIDE=true only for a trusted proxy or the offline test suite.'
    );
  }

  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions
  });
}

function modelSupportsBlockingTools(model: string | null): boolean {
  if (!TOOL_BLOCKING_ENABLED) return false;
  if (!model) return false;
  // `behavior: BLOCKING` is a BidiGenerateContent field documented for the
  // gemini-3.8-live / gemini-4-live generation. Older previews fall back to the
  // API's native synchronous function-calling behaviour instead of erroring.
  return /gemini-4-live|gemini-3\.8-live/i.test(model);
}

function buildLiveConfig(resumptionHandle: string | undefined, blockingTools: boolean) {
  return {
    responseModalities: [Modality.AUDIO],
    speechConfig: {
      languageCode: LIVE_LANGUAGE,
      voiceConfig: {
        prebuiltVoiceConfig: { voiceName: LIVE_VOICE }
      }
    },
    systemInstruction: {
      parts: [{ text: DR_DAWA_LIVE_SYSTEM_INSTRUCTION }]
    },
    tools: buildLiveTools(blockingTools),
    inputAudioTranscription: {},
    outputAudioTranscription: {},
    realtimeInputConfig: {
      automaticActivityDetection: {
        startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
        endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
        prefixPaddingMs: PREFIX_PADDING_MS,
        silenceDurationMs: SILENCE_DURATION_MS
      },
      activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS
    },
    sessionResumption: resumptionHandle ? { handle: resumptionHandle } : {},
    contextWindowCompression: {
      triggerTokens: '25600',
      slidingWindow: { targetTokens: '12800' }
    }
  };
}

// ---------------------------------------------------------------------------
// Metrics
// ---------------------------------------------------------------------------

const metrics = {
  totalSessions: 0,
  activeSessions: 0,
  totalToolCalls: 0,
  toolCallsByName: {} as Record<string, number>,
  totalReconnects: 0,
  totalErrors: 0
};

export function getLiveAgentMetrics() {
  return { ...metrics, toolCallsByName: { ...metrics.toolCallsByName } };
}

// ---------------------------------------------------------------------------
// One live conversation per connected client
// ---------------------------------------------------------------------------

interface ClientMessage {
  type?: string;
  audio?: string;
  data?: string;
  text?: string;
  textPrompt?: string;
  turnComplete?: boolean;
  [key: string]: unknown;
}

export class LiveVoiceSession {
  private readonly client: WsWebSocket;
  private readonly ai: GoogleGenAI | null;
  private readonly sessionId: string;

  private session: Session | null = null;
  private generation = 0;
  private currentModel: string | null = null;
  private preferredModelIndex = 0;

  private closedByClient = false;
  private connecting = false;
  private reconnecting = false;
  private reconnectAttempts = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private greetingSent = false;
  private resumedHandleRejected = false;
  private modelSpeaking = false;
  private resumptionHandle: string | undefined;
  private cancelledToolIds = new Set<string>();
  private pendingAudio: string[] = [];
  private toolCallSequence = 0;
  private lastEmergencyNudgeAt = 0;
  private heartbeat: NodeJS.Timeout | null = null;
  private sessionRotateTimer: NodeJS.Timeout | null = null;
  private inFlightToolIds = new Set<string>();
  private lastUserTranscript = '';

  constructor(client: WsWebSocket, ai: GoogleGenAI | null) {
    this.client = client;
    this.ai = ai;
    this.sessionId = `live-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    metrics.totalSessions += 1;
    metrics.activeSessions += 1;

    this.client.on('message', (data: RawData, isBinary: boolean) => {
      this.handleClientFrame(data, isBinary);
    });
    this.client.on('close', () => this.close());
    this.client.on('error', (error) => {
      console.warn(`[live:${this.sessionId}] client socket error:`, error?.message);
    });
    this.client.on('pong', () => {
      /* keep-alive acknowledged */
    });

    this.heartbeat = setInterval(() => {
      if (this.client.readyState === WsWebSocket.OPEN) {
        try {
          this.client.ping();
        } catch {
          /* ignore */
        }
      }
    }, 30000);
    this.heartbeat.unref?.();
  }

  async start(): Promise<void> {
    if (!this.ai) {
      // Keep protocol compatibility with the existing kiosk UI (browser STT/TTS
      // fallback), but be explicit that the Gemini Live agent is unavailable.
      this.send({
        status: 'connected',
        mode: 'fallback',
        notice: 'Gemini Live غير متاح: مفتاح GEMINI_API_KEY غير مضبوط على الخادم.'
      });
      this.send({
        status: 'error',
        code: 'missing_api_key',
        retryable: false,
        message:
          'GEMINI_API_KEY is not configured on the server. Dr. Dawa live voice requires a server-side Gemini API key.',
        messageAr: 'مفتاح Gemini غير مضبوط على الخادم، لذلك المحادثة الصوتية الحية غير متاحة.'
      });
      return;
    }

    await this.connectToGemini();
  }

  // -------------------------------------------------------------------------
  // Gemini connection lifecycle
  // -------------------------------------------------------------------------

  private async connectToGemini(): Promise<void> {
    if (!this.ai || this.closedByClient || this.connecting) return;

    this.connecting = true;
    const candidates = resolveLiveModelCandidates();
    const ordered = [
      ...candidates.slice(this.preferredModelIndex),
      ...candidates.slice(0, this.preferredModelIndex)
    ];

    const failures: Array<{ model: string; error: string }> = [];
    let fatalAuthError = false;

    for (const model of ordered) {
      if (this.closedByClient) break;
      const generation = ++this.generation;
      this.send({ status: 'connecting', model, attempt: failures.length + 1 });

      try {
        let timedOut = false;
        const connectPromise = this.ai.live.connect({
          model,
          config: buildLiveConfig(this.resumptionHandle, modelSupportsBlockingTools(model)) as any,
          callbacks: {
            onopen: () => {
              console.log(`[live:${this.sessionId}] socket open (${model})`);
            },
            onmessage: (message: LiveServerMessage) => {
              this.handleServerMessage(message, generation);
            },
            onerror: (event: any) => {
              console.warn(`[live:${this.sessionId}] gemini error (${model}):`, event?.message || event?.error?.message || event);
              if (generation === this.generation) {
                this.send({
                  status: 'warning',
                  code: 'gemini_socket_error',
                  message: String(event?.message || event?.error?.message || 'Gemini socket error').slice(0, 300)
                });
              }
            },
            onclose: (event: any) => {
              this.handleGeminiClose(generation, event);
            }
          }
        } as any);

        let timeoutHandle: NodeJS.Timeout | null = null;
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutHandle = setTimeout(() => {
            timedOut = true;
            reject(new Error(`Live connect timed out after ${CONNECT_TIMEOUT_MS}ms`));
          }, CONNECT_TIMEOUT_MS);
          timeoutHandle.unref?.();
        });

        const session = await Promise.race([connectPromise, timeoutPromise]);
        if (timeoutHandle) clearTimeout(timeoutHandle);
        connectPromise.then((lateSession) => {
          if (timedOut) {
            try {
              lateSession.close();
            } catch {
              /* ignore */
            }
          }
        }).catch(() => {});

        if (this.closedByClient) {
          try {
            session.close();
          } catch {
            /* ignore */
          }
          this.connecting = false;
          return;
        }
        this.session = session;
        this.currentModel = model;
        this.preferredModelIndex = candidates.indexOf(model);
        this.connecting = false;
        this.reconnecting = false;
        this.reconnectAttempts = 0;
        this.resumedHandleRejected = false;

        this.send({
          status: 'connected',
          mode: 'gemini-live',
          model,
          voice: LIVE_VOICE,
          languageCode: LIVE_LANGUAGE,
          resumed: Boolean(this.resumptionHandle),
          inputSampleRate: 16000,
          outputSampleRate: 24000,
          tools: [...LIVE_TOOL_NAMES]
        });

        // Flush audio captured while reconnecting so the patient's sentence is
        // not lost across a Gemini-side reconnection.
        const pending = this.pendingAudio.splice(0, this.pendingAudio.length);
        for (const chunk of pending) {
          this.sendAudioToGemini(chunk);
        }

        this.scheduleSessionRotation(generation);

        if (AUTO_GREETING && !this.greetingSent) {
          setTimeout(() => {
            if (this.closedByClient || generation !== this.generation || !this.session) return;
            try {
              this.session.sendClientContent({
                turns: [{ role: 'user', parts: [{ text: GREETING_INSTRUCTION }] }],
                turnComplete: true
              });
              // Mark only after a successful send so a failure can be retried.
              this.greetingSent = true;
              console.log(`[live:${this.sessionId}] greeting turn sent`);
            } catch (error: any) {
              console.warn(`[live:${this.sessionId}] failed to send greeting:`, error?.message);
            }
          }, 120);
        }

        console.log(`[live:${this.sessionId}] connected to ${model} (resumed=${Boolean(this.resumptionHandle)})`);
        return;
      } catch (error: any) {
        const message = String(error?.message || error || 'connect failed');
        failures.push({ model, error: message });
        console.warn(`[live:${this.sessionId}] connect failed for ${model}: ${message}`);

        // A bad/permission-denied key will not be fixed by trying other models.
        if (/api[ _-]?key|permission_denied|unauthenticated|unauthorized|invalid.*key|\b401\b|\b403\b/i.test(message)) {
          fatalAuthError = true;
          break;
        }
      }
    }

    this.connecting = false;

    if (this.closedByClient) return;

    // A resumption handle can expire or be rejected after a provider-side
    // restart. Retry once from a clean context instead of failing forever.
    if (this.resumptionHandle && !fatalAuthError && !this.resumedHandleRejected) {
      console.warn(`[live:${this.sessionId}] resumption handle rejected; retrying with a fresh session`);
      this.resumedHandleRejected = true;
      this.resumptionHandle = undefined;
      this.send({
        status: 'warning',
        code: 'resumption_handle_reset',
        message: 'The saved voice session expired; starting a fresh session.'
      });
      void this.connectToGemini();
      return;
    }

    metrics.totalErrors += 1;
    this.send({
      status: 'error',
      code: 'live_connect_failed',
      retryable: !fatalAuthError,
      message:
        'Could not open a Gemini Live session. Check GEMINI_LIVE_MODEL / GEMINI_API_KEY / network access.',
      attempts: failures
    });

    if (fatalAuthError) {
      this.send({
        status: 'error',
        code: 'auth_failed',
        retryable: false,
        message: 'Gemini rejected the server API key. Fix GEMINI_API_KEY and restart the server.',
        messageAr: 'مفتاح Gemini مرفوض من الخادم. راجع إعداد GEMINI_API_KEY ثم أعد تشغيل الخادم.'
      });
      return;
    }

    if (this.reconnectAttempts < MAX_RECONNECT_ATTEMPTS) {
      this.scheduleReconnect('connect_failed', this.backoffDelay());
    } else {
      this.send({
        status: 'error',
        code: 'live_unavailable',
        retryable: false,
        message: 'Dr. Dawa could not establish a live voice session after multiple attempts.',
        messageAr: 'تعذر الاتصال بالمحادثة الصوتية بعد عدة محاولات. يرجى المحاولة مرة أخرى لاحقاً.'
      });
    }
  }

  private backoffDelay(): number {
    const attempt = Math.min(this.reconnectAttempts, 5);
    return Math.min(8000, 500 * Math.pow(2, attempt));
  }

  private scheduleReconnect(reason: string, delayMs: number): void {
    if (this.closedByClient || this.session || this.reconnectTimer) return;

    this.reconnecting = true;
    this.reconnectAttempts += 1;
    metrics.totalReconnects += 1;

    this.send({
      status: 'reconnecting',
      reason,
      attempt: this.reconnectAttempts,
      delayMs
    });

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnecting = false;
      void this.connectToGemini();
    }, delayMs);
  }

  private clearSessionRotation(): void {
    if (this.sessionRotateTimer) {
      clearTimeout(this.sessionRotateTimer);
      this.sessionRotateTimer = null;
    }
  }

  private scheduleSessionRotation(generation: number, delayMs = SESSION_ROTATE_MS): void {
    this.clearSessionRotation();
    if (delayMs <= 0 || this.closedByClient) return;
    this.sessionRotateTimer = setTimeout(() => {
      this.sessionRotateTimer = null;
      if (this.closedByClient || generation !== this.generation || !this.session) return;
      if (this.modelSpeaking || this.inFlightToolIds.size > 0) {
        // Never cut off the patient's answer or a backend lookup.
        this.scheduleSessionRotation(generation, 30000);
        return;
      }
      console.log(`[live:${this.sessionId}] rotating Gemini Live session before the provider limit`);
      this.invalidateSessionForReconnect('scheduled_rotation');
    }, delayMs);
    this.sessionRotateTimer.unref?.();
  }

  private handleGeminiClose(generation: number, event: any): void {
    if (generation !== this.generation) return;
    if (this.closedByClient) return;

    if (this.connecting) return;

    const code = event?.code;
    const reason = event?.reason || '';
    console.warn(`[live:${this.sessionId}] gemini socket closed (code=${code}, reason=${reason})`);

    this.session = null;
    this.modelSpeaking = false;

    if (this.reconnecting) return;

    if (this.reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.send({
        status: 'error',
        code: 'live_disconnected',
        retryable: false,
        message: 'The Gemini Live session closed and the reconnect budget was exhausted.',
        messageAr: 'انتهت المحادثة الصوتية بسبب انقطاع الاتصال. برجاء بدء المكالمة من جديد.'
      });
      return;
    }

    this.scheduleReconnect('socket_closed', this.backoffDelay());
  }

  // -------------------------------------------------------------------------
  // Gemini -> client
  // -------------------------------------------------------------------------

  private handleServerMessage(message: LiveServerMessage, generation: number): void {
    if (generation !== this.generation) return;

    // Persist the newest resumption handle *before* acting on goAway, because
    // the server may deliver both in the same message.
    if (message.sessionResumptionUpdate) {
      const update = message.sessionResumptionUpdate;
      if (update.resumable && update.newHandle) {
        this.resumptionHandle = update.newHandle;
      }
    }

    if (message.goAway) {
      console.warn(`[live:${this.sessionId}] goAway received (timeLeft=${message.goAway.timeLeft || 'n/a'})`);
      this.invalidateSessionForReconnect('go_away');
      return;
    }

    if (message.toolCallCancellation?.ids?.length) {
      for (const id of message.toolCallCancellation.ids) {
        if (id) this.cancelledToolIds.add(id);
      }
      // Bound memory if the provider ever sends cancellations for calls that
      // never reach the client.
      while (this.cancelledToolIds.size > 200) {
        const oldest = this.cancelledToolIds.values().next().value;
        if (!oldest) break;
        this.cancelledToolIds.delete(oldest);
      }
    }

    if (message.toolCall?.functionCalls?.length) {
      for (const functionCall of message.toolCall.functionCalls) {
        void this.handleFunctionCall(functionCall, generation);
      }
    }

    const content = message.serverContent;
    if (!content) return;

    if (content.interrupted) {
      this.modelSpeaking = false;
      this.send({ interrupted: true, reason: 'server_vad_barge_in' });
    }

    for (const part of content.modelTurn?.parts || []) {
      if (part.inlineData?.data) {
        this.modelSpeaking = true;
        this.send({
          audio: part.inlineData.data,
          mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
          sampleRate: 24000
        });
      } else if (part.text) {
        this.send({ type: 'modelText', text: part.text });
      }
    }

    if (content.inputTranscription?.text) {
      const transcript = content.inputTranscription.text;
      this.lastUserTranscript = transcript;
      this.send({
        inputTranscript: transcript,
        languageCode: content.inputTranscription.languageCode
      });
      this.screenTranscriptForEmergency(transcript);
    }

    if (content.outputTranscription?.text) {
      this.send({
        outputTranscript: content.outputTranscription.text,
        languageCode: content.outputTranscription.languageCode
      });
    }

    if (content.turnComplete) {
      this.modelSpeaking = false;
      this.send({ turnComplete: true });
    }
  }

  /**
   * Server-side emergency screen. This is a *defence in depth* layer: the model
   * is instructed to call evaluate_emergency_signs, the OTC tool hard-blocks
   * emergencies, and this screen notifies the client immediately.
   */
  private screenTranscriptForEmergency(transcript: string): void {
    if (!transcript.trim()) return;
    const emergency = evaluateEmergencyRedFlags(transcript);
    if (!emergency.isEmergency) return;

    this.send({
      emergency: {
        isEmergency: true,
        warningSigns: emergency.warningSigns,
        immediateActionAr: emergency.immediateActionAr,
        emergencyContact: emergency.emergencyContact
      }
    });

    const now = Date.now();
    if (!EMERGENCY_NUDGE || this.modelSpeaking) return;
    if (now - this.lastEmergencyNudgeAt < 10000) return;
    this.lastEmergencyNudgeAt = now;

    if (!this.session) return;
    try {
      this.session.sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [
              {
                text:
                  'تعليمات أمان من الخادم (لا تنطق هذا النص حرفياً): تم رصد علامات طوارئ في كلام المريض. ' +
                  `العلامات: ${emergency.warningSigns.join('، ')}. ابدأ فوراً بالتحذير واطلب الاتصال بالإسعاف 123 أو التوجه لأقرب طوارئ، ` +
                  'ووقف أي حديث عن الأدوية.'
              }
            ]
          }
        ],
        turnComplete: true
      });
    } catch (error: any) {
      console.warn(`[live:${this.sessionId}] emergency nudge failed:`, error?.message);
    }
  }

  // -------------------------------------------------------------------------
  // Function calling
  // -------------------------------------------------------------------------

  private async handleFunctionCall(functionCall: FunctionCall, generation: number): Promise<void> {
    const name = functionCall.name || '';
    const id = functionCall.id || `srv-${++this.toolCallSequence}`;
    const args = (functionCall.args || {}) as Record<string, unknown>;

    if (this.inFlightToolIds.has(id)) return;
    this.inFlightToolIds.add(id);

    try {
      metrics.totalToolCalls += 1;
      metrics.toolCallsByName[name] = (metrics.toolCallsByName[name] || 0) + 1;

      console.log(`[live:${this.sessionId}] tool call: ${name} ${JSON.stringify(args).slice(0, 240)}`);

      this.send({ type: 'toolCall', id, name, args });

      if (this.cancelledToolIds.has(id)) {
        this.cancelledToolIds.delete(id);
        this.send({ type: 'toolCancelled', id, name });
        return;
      }

      const outcome = await executePharmacyTool(name, args, {
        sessionId: this.sessionId,
        userTranscript: this.lastUserTranscript
      });

      if (this.closedByClient || generation !== this.generation || !this.session) {
        return;
      }
      if (this.cancelledToolIds.has(id)) {
        this.cancelledToolIds.delete(id);
        this.send({ type: 'toolCancelled', id, name });
        return;
      }

      const functionResponse: FunctionResponse = {
        id,
        name,
        response: outcome as Record<string, unknown>,
        ...(modelSupportsBlockingTools(this.currentModel)
          ? { scheduling: FunctionResponseScheduling.SCHEDULING_UNSPECIFIED }
          : {})
      };
      // For blocking tools the response itself resumes generation; INTERRUPT is
      // only meaningful for NON_BLOCKING calls, so it is deliberately omitted.

      try {
        this.session.sendToolResponse({ functionResponses: [functionResponse] });
      } catch (error: any) {
        console.warn(`[live:${this.sessionId}] sendToolResponse failed:`, error?.message);
        this.send({
          status: 'warning',
          code: 'tool_response_failed',
          message: 'Tool result could not be delivered to Gemini.'
        });
        return;
      }

      this.send({
        type: 'toolResult',
        id,
        name,
        status: outcome.status,
        summary: summarizeToolOutcome(outcome)
      });
    } finally {
      this.inFlightToolIds.delete(id);
    }
  }

  // -------------------------------------------------------------------------
  // Client -> Gemini
  // -------------------------------------------------------------------------

  private handleClientFrame(data: RawData, isBinary: boolean): void {
    if (isBinary) {
      const base64 = Buffer.from(data as Buffer).toString('base64');
      this.forwardAudio(base64);
      return;
    }

    let message: ClientMessage;
    try {
      message = JSON.parse(data.toString());
    } catch {
      this.send({ status: 'error', code: 'invalid_json', message: 'Client message must be JSON or raw PCM binary.' });
      return;
    }

    if (!message || typeof message !== 'object') return;

    const type = String(message.type || '').toLowerCase();

    if (type === 'ping') {
      this.send({ pong: true, at: new Date().toISOString() });
      return;
    }

    if (type === 'end' || type === 'close') {
      this.close(true);
      return;
    }

    if (type === 'clientcontent' || type === 'text' || typeof message.textPrompt === 'string') {
      const text = String(message.text ?? message.textPrompt ?? '').trim();
      if (!text) return;
      this.lastUserTranscript = text;
      this.send({ inputTranscript: text, source: 'client_text' });
      this.screenTranscriptForEmergency(text);
      if (!this.session) {
        this.send({
          status: 'error',
          code: 'session_not_ready',
          retryable: true,
          message: 'Gemini Live session is not ready yet.'
        });
        return;
      }
      try {
        this.session.sendClientContent({
          turns: [{ role: 'user', parts: [{ text }] }],
          turnComplete: message.turnComplete !== false
        });
      } catch (error: any) {
        this.send({ status: 'error', code: 'send_failed', message: String(error?.message || error) });
      }
      return;
    }

    if (type === 'interrupt') {
      // Barge-in is handled by Gemini's automatic VAD when the patient actually
      // speaks. This message tells every client to flush local playback now.
      this.modelSpeaking = false;
      this.send({ interrupted: true, reason: 'client_interrupt' });
      return;
    }

    if (type === 'activitystart' || type === 'activityend') {
      if (!this.session) return;
      try {
        this.session.sendRealtimeInput(
          type === 'activitystart' ? { activityStart: {} } : { activityEnd: {} }
        );
      } catch {
        /* ignore */
      }
      return;
    }

    if (type === 'audiostreamend') {
      if (!this.session) return;
      try {
        this.session.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        /* ignore */
      }
      return;
    }

    const audio = typeof message.audio === 'string' ? message.audio : typeof message.data === 'string' ? message.data : null;
    if (audio) {
      this.forwardAudio(audio);
    }
  }

  private forwardAudio(base64: string): void {
    if (!base64 || base64.length < 8) return;
    if (!this.session) {
      this.pendingAudio.push(base64);
      if (this.pendingAudio.length > MAX_PENDING_AUDIO_CHUNKS) {
        this.pendingAudio.splice(0, this.pendingAudio.length - MAX_PENDING_AUDIO_CHUNKS);
      }
      return;
    }
    this.sendAudioToGemini(base64);
  }

  private sendAudioToGemini(base64: string): void {
    if (!this.session) return;
    try {
      this.session.sendRealtimeInput({
        audio: { data: base64, mimeType: 'audio/pcm;rate=16000' }
      });
    } catch (error: any) {
      console.warn(`[live:${this.sessionId}] sendRealtimeInput failed:`, error?.message);
    }
  }

  // -------------------------------------------------------------------------
  // Reconnection helpers
  // -------------------------------------------------------------------------

  private invalidateSessionForReconnect(reason: string): void {
    if (this.reconnecting) return;

    this.clearSessionRotation();
    const old = this.session;
    this.session = null;
    this.modelSpeaking = false;
    this.generation += 1; // invalidate callbacks from the old session

    if (old) {
      try {
        old.close();
      } catch {
        /* ignore */
      }
    }

    this.scheduleReconnect(reason, 0);
  }

  // -------------------------------------------------------------------------
  // Output + teardown
  // -------------------------------------------------------------------------

  private send(payload: Record<string, unknown>): void {
    if (this.client.readyState !== WsWebSocket.OPEN) return;
    try {
      this.client.send(JSON.stringify(payload));
    } catch (error: any) {
      console.warn(`[live:${this.sessionId}] client send failed:`, error?.message);
    }
  }

  close(notifyClient = false): void {
    if (this.closedByClient) return;
    this.closedByClient = true;
    metrics.activeSessions = Math.max(0, metrics.activeSessions - 1);

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.heartbeat) {
      clearInterval(this.heartbeat);
      this.heartbeat = null;
    }
    this.clearSessionRotation();

    const session = this.session;
    this.session = null;
    this.generation += 1;

    if (session) {
      try {
        session.close();
      } catch {
        /* ignore */
      }
    }

    if (notifyClient && this.client.readyState === WsWebSocket.OPEN) {
      try {
        this.client.close(1000, 'session ended');
      } catch {
        /* ignore */
      }
    }

    console.log(`[live:${this.sessionId}] closed`);
  }
}

function summarizeToolOutcome(outcome: ToolOutcome): Record<string, unknown> {
  const summary: Record<string, unknown> = { status: outcome.status };
  if (typeof outcome.foundCount === 'number') summary.foundCount = outcome.foundCount;
  if (typeof outcome.interactionsCount === 'number') summary.interactionsCount = outcome.interactionsCount;
  if (Array.isArray(outcome.recommendedMedicines)) {
    summary.recommendedCount = outcome.recommendedMedicines.length;
  }
  if (Array.isArray(outcome.missingFields)) summary.missingFields = outcome.missingFields;
  if (typeof outcome.reportId === 'string') summary.reportId = outcome.reportId;
  if (typeof outcome.isEmergency === 'boolean') summary.isEmergency = outcome.isEmergency;
  return summary;
}

// ---------------------------------------------------------------------------
// WebSocket server attachment
// ---------------------------------------------------------------------------

let attached = false;

export function attachLiveVoiceServer(server: http.Server): WebSocketServer {
  const wss = new WebSocketServer({ noServer: true });

  // Authenticate before the WebSocket handshake so unauthenticated clients get
  // a proper HTTP 401/403/503/429 and never reach the agent code.
  server.on('upgrade', (request: IncomingMessage, socket, head) => {
    let url: URL;
    try {
      url = new URL(request.url || '/', 'http://localhost');
    } catch {
      socket.destroy();
      return;
    }

    if (url.pathname !== LIVE_PATH) {
      socket.destroy();
      return;
    }

    socket.on('error', () => {
      /* client aborted during the handshake */
    });

    const auth = authenticateWebSocketUpgrade(request, url);
    if (!auth.ok) {
      console.warn(
        `[live] rejected unauthenticated upgrade from ${request.socket.remoteAddress || 'unknown'} (${auth.code})`
      );
      rejectWebSocketUpgrade(socket, auth.status, auth.code, auth.message);
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws: WsWebSocket) => {
      (ws as WsWebSocket & { __drDawaAuthMode?: string }).__drDawaAuthMode = auth.mode;
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (socket: WsWebSocket) => {
    const authMode = (socket as WsWebSocket & { __drDawaAuthMode?: string }).__drDawaAuthMode || 'unknown';
    console.log(`[live] client authenticated (mode=${authMode})`);
    const ai = createLiveClient();
    const session = new LiveVoiceSession(socket, ai);
    void session.start();
  });

  wss.on('error', (error) => {
    console.error('[live] WebSocket server error:', error?.message);
  });

  attached = true;
  console.log(
    `[live] Dr. Dawa real-time voice agent attached at ${LIVE_PATH} (models: ${resolveLiveModelCandidates().join(' → ')}, voice: ${LIVE_VOICE}, rotate=${SESSION_ROTATE_MS ? `${Math.round(SESSION_ROTATE_MS / 1000)}s` : 'off'})`
  );
  return wss;
}

export function isLiveVoiceServerAttached(): boolean {
  return attached;
}
