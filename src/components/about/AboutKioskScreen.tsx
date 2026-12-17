import React from 'react';
import {
  Info,
  Cpu,
  Layers,
  Radio,
  Camera,
  Printer,
  Mic,
  ShieldCheck,
  Award,
  Sparkles,
  Database,
  ExternalLink,
  CheckCircle2
} from 'lucide-react';

interface AboutKioskScreenProps {
  systemMode: 'live' | 'demo';
  kioskMode: boolean;
  onToggleKiosk: () => void;
}

export const AboutKioskScreen: React.FC<AboutKioskScreenProps> = ({
  systemMode,
  kioskMode,
  onToggleKiosk
}) => {
  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-8 bg-slate-50/70 pb-24 md:pb-8">
      {/* Hero Header */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 md:p-8 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
              <Award className="w-4 h-4" />
              <span>مشروع تخرج جامعي متميز · هندسة الحاسبات ونظم الذكاء الاصطناعي</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-bold text-slate-900 tracking-tight">
              مشروع كشك د. دواء (Dr. Dawa Smart Kiosk)
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              منظومة صيدلانية ذكية متكاملة مصممة للعمل داخل الصيدليات والمستشفيات العامة والجامعية.
              تهدف إلى تقليل الأخطاء الدوائية، توعية المرضى، وتخفيف الضغط عن الصيادلة عبر التفاعل الصوتي الحي والرؤية الحاسوبية.
            </p>
          </div>

          <div className="flex flex-col items-center p-4 rounded-2xl bg-slate-900 text-white text-center shrink-0 w-60 space-y-2">
            <span className="text-xs text-slate-400">حالة العتاد والنظام</span>
            <span className={`text-sm font-bold ${systemMode === 'live' ? 'text-teal-400' : 'text-amber-400'}`}>
              {systemMode === 'live' ? 'نظام حي (Live Cloud AI)' : 'الوضع التوضيحي المعتمد'}
            </span>
            <button
              onClick={onToggleKiosk}
              className="w-full mt-2 py-2 px-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 text-xs font-bold transition-colors"
            >
              {kioskMode ? 'إلغاء ملء الشاشة' : 'تفعيل واجهة الكشك'}
            </button>
          </div>
        </div>
      </div>

      {/* Hardware Architecture Grid (Touchscreen, Mic, Speaker, Camera, Scanner, Printer) */}
      <div className="space-y-4">
        <div>
          <h3 className="font-bold text-slate-900 text-lg">مكونات العتاد الذكي لكشك الصيدلية (Hardware Architecture)</h3>
          <p className="text-xs text-slate-500">تم تصميم البرمجية لتتكامل مباشرة مع وحدات الإدخال والإخراج المادية للكشك:</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[
            {
              title: 'شاشة اللمس التفاعلية (Touchscreen)',
              desc: 'شاشة قياس 21.5 بوصة عالية الاستجابة بأزرار لمس كبيرة وألوان عالية التباين مناسبة لجميع الفئات العمرية.',
              icon: Radio,
              specs: '1080p Capacitive Multi-touch'
            },
            {
              title: 'منظومة المايكروفون الاتجاهي (Microphone Array)',
              desc: 'لاقط صوتي مع ميزة إلغاء الضوضاء (Noise Suppression) لالتقاط حديث المريض بوضوح داخل الصيدلية المزدحمة.',
              icon: Mic,
              specs: '16kHz Audio Stream, Echo Cancellation'
            },
            {
              title: 'مكبرات الصوت السريرية (Stereo Speakers)',
              desc: 'نظام صوتي مجسم لنطق الردود الصيدلانية بلهجة عربية مصرية واضحة ومخارج حروف دقيقة.',
              icon: Cpu,
              specs: '24kHz Low-latency PCM Streaming'
            },
            {
              title: 'كاميرا فحص ورؤية العبوات (OCR Camera)',
              desc: 'كاميرا موجهة لمنطقة المسح الضوئي لالتقاط صور علب الأدوية والتعرف على الأسماء والمكونات الفعالة بالذكاء الاصطناعي.',
              icon: Camera,
              specs: 'Full HD Macro Lens + LED Ring'
            },
            {
              title: 'طابعة الإيصالات والتقارير الحرارية (Printer)',
              desc: 'طابعة حرارية سريعة لطباعة التقرير الصيدلاني والتوصيات والجرعات فور انتهاء الاستشارة مع باركود المراجعة.',
              icon: Printer,
              specs: '80mm Thermal Receipt & A4 Laser Ready'
            },
            {
              title: 'قاعدة البيانات الدوائية الآمنة (Local Database)',
              desc: 'قاعدة بيانات محلية سريعة مطابقة لدلائل هيئة الدواء المصرية (EDA) لفحص التفاعلات وتسكين الأعراض.',
              icon: Database,
              specs: 'Verified Local Monographs & Cross-Checker'
            }
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <div key={idx} className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-2 shadow-xs text-right">
                <div className="flex items-center justify-between">
                  <div className="p-2.5 rounded-xl bg-teal-50 text-teal-700">
                    <Icon className="w-5 h-5" />
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 bg-slate-50 px-2 py-0.5 rounded">
                    {item.specs}
                  </span>
                </div>
                <h4 className="font-bold text-slate-900 text-sm">{item.title}</h4>
                <p className="text-xs text-slate-500 leading-relaxed">{item.desc}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Safety & Medical Ethics Protocol */}
      <div className="bg-white rounded-3xl border border-slate-200/80 p-6 md:p-8 space-y-4 shadow-sm">
        <h3 className="font-bold text-slate-900 text-lg flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-teal-600" />
          <span>ميثاق الأمان الطبي والذكاء الاصطناعي المسؤول</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-700 leading-relaxed">
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/60 space-y-1.5">
            <h5 className="font-bold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-teal-600" />
              <span>عدم التشخيص المستقل</span>
            </h5>
            <p>
              النظام لا يقوم بتشخيص الأمراض أو استبدال الفحص السريري من قبل الطبيب المعالج، بل يجمع الأعراض ويقدم خيارات استرشادية فقط.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/60 space-y-1.5">
            <h5 className="font-bold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-teal-600" />
              <span>بروتوكول الطوارئ والأعراض الحرجة</span>
            </h5>
            <p>
              عند رصد أي علامات خطورة مثل ألم الصدر الشديد أو صعوبة التنفس، يتم تحويل المريض فورياً لطلب الإسعاف 123 وقسم الطوارئ.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/60 space-y-1.5">
            <h5 className="font-bold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-teal-600" />
              <span>استدعاء الأدوات للحقائق الموثقة</span>
            </h5>
            <p>
              يستخدم الوكيل الذكي استدعاء الأدوات (Tool Calling) للرجوع لقاعدة البيانات الدوائية قبل الإجابة عن أي معلومة دوائية حساسة.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/60 space-y-1.5">
            <h5 className="font-bold text-slate-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-teal-600" />
              <span>حماية خصوصية بيانات المرضى</span>
            </h5>
            <p>
              لا يتم تخزين أي بيانات سرية أو تسجيلات صوتية للمرضى، ويتم تشغيل جميع العمليات بأعلى معايير الأمان والشفافية.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
