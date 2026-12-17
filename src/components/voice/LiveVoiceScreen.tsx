import React, { useState, useEffect, useRef } from 'react';
import {
  Mic,
  MicOff,
  PhoneOff,
  Volume2,
  VolumeX,
  MessageSquare,
  AlertCircle,
  Radio,
  Sparkles,
  Info,
  RotateCcw
} from 'lucide-react';
import { pcmToBase64, playPcmChunk, getSpeechRecognition, speakArabic } from '../../utils/audioUtils.ts';

type VoiceState = 'idle' | 'connecting' | 'listening' | 'processing' | 'speaking' | 'disconnected' | 'error';

interface LiveVoiceScreenProps {
  onSwitchToChat: () => void;
  systemMode: 'live' | 'demo';
}

export const LiveVoiceScreen: React.FC<LiveVoiceScreenProps> = ({
  onSwitchToChat,
  systemMode
}) => {
  const [voiceState, setVoiceState] = useState<VoiceState>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [liveMode, setLiveMode] = useState<'gemini-live' | 'fallback'>('gemini-live');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [transcripts, setTranscripts] = useState<Array<{ sender: 'user' | 'assistant'; text: string; time: string }>>([
    {
      sender: 'assistant',
      text: 'أهلاً بك في المحادثة الصوتية الحية مع د. دواء. اضغط على زر "بدء المحادثة" وتحدث بحرية.',
      time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
    }
  ]);
  const [volumeLevel, setVolumeLevel] = useState(0);

  // References
  const wsRef = useRef<WebSocket | null>(null);
  const inputAudioCtxRef = useRef<AudioContext | null>(null);
  const outputAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const recognitionRef = useRef<any>(null);
  const cancelSpeechRef = useRef<(() => void) | null>(null);

  // Waveform Visualizer on Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let angle = 0;

    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const centerX = canvas.width / 2;
      const centerY = canvas.height / 2;
      const baseRadius = 80;

      // Color based on state
      let strokeColor = 'rgba(13, 148, 136, 0.8)'; // teal
      if (voiceState === 'speaking') {
        strokeColor = 'rgba(14, 165, 233, 0.9)'; // sky blue
      } else if (voiceState === 'listening') {
        strokeColor = 'rgba(16, 185, 129, 0.9)'; // emerald
      } else if (voiceState === 'processing') {
        strokeColor = 'rgba(245, 158, 11, 0.9)'; // amber
      } else if (voiceState === 'error') {
        strokeColor = 'rgba(239, 68, 68, 0.9)'; // red
      }

      // Draw pulsating concentric rings
      const activePulse = voiceState === 'listening' || voiceState === 'speaking' ? Math.sin(angle) * 15 : 0;
      const currentRadius = baseRadius + activePulse + (volumeLevel * 40);

      // Outer glow circle
      ctx.beginPath();
      ctx.arc(centerX, centerY, currentRadius + 20, 0, 2 * Math.PI);
      ctx.strokeStyle = strokeColor.replace('0.9', '0.2').replace('0.8', '0.15');
      ctx.lineWidth = 4;
      ctx.stroke();

      // Middle frequency waves
      ctx.beginPath();
      const points = 32;
      for (let i = 0; i < points; i++) {
        const theta = (i / points) * 2 * Math.PI;
        const wave = Math.sin(theta * 4 + angle * 2) * (voiceState === 'speaking' || voiceState === 'listening' ? 12 : 3);
        const r = currentRadius + wave;
        const x = centerX + r * Math.cos(theta);
        const y = centerY + r * Math.sin(theta);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 3;
      ctx.stroke();

      angle += 0.05;
      animationFrameRef.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [voiceState, volumeLevel]);

  // Start Voice Session
  const startSession = async () => {
    setErrorMessage(null);
    setVoiceState('connecting');

    try {
      // 1. Request microphone access
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });
      mediaStreamRef.current = stream;

      // 2. Setup AudioContexts (16kHz in, 24kHz out per Gemini Live specs)
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const inputAudioCtx = new AudioCtx({ sampleRate: 16000 });
      const outputAudioCtx = new AudioCtx({ sampleRate: 24000 });
      inputAudioCtxRef.current = inputAudioCtx;
      outputAudioCtxRef.current = outputAudioCtx;
      nextStartTimeRef.current = outputAudioCtx.currentTime;

      // 3. Connect to WebSocket
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/live`;
      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        console.log('Voice WebSocket connected');
        setVoiceState('listening');

        // Setup microphone audio processor
        const source = inputAudioCtx.createMediaStreamSource(stream);
        const processor = inputAudioCtx.createScriptProcessor(4096, 1, 1);
        source.connect(processor);
        processor.connect(inputAudioCtx.destination);

        processor.onaudioprocess = (e) => {
          if (isMuted) return;
          const channelData = e.inputBuffer.getChannelData(0);

          // Calculate volume level for visualizer
          let sum = 0;
          for (let i = 0; i < channelData.length; i++) {
            sum += channelData[i] * channelData[i];
          }
          const rms = Math.sqrt(sum / channelData.length);
          setVolumeLevel(Math.min(1, rms * 5));

          if (ws.readyState === WebSocket.OPEN) {
            const base64 = pcmToBase64(channelData);
            ws.send(JSON.stringify({ audio: base64 }));
          }
        };
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.status === 'connected') {
            if (msg.mode === 'fallback') {
              setLiveMode('fallback');
              // Switch to browser Speech-to-text fallback
              startBrowserFallbackLoop();
            } else {
              setLiveMode('gemini-live');
            }
          }

          if (msg.audio && outputAudioCtxRef.current) {
            setVoiceState('speaking');
            playPcmChunk(outputAudioCtxRef.current, msg.audio, nextStartTimeRef);
          }

          if (msg.interrupted) {
            setVoiceState('listening');
            // Interrupted by user speaking
            if (outputAudioCtxRef.current) {
              nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
            }
          }

          if (msg.outputTranscript) {
            addTranscript('assistant', msg.outputTranscript);
            setVoiceState('speaking');
          }

          if (msg.inputTranscript) {
            addTranscript('user', msg.inputTranscript);
            setVoiceState('processing');
          }
        } catch (e) {
          console.error('Error handling WebSocket message:', e);
        }
      };

      ws.onerror = (err) => {
        console.warn('Live WebSocket error, falling back to speech recognition:', err);
        setLiveMode('fallback');
        startBrowserFallbackLoop();
      };

      ws.onclose = () => {
        console.log('Live WebSocket closed');
        if (voiceState !== 'disconnected') {
          // If closed unexpectedly, trigger fallback
          setLiveMode('fallback');
        }
      };

    } catch (err: any) {
      console.error('Microphone or connection failed:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setErrorMessage('تم رفض إذن الوصول إلى المايكروفون. يرجى تفعيل الإذن من إعدادات المتصفح.');
      } else {
        setErrorMessage('تعذر فتح المايكروفون. سنقوم بالتحويل إلى وضع الاستماع الصوتي البديل.');
      }
      setVoiceState('error');
    }
  };

  // Browser STT & TTS Fallback Engine
  const startBrowserFallbackLoop = () => {
    setLiveMode('fallback');
    setVoiceState('listening');

    const recognition = getSpeechRecognition();
    if (!recognition) {
      setErrorMessage('متصفحك لا يدعم التعرف الصوتي المباشر. يمكنك استخدام المحادثة الكتابية.');
      setVoiceState('error');
      return;
    }

    recognition.lang = 'ar-EG';
    recognition.continuous = true;
    recognition.interimResults = false;

    recognition.onresult = async (event: any) => {
      const lastResultIndex = event.results.length - 1;
      const transcript = event.results[lastResultIndex][0].transcript.trim();

      if (transcript) {
        addTranscript('user', transcript);
        setVoiceState('processing');

        try {
          const res = await fetch('/api/chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message: transcript })
          });
          const data = await res.json();
          const responseText = data.text || 'أهلاً بك! معك د. دواء.';

          addTranscript('assistant', responseText);
          setVoiceState('speaking');

          const cancel = speakArabic(
            responseText,
            () => setVoiceState('listening'),
            () => setVoiceState('listening')
          );
          cancelSpeechRef.current = cancel;
        } catch (e) {
          setVoiceState('listening');
        }
      }
    };

    recognition.onerror = () => {
      setVoiceState('listening');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch (e) {
      // already started
    }
  };

  const addTranscript = (sender: 'user' | 'assistant', text: string) => {
    setTranscripts(prev => [
      ...prev,
      {
        sender,
        text,
        time: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
      }
    ]);
  };

  const handleInterrupt = () => {
    if (cancelSpeechRef.current) {
      cancelSpeechRef.current();
    }
    if (outputAudioCtxRef.current) {
      nextStartTimeRef.current = outputAudioCtxRef.current.currentTime;
    }
    setVoiceState('listening');
  };

  const endSession = () => {
    if (cancelSpeechRef.current) {
      try { cancelSpeechRef.current(); } catch (e) {}
      cancelSpeechRef.current = null;
    }
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch (e) {}
      recognitionRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING) {
          wsRef.current.close();
        }
      } catch (e) {}
      wsRef.current = null;
    }
    if (mediaStreamRef.current) {
      try {
        mediaStreamRef.current.getTracks().forEach(track => track.stop());
      } catch (e) {}
      mediaStreamRef.current = null;
    }
    if (inputAudioCtxRef.current) {
      if (inputAudioCtxRef.current.state !== 'closed') {
        try {
          inputAudioCtxRef.current.close().catch(() => {});
        } catch (e) {}
      }
      inputAudioCtxRef.current = null;
    }
    if (outputAudioCtxRef.current) {
      if (outputAudioCtxRef.current.state !== 'closed') {
        try {
          outputAudioCtxRef.current.close().catch(() => {});
        } catch (e) {}
      }
      outputAudioCtxRef.current = null;
    }

    setVoiceState('disconnected');
    setVolumeLevel(0);
  };

  useEffect(() => {
    return () => {
      endSession();
    };
  }, []);

  const getStateDescription = () => {
    switch (voiceState) {
      case 'idle':
        return 'جاهز لبدء الاستشارة الصوتية';
      case 'connecting':
        return 'جاري الاتصال بنظام الصوت المباشر...';
      case 'listening':
        return 'د. دواء يستمع إليك الآن... تفضل بالكلام';
      case 'processing':
        return 'د. دواء يفكر ويبحث في المعلومات الدوائية...';
      case 'speaking':
        return 'د. دواء يتحدث الآن (يمكنك المقاطعة في أي وقت)';
      case 'disconnected':
        return 'تم إنهاء المحادثة الصوتية';
      case 'error':
        return 'حدث خطأ في الاتصال الصوتي';
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-900 text-white overflow-hidden pb-16 md:pb-0 select-none">
      {/* Voice Mode Header Bar */}
      <div className="px-6 py-3.5 border-b border-slate-800 flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-2.5">
          <span className="w-2.5 h-2.5 rounded-full bg-teal-400 animate-pulse"></span>
          <span className="font-bold text-white text-sm">المحادثة الصوتية التفاعلية</span>
          <span className="text-slate-500">·</span>
          <span className="text-slate-400">
            {liveMode === 'gemini-live' ? 'Gemini 4 Live Native Audio' : 'وضع الصوت الاسترشادي (Fallback Mode)'}
          </span>
        </div>

        <button
          onClick={onSwitchToChat}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition-colors"
        >
          <MessageSquare className="w-3.5 h-3.5 text-teal-400" />
          <span>التبديل إلى المحادثة النصية</span>
        </button>
      </div>

      {/* Main Interactive Voice Visualizer Body */}
      <div className="flex-1 flex flex-col lg:flex-row items-center justify-between p-6 md:p-10 gap-8 overflow-y-auto">
        {/* Left Column: Visualizer & Doctor Avatar */}
        <div className="flex-1 flex flex-col items-center justify-center text-center space-y-6 w-full max-w-lg mx-auto">
          {/* Animated Waveform Canvas Container */}
          <div className="relative flex items-center justify-center">
            <canvas
              ref={canvasRef}
              width={280}
              height={280}
              className="absolute inset-0 pointer-events-none"
            />
            
            {/* Center Doctor Avatar Button */}
            <div className="relative z-10 w-36 h-36 rounded-full overflow-hidden p-1.5 bg-slate-800/80 border-2 border-teal-500/40 shadow-2xl">
              <img
                src="/src/assets/images/dr_dawa_avatar_1797465966242.jpg"
                alt="د. دواء"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover rounded-full"
              />
            </div>
          </div>

          {/* Status Label and State Description */}
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-slate-800 border border-slate-700 text-xs font-medium">
              <span className={`w-2 h-2 rounded-full ${
                voiceState === 'listening' ? 'bg-emerald-400 animate-ping' :
                voiceState === 'speaking' ? 'bg-sky-400 animate-pulse' :
                voiceState === 'processing' ? 'bg-amber-400 animate-spin' :
                'bg-slate-500'
              }`}></span>
              <span>{getStateDescription()}</span>
            </div>

            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              تحدث بالعامية المصرية بحرية حول الأعراض، أسماء الأدوية، التفاعلات، أو الجرعات المصرح بها.
            </p>
          </div>

          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3 rounded-xl bg-red-950/60 border border-red-800 text-xs text-red-300 flex items-center gap-2 text-right">
              <AlertCircle className="w-4 h-4 shrink-0 text-red-400" />
              <span>{errorMessage}</span>
            </div>
          )}

          {/* Large Touch Controls (Kiosk Ready) */}
          <div className="flex items-center justify-center gap-4 pt-2">
            {voiceState === 'idle' || voiceState === 'disconnected' || voiceState === 'error' ? (
              <button
                onClick={startSession}
                className="min-h-[56px] px-8 rounded-2xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-base flex items-center gap-3 shadow-xl shadow-teal-500/20 active:scale-95 transition-all"
              >
                <Mic className="w-6 h-6" />
                <span>بدء المحادثة الصوتية الآن</span>
              </button>
            ) : (
              <>
                {/* Mute Button */}
                <button
                  onClick={() => setIsMuted(!isMuted)}
                  className={`min-h-[50px] min-w-[50px] rounded-2xl flex items-center justify-center border transition-all ${
                    isMuted
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                      : 'bg-slate-800 text-white border-slate-700 hover:bg-slate-700'
                  }`}
                  title={isMuted ? 'إلغاء كتم المايك' : 'كتم المايك'}
                >
                  {isMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                {/* Interrupt Button */}
                {voiceState === 'speaking' && (
                  <button
                    onClick={handleInterrupt}
                    className="min-h-[50px] px-5 rounded-2xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center gap-2 shadow-lg transition-all animate-bounce"
                  >
                    <span>مقاطعة والتحدث الآن</span>
                  </button>
                )}

                {/* End Call Button */}
                <button
                  onClick={endSession}
                  className="min-h-[50px] px-6 rounded-2xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs flex items-center gap-2 shadow-lg transition-all active:scale-95"
                >
                  <PhoneOff className="w-4 h-4" />
                  <span>إنهاء المكالمة</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Right Column: Live Transcript Panel */}
        <div className="w-full lg:w-96 h-80 lg:h-[460px] bg-slate-950/80 rounded-2xl border border-slate-800 flex flex-col shrink-0 overflow-hidden">
          <div className="p-4 border-b border-slate-800/80 flex items-center justify-between text-xs text-slate-400">
            <span className="font-semibold text-slate-200">التفريغ الصوتي الحي (Transcripts)</span>
            <span className="font-mono text-[11px] text-teal-400">LIVE AUDIO SYNC</span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {transcripts.map((t, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl text-xs leading-relaxed ${
                  t.sender === 'user'
                    ? 'bg-slate-800 text-white ml-6 text-right'
                    : 'bg-teal-950/40 border border-teal-800/40 text-teal-100 mr-6 text-right'
                }`}
              >
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1">
                  <span className="font-bold">{t.sender === 'user' ? 'أنت' : 'د. دواء'}</span>
                  <span>{t.time}</span>
                </div>
                <p className="whitespace-pre-wrap">{t.text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
