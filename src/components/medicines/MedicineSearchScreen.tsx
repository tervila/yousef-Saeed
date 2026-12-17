import React, { useState, useMemo, useEffect } from 'react';
import {
  Search,
  Pill,
  Filter,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  SlidersHorizontal,
  Bookmark,
  Loader2,
  Building,
  Tag
} from 'lucide-react';
import { MEDICINE_DATABASE, getAllCategories } from '../../data/medicineDatabase.ts';
import { Medicine } from '../../types/pharmacy.ts';
import { MedicineDetailModal } from './MedicineDetailModal.tsx';

interface MedicineSearchScreenProps {
  onAskDoctor: (prompt: string) => void;
}

export const MedicineSearchScreen: React.FC<MedicineSearchScreenProps> = ({
  onAskDoctor
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [selectedMedicine, setSelectedMedicine] = useState<Medicine | null>(null);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const [searchError, setSearchError] = useState<string | null>(null);

  const categories = useMemo(() => {
    return [
      { id: 'All', nameAr: 'جميع الأدوية', nameEn: 'All', count: '27,617' },
      ...getAllCategories()
    ];
  }, []);

  // Direct search execution
  const executeSearch = async (queryText: string, category: string) => {
    setIsLoading(true);
    setSearchError(null);
    try {
      const catParam = category === 'All' ? '' : category;
      const res = await fetch(
        `/api/medicines?q=${encodeURIComponent(queryText)}&category=${encodeURIComponent(catParam)}&limit=36`
      );
      if (!res.ok) {
        throw new Error(`خطأ في استجابة الخادم (${res.status})`);
      }
      const data = await res.json();
      if (Array.isArray(data)) {
        setMedicines(data);
      } else {
        setMedicines([]);
      }
    } catch (err: any) {
      console.error('Search error:', err);
      setSearchError('تعذر الاتصال بقاعدة بيانات الأدوية المصرية. يرجى المحاولة مرة أخرى.');
      const q = queryText.toLowerCase();
      const fallback = MEDICINE_DATABASE.filter(med => {
        const matchesCategory =
          category === 'All' ||
          med.category === category ||
          med.categoryAr === category;
        if (!q) return matchesCategory;
        return (
          matchesCategory &&
          (med.brandNameAr.includes(q) ||
            med.brandNameEn.toLowerCase().includes(q) ||
            med.genericNameEn.toLowerCase().includes(q))
        );
      });
      setMedicines(fallback);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSearchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    executeSearch(searchQuery.trim(), selectedCategory);
  };

  // Debounced search on input change
  useEffect(() => {
    let isCancelled = false;
    const timer = setTimeout(() => {
      if (!isCancelled) {
        executeSearch(searchQuery.trim(), selectedCategory);
      }
    }, 220);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, selectedCategory]);

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-50/70 overflow-hidden pb-16 md:pb-0">
      {/* Search Header Banner */}
      <div className="bg-white border-b border-slate-200/80 p-4 md:p-6 space-y-4 shrink-0 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
              دليل وبحث الأدوية المعتمدة
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              استعلم عن 27,617 مستحضر مسجل بهيئة الدواء المصرية بالاسم التجاري، المادة الفعالة، أو الباركود
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono">
            {isLoading && <Loader2 className="w-3.5 h-3.5 animate-spin text-teal-600" />}
            <span>{medicines.length} مستحضر مطابق</span>
          </div>
        </div>

        {/* Search Input Bar with functional interactive Search button */}
        <form onSubmit={handleSearchSubmit} className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleSearchSubmit();
              }
            }}
            placeholder="ابحث بالاسم التجاري (مثلاً Concor 5mg، Panadol)، المادة الفعالة، الشركة، أو الباركود..."
            className="w-full min-h-[52px] pr-14 pl-12 text-sm bg-slate-50 border border-slate-300 rounded-2xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-transparent transition-all placeholder:text-slate-400 shadow-xs"
          />

          {/* Interactive Search Button with onClick */}
          <button
            type="submit"
            onClick={handleSearchSubmit}
            disabled={isLoading}
            className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[40px] min-h-[40px] rounded-xl bg-slate-900 hover:bg-teal-600 active:scale-95 text-white flex items-center justify-center transition-all shadow-xs cursor-pointer disabled:opacity-50"
            title="بحث فوري (أو اضغط Enter)"
            aria-label="زر البحث"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-teal-300" />
            ) : (
              <Search className="w-4 h-4 text-white" />
            )}
          </button>

          {/* Clear Button */}
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                executeSearch('', selectedCategory);
              }}
              className="absolute left-4 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-700 bg-slate-200 hover:bg-slate-300 w-6 h-6 rounded-full flex items-center justify-center transition-colors cursor-pointer"
              title="مسح البحث"
            >
              ✕
            </button>
          )}
        </form>

        {/* Error notification if search fails */}
        {searchError && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>{searchError}</span>
            </div>
            <button
              onClick={() => setSearchError(null)}
              className="text-amber-700 font-bold px-2 hover:text-amber-900"
            >
              ✕
            </button>
          </div>
        )}

        {/* Category Horizontal Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
          {categories.map((cat) => {
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                onClick={() => {
                  setSelectedCategory(cat.id);
                  executeSearch(searchQuery.trim(), cat.id);
                }}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl whitespace-nowrap font-medium transition-colors border ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span>{cat.nameAr}</span>
                <span className="mr-1.5 opacity-60 font-mono text-[11px]">({cat.count})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Medicines Grid View */}
      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        {isLoading && medicines.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-20 text-center space-y-3">
            <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
            <p className="text-sm text-slate-500 font-medium">جاري فحص السجلات في قاعدة بيانات الأدوية المصرية...</p>
          </div>
        ) : medicines.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {medicines.map((med) => (
              <div
                key={med.id}
                className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs hover:border-slate-300 hover:shadow-md transition-all flex flex-col justify-between text-right group"
              >
                <div className="space-y-3">
                  {/* Category, Units & Price Strip */}
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded truncate max-w-[140px]">
                      {med.categoryAr || med.category}
                    </span>
                    <span className="font-bold text-teal-900 bg-teal-50/80 px-2.5 py-0.5 rounded-full border border-teal-200/60 font-mono text-[11px] shrink-0">
                      {med.price || 'Not available'}
                    </span>
                  </div>

                  {/* Brand & Generic Names */}
                  <div>
                    <h3 className="text-lg font-bold text-slate-900 group-hover:text-teal-700 transition-colors">
                      {med.brandNameAr}
                    </h3>
                    <p className="text-xs font-sans text-slate-500 font-medium truncate">
                      {med.brandNameEn} · <span className="text-slate-400">{med.genericNameEn}</span>
                    </p>
                  </div>

                  {/* Company & Form Pill */}
                  <div className="flex items-center justify-between text-[11px] text-slate-500 bg-slate-50 p-2 rounded-xl border border-slate-100">
                    <span className="truncate">الشركة: <strong className="text-slate-700 font-medium">{med.company || 'Not available'}</strong></span>
                    <span className="shrink-0 font-mono text-slate-600">{med.units || med.forms?.[0] || ''}</span>
                  </div>

                  {/* Active Ingredients Box */}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs text-slate-700 space-y-1">
                    <span className="text-slate-400 block text-[11px]">المادة الفعالة:</span>
                    <div className="font-medium text-slate-800 line-clamp-2">
                      {med.activeIngredients.map(i => i.nameAr !== 'Not available in database' ? `${i.nameAr}` : med.genericNameEn).join(' + ')}
                    </div>
                  </div>

                  {/* Approved Uses / Indications */}
                  {med.approvedUsesAr && med.approvedUsesAr.length > 0 && med.approvedUsesAr[0] !== 'Not available in database' && (
                    <div className="text-xs text-slate-600 space-y-1">
                      <span className="text-slate-400 block text-[11px]">دواعي الاستعمال:</span>
                      <p className="line-clamp-2 leading-relaxed text-[11.5px]">
                        {med.approvedUsesAr.join(' · ')}
                      </p>
                    </div>
                  )}

                  {/* Warning summary */}
                  {med.warningsAr && med.warningsAr.length > 0 && (
                    <div className="text-[11px] text-amber-800 bg-amber-50/60 p-2 rounded-lg border border-amber-100 flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span className="line-clamp-2 leading-snug">{med.warningsAr[0]}</span>
                    </div>
                  )}
                </div>

                {/* Card Action Buttons */}
                <div className="mt-5 pt-3 border-t border-slate-100 flex items-center gap-2">
                  <button
                    onClick={() => setSelectedMedicine(med)}
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Pill className="w-3.5 h-3.5 text-teal-400" />
                    <span>التفاصيل الكاملة</span>
                  </button>

                  <button
                    onClick={() => onAskDoctor(`أود استشارة د. دواء حول دواء ${med.brandNameAr} (${med.brandNameEn})، هل يناسب حالتي؟`)}
                    className="min-h-[42px] px-3 rounded-xl border border-slate-200 hover:bg-teal-50 text-slate-700 hover:text-teal-800 text-xs font-medium transition-colors"
                    title="استشارة الذكاء الاصطناعي"
                  >
                    اسأل د. دواء
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-16 text-center space-y-3 bg-white rounded-3xl border border-slate-200 p-8">
            <Pill className="w-12 h-12 text-slate-300" />
            <h3 className="font-bold text-slate-800 text-lg">لم يتم العثور على أدوية مطابقة للبحث</h3>
            <p className="text-xs text-slate-500 max-w-sm">
              لم نعثر على نتيجة لـ "{searchQuery}". تأكد من كتابة الاسم التجاري أو المادة الفعالة بشكل صحيح، أو اسأل د. دواء مباشرة.
            </p>
            <button
              onClick={() => onAskDoctor(`هل يتوفر دواء أو مادة فعالة باسم: ${searchQuery}؟`)}
              className="mt-2 px-5 py-2.5 rounded-xl bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 transition-colors"
            >
              اسأل د. دواء بالذكاء الاصطناعي
            </button>
          </div>
        )}
      </div>

      {/* Drug Monograph Details Modal */}
      <MedicineDetailModal
        medicine={selectedMedicine}
        onClose={() => setSelectedMedicine(null)}
        onAskDoctorAboutMedicine={onAskDoctor}
      />
    </div>
  );
};
