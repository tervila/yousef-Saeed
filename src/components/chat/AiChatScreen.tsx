import React, { useState, useRef, useEffect } from 'react';
import {
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  FileText,
  AlertTriangle,
  CheckCircle2,
  Sparkles,
  RefreshCw,
  PhoneCall,
  Pill,
  ShieldAlert,
  Loader2
} from 'lucide-react';
import { ChatMessage, MedicalReportData } from '../../types/pharmacy.ts';
import { getSpeechRecognition, speakArabic } from '../../utils/audioUtils.ts';

interface AiChatScreenProps {
  initialPrompt?: string;
  onOpenReportModal?: (report: MedicalReportData) => void;
  systemMode: 'live' | 'demo';
}

export const AiChatScreen: React.FC<AiChatScreenProps> = ({
  initialPrompt,
  onOpenReportModal,
  systemMode
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome-msg',
      sender: 'assistant',
      text: 'أهلاً بحضرتك يا فندم! أنا **د. دواء**، مساعدك الصيدلي الذكي.\nأنا هنا لمساعدتك في فهم أدويتك، شرح الجرعات والتحذيرات، فحص التعارضات بين الأدوية، أو الإجابة على أي استفسار صحي.\n\nكيف يمكنني مساعدتك اليوم؟',
      timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      isVerifiedFact: true
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recognitionError, setRecognitionError] = useState<string | null>(null);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const cancelSpeechRef = useRef<(() => void) | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  // Handle initial prompt from Dashboard if present
  useEffect(() => {
    if (initialPrompt && initialPrompt.trim()) {
      handleSendMessage(initialPrompt.trim());
    }
  }, [initialPrompt]);

  // Initialize Speech Recognition
  const startSpeechRecognition = () => {
    setRecognitionError(null);
    const recognition = getSpeechRecognition();

    if (!recognition) {
      setRecognitionError('خاصية التعرف الصوتي غير مدعومة في هذا المتصفح. يرجى استخدام متصفح Chrome أو Edge.');
      return;
    }

    try {
      recognition.lang = 'ar-EG'; // Egyptian Arabic
      recognition.continuous = false;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setIsRecording(true);
      };

      recognition.onresult = (event: any) => {
        let transcript = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInputText(transcript);
      };

      recognition.onerror = (event: any) => {
        console.warn('Speech recognition error:', event.error);
        if (event.error === 'not-allowed') {
          setRecognitionError('يرجى السماح بالوصول إلى المايكروفون في المتصفح لاستخدام الإدخال الصوتي.');
        } else {
          setRecognitionError(`تعذر التقاط الصوت: ${event.error}`);
        }
        setIsRecording(false);
      };

      recognition.onend = () => {
        setIsRecording(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err: any) {
      console.error('Failed to start speech recognition:', err);
      setRecognitionError('حدث خطأ أثناء تشغيل المايكروفون.');
      setIsRecording(false);
    }
  };

  const stopSpeechRecognition = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      setIsRecording(false);
    }
  };

  // Text-To-Speech for assistant responses
  const handleToggleSpeak = (msg: ChatMessage) => {
    if (speakingMessageId === msg.id) {
      if (cancelSpeechRef.current) cancelSpeechRef.current();
      setSpeakingMessageId(null);
      return;
    }

    if (cancelSpeechRef.current) cancelSpeechRef.current();
    setSpeakingMessageId(msg.id);

    const stop = speakArabic(
      msg.text,
      () => setSpeakingMessageId(null),
      () => setSpeakingMessageId(null)
    );
    cancelSpeechRef.current = stop;
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || inputText).trim();
    if (!query || isLoading) return;

    if (isRecording) {
      stopSpeechRecognition();
    }

    const userMessage: ChatMessage = {
      id: 'msg-' + Date.now(),
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
    };

    setMessages(prev => [...prev, userMessage]);
    setInputText('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query,
          history: messages.slice(-6)
        })
      });

      const data = await response.json();

      const assistantMessage: ChatMessage = {
        id: 'msg-' + (Date.now() + 1),
        sender: 'assistant',
        text: data.text || 'عذراً، لم أتمكن من الحصول على إجابة.',
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
        toolCalls: data.toolCalls,
        medicalReport: data.medicalReport,
        emergencyAlert: !!data.emergencyAlert,
        recommendedMedicines: data.recommendedMedicines,
        isVerifiedFact: data.isVerifiedFact
      };

      setMessages(prev => [...prev, assistantMessage]);

      // Automatically open report if returned by tool
      if (data.medicalReport && onOpenReportModal) {
        onOpenReportModal(data.medicalReport);
      }
    } catch (error) {
      console.error('Chat error:', error);
      const errorMessage: ChatMessage = {
        id: 'msg-err-' + Date.now(),
        sender: 'assistant',
        text: 'عذراً، حدث خطأ في الاتصال بالخادم. يرجى المحاولة مرة أخرى.',
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })
      };
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const sampleQuickQuestions = [
    'هل دواء كتافلام يتعارض مع الأسبرين؟',
    'ما هي أقصى جرعة يومية من بنادول إكسترا؟',
    'متى يؤخذ دواء كونكور 5 مجم؟',
    'عندي حموضة وارتجاع، كيف أستعمل كونترولوك 40؟'
  ];

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/70 overflow-hidden pb-16 md:pb-0">
      {/* Chat Header Notice */}
      <div className="bg-white border-b border-slate-200/80 px-6 py-2.5 flex items-center justify-between text-xs shrink-0">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-800">محادثة سريرية تفاعلية</span>
          <span className="text-slate-300">·</span>
          <span className="text-slate-500">اللغة: العربية المصرية والإنجليزية الطبية</span>
        </div>
        <div className="flex items-center gap-2">
          <span className={`px-2 py-0.5 rounded font-mono text-[11px] ${
            systemMode === 'live' ? 'bg-teal-50 text-teal-700' : 'bg-amber-50 text-amber-700'
          }`}>
            {systemMode === 'live' ? 'Gemini 4 Hydrogen Active' : 'Offline / Demo Verified Mode'}
          </span>
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
        {messages.map((msg) => {
          const isUser = msg.sender === 'user';
          return (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {/* Avatar */}
              {!isUser ? (
                <img
                  src="/src/assets/images/dr_dawa_avatar_1797465966242.jpg"
                  alt="د. دواء"
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-xl object-cover ring-2 ring-teal-500/30 shrink-0 shadow-sm mt-1"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-slate-900 text-white font-bold flex items-center justify-center text-xs shrink-0 mt-1 shadow-sm">
                  أنت
                </div>
              )}

              {/* Message Bubble */}
              <div className={`max-w-[85%] md:max-w-2xl space-y-2`}>
                <div
                  className={`p-4 md:p-5 rounded-2xl text-sm leading-relaxed ${
                    isUser
                      ? 'bg-slate-900 text-white rounded-tr-none shadow-sm'
                      : 'bg-white text-slate-800 rounded-tl-none border border-slate-200/80 shadow-sm'
                  }`}
                >
                  {/* Verified fact or emergency pill */}
                  {!isUser && (
                    <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 text-xs">
                      <div className="flex items-center gap-1.5 font-medium">
                        {msg.emergencyAlert ? (
                          <span className="text-red-600 flex items-center gap-1 font-bold">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            تنبيه طوارئ فوري
                          </span>
                        ) : msg.isVerifiedFact ? (
                          <span className="text-teal-700 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            معلومات موثقة من قاعدة بيانات الأدوية
                          </span>
                        ) : (
                          <span className="text-slate-500 flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                            إرشاد صيدلي ذكي
                          </span>
                        )}
                      </div>

                      {/* Read aloud button */}
                      <button
                        onClick={() => handleToggleSpeak(msg)}
                        className="text-slate-400 hover:text-teal-600 p-1 rounded-md transition-colors"
                        title={speakingMessageId === msg.id ? 'إيقاف الصوت' : 'قراءة الرد صوتياً'}
                      >
                        {speakingMessageId === msg.id ? (
                          <VolumeX className="w-4 h-4 text-teal-600 animate-pulse" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  )}

                  {/* Message body text with basic markdown formatting */}
                  <div className="whitespace-pre-wrap font-sans text-[13.5px] md:text-sm">
                    {msg.text}
                  </div>

                  {/* Recommended Medicines 7-Field Cards */}
                  {msg.recommendedMedicines && msg.recommendedMedicines.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-3">
                      <div className="font-bold text-teal-900 text-xs flex items-center gap-1.5">
                        <Pill className="w-4 h-4 text-teal-600" />
                        <span>المستحضرات الدوائية المعتمدة الموصى بها (OTC) من قاعدة البيانات المصرية:</span>
                      </div>
                      {msg.recommendedMedicines.map((med, mIdx) => (
                        <div key={mIdx} className="p-3.5 rounded-2xl bg-teal-50/50 border border-teal-200/70 text-xs space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="font-bold text-slate-900 text-sm">
                                1. {med.brandNameAr} <span className="font-normal font-sans text-slate-600">({med.brandNameEn})</span>
                              </h4>
                              <p className="text-[11px] text-slate-500">
                                2. الاسم العلمي (Generic): <span className="font-medium text-slate-700">{med.genericNameEn}</span>
                              </p>
                            </div>
                            <span className="bg-teal-700 text-white font-mono px-2 py-0.5 rounded-lg text-[11px] font-bold shrink-0">
                              {med.price || 'Not available'}
                            </span>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] bg-white/80 p-2.5 rounded-xl border border-teal-100">
                            <div>
                              <span className="text-slate-400 block">3. المادة الفعالة والتركيز:</span>
                              <span className="font-medium text-slate-800">
                                {med.activeIngredients.map(i => i.nameAr !== 'Not available in database' ? i.nameAr : med.genericNameEn).join(' + ')}
                              </span>
                            </div>
                            <div>
                              <span className="text-slate-400 block">4. الشركة المصنعة (Manufacturer):</span>
                              <span className="font-medium text-slate-800">{med.company || 'Not available in database'}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block">5. الشكل الصيدلاني والعبوة:</span>
                              <span className="font-medium text-slate-800">{med.units || 'Not available in database'}</span>
                            </div>
                            <div>
                              <span className="text-slate-400 block">6. الباركود المعتمد:</span>
                              <span className="font-mono text-slate-700">{med.barcode || 'Not available in database'}</span>
                            </div>
                          </div>

                          {/* Safety information & Reason appropriate */}
                          <div className="text-[11px] space-y-1">
                            <div className="text-amber-900 bg-amber-50 p-2 rounded-lg border border-amber-200/60">
                              <strong>7. المحاذير السريرية وموانع الاستعمال:</strong> {med.warningsAr[0] || 'راجع النشرة الداخلية واستشر الصيدلي'}
                              {med.contraindicationsAr.length > 0 && ` · الموانع: ${med.contraindicationsAr.join('، ')}`}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Tool Call result preview */}
                  {msg.toolCalls && msg.toolCalls.length > 0 && (
                    <div className="mt-3 pt-3 border-t border-slate-100 space-y-1.5 text-xs text-slate-600">
                      <div className="font-semibold text-slate-700 flex items-center gap-1">
                        <Pill className="w-3.5 h-3.5 text-teal-600" />
                        <span>الأدوات الصيدلانية المنفذة:</span>
                      </div>
                      {msg.toolCalls.map((t, idx) => (
                        <div key={idx} className="p-2 rounded-lg bg-slate-50 border border-slate-200/60 font-mono text-[11px]">
                          <span className="text-teal-700 font-bold">{t.name}</span>
                          <span className="text-slate-400 mx-1">→</span>
                          <span className="text-slate-600">{JSON.stringify(t.args)}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Clinical Report Button if present */}
                  {msg.medicalReport && (
                    <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-xs text-slate-500">تم إنشاء تقرير صيدلاني مفصل:</span>
                      <button
                        onClick={() => onOpenReportModal && onOpenReportModal(msg.medicalReport!)}
                        className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold transition-colors"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        <span>معاينة وتحميل التقرير (PDF)</span>
                      </button>
                    </div>
                  )}
                </div>

                <div className={`text-[11px] text-slate-400 px-1 ${isUser ? 'text-left' : 'text-right'}`}>
                  {msg.timestamp}
                </div>
              </div>
            </div>
          );
        })}

        {/* Loading Indicator */}
        {isLoading && (
          <div className="flex items-start gap-3">
            <img
              src="/src/assets/images/dr_dawa_avatar_1797465966242.jpg"
              alt="د. دواء"
              referrerPolicy="no-referrer"
              className="w-10 h-10 rounded-xl object-cover ring-2 ring-teal-500/30 shrink-0 mt-1"
            />
            <div className="p-4 rounded-2xl rounded-tl-none bg-white border border-slate-200 text-sm text-slate-500 flex items-center gap-2 shadow-sm">
              <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
              <span>د. دواء يفحص السجلات الدوائية ويجهز الإجابة...</span>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Recognition Error Banner */}
      {recognitionError && (
        <div className="mx-4 md:mx-6 mb-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 text-red-500" />
            <span>{recognitionError}</span>
          </div>
          <button
            onClick={() => setRecognitionError(null)}
            className="text-red-500 hover:text-red-800 font-bold px-2"
          >
            ✕
          </button>
        </div>
      )}

      {/* Suggested Quick Questions */}
      <div className="px-4 md:px-6 py-2 overflow-x-auto flex items-center gap-2 border-t border-slate-200/60 bg-white/60">
        <span className="text-[11px] text-slate-400 whitespace-nowrap">اقتراحات سريعة:</span>
        {sampleQuickQuestions.map((q, idx) => (
          <button
            key={idx}
            onClick={() => handleSendMessage(q)}
            disabled={isLoading}
            className="text-xs whitespace-nowrap px-3 py-1.5 rounded-full bg-slate-100 hover:bg-teal-50 hover:text-teal-800 text-slate-600 transition-colors border border-slate-200/60 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Input Form with Integrated Arabic Speech-To-Text */}
      <div className="p-4 md:p-6 bg-white border-t border-slate-200 shrink-0">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSendMessage();
          }}
          className="flex items-center gap-2 relative"
        >
          {/* Recording live waveform banner */}
          {isRecording && (
            <div className="absolute -top-12 right-0 left-0 bg-red-500 text-white text-xs py-1.5 px-4 rounded-xl flex items-center justify-between shadow-md animate-pulse">
              <div className="flex items-center gap-2 font-medium">
                <span className="w-2.5 h-2.5 bg-white rounded-full animate-ping"></span>
                <span>جاري الاستماع إليك باللغة العربية... تحدث الآن</span>
              </div>
              <button
                type="button"
                onClick={stopSpeechRecognition}
                className="bg-white/20 hover:bg-white/30 text-white px-2.5 py-0.5 rounded text-[11px]"
              >
                إيقاف التسجيل
              </button>
            </div>
          )}

          {/* Text Input */}
          <div className="relative flex-1">
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="اكتب استفسارك الطبي أو الصيدلي هنا، أو اضغط على المايك للتحدث..."
              disabled={isLoading}
              className="w-full min-h-[50px] pl-12 pr-4 text-sm bg-slate-50 border border-slate-300 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all placeholder:text-slate-400"
            />

            {/* Microphone Icon button inside input */}
            <button
              type="button"
              onClick={isRecording ? stopSpeechRecognition : startSpeechRecognition}
              className={`absolute left-2.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-xl flex items-center justify-center transition-all ${
                isRecording
                  ? 'bg-red-500 text-white animate-pulse'
                  : 'text-slate-500 hover:text-teal-600 hover:bg-slate-200/60'
              }`}
              title={isRecording ? 'إيقاف التسجيل' : 'التحدث بالصوت (Speech-to-Text)'}
            >
              {isRecording ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
          </div>

          {/* Send Button */}
          <button
            type="submit"
            disabled={!inputText.trim() || isLoading}
            className="min-h-[50px] min-w-[50px] rounded-2xl bg-slate-900 text-white hover:bg-teal-600 disabled:opacity-40 disabled:hover:bg-slate-900 flex items-center justify-center transition-all shadow-sm active:scale-95"
            title="إرسال"
          >
            <Send className="w-5 h-5 -rotate-90" />
          </button>
        </form>
      </div>
    </div>
  );
};
