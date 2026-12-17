import { useCallback, useEffect, useRef, useState } from 'react';
import { LiveAudioEngine } from './audioEngine.ts';

export type VoiceStatus =
  | 'boot'
  | 'needs-pairing'
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'reconnecting'
  | 'ended'
  | 'error';

export type TranscriptRole = 'user' | 'assistant' | 'system' | 'tool';

export interface TranscriptItem {
  id: string;
  role: TranscriptRole;
  text: string;
  at: number;
  interrupted?: boolean;
}

export interface BrowserSessionInfo {
  authRequired: boolean;
  paired: boolean;
  mode: string;
  pairingRequired: boolean;
  pairingConfigured: boolean;
  expiresAt?: string | null;
}

export interface UiError {
  code: string;
  message: string;
  hint?: string;
  retryable: boolean;
}

export interface EmergencyInfo {
  isEmergency?: boolean;
  warningSigns: string[];
  immediateActionAr: string;
  emergencyContact: string;
}

export interface ToolActivity {
  name: string;
  label: string;
  startedAt: number;
}

interface ServerMessage {
  status?: string;
  mode?: string;
  model?: string;
  reason?: string;
  code?: string;
  message?: string;
  messageAr?: string;
  retryable?: boolean;
  audio?: string;
  interrupted?: boolean;
  inputTranscript?: string;
  outputTranscript?: string;
  text?: string;
  turnComplete?: boolean;
  emergency?: EmergencyInfo;
  type?: string;
  name?: string;
  id?: string;
  summary?: Record<string, unknown>;
  pong?: boolean;
}

const TOOL_LABELS: Record<string, string> = {
  search_medicines: 'يبحث في قاعدة الأدوية المصرية',
  get_drug_details: 'يراجع بيانات الدواء',
  check_drug_interactions: 'يتحقق من التفاعلات الدوائية',
  get_otc_recommendations: 'يراجع الخيارات الآمنة بدون وصفة',
  generate_medical_report: 'يجهّز ملخص الاستشارة',
  evaluate_emergency_signs: 'يقيّم علامات الطوارئ'
};

function joinText(existing: string, next: string): string {
  if (!next) return existing;
  if (!existing) return next;
  if (next === existing) return existing;
  // Providers sometimes stream cumulative text and sometimes only the delta.
  if (next.startsWith(existing)) return next;
  if (existing.endsWith(next)) return existing;
  const needsSpace = !/[\s،.!?]$/.test(existing) && !/^[\s،.!?]/.test(next);
  return `${existing}${needsSpace ? ' ' : ''}${next}`;
}

function mapError(code: string | undefined, message: string | undefined): UiError {
  switch (code) {
    case 'missing_api_key':
      return {
        code: 'missing_api_key',
        message: 'الخدمة الصوتية غير مهيأة على الخادم.',
        hint: 'يحتاج المسؤول إلى إضافة GEMINI_API_KEY في بيئة الخادم ثم إعادة التشغيل. لا تضع المفتاح في المتصفح.',
        retryable: false
      };
    case 'auth_failed':
      return {
        code: 'auth_failed',
        message: 'مفتاح Gemini الموجود على الخادم غير مقبول.',
        hint: 'راجع مفتاح GEMINI_API_KEY في إعدادات الخادم.',
        retryable: false
      };
    case 'live_auth_not_configured':
    case 'browser_pairing_not_configured':
      return {
        code: 'setup_required',
        message: 'إعداد الحماية غير مكتمل على الخادم.',
        hint: 'يحتاج المسؤول إلى ضبط LIVE_ACCESS_TOKEN وطريقة وصول التابلت.',
        retryable: false
      };
    case 'browser_not_paired':
      return {
        code: 'browser_not_paired',
        message: 'هذا التابلت غير مُجهّز بعد.',
        hint: 'أدخل رمز تجهيز الجهاز الذي يوفره المسؤول.',
        retryable: false
      };
    case 'too_many_pairing_attempts':
    case 'too_many_auth_failures':
      return {
        code: 'rate_limited',
        message: 'محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.',
        retryable: true
      };
    case 'live_connect_failed':
    case 'connect_failed':
      return {
        code: 'connect_failed',
        message: 'تعذّر الوصول إلى خدمة الصوت الآن.',
        hint: 'تحقق من اتصال الإنترنت، ثم أعد المحاولة.',
        retryable: true
      };
    case 'live_unavailable':
      return {
        code: 'live_unavailable',
        message: 'خدمة الصوت غير متاحة مؤقتاً.',
        hint: 'أعد المحاولة بعد لحظات.',
        retryable: true
      };
    default:
      return {
        code: code || 'voice_error',
        message: message || 'حدث خطأ في الجلسة الصوتية.',
        retryable: true
      };
  }
}

function newId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function useDrDawaLive() {
  const [status, setStatus] = useState<VoiceStatus>('boot');
  const [error, setError] = useState<UiError | null>(null);
  const [session, setSession] = useState<BrowserSessionInfo | null>(null);
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);
  const [draftUser, setDraftUser] = useState('');
  const [draftAssistant, setDraftAssistant] = useState('');
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [emergency, setEmergency] = useState<EmergencyInfo | null>(null);
  const [activity, setActivity] = useState<ToolActivity | null>(null);
  const [model, setModel] = useState<string | null>(null);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const startingRef = useRef(false);
  const pendingAudioRef = useRef<string[]>([]);
  const audioRef = useRef<LiveAudioEngine | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intentionalEndRef = useRef(false);
  const statusRef = useRef<VoiceStatus>('boot');
  const userDraftRef = useRef('');
  const assistantDraftRef = useRef('');
  const startedAtRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const pingRef = useRef<number | null>(null);
  const activityTimerRef = useRef<number | null>(null);
  const drainTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const updateStatus = useCallback((next: VoiceStatus) => {
    statusRef.current = next;
    if (mountedRef.current) setStatus(next);
  }, []);

  const stopTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (pingRef.current !== null) {
      window.clearInterval(pingRef.current);
      pingRef.current = null;
    }
    if (activityTimerRef.current !== null) {
      window.clearTimeout(activityTimerRef.current);
      activityTimerRef.current = null;
    }
    if (drainTimerRef.current !== null) {
      window.clearInterval(drainTimerRef.current);
      drainTimerRef.current = null;
    }
  }, []);

  const closeSocket = useCallback(() => {
    const ws = wsRef.current;
    wsRef.current = null;
    if (ws) {
      try {
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          ws.close(1000, 'client ended');
        }
      } catch {
        /* ignore */
      }
    }
  }, []);

  const stopAudio = useCallback(() => {
    pendingAudioRef.current = [];
    if (audioRef.current) {
      audioRef.current.stop();
      audioRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
  }, []);

  const appendTranscript = useCallback((role: TranscriptRole, text: string, interrupted = false) => {
    const clean = text.trim();
    if (!clean) return;
    setTranscript((previous) => [
      ...previous,
      { id: newId(), role, text: clean, at: Date.now(), interrupted }
    ]);
  }, []);

  const commitUserDraft = useCallback(() => {
    const text = userDraftRef.current.trim();
    if (!text) return;
    userDraftRef.current = '';
    setDraftUser('');
    setTranscript((previous) => [
      ...previous,
      { id: newId(), role: 'user', text, at: Date.now() }
    ]);
  }, []);

  const commitAssistantDraft = useCallback((interrupted = false) => {
    const text = assistantDraftRef.current.trim();
    if (!text) return;
    assistantDraftRef.current = '';
    setDraftAssistant('');
    setTranscript((previous) => [
      ...previous,
      { id: newId(), role: 'assistant', text, at: Date.now(), interrupted }
    ]);
  }, []);

  const clearActivitySoon = useCallback(() => {
    if (activityTimerRef.current !== null) window.clearTimeout(activityTimerRef.current);
    activityTimerRef.current = window.setTimeout(() => {
      if (mountedRef.current) setActivity(null);
    }, 1400);
  }, []);

  const clearDrainTimer = useCallback(() => {
    if (drainTimerRef.current !== null) {
      window.clearInterval(drainTimerRef.current);
      drainTimerRef.current = null;
    }
  }, []);

  const listenAfterPlayback = useCallback(() => {
    clearDrainTimer();
    drainTimerRef.current = window.setInterval(() => {
      if (!audioRef.current?.isPlaying) {
        clearDrainTimer();
        if (statusRef.current === 'speaking') updateStatus('listening');
      }
    }, 160);
  }, [clearDrainTimer, updateStatus]);

  const handleServerMessage = useCallback(
    (message: ServerMessage) => {
      if (!message || typeof message !== 'object') return;

      if (message.status === 'connected') {
        setModel(message.model || null);
        setReconnectAttempt(0);
        if (message.mode === 'fallback') {
          const mapped = mapError('missing_api_key', undefined);
          setError(mapped);
          updateStatus('error');
          return;
        }
        updateStatus('listening');
        return;
      }

      if (message.status === 'connecting') {
        if (statusRef.current !== 'reconnecting') updateStatus('connecting');
        return;
      }

      if (message.status === 'reconnecting') {
        clearDrainTimer();
        audioRef.current?.flush();
        commitUserDraft();
        commitAssistantDraft(true);
        setReconnectAttempt((previous) => previous + 1);
        updateStatus('reconnecting');
        return;
      }

      if (message.status === 'error') {
        clearDrainTimer();
        audioRef.current?.flush();
        const mapped = mapError(message.code, message.messageAr || message.message);
        setError(mapped);
        if (mapped.code === 'live_connect_failed' && message.retryable) {
          updateStatus('reconnecting');
        } else {
          updateStatus('error');
        }
        return;
      }

      if (message.status === 'warning') {
        return;
      }

      if (message.interrupted) {
        clearDrainTimer();
        audioRef.current?.flush();
        commitUserDraft();
        commitAssistantDraft(true);
        setActivity(null);
        updateStatus('listening');
        return;
      }

      if (message.audio) {
        if (statusRef.current === 'error' || statusRef.current === 'needs-pairing' || statusRef.current === 'ended') return;
        clearDrainTimer();
        commitUserDraft();
        audioRef.current?.enqueuePcm(message.audio);
        updateStatus('speaking');
        return;
      }

      if (message.inputTranscript) {
        userDraftRef.current = joinText(userDraftRef.current, message.inputTranscript);
        if (mountedRef.current) setDraftUser(userDraftRef.current);
        if (statusRef.current === 'speaking') updateStatus('listening');
        return;
      }

      if (message.outputTranscript) {
        if (statusRef.current === 'error' || statusRef.current === 'needs-pairing' || statusRef.current === 'ended') return;
        commitUserDraft();
        assistantDraftRef.current = joinText(assistantDraftRef.current, message.outputTranscript);
        if (mountedRef.current) setDraftAssistant(assistantDraftRef.current);
        updateStatus('speaking');
        return;
      }

      if (message.type === 'modelText' && message.text) {
        commitUserDraft();
        assistantDraftRef.current = joinText(assistantDraftRef.current, message.text);
        if (mountedRef.current) setDraftAssistant(assistantDraftRef.current);
        return;
      }

      if (message.type === 'toolCall' && message.name) {
        commitUserDraft();
        setActivity({
          name: message.name,
          label: TOOL_LABELS[message.name] || 'يراجع المعلومات الدوائية',
          startedAt: Date.now()
        });
        updateStatus('thinking');
        return;
      }

      if (message.type === 'toolResult') {
        clearActivitySoon();
        if (statusRef.current === 'thinking') updateStatus('listening');
        return;
      }

      if (message.emergency?.isEmergency) {
        setEmergency(message.emergency);
        return;
      }

      if (message.turnComplete) {
        if (statusRef.current === 'error' || statusRef.current === 'needs-pairing' || statusRef.current === 'ended') return;
        commitUserDraft();
        commitAssistantDraft();
        setActivity(null);
        if (statusRef.current === 'reconnecting') return;
        if (audioRef.current?.isPlaying) {
          // The server finishes its turn before the browser has played the
          // queued audio. Keep the speaking state (and barge-in control) until
          // the local queue drains.
          updateStatus('speaking');
          listenAfterPlayback();
        } else {
          updateStatus('listening');
        }
      }
    },
    [clearActivitySoon, clearDrainTimer, commitAssistantDraft, commitUserDraft, listenAfterPlayback, updateStatus]
  );

  const cleanupSession = useCallback(() => {
    pendingAudioRef.current = [];
    stopTimers();
    closeSocket();
    stopAudio();
    startedAtRef.current = null;
    if (mountedRef.current) {
      setElapsed(0);
      setActivity(null);
    }
  }, [closeSocket, stopAudio, stopTimers]);

  const start = useCallback(async () => {
    if (
      startingRef.current ||
      statusRef.current === 'connecting' ||
      statusRef.current === 'listening' ||
      statusRef.current === 'speaking'
    ) {
      return;
    }
    startingRef.current = true;
    pendingAudioRef.current = [];
    intentionalEndRef.current = false;
    setMuted(false);
    setError(null);
    setEmergency(null);
    setTranscript([]);
    setDraftUser('');
    setDraftAssistant('');
    userDraftRef.current = '';
    assistantDraftRef.current = '';
    updateStatus('connecting');

    try {
      const sessionResponse = await fetch('/api/live/browser/session', {
        method: 'GET',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' }
      });
      if (!sessionResponse.ok) {
        throw new Error(`session HTTP ${sessionResponse.status}`);
      }
      const sessionInfo = (await sessionResponse.json()) as BrowserSessionInfo;
      setSession(sessionInfo);

      if (sessionInfo.authRequired && !sessionInfo.paired) {
        updateStatus('needs-pairing');
        return;
      }

      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError({
          code: 'mic_insecure',
          message: 'المتصفح مش مسموح له بالمايك على العنوان ده.',
          hint: 'افتح الصفحة عبر HTTPS، أو استخدم adb reverse وافتح http://localhost:3000 على التابلت. عنوان الشبكة المحلية http غير آمن للمايك في Chrome.',
          retryable: true
        });
        updateStatus('error');
        return;
      }

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1
          }
        });
      } catch (micError: unknown) {
        const name = (micError as { name?: string })?.name || '';
        const denied = name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError';
        setError({
          code: denied ? 'mic_denied' : 'mic_unavailable',
          message: denied ? 'المتصفح لم يحصل على إذن المايكروفون.' : 'تعذّر تشغيل المايكروفون.',
          hint: denied
            ? 'من إعدادات المتصفح: اسمح بالمايكروفون لهذا الموقع، ثم أعد المحاولة.'
            : 'تأكد أن المايكروفون متصل وغير مستخدم في تطبيق آخر.',
          retryable: true
        });
        updateStatus('error');
        return;
      }

      streamRef.current = stream;
      const audio = new LiveAudioEngine();
      audioRef.current = audio;
      await audio.start(stream, (base64) => {
        const ws = wsRef.current;
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ audio: base64 }));
        } else if (pendingAudioRef.current.length < 100) {
          // Keep roughly the first second of speech while the socket opens.
          pendingAudioRef.current.push(base64);
        }
      });

      let ticket = '';
      let authRequired = true;
      const ticketResponse = await fetch('/api/live/browser/ticket', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: '{}'
      });
      const ticketData = (await ticketResponse.json().catch(() => ({}))) as {
        ticket?: string;
        authRequired?: boolean;
        error?: string;
        message?: string;
      };

      if (ticketResponse.status === 401) {
        setSession((previous) => (previous ? { ...previous, paired: false } : previous));
        updateStatus('needs-pairing');
        stopAudio();
        return;
      }

      if (!ticketResponse.ok) {
        const mapped = mapError(ticketData.error, ticketData.message);
        setError(mapped);
        updateStatus(mapped.code === 'setup_required' ? 'error' : 'error');
        stopAudio();
        return;
      }

      ticket = ticketData.ticket || '';
      authRequired = ticketData.authRequired !== false;

      if (authRequired && !ticket) {
        setError({
          code: 'ticket_missing',
          message: 'تعذّر تجهيز جلسة صوتية آمنة.',
          hint: 'أعد المحاولة. إذا تكرر الخطأ، راجع إعدادات الخادم.',
          retryable: true
        });
        updateStatus('error');
        stopAudio();
        return;
      }

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = new URL(`${protocol}//${window.location.host}/live`);
      if (authRequired) url.searchParams.set('ticket', ticket);

      const ws = new WebSocket(url.toString());
      wsRef.current = ws;

      ws.onopen = () => {
        if (wsRef.current !== ws) return;
        if (intentionalEndRef.current) return;
        startedAtRef.current = Date.now();
        setElapsed(0);
        if (timerRef.current !== null) window.clearInterval(timerRef.current);
        timerRef.current = window.setInterval(() => {
          if (startedAtRef.current) {
            setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
          }
        }, 1000);

        if (pendingAudioRef.current.length > 0) {
          for (const frame of pendingAudioRef.current) {
            if (ws.readyState !== WebSocket.OPEN) break;
            ws.send(JSON.stringify({ audio: frame }));
          }
          pendingAudioRef.current = [];
        }

        if (pingRef.current !== null) window.clearInterval(pingRef.current);
        pingRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
        }, 20000);
      };

      ws.onmessage = (event) => {
        if (wsRef.current !== ws) return;
        try {
          const message = JSON.parse(String(event.data)) as ServerMessage;
          handleServerMessage(message);
        } catch {
          /* ignore malformed frames */
        }
      };

      ws.onerror = () => {
        if (wsRef.current !== ws) return;
        if (intentionalEndRef.current) return;
        setError({
          code: 'socket_error',
          message: 'انقطع اتصال الصوت.',
          hint: 'تحقق من الشبكة ثم أعد المحاولة.',
          retryable: true
        });
        updateStatus('error');
      };

      ws.onclose = () => {
        if (wsRef.current !== ws) return;
        if (intentionalEndRef.current) return;
        if (statusRef.current === 'ended' || statusRef.current === 'error' || statusRef.current === 'needs-pairing') {
          return;
        }
        cleanupSession();
        setError({
          code: 'socket_closed',
          message: 'انتهت الجلسة الصوتية بشكل غير متوقع.',
          hint: 'أعد بدء المحادثة للمتابعة.',
          retryable: true
        });
        updateStatus('error');
      };
    } catch (unexpected: unknown) {
      cleanupSession();
      setError({
        code: 'start_failed',
        message: 'تعذّر بدء الجلسة الصوتية.',
        hint: String((unexpected as { message?: string })?.message || '').slice(0, 160) || undefined,
        retryable: true
      });
      updateStatus('error');
    } finally {
      startingRef.current = false;
    }
  }, [cleanupSession, handleServerMessage, stopAudio, updateStatus]);

  const end = useCallback(() => {
    intentionalEndRef.current = true;
    commitUserDraft();
    commitAssistantDraft(true);
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'end' }));
      } catch {
        /* ignore */
      }
    }
    cleanupSession();
    updateStatus('ended');
  }, [cleanupSession, commitAssistantDraft, commitUserDraft, updateStatus]);

  const retry = useCallback(() => {
    intentionalEndRef.current = true;
    cleanupSession();
    intentionalEndRef.current = false;
    setError(null);
    updateStatus('idle');
    window.setTimeout(() => {
      void start();
    }, 60);
  }, [cleanupSession, start, updateStatus]);

  const toggleMute = useCallback(() => {
    setMuted((previous) => {
      const next = !previous;
      audioRef.current?.setMuted(next);
      const ws = wsRef.current;
      if (ws?.readyState === WebSocket.OPEN) {
        try {
          ws.send(JSON.stringify({ type: next ? 'activityEnd' : 'activityStart' }));
        } catch {
          /* ignore */
        }
      }
      return next;
    });
  }, []);

  const interrupt = useCallback(() => {
    clearDrainTimer();
    audioRef.current?.flush();
    commitUserDraft();
    commitAssistantDraft(true);
    setActivity(null);
    const ws = wsRef.current;
    if (ws?.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'interrupt' }));
      } catch {
        /* ignore */
      }
    }
    updateStatus('listening');
  }, [clearDrainTimer, commitAssistantDraft, commitUserDraft, updateStatus]);

  const pair = useCallback(
    async (code: string): Promise<{ ok: boolean; message?: string }> => {
      const trimmed = code.trim();
      if (!trimmed) return { ok: false, message: 'أدخل رمز التجهيز.' };
      try {
        const response = await fetch('/api/live/browser/pair', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ code: trimmed })
        });
        const data = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
        if (!response.ok) {
          return {
            ok: false,
            message:
              data.error === 'invalid_pairing_code'
                ? 'الرمز غير صحيح. راجع المسؤول.'
                : data.error === 'browser_pairing_not_configured'
                  ? 'الخادم لم يُعدّ للتجهيز بعد.'
                  : data.error === 'too_many_pairing_attempts'
                    ? 'محاولات كثيرة. انتظر 10 دقائق.'
                    : data.message || 'تعذّر تجهيز الجهاز.'
          };
        }
        const refreshed = await fetch('/api/live/browser/session', { credentials: 'same-origin' });
        if (refreshed.ok) setSession((await refreshed.json()) as BrowserSessionInfo);
        updateStatus('idle');
        return { ok: true };
      } catch {
        return { ok: false, message: 'تعذّر الوصول إلى الخادم.' };
      }
    },
    [updateStatus]
  );

  const sendText = useCallback(
    (text: string): boolean => {
      const clean = text.trim();
      if (!clean) return false;
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      try {
        ws.send(JSON.stringify({ type: 'clientContent', text: clean, turnComplete: true }));
      } catch {
        return false;
      }
      commitUserDraft();
      appendTranscript('user', clean);
      updateStatus('thinking');
      return true;
    },
    [appendTranscript, commitUserDraft, updateStatus]
  );

  const dismissEmergency = useCallback(() => setEmergency(null), []);

  useEffect(() => {
    mountedRef.current = true;
    let cancelled = false;

    fetch('/api/live/browser/session', { credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return (await response.json()) as BrowserSessionInfo;
      })
      .then((info) => {
        if (cancelled) return;
        setSession(info);
        updateStatus(info.authRequired && !info.paired ? 'needs-pairing' : 'idle');
      })
      .catch(() => {
        if (cancelled) return;
        setSession(null);
        updateStatus('idle');
      });

    return () => {
      cancelled = true;
      mountedRef.current = false;
      intentionalEndRef.current = true;
      stopTimers();
      closeSocket();
      stopAudio();
    };
  }, [closeSocket, stopAudio, stopTimers, updateStatus]);

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden' && statusRef.current !== 'ended') {
        audioRef.current?.flush();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  return {
    status,
    error,
    session,
    transcript,
    draftUser,
    draftAssistant,
    muted,
    elapsed,
    emergency,
    activity,
    model,
    reconnectAttempt,
    start,
    end,
    retry,
    toggleMute,
    interrupt,
    pair,
    sendText,
    dismissEmergency,
    audioEngine: audioRef
  };
}
