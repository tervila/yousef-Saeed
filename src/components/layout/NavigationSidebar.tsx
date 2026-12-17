import React from 'react';
import {
  Home,
  MessageSquare,
  Mic,
  Pill,
  ShieldAlert,
  Camera,
  FileText,
  Info,
  Activity,
  Layers
} from 'lucide-react';

export type ActivePage = 'home' | 'chat' | 'voice' | 'medicines' | 'interactions' | 'vision' | 'reports' | 'about';

interface NavigationSidebarProps {
  activePage: ActivePage;
  onNavigate: (page: ActivePage) => void;
  systemMode: 'live' | 'demo';
  kioskMode: boolean;
  onToggleKiosk: () => void;
}

export const NavigationSidebar: React.FC<NavigationSidebarProps> = ({
  activePage,
  onNavigate,
  systemMode,
  kioskMode,
  onToggleKiosk
}) => {
  const navItems = [
    { id: 'home' as ActivePage, labelAr: 'لوحة التحكم', labelEn: 'Dashboard', icon: Home },
    { id: 'chat' as ActivePage, labelAr: 'استشارة د. دواء', labelEn: 'AI Chat', icon: MessageSquare },
    { id: 'voice' as ActivePage, labelAr: 'المساعد الصوتي المباشر', labelEn: 'Live Voice', icon: Mic, highlight: true },
    { id: 'medicines' as ActivePage, labelAr: 'دليل الأدوية والبحث', labelEn: 'Medicines', icon: Pill },
    { id: 'interactions' as ActivePage, labelAr: 'فحص التفاعلات الدوائية', labelEn: 'Interactions', icon: ShieldAlert },
    { id: 'vision' as ActivePage, labelAr: 'مسح العبوة بالكاميرا', labelEn: 'Vision Scanner', icon: Camera },
    { id: 'reports' as ActivePage, labelAr: 'التقارير الصيدلانية', labelEn: 'Reports & Print', icon: FileText },
    { id: 'about' as ActivePage, labelAr: 'الكشك ومشروع التخرج', labelEn: 'Kiosk & About', icon: Info },
  ];

  return (
    <>
      {/* Desktop & Kiosk Sidebar */}
      <aside className="hidden md:flex flex-col w-72 bg-slate-900 text-white shrink-0 border-l border-slate-800 select-none">
        {/* Brand Header */}
        <div className="p-6 border-b border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="relative">
              <img
                src="/src/assets/images/dr_dawa_avatar_1797465966242.jpg"
                alt="د. دواء"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded-xl object-cover ring-2 ring-teal-500/40 shadow-md"
              />
              <span className="absolute -bottom-1 -left-1 w-3.5 h-3.5 bg-teal-400 border-2 border-slate-900 rounded-full"></span>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-lg tracking-wide text-white font-sans">د. دواء</span>
                <span className="text-xs font-mono text-teal-400">Dr. Dawa</span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">المساعد الصيدلي الذكي</p>
            </div>
          </div>

          {/* System Mode indicator */}
          <div className="mt-4 pt-3 border-t border-slate-800/60 flex items-center justify-between text-xs">
            <span className="text-slate-400 flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-teal-400" />
              حالة النظام:
            </span>
            <span className={`font-medium ${systemMode === 'live' ? 'text-teal-400' : 'text-amber-400'}`}>
              {systemMode === 'live' ? 'اتصال ذكي مباشر (Live AI)' : 'الوضع التوضيحي (Demo Mode)'}
            </span>
          </div>
        </div>

        {/* Navigation Items */}
        <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activePage === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[50px] flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors text-right ${
                  isActive
                    ? 'bg-teal-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                } ${item.highlight && !isActive ? 'ring-1 ring-teal-500/30' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <Icon className={`w-5 h-5 shrink-0 ${isActive ? 'text-white' : item.highlight ? 'text-teal-400' : 'text-slate-400'}`} />
                  <div>
                    <span className="block leading-snug">{item.labelAr}</span>
                    <span className="block text-[11px] opacity-70 font-sans tracking-wide">{item.labelEn}</span>
                  </div>
                </div>
                {item.highlight && !isActive && (
                  <span className="text-[10px] bg-teal-500/20 text-teal-300 px-2 py-0.5 rounded font-mono">LIVE</span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Kiosk Mode & Hardware status footer */}
        <div className="p-4 border-t border-slate-800 bg-slate-950/40">
          <button
            onClick={onToggleKiosk}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-medium text-slate-300 hover:text-white bg-slate-800/60 hover:bg-slate-800 transition-colors"
          >
            <Layers className="w-4 h-4 text-teal-400" />
            <span>{kioskMode ? 'مغادرة وضع الكشك الكلي' : 'تفعيل واجهة الكشك التفاعلية'}</span>
          </button>
          <div className="mt-2 text-center text-[11px] text-slate-400">
            مشروع التخرج الهندسي · كلية الصيدلة والذكاء الاصطناعي
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-900 border-t border-slate-800 flex items-center justify-around h-16 px-1 safe-area-pb">
        {[
          { id: 'home' as ActivePage, label: 'الرئيسية', icon: Home },
          { id: 'chat' as ActivePage, label: 'المحادثة', icon: MessageSquare },
          { id: 'voice' as ActivePage, label: 'صوتي', icon: Mic, highlight: true },
          { id: 'medicines' as ActivePage, label: 'الأدوية', icon: Pill },
          { id: 'interactions' as ActivePage, label: 'التفاعلات', icon: ShieldAlert },
          { id: 'vision' as ActivePage, label: 'المسح', icon: Camera },
        ].map(item => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`flex flex-col items-center justify-center min-w-[50px] py-1 text-[11px] transition-colors ${
                isActive ? 'text-teal-400 font-semibold' : 'text-slate-400'
              }`}
            >
              <div className={`p-1 rounded-full ${isActive ? 'bg-teal-950/60' : ''}`}>
                <Icon className={`w-5 h-5 ${item.highlight ? 'text-teal-400' : ''}`} />
              </div>
              <span className="mt-0.5">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
