import { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { DrDawaVoiceApp } from './voice/DrDawaVoiceApp.tsx';
import './index.css';

const ClassicDashboard = lazy(() => import('./App.tsx'));
const isClassicDashboard = window.location.pathname.startsWith('/classic');
if (isClassicDashboard) {
  document.title = 'Dr. Dawa — لوحة التحكم | Dashboard';
}

createRoot(document.getElementById('root')!).render(
  isClassicDashboard ? (
    <Suspense
      fallback={
        <div className="grid min-h-[100dvh] place-items-center bg-[#04110f] text-sm text-[#5eead4]">
          جاري تحميل لوحة التحكم…
        </div>
      }
    >
      <ClassicDashboard />
    </Suspense>
  ) : (
    <DrDawaVoiceApp />
  )
);
