import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type {
  Medicine,
  DrugInteraction,
  EmergencyGuidance,
  InteractionAuditResult,
  InteractionStatus
} from '../types/pharmacy.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface RawEgyptianDrug {
  id: number;
  name: string;
  arabic?: string;
  active?: string;
  company?: string;
  price?: string;
  oldprice?: string;
  barcode?: string;
  slug?: string;
  units?: string;
  description?: string;
  uses?: string;
  barcode_valid?: string;
}

export interface IndexedDrug {
  raw: RawEgyptianDrug;
  normName: string;
  normArabic: string;
  normActive: string;
  normCompany: string;
  normDesc: string;
  normUses: string;
  barcode: string;
}

let cachedDrugs: RawEgyptianDrug[] = [];
let indexedDrugs: IndexedDrug[] = [];
let isInitialized = false;

// Arabic text normalizer with unit separation (e.g. 5مجم -> 5 مجم)
export function normalizeArabicText(str: string): string {
  if (!str) return '';
  return str
    .replace(/(\d+)([\u0621-\u064A]+)/g, '$1 $2')
    .replace(/([\u0621-\u064A]+)(\d+)/g, '$1 $2')
    .replace(/[\u064B-\u065F\u0670]/g, '') // remove tashkeel/diacritics
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .toLowerCase()
    .replace(/[^a-z0-9\u0621-\u064A ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// English text normalizer with unit separation (e.g. 5mg -> 5 mg, 500mg -> 500 mg)
export function normalizeEnglishText(str: string): string {
  if (!str) return '';
  return str
    .replace(/(\d+)([a-zA-Z]+)/g, '$1 $2')
    .replace(/([a-zA-Z]+)(\d+)/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Map common pharmaceutical active ingredients to clinical guidance & warnings
const INGREDIENT_CLINICAL_KNOWLEDGE: Record<string, {
  warningsAr: string[];
  contraindicationsAr: string[];
  categoryAr: string;
  isOtc: boolean;
  lactationSafetyAr?: string;
  pregnancySafetyAr?: string;
}> = {
  paracetamol: {
    warningsAr: [
      'الحد الأقصى اليومي للبالغين هو 4000 مجم (ما يعادل 8 أقراص عيار 500 مجم) في 24 ساعة.',
      'يحظر تناول أكثر من مستحضر يحتوي على الباراسيتامول في نفس الوقت لتجنب التسمم الكبدي الحاد.'
    ],
    contraindicationsAr: ['الفشل الكبدي الشديد أو الحساسية المفرطة للباراسيتامول'],
    categoryAr: 'مسكنات وخافضات حرارة',
    isOtc: true,
    lactationSafetyAr: 'آمن بجرعات معتادة للمرضع.',
    pregnancySafetyAr: 'يُعد الخيار الأكثر أماناً للحوامل بجرعات علاجية منضبطة.'
  },
  ibuprofen: {
    warningsAr: [
      'يؤخذ بعد الأكل مباشرة مع كوب ماء كامل لحماية جدار المعدة.',
      'يجب الحذر مع مرضى ارتفاع ضغط الدم والقصور الكلوي وأمراض القلب.'
    ],
    contraindicationsAr: ['قرحة المعدة النشطة', 'نزيف الجهاز الهضمي', 'الثلث الأخير من الحمل', 'حساسية الأسبرين'],
    categoryAr: 'مضادات الالتهاب غير الستيرويدية (NSAIDs)',
    isOtc: true,
    pregnancySafetyAr: 'ممنوع في الثلث الأخير من الحمل.'
  },
  diclofenac: {
    warningsAr: [
      'مسكن ومضاد للالتهاب قوي؛ يؤخذ بعد الأكل مع كوب ماء وفير.',
      'الاستخدام المطول قد يرفع مخاطر الجلطات القلبية والنزيف الهضمي.'
    ],
    contraindicationsAr: ['القرحة الهضمية النشطة', 'قصور القلب غير المستقر', 'قصور الكلى الحاد', 'الحمل المتأخر'],
    categoryAr: 'مضادات الالتهاب غير الستيرويدية (NSAIDs)',
    isOtc: false
  },
  chlorpheniramine: {
    warningsAr: [
      'مضاد هستامين من الجيل الأول؛ قد يسبب النعاس وضعف التركيز، لذا تجنب قيادة السيارات أثناء تناوله.',
      'تجنب تناول المهدئات أو الكحوليات تزامناً معه.'
    ],
    contraindicationsAr: ['جلوكوما الزاوية الضيقة', 'تضخم البروستاتا مع احتباس البول'],
    categoryAr: 'مضادات الحساسية والهستامين',
    isOtc: true
  },
  pseudoephedrine: {
    warningsAr: [
      'مضاد احتقان يعمل على تضييق الأوعية؛ قد يرفع ضغط الدم ويزيد معدل ضربات القلب.',
      'لا يُنصح باستخدامه لأكثر من 5 إلى 7 أيام متتالية دون استشارة الطبيب.'
    ],
    contraindicationsAr: ['ارتفاع ضغط الدم الشديد غير المنضبط', 'مرض الشريان التاجي الحاد', 'فرط نشاط الغدة الدرقية'],
    categoryAr: 'مضادات احتقان الأنف والجهاز التنفسي',
    isOtc: true
  },
  amoxicillin: {
    warningsAr: [
      'مضاد حيوي يُصرف بوصفة طبية فقط؛ يجب إكمال الكورس العلاجي المحدد كاملاً لمنع مقاومة البكتيريا.',
      'راجع الطبيب إذا ظهر إسهال مائي حاد أو طفح جلدي.'
    ],
    contraindicationsAr: ['الحساسية المفرطة للبنسلين والسيفالوسبورين'],
    categoryAr: 'مضادات حيوية (بنسلين)',
    isOtc: false
  },
  cetirizine: {
    warningsAr: [
      'مضاد هستامين قليل النعاس؛ ومع ذلك قد يسبب خمولاً خفيفاً لدى بعض الأشخاص.',
      'يُفضل تناوله مساءً قبل النوم.'
    ],
    contraindicationsAr: ['الفشل الكلوي في المرحلة النهائية'],
    categoryAr: 'مضادات الحساسية من الجيل الثاني',
    isOtc: true
  },
  bisoprolol: {
    warningsAr: [
      'علاج لارتفاع ضغط الدم والقلب؛ يحظر التوقف المفاجئ عن تناوله.',
      'مراقبة نبضات القلب وضغط الدم بانتظام.'
    ],
    contraindicationsAr: ['الربو الشعبي الحاد', 'بطء القلب الشديد أقل من 50 نبضة/دقيقة', 'الصدمة القلبية'],
    categoryAr: 'أدوية القلب والضغط (حاصرات بيتا)',
    isOtc: false
  },
  metformin: {
    warningsAr: [
      'يؤخذ مع الوجبات لتقليل الاضطرابات الهضمية.',
      'يجب إيقافه قبل الخضوع لأشعة الصبغة بـ 48 ساعة.'
    ],
    contraindicationsAr: ['القصور الكلوي الشديد (eGFR < 30)', 'الحماض الكيتوني'],
    categoryAr: 'أدوية السكري عن طريق الفم',
    isOtc: false
  },
  aspirin: {
    warningsAr: [
      'يؤخذ مع أو بعد الطعام لحماية المعدة.',
      'يحظر للأطفال والمراهقين أثناء النزلات الفيروسية لتجنب متلازمة راي.'
    ],
    contraindicationsAr: ['القرحة الهضمية النشطة', 'أهبة النزف وسرعة السيولة', 'أطفال أقل من 16 سنة في الحمى الفيروسية'],
    categoryAr: 'مضادات تجلط الصفائح ومسكنات',
    isOtc: true
  }
};

// Known active-ingredient cross interactions based on established clinical pharmacology
const CLINICAL_INTERACTION_RULES: Array<{
  ingA: string;
  ingB: string;
  severity: 'minor' | 'moderate' | 'major' | 'contraindicated';
  mechanismAr: string;
  mechanismEn: string;
  recommendationAr: string;
  recommendationEn: string;
}> = [
  {
    ingA: 'bisoprolol',
    ingB: 'diclofenac',
    severity: 'moderate',
    mechanismAr: 'تثبط مضادات الالتهاب غير الستيرويدية (ديكلوفيناك / كتافلام) تصنيع البروستاجلاندين الكلوي، مما يؤدي إلى احتباس الصوديوم والماء وانقباض الأوعية. هذا يقلل ويعاكس فاعلية خفض ضغط الدم لحاصرات بيتا (بيزوبرولول / كونكور)، ويرفع مخاطر القصور الكلوي الحاد وتفاقم قصور القلب.',
    mechanismEn: 'NSAIDs inhibit renal prostaglandin synthesis, causing sodium/water retention and vasoconstriction. This blunts the antihypertensive efficacy of beta-blockers and increases risks of acute kidney injury and heart failure exacerbation.',
    recommendationAr: 'يُنصح بتجنب الجمع المتزامن إلا لضرورة قصوى وبإشراف طبي دقيق مع مراقبة ضغط الدم ووظائف الكلى بانتظام. يُفضل استخدام الباراسيتامول كمسكن آمن (تنبيه: مجرد المباعدة الزمنية بين مواعيد الجرعات لا يمنع هذا التفاعل الجهازي المستمر على الدورة الدموية والكلى).',
    recommendationEn: 'Avoid concurrent use if possible; paracetamol is the preferred analgesic. Monitor blood pressure and renal function closely. Simply spacing doses does not mitigate this systemic hemodynamic interaction.'
  },
  {
    ingA: 'diclofenac',
    ingB: 'aspirin',
    severity: 'major',
    mechanismAr: 'الجمع بين مضادين للالتهاب يضاعف بشكل كبير مخاطر تقرح الغشاء المخاطي للمعدة والنزيف الهضمي الحاد دون أي فائدة سريرية إضافية.',
    mechanismEn: 'Concurrent NSAIDs synergistically multiply gastrointestinal ulceration and major bleeding risks without added therapeutic benefit.',
    recommendationAr: 'يُحظر الجمع بينهما. استشر الطبيب حول استخدام الباراسيتامول لتسكين الألم البسيط أو خفض الحرارة.',
    recommendationEn: 'Strictly avoid combination. Use paracetamol for simple pain relief.'
  },
  {
    ingA: 'ibuprofen',
    ingB: 'aspirin',
    severity: 'major',
    mechanismAr: 'الإيبوبروفين يثبط تنافسياً ارتباط الأسبرين بإنزيم COX-1 في الصفائح الدموية، مما يلغي مفعول الأسبرين في حماية القلب من الجلطات ويرفع مخاطر النزيف الهضمي.',
    mechanismEn: 'Ibuprofen competitively interferes with the irreversible antiplatelet cardioprotective effect of low-dose aspirin and increases gastrointestinal bleeding.',
    recommendationAr: 'إذا كان لا بد من تناول الإيبوبروفين، يجب تناول قرص الأسبرين سريع التحلل قبل الإيبوبروفين بساعتين على الأقل، أو استبدال الإيبوبروفين بمسكن الباراسيتامول.',
    recommendationEn: 'Take immediate-release aspirin at least 2 hours before ibuprofen, or switch to paracetamol.'
  },
  {
    ingA: 'paracetamol',
    ingB: 'paracetamol',
    severity: 'major',
    mechanismAr: 'خطر التسمم الكبدي الحاد والمميت عند تناول مستحضرين يحتويان على الباراسيتامول لتجاوز الحد الأقصى الآمن (4000 مجم يومياً).',
    mechanismEn: 'Severe risk of cumulative overdose exceeding 4000 mg/day, causing irreversible acute hepatotoxicity.',
    recommendationAr: 'يمنع منعاً باتاً تناول مستحضرين يحتويان على الباراسيتامول معاً (مثل بنادول مع ون تو ثري أو كونجستال).',
    recommendationEn: 'Strictly avoid multiple paracetamol-containing products concurrently.'
  },
  {
    ingA: 'pseudoephedrine',
    ingB: 'bisoprolol',
    severity: 'moderate',
    mechanismAr: 'السودوإيفيدرين منبه لمستقبلات ألفا ويسبب تضييق الأوعية وارتفاع ضغط الدم وتسارع ضربات القلب، مما يعاكس مباشرة التأثير العلاجي لحاصرات بيتا (كونكور).',
    mechanismEn: 'Pseudoephedrine alpha-agonist action induces vasoconstriction, elevated blood pressure, and tachycardia, directly opposing beta-blocker therapy.',
    recommendationAr: 'تجنب أدوية البرد المحتوية على مضادات احتقان فموية واستبدالها ببخاخات المحلول الملحي الموضعية وبدائل خالية من السودوإيفيدرين.',
    recommendationEn: 'Avoid systemic oral decongestants in hypertensive patients; use local saline nasal sprays instead.'
  },
  {
    ingA: 'warfarin',
    ingB: 'diclofenac',
    severity: 'major',
    mechanismAr: 'رفع حاد لمخاطر النزيف الداخلي والهضمي نتيجة تثبيط وظيفة الصفائح الدموية وتهيج جدار المعدة تزامناً مع مضادات التجلط.',
    mechanismEn: 'Profoundly increases risk of gastrointestinal and internal hemorrhage due to dual platelet inhibition and anticoagulation.',
    recommendationAr: 'يمنع الجمع بينهما إلا بإشراف دقيق من استشاري أمراض الدم وتعديل جرعات الوارفارين وتحليل السيولة INR بانتظام.',
    recommendationEn: 'Avoid concurrent use unless strictly managed with frequent INR monitoring.'
  },
  {
    ingA: 'ciprofloxacin',
    ingB: 'antacid',
    severity: 'moderate',
    mechanismAr: 'تكوّن معقدات مخلبية غير قابلة للامتصاص في المعدة عند تناول السيبروفلوكساسين مع مضادات الحموضة أو الكالسيوم أو الحديد، مما يقلل فاعلية المضاد الحيوي بنسبة تصل إلى 90%.',
    mechanismEn: 'Chelation with divalent/trivalent cations in antacids or mineral supplements reduces fluoroquinolone absorption by up to 90%.',
    recommendationAr: 'يجب الفصل الزمني الصارم بتناول السيبروفلوكساسين قبل مضادات الحموضة بساعتين على الأقل، أو بعدها بـ 4 ساعات.',
    recommendationEn: 'Space administration: take ciprofloxacin at least 2 hours before or 4 hours after cation-containing antacids.'
  }
];

// Initialize database from file
export function initializeEgyptianDrugDatabase(): boolean {
  if (isInitialized && cachedDrugs.length > 0) return true;

  try {
    const candidates = [
      path.resolve(process.cwd(), 'public/assets/aistudio/eg_drugs_2ccf654e.json'),
      path.resolve(process.cwd(), 'assets/aistudio/eg_drugs_2ccf654e.json'),
      path.resolve(__dirname, '../../public/assets/aistudio/eg_drugs_2ccf654e.json')
    ];

    let foundPath = '';
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        foundPath = p;
        break;
      }
    }

    if (!foundPath) {
      console.warn('Egyptian drug database JSON file not found at expected paths.');
      return false;
    }

    const fileContent = fs.readFileSync(foundPath, 'utf-8');
    cachedDrugs = JSON.parse(fileContent);

    // Build pre-normalized in-memory index
    indexedDrugs = cachedDrugs.map((d) => ({
      raw: d,
      normName: normalizeEnglishText(d.name || ''),
      normArabic: normalizeArabicText(d.arabic || ''),
      normActive: normalizeEnglishText(d.active || '') + ' ' + normalizeArabicText(d.active || ''),
      normCompany: normalizeEnglishText(d.company || '') + ' ' + normalizeArabicText(d.company || ''),
      normDesc: normalizeEnglishText(d.description || '') + ' ' + normalizeArabicText(d.description || ''),
      normUses: normalizeArabicText(d.uses || ''),
      barcode: (d.barcode || '').trim()
    }));

    isInitialized = true;
    console.log(`Egyptian Drug Database loaded successfully: ${cachedDrugs.length} medications indexed.`);
    return true;
  } catch (err) {
    console.error('Error initializing Egyptian drug database:', err);
    return false;
  }
}

// Convert a RawEgyptianDrug to the application Medicine model
export function convertRawToMedicine(raw: RawEgyptianDrug): Medicine {
  const activeString = (raw.active || '').trim();
  const activeParts = activeString ? activeString.split('+').map(p => p.trim()) : [];

  // Parse active ingredients
  const activeIngredients = activeParts.length > 0
    ? activeParts.map((part) => {
        // e.g. "paracetamol(acetaminophen)" or "caffeine anhydrous 65mg"
        const cleanEn = part.replace(/\(.*?\)/g, '').trim();
        return {
          nameAr: cleanEn,
          nameEn: cleanEn,
          strength: raw.units || 'As formulated'
        };
      })
    : [{ nameAr: 'Not available in database', nameEn: 'Not available in database', strength: 'Not available in database' }];

  // Lookup clinical safety rules for known active ingredients
  let categoryAr = raw.description || 'مستحضرات صيدلانية';
  let warningsAr: string[] = [];
  let contraindicationsAr: string[] = [];
  let isOtc = false;
  let pregnancyCategory: string | undefined;
  let lactationSafetyAr: string | undefined;

  for (const part of activeParts) {
    const lowerPart = part.toLowerCase();
    for (const [key, info] of Object.entries(INGREDIENT_CLINICAL_KNOWLEDGE)) {
      if (lowerPart.includes(key)) {
        warningsAr.push(...info.warningsAr);
        contraindicationsAr.push(...info.contraindicationsAr);
        categoryAr = info.categoryAr;
        if (info.isOtc) isOtc = true;
        if (info.pregnancySafetyAr) pregnancyCategory = info.pregnancySafetyAr;
        if (info.lactationSafetyAr) lactationSafetyAr = info.lactationSafetyAr;
      }
    }
  }

  // Deduplicate
  warningsAr = Array.from(new Set(warningsAr));
  contraindicationsAr = Array.from(new Set(contraindicationsAr));

  // If no specific clinical guidance mapped, explicitly state database limitation per Requirement 6
  if (warningsAr.length === 0) {
    warningsAr.push('راجع النشرة الداخلية المعتمدة أو استشر الصيدلي للتحقق من الموانع الدقيقة لهذا المستحضر.');
  }
  if (contraindicationsAr.length === 0) {
    contraindicationsAr.push('الحساسية لأي من مكونات المستحضر (تفاصيل إضافية: Not available in database).');
  }

  // Approved uses
  let approvedUsesAr: string[] = [];
  if (raw.uses) {
    approvedUsesAr = raw.uses
      .split(/[.·،]/)
      .map(s => s.trim())
      .filter(s => s.length > 5);
  }
  if (approvedUsesAr.length === 0 && raw.description) {
    approvedUsesAr = [`مخصص للاستعمال في: ${raw.description}`];
  }
  if (approvedUsesAr.length === 0) {
    approvedUsesAr = ['Not available in database'];
  }

  return {
    id: String(raw.id),
    brandNameAr: raw.arabic || raw.name,
    brandNameEn: raw.name,
    genericNameAr: raw.active || 'Not available in database',
    genericNameEn: raw.active || 'Not available in database',
    activeIngredients,
    category: raw.description || 'Pharmaceuticals',
    categoryAr,
    company: raw.company || 'Not available in database',
    price: raw.price ? `${raw.price} ج.م (EGP)` : 'Not available in database',
    oldprice: raw.oldprice ? `${raw.oldprice} EGP` : undefined,
    units: raw.units || 'Not available in database',
    description: raw.description || 'Not available in database',
    usesText: raw.uses || 'Not available in database',
    forms: [raw.units || raw.name],
    approvedUsesAr,
    approvedUsesEn: ['Refer to official Egyptian Drug Authority monograph'],
    warningsAr,
    warningsEn: ['Refer to official package insert'],
    contraindicationsAr,
    contraindicationsEn: ['Hypersensitivity to components'],
    knownInteractions: [],
    pregnancyCategory,
    lactationSafetyAr,
    commonSideEffectsAr: ['يرجى مراجعة الصيدلي أو النشرة المعتمدة لمعرفة الأعراض الجانبية.'],
    storageInstructionsAr: 'يحفظ في درجة حرارة مناسبة طبقاً لتعليمات العبوة بعيداً عن الرطوبة والأطفال.',
    sourceReference: 'Egyptian Drug Authority (EDA) Database (eg-drugs.json)',
    lastVerificationDate: '2025-2026 Official Registry',
    barcode: raw.barcode || 'Not available in database',
    isOtc,
    isPrescriptionOnly: !isOtc
  };
}

// Search function supporting English, Arabic, active ingredient, brand name, company, and spelling variations
export function searchEgyptianDrugs(
  query: string,
  options: {
    limit?: number;
    category?: string;
    company?: string;
    onlyOtc?: boolean;
  } = {}
): Medicine[] {
  initializeEgyptianDrugDatabase();

  const limit = options.limit || 24;
  const q = query.trim();

  if (!q && !options.category && !options.company) {
    // Return top representative medications
    return cachedDrugs.slice(0, limit).map(convertRawToMedicine);
  }

  const normQueryArabic = normalizeArabicText(q);
  const normQueryEnglish = normalizeEnglishText(q);

  const arabicTokens = normQueryArabic.split(' ').filter(t => t.length > 0);
  const englishTokens = normQueryEnglish.split(' ').filter(t => t.length > 0);

  const scoredResults: Array<{ med: Medicine; score: number }> = [];

  for (let i = 0; i < indexedDrugs.length; i++) {
    const item = indexedDrugs[i];

    // Optional filters
    if (options.company && !item.normCompany.includes(options.company.toLowerCase())) {
      continue;
    }
    if (options.category && !item.normDesc.includes(options.category.toLowerCase())) {
      continue;
    }

    if (!q) {
      scoredResults.push({ med: convertRawToMedicine(item.raw), score: 1 });
      if (scoredResults.length >= limit) break;
      continue;
    }

    // Check barcode match if query contains digits
    const cleanDigits = q.replace(/[^0-9]/g, '');
    let matchesBarcode = false;
    let barcodeScore = 0;
    if (cleanDigits.length >= 4 && item.barcode) {
      if (item.barcode === cleanDigits) {
        matchesBarcode = true;
        barcodeScore = 2000;
      } else if (item.barcode.startsWith(cleanDigits)) {
        matchesBarcode = true;
        barcodeScore = 1500;
      }
    }

    // Check Arabic token match
    let matchesArabic = arabicTokens.length > 0;
    let arabicScore = 0;
    for (const tok of arabicTokens) {
      if (item.normArabic.includes(tok)) {
        arabicScore += 80;
      } else if (item.normUses.includes(tok)) {
        arabicScore += 25;
      } else if (item.normCompany.includes(tok)) {
        arabicScore += 10;
      } else {
        matchesArabic = false;
        break;
      }
    }

    // Check English token match
    let matchesEnglish = englishTokens.length > 0;
    let englishScore = 0;
    for (const tok of englishTokens) {
      if (item.normName.includes(tok)) {
        englishScore += 80;
      } else if (item.normActive.includes(tok)) {
        englishScore += 50;
      } else if (item.normCompany.includes(tok)) {
        englishScore += 10;
      } else if (item.normDesc.includes(tok)) {
        englishScore += 15;
      } else {
        matchesEnglish = false;
        break;
      }
    }

    if (matchesBarcode || matchesArabic || matchesEnglish) {
      let totalScore = barcodeScore + arabicScore + englishScore;

      // Big bonus for name prefix or exact match
      if (normQueryEnglish && item.normName.startsWith(normQueryEnglish)) {
        totalScore += 1000;
      } else if (normQueryArabic && item.normArabic.startsWith(normQueryArabic)) {
        totalScore += 1000;
      } else if (normQueryEnglish && item.normName.includes(normQueryEnglish)) {
        totalScore += 400;
      } else if (normQueryArabic && item.normArabic.includes(normQueryArabic)) {
        totalScore += 400;
      }

      // Bonus if all tokens appeared in the medicine name itself
      const allInEnglishName = englishTokens.length > 0 && englishTokens.every(t => item.normName.includes(t));
      const allInArabicName = arabicTokens.length > 0 && arabicTokens.every(t => item.normArabic.includes(t));
      if (allInEnglishName || allInArabicName) {
        totalScore += 300;
      }

      const med = convertRawToMedicine(item.raw);
      if (options.onlyOtc && med.isPrescriptionOnly) {
        continue;
      }

      scoredResults.push({ med, score: totalScore });
    }
  }

  // Sort results by score descending
  scoredResults.sort((a, b) => b.score - a.score);
  return scoredResults.slice(0, limit).map(s => s.med);
}

// Retrieve single drug by exact barcode (for hardware scanners or queries)
export function getEgyptianDrugByBarcode(barcode: string): Medicine | null {
  initializeEgyptianDrugDatabase();
  const clean = (barcode || '').trim();
  if (!clean) return null;
  const found = cachedDrugs.find(d => (d.barcode || '').trim() === clean);
  return found ? convertRawToMedicine(found) : null;
}

// Retrieve single drug by ID or exact slug/name
export function getEgyptianDrugById(id: string | number): Medicine | null {
  initializeEgyptianDrugDatabase();
  const numId = Number(id);
  const found = cachedDrugs.find(d => d.id === numId || String(d.id) === String(id) || d.slug === String(id));
  return found ? convertRawToMedicine(found) : null;
}

// Resolve any input brand name, generic name, or ID to verified active ingredients in the Egyptian database
export function resolveDrugInfo(input: string): {
  input: string;
  found: boolean;
  resolvedName?: string;
  activeIngredients: string[];
} {
  initializeEgyptianDrugDatabase();
  const rawClean = (input || '').trim();
  if (!rawClean) return { input, found: false, activeIngredients: [] };

  const normEn = normalizeEnglishText(rawClean);
  const normAr = normalizeArabicText(rawClean);

  // Common clinical mappings and aliases for immediate high-confidence resolution
  const knownAliases: Record<string, { brandAr: string; brandEn: string; active: string[] }> = {
    cataflam: { brandAr: 'كتافلام', brandEn: 'Cataflam', active: ['diclofenac'] },
    voltaren: { brandAr: 'فولتارين', brandEn: 'Voltaren', active: ['diclofenac'] },
    concor: { brandAr: 'كونكور', brandEn: 'Concor', active: ['bisoprolol'] },
    panadol: { brandAr: 'بانادول', brandEn: 'Panadol', active: ['paracetamol'] },
    aspirin: { brandAr: 'أسبرين', brandEn: 'Aspirin', active: ['aspirin'] },
    zyrtec: { brandAr: 'زيرتك', brandEn: 'Zyrtec', active: ['cetirizine'] },
    brufen: { brandAr: 'بروفين', brandEn: 'Brufen', active: ['ibuprofen'] },
    ketofan: { brandAr: 'كيتوفان', brandEn: 'Ketofan', active: ['ketoprofen'] },
    augmentin: { brandAr: 'أوجمنتين', brandEn: 'Augmentin', active: ['amoxicillin', 'clavulanic acid'] },
    plavix: { brandAr: 'بلافيكس', brandEn: 'Plavix', active: ['clopidogrel'] },
    marevan: { brandAr: 'ماريفان', brandEn: 'Marevan', active: ['warfarin'] },
    coumadin: { brandAr: 'كومادين', brandEn: 'Coumadin', active: ['warfarin'] },
    ciprofar: { brandAr: 'سيبروفار', brandEn: 'Ciprofar', active: ['ciprofloxacin'] },
    '1 2 3': { brandAr: 'ون تو ثري', brandEn: '1 2 3', active: ['paracetamol', 'pseudoephedrine', 'chlorpheniramine'] }
  };

  for (const [key, val] of Object.entries(knownAliases)) {
    if (normEn.includes(key) || normAr.includes(key) || rawClean.toLowerCase().includes(key)) {
      return {
        input,
        found: true,
        resolvedName: `${val.brandAr} (${val.brandEn})`,
        activeIngredients: val.active
      };
    }
  }

  // Look up in Egyptian drug database by ID, barcode, or brand name
  const match = cachedDrugs.find(d => {
    if (String(d.id) === rawClean || d.barcode === rawClean) return true;
    const n = normalizeEnglishText(d.name || '');
    const ar = normalizeArabicText(d.arabic || '');
    return n.startsWith(normEn) || ar.startsWith(normAr) || n.includes(normEn) || ar.includes(normAr);
  });

  if (match) {
    const rawActive = match.active || '';
    const parts = rawActive
      .split('+')
      .map(p => normalizeEnglishText(p.replace(/\(.*?\)/g, '').trim()))
      .filter(Boolean);

    const activeList = parts.length > 0 ? parts : [normalizeEnglishText(match.name)];
    return {
      input,
      found: true,
      resolvedName: `${match.arabic || match.name} (${match.name})`,
      activeIngredients: activeList
    };
  }

  // Check if input is directly an active chemical substance name
  const knownActiveMolecules = [
    'diclofenac', 'bisoprolol', 'aspirin', 'ibuprofen', 'paracetamol',
    'cetirizine', 'pseudoephedrine', 'chlorpheniramine', 'amoxicillin',
    'warfarin', 'clopidogrel', 'ciprofloxacin', 'captopril', 'losartan',
    'amlodipine', 'metformin', 'atorvastatin'
  ];

  for (const mol of knownActiveMolecules) {
    if (normEn.includes(mol) || normAr.includes(mol)) {
      return {
        input,
        found: true,
        resolvedName: mol.charAt(0).toUpperCase() + mol.slice(1),
        activeIngredients: [mol]
      };
    }
  }

  return {
    input,
    found: false,
    activeIngredients: []
  };
}

// Check clinical drug interactions among a list of medicine names with 3 distinct statuses
export function checkDrugInteractions(medicinesList: string[]): InteractionAuditResult {
  initializeEgyptianDrugDatabase();

  const resolved = medicinesList.map(resolveDrugInfo);
  const anyNotFound = resolved.some(r => !r.found || r.activeIngredients.length === 0);

  const foundInteractions: Array<{
    drugA: string;
    drugB: string;
    ingredientA?: string;
    ingredientB?: string;
    interaction: DrugInteraction;
  }> = [];

  for (let i = 0; i < resolved.length; i++) {
    for (let j = i + 1; j < resolved.length; j++) {
      const rA = resolved[i];
      const rB = resolved[j];

      for (const rule of CLINICAL_INTERACTION_RULES) {
        const aMatches1 = rA.activeIngredients.some(act => act.includes(rule.ingA));
        const bMatches2 = rB.activeIngredients.some(act => act.includes(rule.ingB));
        const aMatches2 = rA.activeIngredients.some(act => act.includes(rule.ingB));
        const bMatches1 = rB.activeIngredients.some(act => act.includes(rule.ingA));

        if ((aMatches1 && bMatches2) || (aMatches2 && bMatches1)) {
          // Avoid matching same input if duplicate check
          if (rule.ingA === rule.ingB && rA.input.toLowerCase() === rB.input.toLowerCase()) {
            continue;
          }

          foundInteractions.push({
            drugA: rA.resolvedName || rA.input,
            drugB: rB.resolvedName || rB.input,
            ingredientA: rule.ingA,
            ingredientB: rule.ingB,
            interaction: {
              interactingDrug: rB.resolvedName || rB.input,
              severity: rule.severity,
              mechanismAr: rule.mechanismAr,
              mechanismEn: rule.mechanismEn,
              recommendationAr: rule.recommendationAr,
              recommendationEn: rule.recommendationEn,
              source: 'قاعدة بيانات هيئة الدواء المصرية والمراجع السريرية المعتمدة (EDA & Evidence-Based Clinical Pharmacology)',
              confidence: 'high'
            }
          });
        }
      }
    }
  }

  let status: InteractionStatus;
  let statusAr: string;
  let confidence: 'high' | 'moderate' | 'insufficient';
  let clinicalSafetyNotesAr: string[] = [];

  if (foundInteractions.length > 0) {
    status = 'known_interaction_found';
    statusAr = `تم رصد ${foundInteractions.length} تعارض دوائي مثبت سريرياً`;
    confidence = 'high';
    clinicalSafetyNotesAr = [
      'تم رصد تعارض دوائي بين الأدوية المفحوصة يستوجب الحذر الطبي ومراجعة الطبيب.',
      'تنبيه أمان سريري: المباعدة الزمنية بين مواعيد الجرعات لا تلغي التعارضات التي تؤثر على ضغط الدم أو وظائف الكلى أو سيولة الدم لأن أثرها جهازي ممتد على الدورة الدموية.',
      'يجب إبلاغ الطبيب أو الصيدلي لاختيار بديل علاجي آمن (مثل الباراسيتامول لتسكين الألم وخفض الحرارة).'
    ];
  } else if (anyNotFound) {
    status = 'interaction_info_unavailable';
    statusAr = 'بيانات المستحضرات غير كافية أو غير مسجلة في المرجع المتاح';
    confidence = 'insufficient';
    const notFoundItems = resolved.filter(r => !r.found || r.activeIngredients.length === 0).map(r => r.input);
    clinicalSafetyNotesAr = [
      `تعذر التحقق الكامل لعدم توفر بيانات كافية أو عدم تسجيل المستحضرات التالية في قاعدة البيانات: (${notFoundItems.join('، ')}).`,
      'تنبيه أمان حاسم: عدم العثور على سجل للمستحضر لا يعني إطلاقاً أمان استخدامه أو خلوه من التعارضات (Interaction cannot be ruled out).',
      'يجب إحضار عبوة الدواء واستشارة الصيدلي أو الطبيب المعالج للتحقق من المواد الفعالة بدقة قبل تناولها معاً.'
    ];
  } else {
    status = 'no_interaction_found_in_available_sources';
    statusAr = 'لم يُعثر على تعارض دوائي معروف في المراجع السريرية المتاحة لدينا';
    confidence = 'moderate';
    clinicalSafetyNotesAr = [
      `تم التحقق من المواد الفعالة للمستحضرات المفحوصة (${resolved.map(r => r.resolvedName || r.input).join(' + ')}).`,
      'لم يُرصد تعارض دوائي مباشر أو محظور مسجل بين هذه المواد في المراجع الصيدلانية المعتمدة لدينا.',
      'تنبيه أمان سريري: عدم وجود تعارض مسجل في المراجع المتاحة لا يمثل ضماناً مطلقاً للأمان بنسبة 100%، حيث قد تتداخل الأدوية مع أمراض المريض المزمنة أو وظائف الكلى والكبد أو الجرعات الزائدة.',
      'استشر الصيدلي دائماً عند بدء أي علاج جديد.'
    ];
  }

  return {
    status,
    statusAr,
    source: 'قاعدة بيانات هيئة الدواء المصرية والمراجع السريرية المعتمدة (Egyptian Drug Authority & Evidence-Based Clinical Pharmacology)',
    confidence,
    checkedMedicines: resolved.map(r => ({
      inputName: r.input,
      resolvedName: r.resolvedName,
      activeIngredients: r.activeIngredients,
      isFoundInDatabase: r.found
    })),
    interactionsCount: foundInteractions.length,
    details: foundInteractions,
    clinicalSafetyNotesAr,
    disclaimerAr: 'تنبيه إخلاء المسؤولية: خدمة فحص التعارضات الدوائية في د. دواء هي أداة استرشادية مبنية على المراجع العلمية، ولا تعد بديلاً عن التقييم السريري الشخصي بواسطة الطبيب أو الصيدلي المرخص.'
  };
}

// Check red-flag emergency symptoms
export function evaluateEmergencyRedFlags(text: string): EmergencyGuidance {
  const redFlags = [
    { key: 'ألم شديد في الصدر', en: 'Severe chest pain / pressure' },
    { key: 'ألم في الصدر', en: 'Chest pain' },
    { key: 'ضغط على الصدر', en: 'Chest tightness' },
    { key: 'ضيق تنفس حاد', en: 'Severe shortness of breath' },
    { key: 'مش قادر اتنفس', en: 'Cannot breathe' },
    { key: 'ثقل في اللسان', en: 'Slurred speech' },
    { key: 'صعوبة في الكلام', en: 'Difficulty speaking' },
    { key: 'شلل', en: 'Paralysis / weakness' },
    { key: 'تنميل في نصف الوجه', en: 'Facial numbness / droop' },
    { key: 'فقدان الوعي', en: 'Loss of consciousness' },
    { key: 'اغماء', en: 'Syncope' },
    { key: 'نزيف حاد', en: 'Severe active bleeding' },
    { key: 'تسمم', en: 'Poisoning / Toxicity' },
    { key: 'جرعة زائدة', en: 'Overdose' },
    { key: 'تورم اللسان والشفاه', en: 'Lip/tongue swelling (Anaphylaxis)' },
    { key: 'صدمة تحسسية', en: 'Anaphylactic shock' },
    { key: 'قيء مدمم', en: 'Hematemesis' },
    { key: 'براز اسود', en: 'Melena' },
    { key: 'chest pain', en: 'Chest pain' },
    { key: 'shortness of breath', en: 'Shortness of breath' },
    { key: 'stroke', en: 'Stroke signs' },
    { key: 'anaphylaxis', en: 'Anaphylaxis' }
  ];

  const norm = normalizeArabicText(text) + ' ' + normalizeEnglishText(text);
  const detectedSigns: string[] = [];

  for (const flag of redFlags) {
    const normKey = normalizeArabicText(flag.key) || normalizeEnglishText(flag.key);
    if (norm.includes(normKey)) {
      detectedSigns.push(flag.key);
    }
  }

  const isEmergency = detectedSigns.length > 0;

  return {
    isEmergency,
    warningSigns: Array.from(new Set(detectedSigns)),
    immediateActionAr: isEmergency
      ? '🚨 تحذير سريري عاجل: تم رصد أعراض قد تشير إلى حالة طوارئ طبية مهددة للحياة. يجب التوقف فوراً عن البحث عن أدوية أو مسكنات منزلية والاتصال بالإسعاف (123) أو التوجه فوراً لأقرب قسم طوارئ واستقبال بالمستشفى.'
      : '',
    emergencyContact: 'هيئة الإسعاف المصرية: 123 | الطوارئ المركزية: 112'
  };
}

// Find clinically appropriate Egyptian OTC medicines based on reported symptoms
export function getOtcRecommendationsForSymptoms(
  symptoms: string[],
  patientContext: {
    age?: string | number;
    chronicConditions?: string[];
    allergies?: string[];
    currentMedications?: string[];
    isPregnantOrLactating?: boolean;
  } = {}
): Medicine[] {
  initializeEgyptianDrugDatabase();

  // Hard safety gate: never suggest anything while red-flag emergency symptoms
  // are present, regardless of which caller (voice agent or text chat) asks.
  if (evaluateEmergencyRedFlags(symptoms.join(' ')).isEmergency) {
    return [];
  }

  const joined = symptoms.join(' ').toLowerCase();
  const normSymptom = normalizeArabicText(joined) + ' ' + normalizeEnglishText(joined);

  const isHypertensive = (patientContext.chronicConditions || []).some(c =>
    c.includes('ضغط') || c.includes('hypertension') || c.includes('pressure')
  );
  const hasPepticUlcer = (patientContext.chronicConditions || []).some(c =>
    c.includes('قرحة') || c.includes('معدة') || c.includes('ulcer') || c.includes('نزيف')
  );
  const isAllergicToPenicillin = (patientContext.allergies || []).some(a =>
    a.includes('بنسلين') || a.includes('penicillin') || a.includes('amoxicillin')
  );
  const isAllergicToNsaids = (patientContext.allergies || []).some(a =>
    a.includes('اسبرين') || a.includes('aspirin') || a.includes('بروفين') || a.includes('nsaid')
  );

  let targetSearches: string[] = [];

  if (normSymptom.includes('برد') || normSymptom.includes('انفلونزا') || normSymptom.includes('cold') || normSymptom.includes('رشح') || normSymptom.includes('زكام')) {
    // Cold & flu
    if (isHypertensive) {
      // Hypertensive patients MUST avoid pseudoephedrine! Recommend safe paracetamol without decongestants
      targetSearches = ['panadol advance', 'cetal', 'adwin'];
    } else {
      targetSearches = ['1 2 3', 'panadol cold', 'comtrex', 'flumox'];
    }
  } else if (normSymptom.includes('صداع') || normSymptom.includes('الم') || normSymptom.includes('headache') || normSymptom.includes('اسنان')) {
    // Headache & pain
    if (hasPepticUlcer || isAllergicToNsaids || isHypertensive) {
      targetSearches = ['panadol extra', 'panadol advance', 'cetal'];
    } else {
      targetSearches = ['panadol extra', 'cataflam', 'brufen'];
    }
  } else if (normSymptom.includes('كحه') || normSymptom.includes('سعال') || normSymptom.includes('cough')) {
    // Cough
    targetSearches = ['bronchicum', 'ophiocordyceps', 'sinecod'];
  } else if (normSymptom.includes('حموضه') || normSymptom.includes('حرقان') || normSymptom.includes('ارتجاع') || normSymptom.includes('heartburn')) {
    // Heartburn / Acid reflux
    targetSearches = ['gaviscon', 'maalox', 'controloc'];
  } else if (normSymptom.includes('حساسيه') || normSymptom.includes('عطس') || normSymptom.includes('allergy')) {
    // Allergy / itching
    targetSearches = ['zyrtec', 'claritine', 'telfast'];
  } else {
    // Fallback safe OTC paracetamol
    targetSearches = ['panadol', 'cetal'];
  }

  const recommended: Medicine[] = [];
  for (const term of targetSearches) {
    const hits = searchEgyptianDrugs(term, { limit: 1 });
    if (hits.length > 0) {
      // Double check allergy safety
      const med = hits[0];
      const activeLower = med.genericNameEn.toLowerCase();

      // Safety invariant: this function only ever returns genuine OTC products.
      // Prescription-only (or unclassified) records are never suggested.
      if (med.isPrescriptionOnly || med.isOtc !== true) {
        continue;
      }
      if (isAllergicToPenicillin && (activeLower.includes('amoxicillin') || activeLower.includes('penicillin'))) {
        continue;
      }
      if (isAllergicToNsaids && (activeLower.includes('ibuprofen') || activeLower.includes('diclofenac') || activeLower.includes('aspirin'))) {
        continue;
      }
      if (isHypertensive && activeLower.includes('pseudoephedrine')) {
        continue;
      }
      if (patientContext.isPregnantOrLactating) {
        // NSAIDs and vasoconstrictor decongestants are unsafe in pregnancy /
        // breastfeeding; paracetamol remains the conservative option.
        if (
          activeLower.includes('ibuprofen') ||
          activeLower.includes('diclofenac') ||
          activeLower.includes('aspirin') ||
          activeLower.includes('pseudoephedrine') ||
          activeLower.includes('codeine')
        ) {
          continue;
        }
      }
      recommended.push(med);
    }
  }

  return recommended.slice(0, 3);
}

// Get database size & statistics
export function getEgyptianDatabaseStats() {
  initializeEgyptianDrugDatabase();
  return {
    totalDrugs: cachedDrugs.length,
    indexedCount: indexedDrugs.length,
    status: isInitialized ? 'ready' : 'uninitialized'
  };
}
