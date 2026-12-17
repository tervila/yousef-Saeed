import React from 'react';
import { Mic, PhoneCall, Volume2 } from 'lucide-react';
import { ActivePage } from './NavigationSidebar.tsx';

interface HeaderProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  systemMode: 'live' | 'demo';
  onQuickVoice: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  systemMode,
  onQuickVoice
}) => {
  const getPageTitle = (page: ActivePage) => {
    switch (page) {
      case 'home':
        return 'لوحة الاستقبال والكشك الصيدلي الذكي';
      case 'chat':
        return 'المحادثة والاستشارة الطبية الذكية';
      case 'voice':
        return 'المحادثة الصوتية المباشرة (Gemini Live)';
      case 'medicines':
        return 'دليل واستعلام الأدوية المعتمدة';
      case 'interactions':
        return 'فاحص التعارضات والتفاعلات الدوائية';
      case 'vision':
        return 'التعرف البصري على عبوة الدواء';
      case 'reports':
        return 'سجل التقارير الصيدلانية والتوصيات الطبية';
      case 'about':
        return 'عن مشروع د. دواء ومواصفات الكشك الذكي';
      default:
        return 'المساعد الصيدلي د. دواء';
    }
  };

  return (
    <header className="bg-white border-b border-slate-200/80 px-6 py-3.5 flex items-center justify-between gap-8 shrink-0 select-none">
      {/* Zone 1: Brand Title Wordmark */}
      <div className="flex items-center gap-3">
        <h1 className="text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap shrink-0 font-sans">
          د. دواء · المساعد الصيدلي
        </h1>
        <span className="hidden sm:inline-block text-xs text-slate-400">/</span>
        <span className="hidden sm:inline-block text-xs font-medium text-slate-500 whitespace-nowrap">
          {getPageTitle(activePage)}
        </span>
      </div>

      {/* Zone 2: Informational trust indicator */}
      <div className="hidden lg:flex items-center gap-4 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <span className="text-slate-400">قاعدة الأدوية:</span>
          <span className="font-medium text-slate-800">هيئة الدواء المصرية (EDA) & BNF</span>
        </div>
        <span className="text-slate-300">·</span>
        <div className="flex items-center gap-2">
          <span className="text-slate-400">وضع الذكاء:</span>
          <span className={`font-semibold ${systemMode === 'live' ? 'text-teal-700' : 'text-amber-700'}`}>
            {systemMode === 'live' ? 'Gemini 4 Hydrogen Live' : 'وضع العرض المحلي المعتمد'}
          </span>
        </div>
      </div>

      {/* Zone 3: 1 Primary CTA Action Button */}
      <div className="flex items-center gap-3 shrink-0">
        <button
          onClick={onQuickVoice}
          className="min-h-[44px] flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-xl transition-all shadow-sm hover:shadow active:scale-[0.98] whitespace-nowrap shrink-0"
        >
          <Mic className="w-4 h-4 text-teal-400" />
          <span>تحدث صوتياً مع د. دواء</span>
        </button>
      </div>
    </header>
  );
};
