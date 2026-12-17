/**
 * Dr. Dawa – Shared pharmaceutical backend toolkit for the real-time voice agent.
 *
 * Every fact returned by these tools comes from the existing Egyptian drug
 * database (public/assets/aistudio/eg_drugs_2ccf654e.json, ~27,617 records).
 * Nothing is fabricated here: when a field is not present in the database we
 * return the explicit "Not available in database" marker.
 *
 * Safety gates live in this layer (not in the language model):
 *  - prescription-only medicines are never returned as OTC recommendations
 *  - OTC recommendations require a completed assessment (age, allergy status,
 *    chronic-condition status, pregnancy/breastfeeding status)
 *  - emergency red flags hard-stop any medicine recommendation
 *  - interaction checks always use the real backend audit (3 explicit statuses)
 */

import { Behavior, Type } from '@google/genai';
import type { FunctionDeclaration, Schema } from '@google/genai';
import {
  searchEgyptianDrugs,
  getEgyptianDrugById,
  getEgyptianDrugByBarcode,
  checkDrugInteractions,
  evaluateEmergencyRedFlags,
  getOtcRecommendationsForSymptoms,
  getEgyptianDatabaseStats,
  normalizeArabicText,
  normalizeEnglishText
} from '../data/egyptianDrugDatabase.ts';
import type {
  InteractionAuditResult,
  MedicalReportData,
  Medicine
} from '../types/pharmacy.ts';

export const NOT_AVAILABLE = 'Not available in database';

// ---------------------------------------------------------------------------
// Tool catalog
// ---------------------------------------------------------------------------

export const LIVE_TOOL_NAMES = [
  'search_medicines',
  'get_drug_details',
  'check_drug_interactions',
  'get_otc_recommendations',
  'generate_medical_report',
  'evaluate_emergency_signs'
] as const;

export type LiveToolName = (typeof LIVE_TOOL_NAMES)[number];

/** Legacy names kept for backwards compatibility with the existing text chat. */
const TOOL_ALIASES: Record<string, LiveToolName> = {
  search_egyptian_drugs: 'search_medicines',
  search_medicine: 'search_medicines',
  get_medicine_details: 'get_drug_details',
  recommend_otc_medication: 'get_otc_recommendations',
  get_emergency_guidance: 'evaluate_emergency_signs'
};

const strArraySchema = (description: string): Schema => ({
  type: Type.ARRAY,
  description,
  items: { type: Type.STRING }
});

const baseLiveToolDefinitions: FunctionDeclaration[] = [
  {
    name: 'search_medicines',
    description:
      'Search the official Egyptian drug database (27,617 records) by brand name (Arabic or English), active ingredient, manufacturer or category. Returns verified records only: brand names, active ingredients, company, official price in EGP, package units, form, uses and warnings. Use this before mentioning any Egyptian product, price or company. If nothing is found, tell the patient the medicine is not registered in the Egyptian database instead of guessing.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Brand name, generic/active ingredient, or symptom. Examples: "Panadol", "بانادول", "paracetamol", "Augmentin", "1 2 3".'
        },
        category: { type: Type.STRING, description: 'Optional category filter, e.g. "cold products" or "analgesics".' },
        company: { type: Type.STRING, description: 'Optional manufacturer filter, e.g. "hikma", "gsk", "amoun".' },
        limit: { type: Type.INTEGER, description: 'Maximum number of records to return (1-10, default 5).' }
      },
      required: ['query']
    }
  },
  {
    name: 'get_drug_details',
    description:
      'Fetch the full verified Egyptian database record for one specific medicine by numeric database id, slug, brand name or active ingredient. Use it when the patient asks about a named product, its price, its company, its package, its warnings or its contraindications.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        drug_id_or_name: {
          type: Type.STRING,
          description: 'Exact id, slug, brand name or ingredient, e.g. "1740", "panadol extra", "concor 5mg".'
        }
      },
      required: ['drug_id_or_name']
    }
  },
  {
    name: 'check_drug_interactions',
    description:
      'Run the real backend interaction audit between two or more medicines or active ingredients. Returns one of three explicit statuses: a known interaction was found, no interaction was found in the available sources, or interaction information is unavailable. Never tell the patient medicines are compatible unless this tool returned a result. If information is unavailable for any medicine, you must say the safety of the combination could not be verified.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        medicine_names: strArraySchema('At least two medicine brand names or active ingredients to audit, e.g. ["Cataflam","Concor"].')
      },
      required: ['medicine_names']
    }
  },
  {
    name: 'get_otc_recommendations',
    description:
      'Get over-the-counter options from the Egyptian database for a COMPLETED assessment. The backend refuses to recommend anything unless age, allergy status, chronic-condition status and pregnancy/breastfeeding status were explicitly established. It also blocks prescription-only products, filters contraindications (hypertension, ulcer, asthma, kidney disease, pregnancy, breastfeeding, paediatric age, allergies, current medication interactions) and returns the verified price, company, package, warnings and the reason each option is appropriate. If the result is needs_more_info, ask the patient the returned missing question before calling again.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        symptoms: strArraySchema('Confirmed symptoms, e.g. ["صداع", "سخونية"].'),
        age: { type: Type.STRING, description: 'Patient age in years or an explicit group ("34", "طفل 6 سنوات", "مسن"). Required before recommending.' },
        allergy_status: {
          type: Type.STRING,
          format: 'enum',
          enum: ['none_known', 'reported', 'unknown'],
          description: 'REQUIRED. "none_known" only if the patient explicitly confirmed no known drug allergies; "reported" when allergies are listed; "unknown" if you have not asked.'
        },
        allergies: strArraySchema('Known drug allergies when allergy_status is "reported", e.g. ["بنسلين"].'),
        chronic_status: {
          type: Type.STRING,
          format: 'enum',
          enum: ['none_known', 'reported', 'unknown'],
          description: 'REQUIRED. Whether the patient explicitly confirmed no chronic conditions or reported some.'
        },
        chronic_conditions: strArraySchema('Known chronic conditions, e.g. ["ضغط", "سكري", "قرحة"].'),
        current_medications: strArraySchema('Medications the patient currently takes regularly.'),
        is_pregnant_or_lactating: {
          type: Type.BOOLEAN,
          description: 'REQUIRED. Ask every patient who could be pregnant or breastfeeding. Pass true/false only after asking.'
        }
      },
      required: ['symptoms', 'age', 'allergy_status', 'chronic_status', 'is_pregnant_or_lactating']
    }
  },
  {
    name: 'generate_medical_report',
    description:
      'Generate and store a structured clinical advisory report for the current consultation (patient question, complaint, duration, severity, age, conditions, allergies, current medicines, identified medicines, interaction audit, guidance and warnings). Call it when the patient asks for a report or summary, or at the end of a full consultation. Speak the report id and a short verbal summary only.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        patient_question: { type: Type.STRING, description: 'The original question or chief complaint.' },
        chief_complaint: { type: Type.STRING, description: 'Assessed chief complaint.' },
        duration: { type: Type.STRING, description: 'Duration of symptoms.' },
        severity: { type: Type.STRING, description: 'Severity of symptoms.' },
        patient_age: { type: Type.STRING, description: 'Patient age.' },
        chronic_conditions: strArraySchema('Reported chronic conditions.'),
        allergies: strArraySchema('Reported drug allergies.'),
        current_medications: strArraySchema('Current medications.'),
        identified_medicines: strArraySchema('Brand names discussed or recommended during the consultation.'),
        guidance_points: strArraySchema('Actionable guidance points in Arabic (2-5 short points).'),
        safety_warnings: strArraySchema('Safety warnings in Arabic.'),
        advise_pharmacist: { type: Type.BOOLEAN, description: 'Whether in-person pharmacist review is advised (default true).' }
      },
      required: ['patient_question', 'guidance_points']
    }
  },
  {
    name: 'evaluate_emergency_signs',
    description:
      'Check the patient-reported symptoms against the emergency red-flag list (chest pain, severe breathlessness, stroke signs, anaphylaxis, seizure, severe bleeding, overdose). Call this immediately whenever such symptoms are mentioned, and tell the patient to call the Egyptian ambulance 123 / go to the nearest emergency department.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        symptoms: { type: Type.STRING, description: 'The symptoms to screen, verbatim in Arabic or English.' }
      },
      required: ['symptoms']
    }
  }
];

const useBlockingTools = process.env.LIVE_TOOL_BLOCKING !== 'false';

function withToolBehavior(declarations: FunctionDeclaration[], blocking: boolean): FunctionDeclaration[] {
  return declarations.map((tool) => ({
    ...tool,
    // Blocking keeps the spoken answer grounded in the real tool result.
    // Only newer Live models (3.8 / 4) support this BidiGenerateContent field.
    ...(blocking ? { behavior: Behavior.BLOCKING } : {})
  }));
}

export const LIVE_TOOL_DECLARATIONS: FunctionDeclaration[] = withToolBehavior(
  baseLiveToolDefinitions,
  useBlockingTools
);

export function buildLiveTools(blocking = useBlockingTools) {
  return [{ functionDeclarations: withToolBehavior(baseLiveToolDefinitions, blocking) }];
}

// ---------------------------------------------------------------------------
// Medicine formatting helpers
// ---------------------------------------------------------------------------

function inferForm(medicine: Medicine): string {
  const text = `${medicine.units || ''} ${medicine.brandNameEn || ''} ${medicine.brandNameAr || ''}`.toLowerCase();
  const forms: Array<[RegExp, string]> = [
    [/suppositor|لبوس/, 'لبوس (suppository)'],
    [/effervescent|فوار/, 'أقراص فوارة (effervescent tablets)'],
    [/sachet|أكياس|اكياس/, 'أكياس (sachets)'],
    [/spray|بخاخ/, 'بخاخ (spray)'],
    [/cream|مرهم|كريم/, 'كريم/مرهم (cream)'],
    [/gel|جل/, 'جل (gel)'],
    [/drops|قطرة|قطره/, 'قطرة (drops)'],
    [/syrup|suspension|شراب|معلق/, 'شراب/معلق (syrup/suspension)'],
    [/capsule|كبسول/, 'كبسولات (capsules)'],
    [/ampoule|vial|فيال|أمبول|امبول/, 'أمبول/فيال (injection)'],
    [/tablet|tabs|قرص|اقراص|أقراص/, 'أقراص (tablets)'],
    [/inhaler|استنشاق/, 'بخاخ استنشاق (inhaler)']
  ];
  for (const [pattern, label] of forms) {
    if (pattern.test(text)) return label;
  }
  return NOT_AVAILABLE;
}

function inferStrength(medicine: Medicine): string {
  const text = `${medicine.brandNameEn || ''} ${medicine.brandNameAr || ''} ${medicine.units || ''}`;
  const matches = text.match(/\d+(?:\.\d+)?\s?(?:mg|mcg|µg|g|ml|iu|%)(?:\s*\/\s*\d+(?:\.\d+)?\s?(?:mg|ml|g))?/gi);
  if (!matches || matches.length === 0) return NOT_AVAILABLE;
  return Array.from(new Set(matches.map((m) => m.replace(/\s+/g, ' ').trim()))).slice(0, 3).join(' / ');
}

export interface CompactMedicine {
  id: string;
  brandNameAr: string;
  brandNameEn: string;
  genericNameEn: string;
  activeIngredients: Array<{ name: string; nameAr: string; strength: string }>;
  activeIngredientText: string;
  company: string;
  priceEgp: string;
  packageUnits: string;
  pharmaceuticalForm: string;
  strength: string;
  categoryAr: string;
  approvedUsesAr: string[];
  warningsAr: string[];
  contraindicationsAr: string[];
  otcStatus: 'otc' | 'prescription_only' | 'unknown';
  isOtc: boolean;
  isPrescriptionOnly: boolean;
  pregnancySafetyAr: string;
  lactationSafetyAr: string;
  barcode?: string;
  sourceReference: string;
  missingFields: string[];
}

export function compactMedicine(medicine: Medicine): CompactMedicine {
  const activeIngredients = (medicine.activeIngredients || [])
    .filter((ingredient) => ingredient.nameEn && ingredient.nameEn !== NOT_AVAILABLE)
    .map((ingredient) => ({
      name: ingredient.nameEn,
      nameAr: ingredient.nameAr || ingredient.nameEn,
      strength: ingredient.strength && ingredient.strength !== NOT_AVAILABLE ? ingredient.strength : NOT_AVAILABLE
    }));

  const otcStatus: CompactMedicine['otcStatus'] = medicine.isPrescriptionOnly
    ? 'prescription_only'
    : medicine.isOtc
      ? 'otc'
      : 'unknown';

  const compact: CompactMedicine = {
    id: medicine.id,
    brandNameAr: medicine.brandNameAr || NOT_AVAILABLE,
    brandNameEn: medicine.brandNameEn || NOT_AVAILABLE,
    genericNameEn: medicine.genericNameEn || NOT_AVAILABLE,
    activeIngredients,
    activeIngredientText: activeIngredients.map((i) => i.name).join(' + ') || NOT_AVAILABLE,
    company: medicine.company || NOT_AVAILABLE,
    priceEgp: medicine.price || NOT_AVAILABLE,
    packageUnits: medicine.units || NOT_AVAILABLE,
    pharmaceuticalForm: inferForm(medicine),
    strength: inferStrength(medicine),
    categoryAr: medicine.categoryAr || NOT_AVAILABLE,
    approvedUsesAr: (medicine.approvedUsesAr || []).slice(0, 4),
    warningsAr: (medicine.warningsAr || []).slice(0, 3),
    contraindicationsAr: (medicine.contraindicationsAr || []).slice(0, 3),
    otcStatus,
    isOtc: otcStatus === 'otc',
    isPrescriptionOnly: otcStatus === 'prescription_only',
    pregnancySafetyAr: medicine.pregnancyCategory || NOT_AVAILABLE,
    lactationSafetyAr: medicine.lactationSafetyAr || NOT_AVAILABLE,
    barcode: medicine.barcode || undefined,
    sourceReference: medicine.sourceReference || 'Egyptian Drug Database (eg-drugs.json)',
    missingFields: []
  };

  for (const field of ['company', 'priceEgp', 'packageUnits'] as const) {
    if (compact[field] === NOT_AVAILABLE) compact.missingFields.push(field);
  }
  return compact;
}

function findMedicineByIdOrName(input: string): Medicine | null {
  const value = (input || '').trim();
  if (!value) return null;

  const byId = getEgyptianDrugById(value);
  if (byId) return byId;

  const byBarcode = /^\d{6,14}$/.test(value) ? getEgyptianDrugByBarcode(value) : null;
  if (byBarcode) return byBarcode;

  const results = searchEgyptianDrugs(value, { limit: 8 });
  if (results.length === 0) return null;

  const normalized = normalizeEnglishText(value);
  const exactEnglish = results.find((m) => normalizeEnglishText(m.brandNameEn) === normalized);
  if (exactEnglish) return exactEnglish;

  const exactArabic = results.find((m) => normalizeArabicText(m.brandNameAr) === normalizeArabicText(value));
  if (exactArabic) return exactArabic;

  return results[0];
}

// ---------------------------------------------------------------------------
// Patient safety helpers
// ---------------------------------------------------------------------------

export interface PatientSafetyProfile {
  ageText?: string;
  ageYears: number | null;
  allergies: string[];
  chronicConditions: string[];
  currentMedications: string[];
  isPregnantOrLactating?: boolean;
}

function toAsciiDigits(value: string): string {
  return value.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

export function parseAgeYears(ageText?: string | number | null): number | null {
  if (ageText === undefined || ageText === null) return null;
  const raw = toAsciiDigits(String(ageText)).toLowerCase();
  if (!raw.trim()) return null;

  if (/(طفل|بيبي|رضيع|child|infant|baby|kid)/.test(raw)) {
    const match = raw.match(/\d+/);
    return match ? Number(match[0]) : 6;
  }
  if (/(مسن|كبار السن|elderly|senior|geriatric)/.test(raw)) return 70;
  if (/(بالغ|adult)/.test(raw)) return 30;

  const match = raw.match(/\d+/);
  if (!match) return null;
  const years = Number(match[0]);
  if (!Number.isFinite(years) || years < 0 || years > 130) return null;
  return years;
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => String(item ?? '').trim()).filter(Boolean);
  }
  if (typeof value === 'string' && value.trim()) {
    return value
      .split(/[,،;]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function medicineIngredientText(medicine: Medicine): string {
  return [
    medicine.genericNameEn,
    ...(medicine.activeIngredients || []).flatMap((i) => [i.nameEn, i.nameAr])
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function medicineLabelText(medicine: Medicine): string {
  return `${medicine.brandNameEn || ''} ${medicine.brandNameAr || ''} ${medicine.units || ''}`.toLowerCase();
}

function hasAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((keyword) => text.includes(keyword));
}

const NSAID_KEYWORDS = ['ibuprofen', 'diclofenac', 'aspirin', 'ketoprofen', 'naproxen', 'indomethacin', 'piroxicam', 'meloxicam', 'بروفين', 'كتافلام', 'فولتارين', 'اسبرين', 'أسبرين'];
const DECONGESTANT_KEYWORDS = ['pseudoephedrine', 'phenylephrine', 'ephedrine', 'سودوايفيدرين', 'فينيليفرين'];
const PENICILLIN_KEYWORDS = ['amoxicillin', 'ampicillin', 'penicillin', 'cloxacillin', 'flucloxacillin', 'بنسلين', 'اموكسيسيلين', 'أموكسيسيلين'];
const FIRST_GEN_ANTIHISTAMINE_KEYWORDS = ['chlorpheniramine', 'diphenhydramine', 'hydroxyzine', 'كلورفينيرامين'];
const PEDIATRIC_FORM_PATTERN = /(syrup|suspension|drops|sachet|suppositor|شراب|معلق|قطرة|قطره|أكياس|اكياس|لبوس|pediatric|baby|infant|junior)/i;

function excludedReasonsForMedicine(
  medicine: Medicine,
  profile: PatientSafetyProfile
): string[] {
  const reasons: string[] = [];
  const ingredients = medicineIngredientText(medicine);
  const label = medicineLabelText(medicine);
  const conditions = profile.chronicConditions.map((c) => c.toLowerCase());
  const allergies = profile.allergies.map((a) => a.toLowerCase());
  const joinedConditions = conditions.join(' ');
  const joinedAllergies = allergies.join(' ');
  const age = profile.ageYears;

  const hasHypertension = /ضغط|hypertension|pressure/.test(joinedConditions);
  const hasPepticUlcer = /قرحة|قرحه|معدة|معده|ulcer|gastritis|نزيف/.test(joinedConditions);
  const hasAsthma = /ربو|حساسية صدر|حساسيه صدر|asthma/.test(joinedConditions);
  const hasKidneyDisease = /كلى|كلي|renal|kidney/.test(joinedConditions);
  const hasHeartDisease = /قلب|heart|cardiac/.test(joinedConditions);
  const hasDiabetes = /سكري|سكر|diabetes/.test(joinedConditions);

  const penicillinAllergy = /بنسلين|penicillin|amoxicillin|اموكسيسيلين|أموكسيسيلين/.test(joinedAllergies);
  const nsaidAllergy = /اسبرين|أسبرين|aspirin|nsaid|بروفين|ibuprofen|diclofenac/.test(joinedAllergies);
  const sulfaAllergy = /سلفا|sulfa|sulfamethoxazole/.test(joinedAllergies);

  if (penicillinAllergy && hasAnyKeyword(ingredients, PENICILLIN_KEYWORDS)) {
    reasons.push('الحساسية المسجلة من البنسلين/الأموكسيسيلين تمنع هذا المستحضر.');
  }
  if (nsaidAllergy && hasAnyKeyword(ingredients, NSAID_KEYWORDS)) {
    reasons.push('الحساسية المسجلة من الأسبرين/مضادات الالتهاب (NSAIDs) تمنع هذا المستحضر.');
  }
  if (hasPepticUlcer && hasAnyKeyword(ingredients, NSAID_KEYWORDS)) {
    reasons.push('وجود قرحة/نزيف بالمعدة يمنع مضادات الالتهاب غير الستيرويدية (NSAIDs).');
  }
  if (hasAsthma && hasAnyKeyword(ingredients, NSAID_KEYWORDS)) {
    reasons.push('حساسية الصدر/الربو قد تتأثر بمضادات الالتهاب (NSAIDs)، ولذلك يُستبعد هذا الخيار.');
  }
  if (hasKidneyDisease && hasAnyKeyword(ingredients, NSAID_KEYWORDS)) {
    reasons.push('القصور الكلوي يمنع استخدام مضادات الالتهاب (NSAIDs) دون إشراف طبي.');
  }
  if (hasHypertension) {
    if (hasAnyKeyword(ingredients, DECONGESTANT_KEYWORDS)) {
      reasons.push('ارتفاع ضغط الدم يمنع مزيلات الاحتقان مثل السودوإيفيدرين.');
    }
    if (hasAnyKeyword(ingredients, NSAID_KEYWORDS)) {
      reasons.push('مضادات الالتهاب (NSAIDs) قد ترفع ضغط الدم، لذا يُستبعد هذا الخيار لمرضى الضغط.');
    }
  }
  if (hasHeartDisease && hasAnyKeyword(ingredients, DECONGESTANT_KEYWORDS)) {
    reasons.push('أمراض القلب تمنع مزيلات الاحتقان المضيقة للأوعية.');
  }
  if (profile.isPregnantOrLactating) {
    if (hasAnyKeyword(ingredients, NSAID_KEYWORDS)) {
      reasons.push('فترة الحمل/الرضاعة تمنع مضادات الالتهاب (NSAIDs)؛ الباراسيتامول هو الخيار الأكثر أماناً بعد مراجعة الطبيب.');
    }
    if (hasAnyKeyword(ingredients, DECONGESTANT_KEYWORDS)) {
      reasons.push('فترة الحمل/الرضاعة تمنع مزيلات الاحتقان مثل السودوإيفيدرين.');
    }
    if (/codeine|كودايين/.test(ingredients)) {
      reasons.push('الكودايين غير مناسب أثناء الرضاعة.');
    }
  }
  if (sulfaAllergy && /sulfamethoxazole|سلفاميثوكسازول/.test(ingredients)) {
    reasons.push('الحساسية من السلفا تمنع هذا المستحضر.');
  }

  if (age !== null) {
    if (age < 12 && hasAnyKeyword(ingredients, NSAID_KEYWORDS)) {
      reasons.push('مضادات الالتهاب (NSAIDs) غير مناسبة للأطفال دون 12 سنة دون وصفة طبيب.');
    }
    if (age < 16 && /aspirin|اسبرين|أسبرين/.test(ingredients)) {
      reasons.push('الأسبرين ممنوع للأطفال والمراهقين (خطر متلازمة راي).');
    }
    if (age < 12 && !PEDIATRIC_FORM_PATTERN.test(label)) {
      reasons.push('الطفل يحتاج شكل صيدلاني مخصص للأطفال (شراب/معلق/قطرة) وجرعة يحددها الطبيب أو الصيدلي، وليس أقراص البالغين.');
    }
    if (age >= 65 && hasAnyKeyword(ingredients, NSAID_KEYWORDS)) {
      reasons.push('كبار السن أكثر عرضة لمضاعفات مضادات الالتهاب (الكلى والمعدة والضغط)، لذا يُستبعد هذا الخيار.');
    }
    if (age >= 65 && hasAnyKeyword(ingredients, FIRST_GEN_ANTIHISTAMINE_KEYWORDS)) {
      reasons.push('مضادات الهيستامين من الجيل الأول قد تسبب تشوشاً للسقوط لدى كبار السن.');
    }
  }

  if (medicine.isPrescriptionOnly) {
    reasons.push('الدواء يُصرف بوصفة طبية فقط، ولا يجوز وصفه عبر المساعد الصوتي.');
  }
  if (!medicine.isOtc) {
    reasons.push('تصنيف الدواء كـ OTC غير مؤكد في قاعدة البيانات، ولذلك لا يتم اقتراحه تلقائياً.');
  }

  if (hasDiabetes && /sugar|سكر|glucose/.test(label) && /syrup|شراب/.test(label)) {
    reasons.push('الشراب قد يحتوي على سكريات ويحتاج مراجعة الصيدلي لمريض السكري.');
  }

  return reasons;
}

// ---------------------------------------------------------------------------
// Tool execution
// ---------------------------------------------------------------------------

export interface ToolOutcome {
  status: string;
  [key: string]: unknown;
}

export interface ToolExecutionContext {
  sessionId?: string;
  userTranscript?: string;
}

interface OTCArgs {
  symptoms: string[];
  ageText?: string;
  allergyStatus?: string;
  allergies: string[];
  chronicStatus?: string;
  chronicConditions: string[];
  currentMedications: string[];
  isPregnantOrLactating?: boolean;
}

function normalizeStatus(value: unknown): 'none_known' | 'reported' | 'unknown' {
  const text = String(value ?? '').trim().toLowerCase();
  if (['none_known', 'none', 'no', 'negative', 'لا', 'معنديش', 'مفيش'].includes(text)) return 'none_known';
  if (['reported', 'yes', 'positive', 'نعم', 'عندي'].includes(text)) return 'reported';
  return 'unknown';
}

function missingAssessmentQuestions(missing: string[]): string[] {
  const questions: Record<string, string> = {
    age: 'ممكن أعرف السن؟ عشان أتأكد إن الدواء مناسب.',
    allergy_status: 'هل عندك حساسية من أي دواء زي البنسلين أو الأسبرين؟',
    allergies: 'ممكن تقولي أسماء الأدوية اللي عندك حساسية منها؟',
    chronic_status: 'هل عندك أي أمراض مزمنة زي الضغط أو السكري أو القرحة أو حساسية الصدر؟',
    chronic_conditions: 'ممكن تقولي الأمراض المزمنة اللي عندك؟',
    is_pregnant_or_lactating: 'هل يوجد حمل أو رضاعة؟'
  };
  return missing.map((field) => questions[field] || field);
}

function buildOtcProfile(args: Record<string, unknown>): { profile: PatientSafetyProfile; args: OTCArgs; missing: string[] } {
  const symptoms = toStringArray(args.symptoms);
  const ageText = typeof args.age === 'string' || typeof args.age === 'number' ? String(args.age) : undefined;
  const allergyStatus = normalizeStatus(args.allergy_status);
  const allergies = toStringArray(args.allergies);
  const chronicStatus = normalizeStatus(args.chronic_status);
  const chronicConditions = toStringArray(args.chronic_conditions);
  const currentMedications = toStringArray(args.current_medications);
  const pregnancyRaw = args.is_pregnant_or_lactating;
  const isPregnantOrLactating = typeof pregnancyRaw === 'boolean' ? pregnancyRaw : undefined;

  const missing: string[] = [];
  if (symptoms.length === 0) missing.push('symptoms');
  if (!ageText || parseAgeYears(ageText) === null) missing.push('age');
  if (allergyStatus === 'unknown') missing.push('allergy_status');
  if (allergyStatus === 'reported' && allergies.length === 0) missing.push('allergies');
  if (chronicStatus === 'unknown') missing.push('chronic_status');
  if (chronicStatus === 'reported' && chronicConditions.length === 0) missing.push('chronic_conditions');
  if (isPregnantOrLactating === undefined) missing.push('is_pregnant_or_lactating');

  return {
    profile: {
      ageText,
      ageYears: parseAgeYears(ageText),
      allergies: allergyStatus === 'reported' ? allergies : [],
      chronicConditions: chronicStatus === 'reported' ? chronicConditions : [],
      currentMedications,
      isPregnantOrLactating
    },
    args: {
      symptoms,
      ageText,
      allergyStatus,
      allergies,
      chronicStatus,
      chronicConditions,
      currentMedications,
      isPregnantOrLactating
    },
    missing
  };
}

async function runSearchMedicines(args: Record<string, unknown>): Promise<ToolOutcome> {
  const query = String(args.query ?? '').trim();
  if (!query) {
    return {
      status: 'invalid_argument',
      error: 'query_required',
      messageAr: 'محتاج اسم الدواء أو المادة الفعالة عشان أبحث في قاعدة البيانات.',
      backendExecuted: true
    };
  }

  const requestedLimit = Number(args.limit);
  const limit = Number.isFinite(requestedLimit) ? Math.min(Math.max(Math.trunc(requestedLimit), 1), 10) : 5;
  const category = typeof args.category === 'string' && args.category.trim() ? args.category.trim() : undefined;
  const company = typeof args.company === 'string' && args.company.trim() ? args.company.trim() : undefined;

  const medicines = searchEgyptianDrugs(query, { limit, category, company }).map(compactMedicine);

  return {
    status: medicines.length > 0 ? 'ok' : 'no_results',
    query,
    foundCount: medicines.length,
    source: 'Egyptian Drug Database (eg-drugs.json – Egyptian Drug Authority records)',
    backendExecuted: true,
    medicines,
    messageAr:
      medicines.length > 0
        ? `تم العثور على ${medicines.length} مستحضر مسجل في قاعدة بيانات الأدوية المصرية.`
        : `المستحضر "${query}" غير مسجل في قاعدة بيانات الأدوية المصرية (Not available in database). لا تخمن أي معلومة عنه.`
  };
}

async function runGetDrugDetails(args: Record<string, unknown>): Promise<ToolOutcome> {
  const input = String(args.drug_id_or_name ?? args.medicine_id_or_name ?? '').trim();
  if (!input) {
    return {
      status: 'invalid_argument',
      error: 'drug_id_or_name_required',
      messageAr: 'محتاج اسم الدواء أو رقمه في قاعدة البيانات.',
      backendExecuted: true
    };
  }

  const medicine = findMedicineByIdOrName(input);
  if (!medicine) {
    return {
      status: 'no_results',
      query: input,
      source: 'Egyptian Drug Database (eg-drugs.json)',
      backendExecuted: true,
      messageAr: `الدواء "${input}" غير متوفر في قاعدة البيانات المصرية (Not available in database).`
    };
  }

  return {
    status: 'ok',
    query: input,
    source: 'Egyptian Drug Database (eg-drugs.json – Egyptian Drug Authority records)',
    backendExecuted: true,
    medicine: compactMedicine(medicine)
  };
}

async function runCheckDrugInteractions(
  args: Record<string, unknown>,
  context?: ToolExecutionContext
): Promise<ToolOutcome> {
  const names = toStringArray(args.medicine_names ?? args.medicines);
  if (names.length < 2) {
    return {
      status: 'invalid_argument',
      error: 'at_least_two_medicines_required',
      messageAr: 'محتاج اسمين على الأقل من الأدوية عشان أقدر أفحص التعارض بينهم.',
      backendExecuted: true
    };
  }

  const audit: InteractionAuditResult = checkDrugInteractions(names);
  const emergency = evaluateEmergencyRedFlags(`${names.join(' ')} ${context?.userTranscript || ''}`);

  return {
    status: audit.status,
    statusAr: audit.statusAr,
    interactionsCount: audit.interactionsCount,
    confidence: audit.confidence,
    checkedMedicines: audit.checkedMedicines,
    details: audit.details,
    clinicalSafetyNotesAr: audit.clinicalSafetyNotesAr,
    disclaimerAr: audit.disclaimerAr,
    emergencyScreen: emergency.isEmergency ? emergency : undefined,
    source: audit.source,
    backendExecuted: true,
    backendCheckedAt: new Date().toISOString()
  };
}

async function runGetOtcRecommendations(
  args: Record<string, unknown>,
  context?: ToolExecutionContext
): Promise<ToolOutcome> {
  const { profile, missing } = buildOtcProfile(args);

  const emergency = evaluateEmergencyRedFlags(
    `${profile.chronicConditions.join(' ')} ${context?.userTranscript || ''} ${toStringArray(args.symptoms).join(' ')}`
  );
  if (emergency.isEmergency) {
    return {
      status: 'emergency',
      messageAr:
        'الأعراض المذكورة تشمل علامات طوارئ. لا يجوز اقتراح أي دواء. وجّه المريض فوراً للاتصال بالإسعاف 123 أو التوجه لأقرب طوارئ.',
      emergency: {
        isEmergency: true,
        warningSigns: emergency.warningSigns,
        immediateActionAr: emergency.immediateActionAr,
        emergencyContact: emergency.emergencyContact
      },
      recommendedMedicines: [],
      backendExecuted: true
    };
  }

  if (missing.length > 0) {
    return {
      status: 'needs_more_info',
      missingFields: missing,
      questionsAr: missingAssessmentQuestions(missing),
      messageAr:
        'التقييم غير مكتمل. اسأل المريض السؤال الناقص بهدوء (سؤال واحد أو اثنين كحد أقصى) ثم أعد استدعاء الأداة. لا تقترح أي دواء قبل اكتمال البيانات.',
      recommendedMedicines: [],
      backendExecuted: true
    };
  }

  const candidates = getOtcRecommendationsForSymptoms(profile.isPregnantOrLactating ? [...toStringArray(args.symptoms), 'حمل'] : toStringArray(args.symptoms), {
    age: profile.ageText,
    chronicConditions: profile.chronicConditions,
    allergies: profile.allergies,
    currentMedications: profile.currentMedications,
    isPregnantOrLactating: profile.isPregnantOrLactating
  });

  const recommended: Array<Record<string, unknown>> = [];
  const excluded: Array<{ brandNameEn: string; brandNameAr: string; reasonsAr: string[] }> = [];

  for (const medicine of candidates) {
    const reasons = excludedReasonsForMedicine(medicine, profile);

    // Hard backend interaction gate against the patient's current medicines.
    if (profile.currentMedications.length > 0) {
      const audit = checkDrugInteractions([medicine.brandNameEn, ...profile.currentMedications]);
      if (audit.status === 'known_interaction_found') {
        reasons.push(
          `يوجد تعارض دوائي مسجل مع أدويتك الحالية: ${audit.details
            .map((detail) => `${detail.drugA} مع ${detail.drugB}`)
            .join('، ')}`
        );
      }
      if (reasons.length === 0) {
        const unanswered = audit.checkedMedicines.filter((entry) => !entry.isFoundInDatabase);
        if (unanswered.length > 0) {
          reasons.push(
            `تعذر التحقق الكامل من تعارض الدواء مع (${unanswered
              .map((entry) => entry.inputName)
              .join('، ')}) لعدم توفر بيانات كافية، ولا يجوز اعتبار التركيبة آمنة.`
          );
        }
      }
    }

    if (reasons.length > 0) {
      excluded.push({
        brandNameEn: medicine.brandNameEn,
        brandNameAr: medicine.brandNameAr,
        reasonsAr: Array.from(new Set(reasons))
      });
      continue;
    }

    const compact = compactMedicine(medicine);
    recommended.push({
      ...compact,
      whyAppropriateAr: `خيار OTC مسجل في قاعدة الدواء المصري، مناسب مبدئياً لأعراض (${toStringArray(args.symptoms).join('، ')}) بعد استبعاد موانع الاستعمال المرتبطة بسن المريض وأمراضه المزمنة وحساسيته وأدويته الحالية.`,
      dosageNoteAr:
        'الجرعة وعدد المرات حسب النشرة الداخلية للعبوة أو إرشاد الصيدلي. لا تحدد جرعة من عندك للمريض.'
    });
  }

  const recommendedMedicines = recommended.slice(0, 3);
  const status = recommendedMedicines.length > 0 ? 'ok' : 'no_safe_otc_option';

  return {
    status,
    source: 'Egyptian Drug Database (eg-drugs.json – Egyptian Drug Authority records)',
    backendExecuted: true,
    backendCheckedAt: new Date().toISOString(),
    assessment: {
      symptoms: toStringArray(args.symptoms),
      age: profile.ageText,
      allergyStatus: args.allergy_status,
      allergies: profile.allergies,
      chronicStatus: args.chronic_status,
      chronicConditions: profile.chronicConditions,
      currentMedications: profile.currentMedications,
      isPregnantOrLactating: profile.isPregnantOrLactating
    },
    recommendedMedicines,
    excludedCandidates: excluded,
    messageAr:
      recommendedMedicines.length > 0
        ? 'الخيارات التالية مرت بفحص الأمان الخلفي. اذكر فقط: الاسم التجاري، المادة الفعالة، الشركة، الشكل/العبوة، السعر، أهم محاذير، وسبب الملاءمة. لا تحدد جرعة، ونبّه بمراجعة الصيدلي.'
        : 'لا يوجد خيار OTC آمن يمكن اقتراحه بعد الفحص الخلفي. اشرح ذلك بلطف وانصح بمراجعة الصيدلي أو الطبيب، ولا تقترح بديلاً من عندك.',
    dosagePolicyAr: 'ممنوع تحديد جرعة من المساعد الصوتي؛ الجرعة من النشرة الداخلية أو من الصيدلي/الطبيب.',
    mustAdvisePharmacist: true,
    disclaimerAr:
      'هذه معلومات صيدلانية تثقيفية من قاعدة البيانات المصرية وليست وصفة طبية. لا تغني عن مراجعة الطبيب أو الصيدلي.'
  };
}

async function runGenerateMedicalReport(
  args: Record<string, unknown>,
  context?: ToolExecutionContext
): Promise<ToolOutcome> {
  const identifiedNames = toStringArray(args.identified_medicines);
  const identifiedMedicines = identifiedNames
    .map((name) => findMedicineByIdOrName(name))
    .filter((medicine): medicine is Medicine => Boolean(medicine));

  const audit = identifiedNames.length >= 2 ? checkDrugInteractions(identifiedNames) : null;
  const emergency = evaluateEmergencyRedFlags(
    `${String(args.chief_complaint ?? '')} ${String(args.patient_question ?? '')} ${context?.userTranscript || ''}`
  );
  const reportId = `REP-${Date.now().toString().slice(-8)}`;

  const report: MedicalReportData = {
    reportId,
    timestamp: new Date().toISOString(),
    patientQuestion: String(args.patient_question ?? context?.userTranscript ?? 'استشارة صوتية'),
    chiefComplaint: args.chief_complaint ? String(args.chief_complaint) : undefined,
    duration: args.duration ? String(args.duration) : undefined,
    severity: args.severity ? String(args.severity) : undefined,
    patientAge: args.patient_age ? String(args.patient_age) : undefined,
    allergies: toStringArray(args.allergies),
    chronicConditions: toStringArray(args.chronic_conditions),
    currentMedications: toStringArray(args.current_medications),
    identifiedMedicines,
    interactionCheckResults: audit ? audit.details : [],
    guidancePointsAr: toStringArray(args.guidance_points),
    generalWarningsAr: Array.from(
      new Set([
        ...toStringArray(args.safety_warnings),
        ...(audit ? audit.clinicalSafetyNotesAr : []),
        ...(toStringArray(args.safety_warnings).length === 0 ? [
            'هذا التقرير صادر عن المساعد الصوتي د. دواء لأغراض التثقيف والإرشاد الصيدلي ولا يعد وصفة طبية ملزمة.',
            'استشر الطبيب المعالج أو الصيدلي المناوب قبل البدء بأي دواء أو تعديل جرعته.'
          ] : [])
      ])
    ),
    pharmacistConsultationAdvised: args.advise_pharmacist !== false,
    emergencyWarningPresent: emergency.isEmergency,
    disclaimer:
      'تنبيه: د. دواء مساعد صيدلي تثقيفي مبني على قاعدة بيانات الأدوية المصرية (eg-drugs.json). يجب مراجعة الصيدلي أو الطبيب للتأكد السريري.'
  };

  storeMedicalReport(report);

  return {
    status: 'ok',
    backendExecuted: true,
    reportId,
    generatedAt: report.timestamp,
    retrievalPath: `/api/medical-reports/${reportId}`,
    summary: {
      chiefComplaint: report.chiefComplaint || null,
      guidancePointsAr: report.guidancePointsAr,
      warningsAr: report.generalWarningsAr,
      identifiedMedicines: identifiedMedicines.map((medicine) => ({
        brandNameAr: medicine.brandNameAr,
        brandNameEn: medicine.brandNameEn,
        genericNameEn: medicine.genericNameEn
      })),
      interactionsCount: report.interactionCheckResults.length,
      emergencyWarningPresent: report.emergencyWarningPresent,
      pharmacistConsultationAdvised: report.pharmacistConsultationAdvised
    },
    messageAr: `تم إنشاء التقرير الطبي برقم ${reportId}. اذكر الرقم باختصار للمريض وملخصاً صوتياً قصيراً فقط.`
  };
}

async function runEvaluateEmergencySigns(args: Record<string, unknown>): Promise<ToolOutcome> {
  const symptoms = String(args.symptoms ?? args.text ?? '').trim();
  if (!symptoms) {
    return {
      status: 'invalid_argument',
      error: 'symptoms_required',
      messageAr: 'محتاج وصف الأعراض عشان أفحص علامات الطوارئ.',
      backendExecuted: true
    };
  }

  const emergency = evaluateEmergencyRedFlags(symptoms);
  return {
    status: emergency.isEmergency ? 'emergency' : 'no_red_flags_detected',
    backendExecuted: true,
    isEmergency: emergency.isEmergency,
    warningSigns: emergency.warningSigns,
    immediateActionAr: emergency.immediateActionAr,
    emergencyContact: emergency.emergencyContact,
    messageAr: emergency.isEmergency
      ? 'علامات طوارئ مؤكدة: أوقف أي حديث عن الأدوية فوراً واطلب من المريض الاتصال بالإسعاف 123 أو التوجه لأقرب طوارئ.'
      : 'لم يتم رصد علامات طوارئ في النص المذكور، لكن هذا لا ينفي وجود حالة خطرة. لو الأعراض شديدة أو بتزيد، انصح بالطوارئ فوراً.'
  };
}

export async function executePharmacyTool(
  rawName: string,
  rawArgs: Record<string, unknown> | undefined,
  context?: ToolExecutionContext
): Promise<ToolOutcome> {
  const name = (rawName || '').trim();
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
  const canonical = (LIVE_TOOL_NAMES as readonly string[]).includes(name)
    ? (name as LiveToolName)
    : TOOL_ALIASES[name];

  if (!canonical) {
    return {
      status: 'error',
      error: 'unknown_tool',
      messageAr: 'الأداة المطلوبة غير مسجلة في الواجهة الخلفية، ولم يتم تنفيذ أي عملية.',
      backendExecuted: false,
      knownTools: LIVE_TOOL_NAMES
    };
  }

  try {
    switch (canonical) {
      case 'search_medicines':
        return await runSearchMedicines(args);
      case 'get_drug_details':
        return await runGetDrugDetails(args);
      case 'check_drug_interactions':
        return await runCheckDrugInteractions(args, context);
      case 'get_otc_recommendations':
        return await runGetOtcRecommendations(args, context);
      case 'generate_medical_report':
        return await runGenerateMedicalReport(args, context);
      case 'evaluate_emergency_signs':
        return await runEvaluateEmergencySigns(args);
      default:
        return {
          status: 'error',
          error: 'unhandled_tool',
          messageAr: 'تعذر تنفيذ الأداة المطلوبة.',
          backendExecuted: false
        };
    }
  } catch (error: any) {
    console.error(`[pharmacyTools] ${canonical} failed:`, error);
    return {
      status: 'error',
      error: 'tool_execution_failed',
      messageAr: 'حدث خطأ داخلي أثناء تنفيذ العملية الصيدلانية. لا تدّعِ أي نتيجة، واعتذر للمريض واطلب منه إعادة الطلب.',
      backendExecuted: false,
      detail: error?.message ? String(error.message).slice(0, 200) : undefined
    };
  }
}

// ---------------------------------------------------------------------------
// Medical report storage (in-memory, bounded)
// ---------------------------------------------------------------------------

const MAX_STORED_REPORTS = 200;
const medicalReports = new Map<string, MedicalReportData>();

export function storeMedicalReport(report: MedicalReportData): void {
  medicalReports.set(report.reportId, report);
  while (medicalReports.size > MAX_STORED_REPORTS) {
    const oldest = medicalReports.keys().next().value;
    if (oldest === undefined) break;
    medicalReports.delete(oldest);
  }
}

export function getMedicalReport(reportId: string): MedicalReportData | null {
  return medicalReports.get(reportId) || null;
}

export function getPharmacyToolStats() {
  const stats = getEgyptianDatabaseStats();
  return {
    ...stats,
    liveTools: LIVE_TOOL_NAMES,
    blockingToolCalls: useBlockingTools,
    storedReports: medicalReports.size
  };
}
