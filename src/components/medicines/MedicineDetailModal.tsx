import React from 'react';
import {
  X,
  Pill,
  AlertTriangle,
  ShieldAlert,
  Info,
  Clock,
  CheckCircle2,
  FileText,
  BookmarkCheck,
  Building
} from 'lucide-react';
import { Medicine } from '../../types/pharmacy.ts';

interface MedicineDetailModalProps {
  medicine: Medicine | null;
  onClose: () => void;
  onAskDoctorAboutMedicine: (medName: string) => void;
}

export const MedicineDetailModal: React.FC<MedicineDetailModalProps> = ({
  medicine,
  onClose,
  onAskDoctorAboutMedicine
}) => {
  if (!medicine) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-sm animate-fadeIn">
      <div className="bg-white rounded-3xl w-full max-w-2xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
        {/* Modal Header */}
        <div className="p-6 bg-slate-900 text-white flex items-start justify-between gap-4 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono text-teal-400 bg-teal-950/80 px-2 py-0.5 rounded border border-teal-800">
                {medicine.categoryAr}
              </span>
              <span className="text-xs text-slate-400 font-mono">{medicine.category}</span>
            </div>
            <h3 className="text-xl md:text-2xl font-bold tracking-tight text-white flex items-center gap-2">
              <span>{medicine.brandNameAr}</span>
              <span className="text-base font-normal text-slate-300 font-sans">({medicine.brandNameEn})</span>
            </h3>
            <p className="text-xs text-slate-300">
              الاسم العلمي: <span className="font-semibold text-white">{medicine.genericNameAr}</span> · {medicine.genericNameEn}
            </p>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-sm">
          {/* Key Facts Strip: Company, Price, Form */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] text-slate-400 block font-medium">الشركة المصنعة (Company):</span>
              <span className="text-xs font-bold text-slate-800">{medicine.company || 'Not available in database'}</span>
            </div>
            <div className="p-3 rounded-2xl bg-teal-50/60 border border-teal-200/80">
              <span className="text-[11px] text-teal-700 block font-medium">السعر الرسمي (Official Price):</span>
              <span className="text-xs font-bold text-teal-900">{medicine.price || 'Not available in database'}</span>
            </div>
            <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200/80">
              <span className="text-[11px] text-slate-400 block font-medium">العبوة والتركيز (Form & Units):</span>
              <span className="text-xs font-bold text-slate-800">{medicine.units || medicine.forms?.[0] || 'Not available in database'}</span>
            </div>
          </div>
          {/* Active Ingredients Strip */}
          <div className="p-4 rounded-2xl bg-teal-50/60 border border-teal-200/80 space-y-2">
            <h4 className="font-bold text-teal-900 text-xs flex items-center gap-1.5">
              <Pill className="w-4 h-4 text-teal-700" />
              <span>المواد الفعالة والتركيزات المعتمدة</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {medicine.activeIngredients.map((ing, i) => (
                <div key={i} className="p-2.5 rounded-xl bg-white border border-teal-100 flex items-center justify-between">
                  <span className="font-medium text-slate-800">{ing.nameAr} ({ing.nameEn})</span>
                  <span className="font-bold font-mono text-teal-700">{ing.strength}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Approved Clinical Indications */}
          <div className="space-y-2">
            <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-teal-600" />
              <span>دواعي الاستعمال المعتمدة سريرياً</span>
            </h4>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
              {medicine.approvedUsesAr.map((use, i) => (
                <li key={i} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 flex items-start gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-teal-500 mt-1.5 shrink-0"></span>
                  <span>{use}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Important Warnings & Precautions */}
          <div className="space-y-2">
            <h4 className="font-bold text-amber-900 text-xs flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              <span>التحذيرات والاحتياطات الأساسية</span>
            </h4>
            <div className="space-y-1.5 text-xs">
              {medicine.warningsAr.map((warn, i) => (
                <div key={i} className="p-3 rounded-xl bg-amber-50/80 border border-amber-200/80 text-amber-950 flex items-start gap-2 leading-relaxed">
                  <span className="font-bold text-amber-700 mt-0.5">•</span>
                  <span>{warn}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Contraindications */}
          <div className="space-y-2">
            <h4 className="font-bold text-red-900 text-xs flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              <span>موانع الاستعمال المطلقة</span>
            </h4>
            <div className="p-3 rounded-xl bg-red-50/80 border border-red-200/80 text-xs text-red-950 space-y-1">
              {medicine.contraindicationsAr.map((contra, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-red-600 font-bold">✕</span>
                  <span>{contra}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Known Interactions in Database */}
          <div className="space-y-2">
            <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-slate-600" />
              <span>التفاعلات الدوائية المسجلة بقاعدة البيانات</span>
            </h4>
            {medicine.knownInteractions.length > 0 ? (
              <div className="space-y-2 text-xs">
                {medicine.knownInteractions.map((inter, i) => (
                  <div key={i} className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{inter.interactingDrug}</span>
                      <span className={`text-[10px] px-2 py-0.5 rounded font-bold ${
                        inter.severity === 'major' ? 'bg-red-100 text-red-800' :
                        inter.severity === 'moderate' ? 'bg-amber-100 text-amber-800' :
                        'bg-blue-100 text-blue-800'
                      }`}>
                        {inter.severity === 'major' ? 'تعارض حاد' : inter.severity === 'moderate' ? 'تعارض متوسط' : 'تنبيه طفيف'}
                      </span>
                    </div>
                    <p className="text-slate-600">{inter.mechanismAr}</p>
                    <div className="text-[11px] font-medium text-teal-800 bg-teal-50/80 p-2 rounded-lg">
                      التوصية: {inter.recommendationAr}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 italic">
                لا توجد تفاعلات حرجة مسجلة لهذا المستحضر في قاعدة البيانات التوضيحية الحالية.
              </p>
            )}
          </div>

          {/* Metadata & Verification Source */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between text-[11px] text-slate-400 gap-2">
            <div>
              المرجع: <span className="font-medium text-slate-700">{medicine.sourceReference}</span>
            </div>
            <div>
              تاريخ التحقق الصيدلي: <span className="font-mono text-slate-700">{medicine.lastVerificationDate}</span>
            </div>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <button
            onClick={() => {
              onClose();
              onAskDoctorAboutMedicine(`أريد معرفة المزيد عن دواء ${medicine.brandNameAr} (${medicine.brandNameEn}) والجرعة المناسبة.`);
            }}
            className="flex-1 min-h-[46px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs flex items-center justify-center gap-2 transition-colors"
          >
            <Pill className="w-4 h-4 text-teal-400" />
            <span>استشارة د. دواء حول هذا الدواء</span>
          </button>

          <button
            onClick={onClose}
            className="min-h-[46px] px-6 rounded-xl border border-slate-300 hover:bg-slate-200 text-slate-700 font-medium text-xs transition-colors"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
};
