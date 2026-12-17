import React, { useState } from 'react';
import {
  ShieldAlert,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Pill,
  Sparkles,
  Info,
  ArrowLeft
} from 'lucide-react';
import { MEDICINE_DATABASE, checkInteractions } from '../../data/medicineDatabase.ts';
import { Medicine } from '../../types/pharmacy.ts';

interface DrugInteractionCheckerProps {
  onAskDoctor: (prompt: string) => void;
}

export const DrugInteractionChecker: React.FC<DrugInteractionCheckerProps> = ({
  onAskDoctor
}) => {
  const [selectedMeds, setSelectedMeds] = useState<Medicine[]>([
    MEDICINE_DATABASE.find(m => m.id === 'cataflam-50')!,
    MEDICINE_DATABASE.find(m => m.id === 'aspirin-protect-100')!
  ]);
  const [dropdownValue, setDropdownValue] = useState('');

  const interactionResults = React.useMemo(() => {
    if (selectedMeds.length < 2) return [];
    const names = selectedMeds.map(m => m.brandNameEn);
    return checkInteractions(names);
  }, [selectedMeds]);

  const handleAddMedicine = (id: string) => {
    if (!id) return;
    const med = MEDICINE_DATABASE.find(m => m.id === id);
    if (med && !selectedMeds.some(m => m.id === med.id)) {
      setSelectedMeds([...selectedMeds, med]);
    }
    setDropdownValue('');
  };

  const handleRemoveMedicine = (id: string) => {
    setSelectedMeds(selectedMeds.filter(m => m.id !== id));
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/70 overflow-hidden pb-16 md:pb-0">
      {/* Header */}
      <div className="bg-white border-b border-slate-200/80 p-4 md:p-6 space-y-3 shrink-0 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <ShieldAlert className="w-6 h-6 text-amber-600" />
              <span>فاحص التفاعلات والتعارضات الدوائية</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              تحقق من أمان تناول أدويتك معاً وتفادي التداخلات الدوائية الخطيرة (Drug-Drug Interactions)
            </p>
          </div>
        </div>

        {/* Add Medicine Bar */}
        <div className="flex flex-col sm:flex-row items-center gap-3 pt-1">
          <div className="relative flex-1 w-full">
            <select
              value={dropdownValue}
              onChange={(e) => handleAddMedicine(e.target.value)}
              className="w-full min-h-[48px] px-4 text-sm bg-slate-50 border border-slate-300 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 text-slate-800"
            >
              <option value="">+ اختر دواء لإضافته إلى قائمة الفحص...</option>
              {MEDICINE_DATABASE.filter(m => !selectedMeds.some(s => s.id === m.id)).map(med => (
                <option key={med.id} value={med.id}>
                  {med.brandNameAr} ({med.brandNameEn}) - {med.categoryAr}
                </option>
              ))}
            </select>
          </div>

          <div className="text-xs text-slate-500 font-medium whitespace-nowrap">
            تم اختيار {selectedMeds.length} أدوية
          </div>
        </div>

        {/* Selected Medicine Chips */}
        <div className="flex flex-wrap items-center gap-2 pt-2">
          {selectedMeds.map(med => (
            <div
              key={med.id}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-medium shadow-xs"
            >
              <Pill className="w-3.5 h-3.5 text-teal-400" />
              <span>{med.brandNameAr} ({med.brandNameEn})</span>
              <button
                onClick={() => handleRemoveMedicine(med.id)}
                className="text-slate-400 hover:text-red-400 ml-1"
                title="إزالة"
              >
                ✕
              </button>
            </div>
          ))}

          {selectedMeds.length === 0 && (
            <span className="text-xs text-slate-400 italic">
              يرجى اختيار دوائين على الأقل من القائمة أعلاه لبدء فحص التفاعلات.
            </span>
          )}
        </div>
      </div>

      {/* Results View */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
        {selectedMeds.length >= 2 ? (
          <>
            {/* Status Summary Banner */}
            {interactionResults.length > 0 ? (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-950 flex items-start gap-3 shadow-xs">
                <AlertTriangle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h4 className="font-bold text-sm text-red-900">
                    تم رصد {interactionResults.length} تفاعل دوائي محتمل بين الأدوية المختارة!
                  </h4>
                  <p className="text-xs text-red-800 leading-relaxed">
                    يرجى قراءة تفاصيل التعارضات أدناه بعناية وعدم تناول هذه المستحضرات معاً إلا بموافقة ومتابعة الطبيب المعالج أو الصيدلي.
                  </p>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-center gap-3 shadow-xs">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0" />
                <div>
                  <h4 className="font-bold text-sm text-emerald-900">
                    لم يُرصد تعارض دوائي مباشر مسجل في قاعدة البيانات
                  </h4>
                  <p className="text-xs text-emerald-800">
                    لم نجد تفاعلات خطيرة مسجلة بين ({selectedMeds.map(m => m.brandNameAr).join(' و ')}). احرص دائماً على الفصل بساعتين واستشارة الصيدلي.
                  </p>
                </div>
              </div>
            )}

            {/* Interaction Cards */}
            <div className="space-y-4">
              {interactionResults.map((item, idx) => (
                <div
                  key={idx}
                  className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm space-y-3 text-right"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-900 text-base">{item.drugA}</span>
                      <span className="text-red-500 font-bold">⚡</span>
                      <span className="font-bold text-slate-900 text-base">{item.drugB}</span>
                    </div>

                    <span className={`text-xs px-2.5 py-1 rounded-lg font-bold inline-block shrink-0 ${
                      item.interaction.severity === 'major' ? 'bg-red-100 text-red-800 border border-red-200' :
                      item.interaction.severity === 'moderate' ? 'bg-amber-100 text-amber-800 border border-amber-200' :
                      'bg-blue-100 text-blue-800'
                    }`}>
                      {item.interaction.severity === 'major' ? 'تعارض دوائي حاد (Major)' :
                       item.interaction.severity === 'moderate' ? 'تعارض متوسط الأثر (Moderate)' :
                       'تنبيه طفيف (Minor)'}
                    </span>
                  </div>

                  {/* Mechanism */}
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-slate-500 block">الآلية السريرية للتفاعل:</span>
                    <p className="text-xs md:text-sm text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                      {item.interaction.mechanismAr}
                    </p>
                  </div>

                  {/* Clinical Recommendation */}
                  <div className="space-y-1">
                    <span className="text-xs font-semibold text-teal-800 block">التوصية الصيدلانية السريرية:</span>
                    <div className="text-xs md:text-sm font-medium text-teal-950 bg-teal-50/80 p-3 rounded-xl border border-teal-200 leading-relaxed">
                      {item.interaction.recommendationAr}
                    </div>
                  </div>

                  {/* Ask Dr Dawa about this specific interaction */}
                  <div className="pt-2 flex justify-end">
                    <button
                      onClick={() => onAskDoctor(`أريد تفاصيل إضافية عن التعارض بين ${item.drugA} و ${item.drugB} وما هو البديل الآمن؟`)}
                      className="text-xs font-semibold text-slate-800 hover:text-teal-700 flex items-center gap-1.5 p-1"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-teal-600" />
                      <span>اسأل د. دواء عن بديل آمن لهذا التفاعل ←</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3 bg-white rounded-3xl border border-slate-200 p-8">
            <ShieldAlert className="w-12 h-12 text-slate-300" />
            <h3 className="font-bold text-slate-800 text-lg">اختر دوائين أو أكثر لإجراء الفحص</h3>
            <p className="text-xs text-slate-500 max-w-sm">
              قم باختيار الأدوية التي تتناولها بانتظام من القائمة بالأعلى لفحص تداخلاتها وتأثيراتها المتبادلة بدقة.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
