import React, { useState, useRef } from 'react';
import {
  Camera,
  Upload,
  AlertTriangle,
  CheckCircle2,
  Search,
  Sparkles,
  Pill,
  RefreshCw,
  Eye,
  FileText,
  ShieldCheck,
  Loader2
} from 'lucide-react';
import { ImageRecognitionResult, Medicine } from '../../types/pharmacy.ts';
import { MedicineDetailModal } from '../medicines/MedicineDetailModal.tsx';

interface MedicineRecognitionScreenProps {
  onAskDoctor: (prompt: string) => void;
  systemMode: 'live' | 'demo';
}

export const MedicineRecognitionScreen: React.FC<MedicineRecognitionScreenProps> = ({
  onAskDoctor,
  systemMode
}) => {
  const [selectedImage, setSelectedImage] = useState<string | null>(
    '/src/assets/images/sample_medicine_panadol_1797465967567.jpg'
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<ImageRecognitionResult | null>(null);
  const [selectedDetailMed, setSelectedDetailMed] = useState<Medicine | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const sampleImages = [
    {
      id: 'panadol',
      nameAr: 'علبة بانادول إكسترا (مسكن)',
      path: '/src/assets/images/sample_medicine_panadol_1797465967567.jpg'
    },
    {
      id: 'augmentin',
      nameAr: 'علبة مضاد حيوي (أموكسيسيلين)',
      path: '/src/assets/images/sample_medicine_antibiotic_1797465967795.jpg'
    }
  ];

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      setSelectedImage(reader.result as string);
      setResult(null);
    };
    reader.readAsDataURL(file);
  };

  const handleSelectSample = (path: string) => {
    setSelectedImage(path);
    setResult(null);
  };

  const handleAnalyzeImage = async () => {
    if (!selectedImage || isAnalyzing) return;
    setIsAnalyzing(true);
    setResult(null);

    try {
      const response = await fetch('/api/recognize-medicine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: selectedImage,
          mimeType: 'image/jpeg'
        })
      });

      const data: ImageRecognitionResult = await response.json();
      setResult(data);
    } catch (err) {
      console.error('Vision scan error:', err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/70 overflow-hidden pb-16 md:pb-0">
      {/* Header */}
      <div className="bg-white border-b border-slate-200/80 p-4 md:p-6 space-y-2 shrink-0 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
              <Camera className="w-6 h-6 text-teal-600" />
              <span>التعرف البصري على عبوة الدواء (OCR Vision)</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              وجّه الكاميرا أو ارفع صورة لعلبة الدواء لاستخراج الاسم التجاري والمادة الفعالة ومطابقتها بقاعدة البيانات
            </p>
          </div>
        </div>

        {/* Safety Disclaimer Banner */}
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200/80 text-xs text-amber-950 flex items-start gap-2 leading-relaxed">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>
            <strong>تنبيه صيدلاني هام:</strong> لا يُعتبر التعرف البصري وسيلة توثيق نهائية. يجب دائماً التأكد بنفسك من مطابقة الاسم المطبوع، العيار، وتاريخ الصلاحية على العلبة الفيزيائية قبل الاستعمال.
          </span>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column: Image Preview & Upload Controls */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm space-y-4 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">معاينة صورة العبوة</h3>
              <span className="text-xs text-slate-400">يدعم JPG / PNG حتى 10MB</span>
            </div>

            {/* Image Box */}
            <div className="relative aspect-4/3 rounded-2xl overflow-hidden bg-slate-900/5 border border-slate-200 flex items-center justify-center">
              {selectedImage ? (
                <img
                  src={selectedImage}
                  alt="عبوة الدواء"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain p-2"
                />
              ) : (
                <div className="text-center p-6 text-slate-400 space-y-2">
                  <Camera className="w-12 h-12 mx-auto stroke-1" />
                  <p className="text-xs">التقط صورة للعلبة أو اختر صورة من جهازك</p>
                </div>
              )}

              {isAnalyzing && (
                <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-xs flex flex-col items-center justify-center text-white space-y-3">
                  <Loader2 className="w-8 h-8 animate-spin text-teal-400" />
                  <span className="text-xs font-semibold">جاري الفحص البصري بالذكاء الاصطناعي...</span>
                </div>
              )}
            </div>

            {/* Sample Images for Kiosk Demonstration */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-slate-500 block">عينات تجريبية سريعة للكشك:</span>
              <div className="grid grid-cols-2 gap-2">
                {sampleImages.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => handleSelectSample(s.path)}
                    className={`p-2.5 rounded-xl border text-xs text-right transition-colors ${
                      selectedImage === s.path
                        ? 'border-teal-500 bg-teal-50/50 text-teal-900 font-semibold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    {s.nameAr}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-4 border-t border-slate-100 flex items-center gap-3">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept="image/*"
              className="hidden"
            />

            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 min-h-[48px] px-4 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 font-medium text-xs flex items-center justify-center gap-2 transition-colors"
            >
              <Upload className="w-4 h-4 text-slate-500" />
              <span>رفع صورة أو التقاط بالكاميرا</span>
            </button>

            <button
              onClick={handleAnalyzeImage}
              disabled={!selectedImage || isAnalyzing}
              className="flex-1 min-h-[48px] px-6 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all active:scale-95"
            >
              <Eye className="w-4 h-4" />
              <span>فحص العبوة الآن</span>
            </button>
          </div>
        </div>

        {/* Right Column: Extracted Information & Database Matches */}
        <div className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-sm space-y-4 overflow-y-auto">
          <div className="flex items-center justify-between pb-2 border-b border-slate-100">
            <h3 className="font-bold text-slate-900 text-sm">نتائج التحليل البصري والمطابقة</h3>
            {result && (
              <span className={`text-[11px] px-2.5 py-0.5 rounded font-mono font-bold ${
                result.confidence === 'high' ? 'bg-emerald-100 text-emerald-800' :
                result.confidence === 'medium' ? 'bg-blue-100 text-blue-800' :
                'bg-amber-100 text-amber-800'
              }`}>
                دقة القراءة: {result.confidence.toUpperCase()}
              </span>
            )}
          </div>

          {result ? (
            <div className="space-y-4">
              {/* Extracted Data Card */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2 text-xs">
                <span className="text-slate-400 block font-medium">البيانات المستخرجة من الصورة:</span>
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <div>
                    <span className="text-slate-400 block text-[11px]">الاسم المقروء:</span>
                    <span className="font-bold text-slate-900 text-sm">
                      {result.extractedBrandName || 'غير محدد'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">التركيز والعيار:</span>
                    <span className="font-bold font-mono text-teal-700 text-sm">
                      {result.extractedStrength || 'غير محدد'}
                    </span>
                  </div>
                </div>

                {result.extractedActiveIngredient && (
                  <div className="pt-1">
                    <span className="text-slate-400 block text-[11px]">المادة الفعالة:</span>
                    <span className="font-medium text-slate-800">
                      {result.extractedActiveIngredient}
                    </span>
                  </div>
                )}
              </div>

              {/* Verified Matches in Database */}
              <div className="space-y-2">
                <h4 className="font-bold text-slate-900 text-xs flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-teal-600" />
                  <span>المطابقات المقترحة في قاعدة البيانات المعتمدة:</span>
                </h4>

                {result.possibleMatches && result.possibleMatches.length > 0 ? (
                  <div className="space-y-2.5">
                    {result.possibleMatches.map((m, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl border border-slate-200 hover:border-teal-300 transition-colors bg-white space-y-2 text-xs text-right"
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <span className="font-bold text-slate-900 text-sm">{m.medicine.brandNameAr}</span>
                            <span className="text-slate-500 font-sans mr-1.5">({m.medicine.brandNameEn})</span>
                          </div>
                          <span className="text-teal-700 font-mono font-bold">
                            تطابق {m.matchScore}%
                          </span>
                        </div>

                        <p className="text-slate-500 text-[11px] leading-relaxed">
                          {m.matchReason}
                        </p>

                        <div className="pt-2 flex items-center gap-2">
                          <button
                            onClick={() => setSelectedDetailMed(m.medicine)}
                            className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs transition-colors"
                          >
                            عرض بطاقة الدواء الكاملة
                          </button>

                          <button
                            onClick={() => onAskDoctor(`لقد قمت بمسح علبة دواء ${m.medicine.brandNameAr}، أريد معرفة دواعي الاستعمال وموانعه بالتفصيل.`)}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-medium transition-colors"
                          >
                            اسأل د. دواء عنه
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 italic">
                    لم يُعثر على مطابقة مباشرة في السجلات التوضيحية الحالية.
                  </p>
                )}
              </div>

              {/* Safety Note */}
              <div className="p-3 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-950">
                {result.notesAr}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-16 text-center space-y-3 text-slate-400">
              <Eye className="w-10 h-10 text-slate-300 stroke-1" />
              <p className="text-xs max-w-xs">
                اضغط على زر "فحص العبوة الآن" لبدء القراءة البصرية والمطابقة الصيدلانية الآمنة.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Drug Details Monograph Modal */}
      <MedicineDetailModal
        medicine={selectedDetailMed}
        onClose={() => setSelectedDetailMed(null)}
        onAskDoctorAboutMedicine={onAskDoctor}
      />
    </div>
  );
};
