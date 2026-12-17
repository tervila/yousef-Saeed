import React from 'react';
import {
  Mic,
  MessageSquare,
  Search,
  Camera,
  ShieldAlert,
  FileText,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  Sparkles,
  Printer,
  Radio,
  Cpu,
  Clock
} from 'lucide-react';
import { ActivePage } from '../layout/NavigationSidebar.tsx';
import { MEDICINE_DATABASE } from '../../data/medicineDatabase.ts';

interface HomeDashboardProps {
  onNavigate: (page: ActivePage) => void;
  systemMode: 'live' | 'demo';
  onStartConsultationWithPrompt?: (prompt: string) => void;
}

export const HomeDashboard: React.FC<HomeDashboardProps> = ({
  onNavigate,
  systemMode,
  onStartConsultationWithPrompt
}) => {
  const samplePrompts = [
    {
      title: 'استشارة عن الصداع النصفي',
      desc: 'ما هي الجرعة الآمنة لبنادول إكسترا وهل يتعارض مع القهوة؟',
      category: 'مسكنات'
    },
    {
      title: 'فحص تعارض كتافلام مع الأسبرين',
      desc: 'هل يمكن أخذ كتافلام لتسكين ألم الأسنان مع أسبرين السيولة؟',
      category: 'تفاعل دوائي'
    },
    {
      title: 'إرشادات المضاد الحيوي أوجمنتين',
      desc: 'كم مدة كورس علاج أوجمنتين 1 جم وما هي الآثار الجانبية للمعدة؟',
      category: 'مضاد حيوي'
    },
    {
      title: 'تنظيم مواعيد أدوية الضغط والسكري',
      desc: 'متى يؤخذ كونكور وجلوكوفاج بالنسبة للوجبات اليومية؟',
      category: 'أمراض مزمنة'
    }
  ];

  return (
    <div className="flex-1 overflow-y-auto p-4 md:p-8 space-y-8 bg-slate-50/70 pb-24 md:pb-8">
      {/* Hero Welcome Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-slate-900 text-white shadow-xl border border-slate-800">
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/80 to-transparent z-10"></div>
        <img
          src="/src/assets/images/pharmacy_kiosk_1797465967001.jpg"
          alt="كشك الصيدلية الذكي"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-40 mix-blend-overlay"
        />

        <div className="relative z-20 p-6 md:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-2xl space-y-4">
            <div className="flex items-center gap-2 text-xs font-medium text-teal-400">
              <Sparkles className="w-4 h-4" />
              <span>مشروع كشك الصيدلية الذكي التفاعلي · الذكاء الاصطناعي السريري</span>
            </div>
            
            <h2 className="text-2xl md:text-4xl font-bold tracking-tight text-white leading-tight">
              أهلاً بك في كشك <span className="text-teal-400">د. دواء</span>
              <br />
              مساعدك الصيدلي الذكي
            </h2>

            <p className="text-sm md:text-base text-slate-300 leading-relaxed">
              منصة صيدلانية متكاملة تجمع بين البرمجيات الذكية، الرؤية الحاسوبية، وقواعد البيانات الدوائية المعتمدة.
              نساعدك على فهم أدويتك، فحص التفاعلات الخطيرة، وقراءة علبة الدواء فوراً بالصوت والصورة.
            </p>

            {/* Disclaimer strip */}
            <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-800/80 border border-slate-700/60 text-xs text-amber-200">
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
              <span>
                تنبيه سريري: د. دواء نظام استرشادي وتثقيفي معتمد، ولا يحل محل الفحص السريري من قبل الطبيب المعالج أو الصيدلي المرخص.
              </span>
            </div>

            {/* Primary Action Buttons */}
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                onClick={() => onNavigate('voice')}
                className="min-h-[50px] px-6 py-3 rounded-2xl bg-teal-500 hover:bg-teal-600 text-slate-950 font-bold text-sm flex items-center gap-2.5 shadow-lg shadow-teal-500/20 active:scale-[0.98] transition-all"
              >
                <Mic className="w-5 h-5 text-slate-950" />
                <span>تحدث صوتياً مع د. دواء</span>
              </button>

              <button
                onClick={() => onNavigate('chat')}
                className="min-h-[50px] px-6 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-medium text-sm flex items-center gap-2.5 backdrop-blur-sm border border-white/15 active:scale-[0.98] transition-all"
              >
                <MessageSquare className="w-5 h-5 text-teal-400" />
                <span>محادثة كتابية ذكية</span>
              </button>

              <button
                onClick={() => onNavigate('vision')}
                className="min-h-[50px] px-5 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white font-medium text-sm flex items-center gap-2 backdrop-blur-sm border border-white/15 active:scale-[0.98] transition-all"
              >
                <Camera className="w-5 h-5 text-teal-400" />
                <span>مسح علبة الدواء</span>
              </button>
            </div>
          </div>

          {/* Doctor Portrait Badge */}
          <div className="hidden lg:flex flex-col items-center p-6 rounded-2xl bg-slate-950/60 border border-slate-800 text-center shrink-0 w-64">
            <img
              src="/src/assets/images/dr_dawa_avatar_1797465966242.jpg"
              alt="د. دواء"
              referrerPolicy="no-referrer"
              className="w-24 h-24 rounded-2xl object-cover ring-4 ring-teal-500/30 mb-3 shadow-md"
            />
            <h3 className="font-bold text-base text-white">د. دواء (PharmD)</h3>
            <p className="text-xs text-slate-400 mt-0.5">الصيدلي الإكلينيكي الافتراضي</p>
            <div className="mt-3 pt-3 border-t border-slate-800 w-full text-xs text-teal-400 flex items-center justify-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>جاهز للاستشارة الفورية</span>
            </div>
          </div>
        </div>
      </section>

      {/* 4 Core Touch Action Tiles (Kiosk-friendly) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            id: 'voice' as ActivePage,
            title: 'المحادثة الصوتية المباشرة',
            subtitle: 'Gemini Live Voice',
            desc: 'تحدث بالعامية المصرية وتلقَ إجابات مسموعة مع إمكانية المقاطعة',
            icon: Mic,
            accent: 'bg-teal-50 text-teal-700 border-teal-200'
          },
          {
            id: 'medicines' as ActivePage,
            title: 'دليل الأدوية المعتمدة',
            subtitle: 'Medicine Directory',
            desc: 'ابحث في قاعدة بيانات الأدوية، المكونات الفعالة، والتحذيرات',
            icon: Search,
            accent: 'bg-blue-50 text-blue-700 border-blue-200'
          },
          {
            id: 'interactions' as ActivePage,
            title: 'فحص التفاعلات الدوائية',
            subtitle: 'Drug Interactions',
            desc: 'تحقق من أمان تناول دوائين معاً وتفادي المخاطر والنزيف',
            icon: ShieldAlert,
            accent: 'bg-amber-50 text-amber-700 border-amber-200'
          },
          {
            id: 'vision' as ActivePage,
            title: 'التعرف على العبوة بالرؤية',
            subtitle: 'Package Recognition',
            desc: 'التقط صورة لعلبة الدواء لاستخراج الاسم والتركيز ومطابقته فورياً',
            icon: Camera,
            accent: 'bg-emerald-50 text-emerald-700 border-emerald-200'
          }
        ].map(tile => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              onClick={() => onNavigate(tile.id)}
              className="min-h-[140px] p-5 rounded-2xl bg-white border border-slate-200/80 hover:border-slate-300 hover:shadow-md transition-all text-right flex flex-col justify-between group active:scale-[0.98]"
            >
              <div className="flex items-start justify-between">
                <div className={`p-3 rounded-xl border ${tile.accent}`}>
                  <Icon className="w-6 h-6" />
                </div>
                <ArrowLeft className="w-4 h-4 text-slate-300 group-hover:text-slate-600 transition-colors" />
              </div>
              <div className="mt-4">
                <h4 className="font-bold text-slate-900 text-base">{tile.title}</h4>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">{tile.desc}</p>
              </div>
            </button>
          );
        })}
      </section>

      {/* Quick Consultations & Hardware Readiness split */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Quick Consultations Column (2 cols) */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-bold text-slate-900 text-lg">استشارات صيدلانية شائعة</h3>
              <p className="text-xs text-slate-500">اختر استفساراً سريعاً للتحدث مع د. دواء بضغطة واحدة</p>
            </div>
            <button
              onClick={() => onNavigate('chat')}
              className="text-xs font-semibold text-teal-700 hover:text-teal-800 flex items-center gap-1"
            >
              <span>فتح المحادثة الكاملة</span>
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            {samplePrompts.map((item, idx) => (
              <button
                key={idx}
                onClick={() => {
                  if (onStartConsultationWithPrompt) {
                    onStartConsultationWithPrompt(item.desc);
                  } else {
                    onNavigate('chat');
                  }
                }}
                className="p-4 rounded-xl border border-slate-200 hover:border-teal-300 hover:bg-teal-50/30 transition-all text-right space-y-2 group active:scale-[0.99]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-teal-700">{item.category}</span>
                  <span className="text-xs text-slate-400 group-hover:text-teal-600">ابدأ الآن ←</span>
                </div>
                <h5 className="font-semibold text-slate-900 text-sm">{item.title}</h5>
                <p className="text-xs text-slate-500 line-clamp-2">{item.desc}</p>
              </button>
            ))}
          </div>
        </div>

        {/* Kiosk Hardware & System Status Card (1 col) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-base">جاهزية أجهزة الكشك</h3>
            <span className="text-xs font-mono text-teal-600">SMART KIOSK v1</span>
          </div>

          <div className="space-y-3 pt-1">
            {[
              { name: 'شاشة اللمس التفاعلية', status: 'متصلة (1080p Touch)', icon: Radio, ok: true },
              { name: 'المايكروفون ومكبر الصوت', status: 'جاهز للاستماع المباشر', icon: Mic, ok: true },
              { name: 'كاميرا مسح الأدوية', status: 'مفعلة (OCR Vision)', icon: Camera, ok: true },
              { name: 'الطابعة الحرارية للتقارير', status: 'جاهزة للطباعة الفورية', icon: Printer, ok: true },
              { name: 'محرك الذكاء الاصطناعي', status: systemMode === 'live' ? 'Gemini 4 Live متصل' : 'الوضع التوضيحي المحلي', icon: Cpu, ok: true },
              { name: 'سجلات الأدوية المعتمدة', status: `${MEDICINE_DATABASE.length} مستحضرات موثقة`, icon: Clock, ok: true }
            ].map((hw, idx) => {
              const Icon = hw.icon;
              return (
                <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-slate-50 text-xs">
                  <div className="flex items-center gap-2.5 text-slate-800">
                    <Icon className="w-4 h-4 text-slate-500" />
                    <span>{hw.name}</span>
                  </div>
                  <span className="font-medium text-teal-700 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />
                    {hw.status}
                  </span>
                </div>
              );
            })}
          </div>

          <button
            onClick={() => onNavigate('about')}
            className="w-full py-2.5 text-center text-xs font-semibold text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
          >
            تفاصيل عتاد الكشك ومشروع التخرج
          </button>
        </div>
      </section>

      {/* Featured Medicines Preview */}
      <section className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-bold text-slate-900 text-lg">أبرز الأدوية المسجلة بقاعدة البيانات</h3>
            <p className="text-xs text-slate-500">معتمدة ومحدثة طبقاً لدلائل هيئة الدواء المصرية (EDA)</p>
          </div>
          <button
            onClick={() => onNavigate('medicines')}
            className="text-xs font-semibold text-teal-700 hover:text-teal-800 flex items-center gap-1"
          >
            <span>استعراض كافة الأدوية ({MEDICINE_DATABASE.length})</span>
            <ArrowLeft className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
          {MEDICINE_DATABASE.slice(0, 3).map(med => (
            <div key={med.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-2">
              <div className="flex items-start justify-between">
                <div>
                  <h4 className="font-bold text-slate-900 text-sm">{med.brandNameAr}</h4>
                  <span className="text-xs text-slate-500 font-sans">{med.brandNameEn}</span>
                </div>
                <span className="text-[11px] text-teal-700 font-medium bg-teal-50 px-2 py-0.5 rounded">
                  {med.categoryAr}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                <span className="text-slate-400">المادة الفعالة: </span>
                {med.activeIngredients.map(i => `${i.nameAr} (${i.strength})`).join(' + ')}
              </div>
              <p className="text-xs text-slate-500 line-clamp-2">
                {med.approvedUsesAr[0]}
              </p>
              <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-xs">
                <span className="text-slate-400">تحذير رئيسي:</span>
                <span className="text-amber-700 truncate max-w-[180px]">{med.warningsAr[0]}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
