import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Ambulance,
  ArrowLeft,
  Check,
  Database,
  Headphones,
  Keyboard,
  Loader2,
  LockKeyhole,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  PhoneOff,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Waves,
  X
} from 'lucide-react';
import { VoiceVisualizer } from './VoiceVisualizer.tsx';
import {
  useDrDawaLive,
  type BrowserSessionInfo,
  type TranscriptItem,
  type UiError,
  type VoiceStatus
} from './useDrDawaLive.ts';
import './voice.css';

const STATUS_TEXT: Record<VoiceStatus, string> = {
  boot: 'بنجهّز التجربة…',
  'needs-pairing': 'التابلت محتاج تجهيز',
  idle: 'جاهز للاستشارة',
  connecting: 'بنوصّل الصوت…',
  listening: 'د. دواء بيسمعك',
  thinking: 'د. دواء بيراجع المعلومات',
  speaking: 'د. دواء بيتكلم',
  reconnecting: 'بنعيد الاتصال…',
  ended: 'الجلسة انتهت',
  error: 'حصلت مشكلة'
};

const STATUS_HEADLINE: Record<VoiceStatus, string> = {
  boot: 'بنجهّز التجربة',
  'needs-pairing': 'التابلت محتاج تجهيز',
  idle: 'جاهز أساعدك',
  connecting: 'بنوصّل الصوت',
  listening: 'اتفضل، اتكلم',
  thinking: 'بستنى لحظة',
  speaking: 'برد عليك',
  reconnecting: 'بنرجع الاتصال',
  ended: 'الجلسة انتهت',
  error: 'حصلت مشكلة'
};

const STATUS_HINT: Record<VoiceStatus, string> = {
  boot: 'لحظة واحدة…',
  'needs-pairing': 'أدخل رمز تجهيز الجهاز مرة واحدة.',
  idle: 'ابدأ محادثة صوتية طبيعية بالعامية المصرية.',
  connecting: 'بنفتح المايك ونربط جلسة Gemini Live.',
  listening: 'اسأل عن أي دواء أو عرض، وأنا هساعدك خطوة بخطوة.',
  thinking: 'بيدور في قاعدة الأدوية المصرية قبل ما يرد.',
  speaking: 'تقدر تقاطعني في أي وقت — اسكتني واتكلم.',
  reconnecting: 'بنحافظ على المحادثة، استنى لحظة.',
  ended: 'نتمنى لك الشفاء. تقدر تبدأ جلسة جديدة.',
  error: 'راجع الرسالة تحت وحاول تاني.'
};

function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, '0');
  const rest = (seconds % 60).toString().padStart(2, '0');
  return `${minutes}:${rest}`;
}

function statusDotClass(status: VoiceStatus): string {
  if (status === 'speaking') return 'dawa-dot dawa-dot--speaking';
  if (status === 'thinking' || status === 'reconnecting' || status === 'needs-pairing') return 'dawa-dot dawa-dot--thinking';
  if (status === 'error') return 'dawa-dot dawa-dot--error';
  return 'dawa-dot';
}

function formatTranscriptTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
}

const BrandMark: React.FC<{ compact?: boolean }> = ({ compact = false }) => (
  <div className="flex items-center gap-3">
    <div
      className={`relative grid place-items-center rounded-full border border-[#5eead4]/35 bg-[#5eead4]/10 ${
        compact ? 'h-10 w-10' : 'h-11 w-11'
      }`}
    >
      <span className="font-[Cairo] text-xl font-extrabold leading-none text-[#eafffa]">د</span>
      <span className="absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border border-[#04110f] bg-[#f6c76b]" />
    </div>
    <div className="leading-tight">
      <div className="font-[Cairo] text-[17px] font-extrabold tracking-tight text-[#f5fffc]">د. دواء</div>
      <div className="dawa-eyebrow mt-1 text-[9px] text-[#5eead4]/70">VOICE PHARMACIST</div>
    </div>
  </div>
);

const Orb: React.FC<{
  status: VoiceStatus;
  engineRef: React.MutableRefObject<import('./audioEngine.ts').LiveAudioEngine | null>;
  compact?: boolean;
}> = ({ status, engineRef, compact = false }) => (
  <div className={`relative mx-auto aspect-square ${compact ? 'w-[min(66vw,360px)]' : 'w-[min(78vw,430px)]'}`}>
    <VoiceVisualizer status={status} engineRef={engineRef} />
    <div className="absolute inset-[13%]">
      <div className="dawa-orb h-full w-full">
        <div className="dawa-orb-ring" />
        <div className="dawa-orb-ring dawa-orb-ring--slow" />
        <div className="dawa-mark">
          <span className="dawa-mark-ar">د</span>
          <span className="dawa-mark-line" />
          <span className="dawa-mark-en">Dr. Dawa</span>
        </div>
      </div>
    </div>
  </div>
);

const StatusPill: React.FC<{ status: VoiceStatus; muted?: boolean }> = ({ status, muted }) => (
  <div className="dawa-pill" role="status" aria-live="polite">
    <span className={statusDotClass(status)} />
    <span>{muted ? 'المايك مكتوم' : STATUS_TEXT[status]}</span>
  </div>
);

const TrustChip: React.FC<{ icon: React.ReactNode; children: React.ReactNode }> = ({ icon, children }) => (
  <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.035] px-3.5 py-2 text-[11px] text-white/65">
    <span className="text-[#5eead4]">{icon}</span>
    <span>{children}</span>
  </div>
);

const ErrorPanel: React.FC<{ error: UiError; onRetry: () => void; compact?: boolean }> = ({ error, onRetry, compact = false }) => (
  <div className={`dawa-glass mx-auto w-full ${compact ? 'max-w-md p-5' : 'max-w-xl p-6 sm:p-8'} rounded-3xl text-center`}>
    <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-rose-300/20 bg-rose-400/10 text-rose-200">
      <X className="h-5 w-5" />
    </div>
    <h3 className="mt-4 font-[Cairo] text-xl font-bold text-white">{error.message}</h3>
    {error.hint && <p className="dawa-body mt-2 text-[13px]">{error.hint}</p>}
    <div className="mt-5 flex flex-wrap justify-center gap-2.5">
      {error.retryable && (
        <button type="button" onClick={onRetry} className="dawa-control px-5 text-sm font-bold">
          <RotateCcw className="h-4 w-4 text-[#5eead4]" />
          حاول تاني
        </button>
      )}
      {!error.retryable && (
        <div className="dawa-pill border-amber-200/15 bg-amber-200/[0.06] text-amber-100/80">
          <LockKeyhole className="h-3.5 w-3.5" />
          محتاج تدخل المسؤول
        </div>
      )}
    </div>
  </div>
);

const PairingPanel: React.FC<{
  session: BrowserSessionInfo | null;
  onPair: (code: string) => Promise<{ ok: boolean; message?: string }>;
  onStart: () => void;
}> = ({ session, onPair, onStart }) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const configured = session?.pairingConfigured !== false;
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const result = await onPair(code);
    setBusy(false);
    if (result.ok) {
      onStart();
    } else {
      setMessage(result.message || 'تعذّر التجهيز.');
    }
  };

  return (
    <form onSubmit={submit} className="dawa-glass mx-auto w-full max-w-md rounded-3xl p-6 text-center">
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-[#f6c76b]/20 bg-[#f6c76b]/10 text-[#f6c76b]">
        <LockKeyhole className="h-5 w-5" />
      </div>
      <h3 className="mt-4 font-[Cairo] text-xl font-bold text-white">تجهيز التابلت</h3>
      <p className="dawa-body mt-2 text-[13px]">
        {configured
          ? 'أدخل رمز تجهيز الجهاز اللي وفّره المسؤول. هيتطلب مرة واحدة على الجهاز ده.'
          : 'الخادم لسه مش مُعدّ لربط الأجهزة. راجع المسؤول عن تشغيل د. دواء.'}
      </p>
      {configured && (
        <>
          <label htmlFor="pairing-code" className="sr-only">
            رمز تجهيز الجهاز
          </label>
          <input
            id="pairing-code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            inputMode="text"
            autoComplete="one-time-code"
            placeholder="رمز التجهيز"
            className="mt-5 h-14 w-full rounded-2xl border border-white/10 bg-black/20 px-4 text-center font-mono text-lg tracking-[0.3em] text-white outline-none transition focus:border-[#5eead4]/50 focus:ring-2 focus:ring-[#5eead4]/10"
          />
          {message && <p className="mt-3 text-xs text-rose-200">{message}</p>}
          <button type="submit" disabled={busy || !code.trim()} className="dawa-primary mt-4 flex w-full items-center justify-center gap-2 px-5 text-sm">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            تجهيز الجهاز
          </button>
        </>
      )}
      {!configured && (
        <div className="mt-5 rounded-2xl border border-amber-200/15 bg-amber-200/[0.05] p-3 text-right text-[11px] leading-6 text-amber-100/70">
          للمسؤول: اضبط <span className="dawa-mono">LIVE_BROWSER_PAIRING_CODE</span> في بيئة الخادم، أو فعّل وضع الكشك
          الموثوق على نفس النطاق.
        </div>
      )}
    </form>
  );
};

const TranscriptPanel: React.FC<{
  items: TranscriptItem[];
  draftUser: string;
  draftAssistant: string;
  activity: { label: string } | null;
  status: VoiceStatus;
}> = ({ items, draftUser, draftAssistant, activity, status }) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const hasContent = items.length > 0 || Boolean(draftUser) || Boolean(draftAssistant);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const nearBottom = element.scrollHeight - element.scrollTop - element.clientHeight < 180;
    if (nearBottom) {
      element.scrollTo({ top: element.scrollHeight, behavior: 'smooth' });
    }
  }, [items.length, draftUser, draftAssistant, activity]);

  return (
    <section className="dawa-glass flex h-full min-h-0 flex-col overflow-hidden rounded-[28px]">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
        <div className="flex items-center gap-2.5">
          <Waves className="h-4 w-4 text-[#5eead4]" />
          <span className="font-[Cairo] text-sm font-bold text-white/90">المحادثة</span>
        </div>
        <span className="dawa-eyebrow text-[8px] text-white/35">LIVE TRANSCRIPT</span>
      </header>

      <div ref={scrollRef} className="dawa-scroll min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-4">
        {!hasContent && (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center px-6 text-center">
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-[#5eead4]/15 bg-[#5eead4]/[0.06] text-[#5eead4]/70">
              <Headphones className="h-5 w-5" />
            </div>
            <p className="mt-3 font-[Cairo] text-sm font-semibold text-white/75">لسه مفيش كلام</p>
            <p className="mt-1 text-[11px] leading-6 text-white/40">أول ما تبدأ وتتكلم، هتلاقي المحادثة هنا كلمة بكلمة.</p>
          </div>
        )}

        {items.map((item) => (
          <div
            key={item.id}
            className={`rounded-2xl px-4 py-3 ${
              item.role === 'assistant'
                ? 'dawa-bubble-assistant me-5'
                : item.role === 'user'
                  ? 'dawa-bubble-user ms-5'
                  : 'border border-white/8 bg-white/[0.025] text-center'
            }`}
          >
            {item.role !== 'system' && (
              <div className="mb-1.5 flex items-center justify-between gap-3 text-[9px] text-white/35">
                <span className="font-bold text-white/55">{item.role === 'user' ? 'أنت' : 'د. دواء'}</span>
                <span className="dawa-mono">{formatTranscriptTime(item.at)}</span>
              </div>
            )}
            <p className={`whitespace-pre-wrap text-[13px] leading-7 ${item.role === 'assistant' ? 'text-[#e9fffb]/90' : 'text-white/80'}`}>
              {item.text}
            </p>
            {item.interrupted && <p className="mt-1 text-[9px] text-[#f6c76b]/70">تمت المقاطعة</p>}
          </div>
        ))}

        {draftUser && (
          <div className="dawa-bubble-user ms-5 rounded-2xl px-4 py-3">
            <div className="mb-1.5 flex items-center justify-between text-[9px] text-white/35">
              <span className="font-bold text-white/55">أنت</span>
              <span className="text-[#5eead4]/60">بيسمعك…</span>
            </div>
            <p className="dawa-cursor whitespace-pre-wrap text-[13px] leading-7 text-white/80">{draftUser}</p>
          </div>
        )}

        {draftAssistant && (
          <div className="dawa-bubble-assistant me-5 rounded-2xl px-4 py-3">
            <div className="mb-1.5 flex items-center justify-between text-[9px] text-white/35">
              <span className="font-bold text-white/55">د. دواء</span>
              <span className="text-[#5eead4]/60">بيتكلم…</span>
            </div>
            <p className="dawa-cursor whitespace-pre-wrap text-[13px] leading-7 text-[#e9fffb]/90">{draftAssistant}</p>
          </div>
        )}

        {activity && (
          <div className="flex items-center gap-2 rounded-2xl border border-[#f6c76b]/15 bg-[#f6c76b]/[0.055] px-3.5 py-2.5 text-[11px] text-[#f8dda8]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>{activity.label}…</span>
          </div>
        )}
      </div>

      {status === 'speaking' && !draftAssistant && (
        <div className="border-t border-white/8 px-4 py-2.5 text-center text-[10px] text-white/35">تقدر تقاطع د. دواء في أي وقت</div>
      )}
    </section>
  );
};

const EmergencyBanner: React.FC<{ emergency: NonNullable<ReturnType<typeof useDrDawaLive>['emergency']>; onDismiss: () => void }> = ({
  emergency,
  onDismiss
}) => (
  <div role="alert" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl overflow-hidden rounded-3xl border border-rose-300/25 bg-[#2a0a12]/95 shadow-2xl shadow-rose-950/40 backdrop-blur-xl sm:inset-x-6 sm:bottom-6">
    <div className="flex items-start gap-3 p-4 sm:p-5">
      <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-rose-500/15 text-rose-200">
        <Ambulance className="h-5 w-5" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-[Cairo] text-sm font-extrabold text-rose-50">دي علامات طوارئ — متأجلش</p>
            <p className="mt-1 text-[11px] leading-6 text-rose-100/75">
              {emergency.immediateActionAr || 'اتصل بالإسعاف فوراً أو اتجه لأقرب طوارئ.'}
            </p>
          </div>
          <button type="button" onClick={onDismiss} aria-label="إخفاء التحذير" className="rounded-full p-1.5 text-rose-200/60 hover:bg-white/5 hover:text-rose-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        {emergency.warningSigns?.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {emergency.warningSigns.slice(0, 4).map((sign) => (
              <span key={sign} className="rounded-full border border-rose-200/15 bg-rose-200/[0.06] px-2.5 py-1 text-[9px] text-rose-100/70">
                {sign}
              </span>
            ))}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          <a href="tel:123" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-rose-500 px-4 text-xs font-bold text-white">
            <Ambulance className="h-3.5 w-3.5" />
            اتصل بـ 123
          </a>
          <span className="inline-flex min-h-10 items-center rounded-full border border-rose-200/15 px-3 text-[10px] text-rose-100/55">
            {emergency.emergencyContact || 'هيئة الإسعاف المصرية: 123'}
          </span>
        </div>
      </div>
    </div>
  </div>
);

export const DrDawaVoiceApp: React.FC = () => {
  const voice = useDrDawaLive();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showText, setShowText] = useState(false);
  const [textValue, setTextValue] = useState('');

  const isSessionVisible = useMemo(
    () =>
      ['connecting', 'listening', 'thinking', 'speaking', 'reconnecting'].includes(voice.status) ||
      (voice.status === 'error' && voice.transcript.length > 0),
    [voice.status, voice.transcript.length]
  );

  const isBusy = voice.status === 'connecting' || voice.status === 'boot';
  const showPairing = voice.status === 'needs-pairing' || (voice.session?.authRequired === true && voice.session?.paired === false);
  const showError = Boolean(voice.error) && !isSessionVisible;

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      /* browser may block fullscreen */
    }
  };

  const submitText = (event: React.FormEvent) => {
    event.preventDefault();
    if (voice.sendText(textValue)) {
      setTextValue('');
    }
  };

  return (
    <div dir="rtl" className={`dawa-shell flex flex-col ${isSessionVisible ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'}`}>
      <div className="dawa-aurora" aria-hidden="true" />

      <header className="dawa-safe-top relative z-10 flex items-center justify-between gap-3 px-5 py-4 sm:px-8 lg:px-12">
        <BrandMark compact={isSessionVisible} />

        <div className="flex items-center gap-2">
          {!isSessionVisible && (
            <div className="dawa-pill hidden sm:inline-flex">
              <span className="dawa-dot" />
              <span>مصمم للتابلت</span>
            </div>
          )}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="dawa-control h-11 min-h-11 w-11 p-0"
            aria-label={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
            title={isFullscreen ? 'الخروج من ملء الشاشة' : 'ملء الشاشة'}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </header>

      <main className={`relative z-10 flex min-h-0 flex-1 flex-col px-5 sm:px-8 lg:px-12 ${isSessionVisible ? 'pb-[max(0.5rem,env(safe-area-inset-bottom))]' : 'pb-6'}`}>
        {!isSessionVisible && (
          <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col justify-center py-4 lg:py-8">
            <div className="grid items-center gap-8 lg:grid-cols-[1.08fr_0.92fr] lg:gap-12">
              <div className="order-2 text-center lg:order-1 lg:text-start">
                <div className="dawa-eyebrow flex items-center justify-center gap-3 lg:justify-start">
                  <span className="h-px w-8 bg-[#5eead4]/40" />
                  صيدلية ذكية · صوت مباشر
                  <span className="h-px w-8 bg-[#5eead4]/40" />
                </div>

                <h1 className="dawa-title mt-4 text-[clamp(2.5rem,6.5vw,5.4rem)]">
                  د. دواء معاك.
                  <br />
                  <span className="text-[#5eead4]">اسأل براحتك.</span>
                </h1>

                <p className="dawa-body mx-auto mt-5 max-w-xl text-[14px] sm:text-[15px] lg:mx-0 lg:max-w-lg">
                  استشارة صوتية حقيقية بالعامية المصرية. اتكلم بشكل طبيعي، اسأل عن دواء أو عرض، واقاطع د. دواء في أي لحظة.
                </p>

                {showPairing && <div className="mt-6"><PairingPanel session={voice.session} onPair={voice.pair} onStart={() => void voice.start()} /></div>}

                {!showPairing && showError && voice.error && (
                  <div className="mt-6">
                    <ErrorPanel error={voice.error} onRetry={voice.retry} />
                  </div>
                )}

                {!showPairing && !showError && (
                  <>
                    <div className="mt-7 flex flex-col items-center gap-3 sm:flex-row sm:justify-center lg:justify-start">
                      <button
                        type="button"
                        onClick={() => void voice.start()}
                        disabled={isBusy}
                        className="dawa-primary flex w-full items-center justify-center gap-3 whitespace-nowrap px-7 text-[15px] sm:w-auto"
                      >
                        {isBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className="h-5 w-5" />}
                        {isBusy ? 'بنجهّز المايك…' : voice.status === 'ended' ? 'ابدأ جلسة جديدة' : 'ابدأ المحادثة'}
                        {!isBusy && <ArrowLeft className="h-4 w-4 opacity-60" />}
                      </button>
                      <div className="flex shrink-0 items-center justify-center gap-2 whitespace-nowrap text-[10px] text-white/35">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#5eead4]/60" />
                        <span>مفتاح Gemini محفوظ على الخادم فقط</span>
                      </div>
                    </div>

                    <div className="mt-7 flex flex-wrap justify-center gap-2 lg:justify-start">
                      <TrustChip icon={<Database className="h-3.5 w-3.5" />}>27,617 دواء مصري</TrustChip>
                      <TrustChip icon={<Stethoscope className="h-3.5 w-3.5" />}>أسئلة توضيحية قبل أي نصيحة</TrustChip>
                      <TrustChip icon={<LockKeyhole className="h-3.5 w-3.5" />}>جلسة صوتية آمنة</TrustChip>
                    </div>

                    <p className="mt-6 max-w-lg text-[10px] leading-6 text-white/30">
                      د. دواء مساعد صيدلي تثقيفي، مش بديل عن الطبيب أو الصيدلي. في حالات ألم الصدر أو ضيق النفس الشديد، اتصل بـ 123 فوراً.
                    </p>
                  </>
                )}
              </div>

              <div className="order-1 lg:order-2">
                <Orb status={voice.status === 'boot' ? 'idle' : voice.status} engineRef={voice.audioEngine} />
                <div className="mt-2 flex justify-center">
                  <div className="dawa-pill">
                    <span className="dawa-dot" />
                    <span>جلسة صوتية مباشرة · Gemini Live</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {isSessionVisible && (
          <div className="mx-auto flex min-h-0 w-full max-w-7xl flex-1 flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <StatusPill status={voice.status} muted={voice.muted} />
                {voice.status === 'reconnecting' && (
                  <span className="dawa-pill border-amber-200/15 text-amber-100/70">
                    <Loader2 className="h-3 w-3 animate-spin" />
                    محاولة {voice.reconnectAttempt || 1}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 text-[10px] text-white/35">
                <span className="dawa-mono rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1">{formatDuration(voice.elapsed)}</span>
                <span className="hidden items-center gap-1.5 sm:flex">
                  <Sparkles className="h-3 w-3 text-[#f6c76b]/70" />
                  {voice.model ? 'Gemini Live' : 'بيتصل…'}
                </span>
              </div>
            </div>

            {voice.error && (
              <div className="mx-auto w-full max-w-xl shrink-0">
                <ErrorPanel error={voice.error} onRetry={voice.retry} compact />
              </div>
            )}

            <div className="grid min-h-0 flex-1 auto-rows-fr gap-3 lg:auto-rows-auto lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px]">
              <section className="flex min-h-0 flex-col items-center justify-center overflow-hidden rounded-[28px] border border-white/[0.08] bg-white/[0.02] px-4 py-4 sm:px-6">
                <Orb status={voice.status} engineRef={voice.audioEngine} compact />

                <div className="mt-1 text-center">
                  <h2 className="font-[Cairo] text-xl font-extrabold text-white sm:text-2xl">{STATUS_HEADLINE[voice.status]}</h2>
                  <p className="dawa-body mx-auto mt-1.5 max-w-md text-[12px] sm:text-[13px]">{STATUS_HINT[voice.status]}</p>
                </div>

                <div className="mt-4 flex w-full max-w-md flex-wrap items-center justify-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={voice.toggleMute}
                    aria-pressed={voice.muted}
                    className={`dawa-control min-w-[58px] flex-col gap-1 px-3 text-[9px] font-bold ${
                      voice.muted ? 'border-[#f6c76b]/40 bg-[#f6c76b]/15 text-[#f8dda8]' : ''
                    }`}
                    title={voice.muted ? 'إلغاء كتم المايك' : 'كتم المايك'}
                  >
                    {voice.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
                    <span>{voice.muted ? 'مكتوم' : 'المايك'}</span>
                  </button>

                  {voice.status === 'speaking' && (
                    <button type="button" onClick={voice.interrupt} className="dawa-control min-h-[58px] gap-2 border-[#7dd3fc]/25 bg-[#7dd3fc]/10 px-4 text-xs font-bold text-[#dff8ff]">
                      <Waves className="h-4 w-4" />
                      قاطعني
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowText((previous) => !previous)}
                    className="dawa-control min-w-[58px] flex-col gap-1 px-3 text-[9px] font-bold"
                    title="استخدم الكتابة"
                  >
                    <Keyboard className="h-5 w-5" />
                    <span>اكتب</span>
                  </button>

                  <button type="button" onClick={voice.end} className="dawa-control dawa-danger min-h-[58px] gap-2 px-5 text-xs font-extrabold">
                    <PhoneOff className="h-4 w-4" />
                    إنهاء
                  </button>
                </div>

                {showText && (
                  <form onSubmit={submitText} className="mt-3 flex w-full max-w-md items-center gap-2">
                    <input
                      value={textValue}
                      onChange={(event) => setTextValue(event.target.value)}
                      placeholder="اكتب سؤالك هنا… والرد هيجيلك بالصوت"
                      className="h-12 min-w-0 flex-1 rounded-2xl border border-white/10 bg-black/20 px-4 text-[12px] text-white outline-none placeholder:text-white/25 focus:border-[#5eead4]/40 focus:ring-2 focus:ring-[#5eead4]/10"
                      aria-label="اكتب سؤالك"
                    />
                    <button type="submit" className="dawa-control h-12 min-h-12 w-12 shrink-0 p-0" aria-label="إرسال">
                      <Send className="h-4 w-4 text-[#5eead4]" />
                    </button>
                  </form>
                )}
              </section>

              <div className="min-h-[220px] lg:h-full lg:min-h-0">
                <TranscriptPanel
                  items={voice.transcript}
                  draftUser={voice.draftUser}
                  draftAssistant={voice.draftAssistant}
                  activity={voice.activity}
                  status={voice.status}
                />
              </div>
            </div>
          </div>
        )}

      </main>

      <footer className="relative z-10 hidden items-center justify-between px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-[9px] text-white/25 sm:flex sm:px-8 lg:px-12">
        <span>مساعد صيدلي تثقيفي · مش بديل عن الطبيب أو الصيدلي</span>
        <span className="flex items-center gap-4">
          <span className="flex items-center gap-1.5"><ShieldCheck className="h-3 w-3" /> المفتاح على الخادم</span>
          <span className="flex items-center gap-1.5"><Headphones className="h-3 w-3" /> يُفضّل استخدام سماعات</span>
        </span>
      </footer>

      {voice.emergency && <EmergencyBanner emergency={voice.emergency} onDismiss={voice.dismissEmergency} />}
    </div>
  );
};
