import React, { useState, useEffect } from 'react';
import { NavigationSidebar, ActivePage } from './components/layout/NavigationSidebar.tsx';
import { Header } from './components/layout/Header.tsx';
import { HomeDashboard } from './components/home/HomeDashboard.tsx';
import { AiChatScreen } from './components/chat/AiChatScreen.tsx';
import { LiveVoiceScreen } from './components/voice/LiveVoiceScreen.tsx';
import { MedicineSearchScreen } from './components/medicines/MedicineSearchScreen.tsx';
import { DrugInteractionChecker } from './components/interactions/DrugInteractionChecker.tsx';
import { MedicineRecognitionScreen } from './components/vision/MedicineRecognitionScreen.tsx';
import { MedicalReportsScreen } from './components/reports/MedicalReportsScreen.tsx';
import { AboutKioskScreen } from './components/about/AboutKioskScreen.tsx';
import { MedicalReportData } from './types/pharmacy.ts';

export default function App() {
  const [activePage, setActivePage] = useState<ActivePage>('home');
  const [systemMode, setSystemMode] = useState<'live' | 'demo'>('live');
  const [kioskMode, setKioskMode] = useState(false);
  const [chatInitialPrompt, setChatInitialPrompt] = useState<string | undefined>(undefined);
  const [currentMedicalReport, setCurrentMedicalReport] = useState<MedicalReportData | null>(null);

  // Check system status on boot
  useEffect(() => {
    fetch('/api/status')
      .then(res => res.json())
      .then(data => {
        if (data.mode === 'live') {
          setSystemMode('live');
        } else {
          setSystemMode('demo');
        }
      })
      .catch(err => {
        console.warn('Status check failed, defaulting to demo mode:', err);
        setSystemMode('demo');
      });
  }, []);

  const handleStartConsultationWithPrompt = (prompt: string) => {
    setChatInitialPrompt(prompt);
    setActivePage('chat');
  };

  const handleAskDoctorFromAnywhere = (prompt: string) => {
    setChatInitialPrompt(prompt);
    setActivePage('chat');
  };

  const handleOpenReport = (report: MedicalReportData) => {
    setCurrentMedicalReport(report);
    setActivePage('reports');
  };

  const toggleKioskMode = () => {
    setKioskMode(!kioskMode);
    if (!kioskMode && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (kioskMode && document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  };

  return (
    <div
      dir="rtl"
      className={`min-h-screen bg-slate-100 flex flex-col font-sans text-slate-900 ${
        kioskMode ? 'kiosk-active select-none text-base' : ''
      }`}
    >
      <div className="flex-1 flex w-full max-w-full overflow-hidden h-screen">
        {/* Navigation Sidebar */}
        <NavigationSidebar
          activePage={activePage}
          onNavigate={(page) => {
            setActivePage(page);
            if (page !== 'chat') {
              setChatInitialPrompt(undefined);
            }
          }}
          systemMode={systemMode}
          kioskMode={kioskMode}
          onToggleKiosk={toggleKioskMode}
        />

        {/* Main Content Area */}
        <main className="flex-1 flex flex-col min-w-0 bg-slate-50/50 overflow-hidden">
          {/* Top Bar Header */}
          <Header
            activePage={activePage}
            onNavigate={setActivePage}
            systemMode={systemMode}
            onQuickVoice={() => setActivePage('voice')}
          />

          {/* Active Screen View */}
          <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
            {activePage === 'home' && (
              <HomeDashboard
                onNavigate={setActivePage}
                systemMode={systemMode}
                onStartConsultationWithPrompt={handleStartConsultationWithPrompt}
              />
            )}

            {activePage === 'chat' && (
              <AiChatScreen
                initialPrompt={chatInitialPrompt}
                onOpenReportModal={handleOpenReport}
                systemMode={systemMode}
              />
            )}

            {activePage === 'voice' && (
              <LiveVoiceScreen
                onSwitchToChat={() => setActivePage('chat')}
                systemMode={systemMode}
              />
            )}

            {activePage === 'medicines' && (
              <MedicineSearchScreen
                onAskDoctor={handleAskDoctorFromAnywhere}
              />
            )}

            {activePage === 'interactions' && (
              <DrugInteractionChecker
                onAskDoctor={handleAskDoctorFromAnywhere}
              />
            )}

            {activePage === 'vision' && (
              <MedicineRecognitionScreen
                onAskDoctor={handleAskDoctorFromAnywhere}
                systemMode={systemMode}
              />
            )}

            {activePage === 'reports' && (
              <MedicalReportsScreen
                currentReport={currentMedicalReport}
                onAskDoctor={handleAskDoctorFromAnywhere}
              />
            )}

            {activePage === 'about' && (
              <AboutKioskScreen
                systemMode={systemMode}
                kioskMode={kioskMode}
                onToggleKiosk={toggleKioskMode}
              />
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
