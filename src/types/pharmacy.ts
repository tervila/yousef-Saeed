export type InteractionStatus =
  | 'known_interaction_found'
  | 'no_interaction_found_in_available_sources'
  | 'interaction_info_unavailable';

export interface DrugInteraction {
  interactingDrug: string;
  severity: 'minor' | 'moderate' | 'major' | 'contraindicated';
  mechanismAr: string;
  mechanismEn: string;
  recommendationAr: string;
  recommendationEn: string;
  source?: string;
  confidence?: 'high' | 'moderate' | 'insufficient';
}

export interface InteractionAuditResult {
  status: InteractionStatus;
  statusAr: string;
  source: string;
  confidence: 'high' | 'moderate' | 'insufficient';
  checkedMedicines: Array<{
    inputName: string;
    resolvedName?: string;
    activeIngredients: string[];
    isFoundInDatabase: boolean;
  }>;
  interactionsCount: number;
  details: Array<{
    drugA: string;
    drugB: string;
    ingredientA?: string;
    ingredientB?: string;
    interaction: DrugInteraction;
  }>;
  clinicalSafetyNotesAr: string[];
  disclaimerAr: string;
}

export interface Medicine {
  id: string;
  brandNameAr: string;
  brandNameEn: string;
  genericNameAr: string;
  genericNameEn: string;
  activeIngredients: Array<{
    nameAr: string;
    nameEn: string;
    strength: string;
  }>;
  category: string;
  categoryAr: string;
  company?: string;
  price?: string;
  oldprice?: string;
  units?: string;
  description?: string;
  usesText?: string;
  forms: string[];
  approvedUsesAr: string[];
  approvedUsesEn: string[];
  warningsAr: string[];
  warningsEn: string[];
  contraindicationsAr: string[];
  contraindicationsEn: string[];
  knownInteractions: DrugInteraction[];
  pregnancyCategory?: string;
  lactationSafetyAr?: string;
  commonSideEffectsAr: string[];
  storageInstructionsAr: string;
  sourceReference: string;
  lastVerificationDate: string;
  samplePackageImage?: string;
  barcode?: string;
  isOtc?: boolean;
  isPrescriptionOnly?: boolean;
}

export interface MedicalAssessmentContext {
  symptoms?: string[];
  duration?: string;
  severity?: 'mild' | 'moderate' | 'severe' | string;
  age?: number | string;
  chronicConditions?: string[];
  allergies?: string[];
  currentMedications?: string[];
  isPregnantOrLactating?: boolean;
  emergencyDetected?: boolean;
  assessmentComplete?: boolean;
  recommendedDrugs?: Medicine[];
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant' | 'system';
  text: string;
  timestamp: string;
  source?: 'text' | 'voice' | 'image';
  toolCalls?: Array<{
    name: string;
    args: Record<string, unknown>;
    result?: unknown;
  }>;
  isVerifiedFact?: boolean;
  medicalReport?: MedicalReportData;
  emergencyAlert?: boolean;
  recommendedMedicines?: Medicine[];
  assessmentContext?: MedicalAssessmentContext;
}

export interface MedicalReportData {
  reportId: string;
  timestamp: string;
  patientQuestion: string;
  chiefComplaint?: string;
  duration?: string;
  severity?: string;
  patientAge?: string;
  allergies?: string[];
  chronicConditions?: string[];
  currentMedications?: string[];
  identifiedMedicines: Medicine[];
  interactionCheckResults: Array<{
    drugA: string;
    drugB: string;
    interaction: DrugInteraction;
  }>;
  guidancePointsAr: string[];
  generalWarningsAr: string[];
  pharmacistConsultationAdvised: boolean;
  emergencyWarningPresent: boolean;
  disclaimer: string;
}

export interface ImageRecognitionResult {
  detectedText: string;
  extractedBrandName?: string;
  extractedActiveIngredient?: string;
  extractedStrength?: string;
  confidence: 'high' | 'medium' | 'low';
  possibleMatches: Array<{
    medicine: Medicine;
    matchScore: number;
    matchReason: string;
  }>;
  notesAr: string;
}

export interface EmergencyGuidance {
  isEmergency: boolean;
  warningSigns: string[];
  immediateActionAr: string;
  emergencyContact: string;
}
