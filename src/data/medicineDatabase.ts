import { Medicine, DrugInteraction, EmergencyGuidance } from '../types/pharmacy.ts';

export const MEDICINE_DATABASE: Medicine[] = [
  {
    id: 'panadol-extra',
    brandNameAr: 'بانادول إكسترا',
    brandNameEn: 'Panadol Extra',
    genericNameAr: 'باراسيتامول + كافيين',
    genericNameEn: 'Paracetamol + Caffeine',
    activeIngredients: [
      { nameAr: 'باراسيتامول', nameEn: 'Paracetamol', strength: '500 mg' },
      { nameAr: 'كافيين لا مائي', nameEn: 'Caffeine Anhydrous', strength: '65 mg' }
    ],
    category: 'Analgesics & Antipyretics',
    categoryAr: 'مسكنات وخافضات حرارة',
    forms: ['أقراص مغلفة (Film-coated tablets)'],
    approvedUsesAr: [
      'تسكين الآلام الحادة والصداع النصفي',
      'آلام الأسنان وآلام العضلات والمفاصل',
      'تسكين آلام الدورة الشهرية (عسر الطمث)',
      'تخفيف أعراض نزلات البرد وخفض الحرارة'
    ],
    approvedUsesEn: [
      'Relief of mild to moderate pain including headache and migraine',
      'Dental pain, sore throat, and musculoskeletal pain',
      'Dysmenorrhea (period pain)',
      'Symptomatic relief of colds and fever reduction'
    ],
    warningsAr: [
      'الجرعة القصوى للبالغين هي 8 أقراص (4000 مجم باراسيتامول) خلال 24 ساعة.',
      'يحظر تناوله مع أي مستحضرات أخرى تحتوي على الباراسيتامول لتجنب التسمم الكبدي.',
      'يحتوي على الكافيين؛ يفضل تجنب تناوله قبل النوم أو مع كميات كبيرة من الشاي والقهوة.',
      'يجب الحذر لدى مرضى القصور الكبدي أو الكلوي الشديد ومرضى ارتفاع ضغط الدم.'
    ],
    warningsEn: [
      'Maximum daily dose is 8 tablets (4000mg Paracetamol) in 24 hours.',
      'Do not take with other Paracetamol-containing products due to liver toxicity risk.',
      'Contains caffeine; avoid taking close to bedtime or with excessive coffee/tea.',
      'Use with caution in severe hepatic or renal impairment and hypertension.'
    ],
    contraindicationsAr: [
      'فرط الحساسية للباراسيتامول أو الكافيين',
      'الأطفال دون سن 12 عاماً',
      'مرضى الفشل الكبدي المتقدم'
    ],
    contraindicationsEn: [
      'Hypersensitivity to paracetamol, caffeine or excipients',
      'Children under 12 years of age',
      'Severe active hepatic failure'
    ],
    knownInteractions: [
      {
        interactingDrug: 'Warfarin / Coumadin',
        severity: 'moderate',
        mechanismAr: 'الاستخدام المنتظم للباراسيتامول بجرعات عالية قد يزيد من التأثير المضاد للتخثر للوارفارين وبالتالي خطر النزيف.',
        mechanismEn: 'Regular prolonged use of paracetamol may enhance the anticoagulant effect of warfarin.',
        recommendationAr: 'مراقبة زمن التخثر (INR) واستشارة الطبيب عند الحاجة لاستخدام متكرر.',
        recommendationEn: 'Monitor INR closely if taking regularly for more than a few days.'
      },
      {
        interactingDrug: 'Other Paracetamol Products (e.g. Cetal, Adol, Panadol Night)',
        severity: 'major',
        mechanismAr: 'خطر مضاعفة الجرعة والتسمم الكبدي الحاد المميت.',
        mechanismEn: 'Risk of paracetamol overdose and acute hepatotoxicity.',
        recommendationAr: 'يمنع منعاً باتاً تناول مستحضرين يحتويان على الباراسيتامول معاً.',
        recommendationEn: 'Strictly avoid concomitant use of multiple paracetamol products.'
      }
    ],
    pregnancyCategory: 'B (Caution due to caffeine)',
    lactationSafetyAr: 'آمن بجرعات معتدلة؛ قد يصل قليل من الكافيين للرضيع مما قد يسبب أرقاً مؤقتاً.',
    commonSideEffectsAr: ['أرق خفيف أو توتر بسبب الكافيين', 'غثيان نادر', 'اضطراب طفيف في المعدة'],
    storageInstructionsAr: 'يحفظ في درجة حرارة لا تتعدى 30 درجة مئوية في مكان جاف وبعيداً عن متناول الأطفال.',
    sourceReference: 'Egyptian Drug Authority (EDA) & BNF 86',
    lastVerificationDate: '2025-11-15',
    samplePackageImage: '/src/assets/images/sample_medicine_panadol_1797465967567.jpg',
    barcode: '6221156002134'
  },
  {
    id: 'augmentin-1g',
    brandNameAr: 'أوجمنتين 1 جم',
    brandNameEn: 'Augmentin 1g',
    genericNameAr: 'أموكسيسيلين + حمض الكلافولانيك',
    genericNameEn: 'Amoxicillin + Clavulanic Acid',
    activeIngredients: [
      { nameAr: 'أموكسيسيلين ثلاثي الهيدرات', nameEn: 'Amoxicillin Trihydrate', strength: '875 mg' },
      { nameAr: 'كلافولانات البوتاسيوم', nameEn: 'Potassium Clavulanate', strength: '125 mg' }
    ],
    category: 'Antibiotics',
    categoryAr: 'مضادات حيوية',
    forms: ['أقراص مغلفة (Film-coated tablets)', 'معلق فموي للأطفال (Oral Suspension)'],
    approvedUsesAr: [
      'علاج الالتهابات البكتيرية للجهاز التنفسي العلوي (التهاب الجيوب الأنفية واللوزتين والأذن الوسطى)',
      'التهابات الجهاز التنفسي السفلي (الالتهاب الشعبي والرئوي)',
      'التهابات المسالك البولية والتناسلية',
      'التهابات الجلد والأنسجة الرخوة والأسنان'
    ],
    approvedUsesEn: [
      'Upper respiratory tract infections (sinusitis, otitis media, tonsillitis)',
      'Lower respiratory tract infections (bronchitis, pneumonia)',
      'Urinary tract infections',
      'Skin, soft tissue, and dental infections'
    ],
    warningsAr: [
      'مضاد حيوي يُصرف بوصفة طبية فقط؛ يجب إكمال الكورس العلاجي بالكامل حتى لو تحسنت الأعراض.',
      'قد يسبب إسهالاً مصاحباً للمضادات الحيوية؛ راجع الطبيب فوراً إذا كان الإسهال مائياً شديداً أو مدمماً.',
      'يحذر في مرضى القصور الكلوي الشديد وتعدل الجرعة حسب تصفية الكرياتينين.',
      'قد يؤدي للاستخدام المفرط إلى ظهور سلالات بكتيرية مقاومة.'
    ],
    warningsEn: [
      'Prescription-only antibiotic; complete the full course prescribed even if symptoms improve.',
      'May cause antibiotic-associated diarrhea; seek medical care if severe watery or bloody.',
      'Requires dose adjustment in renal impairment.',
      'Overuse leads to bacterial resistance.'
    ],
    contraindicationsAr: [
      'تاريخ سابق لفرط الحساسية للبنسلينات أو السيفالوسبورينات',
      'تاريخ يرقان أو خلل وظائف الكبد المرتبط بالأوجمنتين'
    ],
    contraindicationsEn: [
      'Hypersensitivity to penicillins, cephalosporins, or beta-lactamase inhibitors',
      'Previous history of amoxicillin/clavulanate-associated jaundice or hepatic dysfunction'
    ],
    knownInteractions: [
      {
        interactingDrug: 'Methotrexate',
        severity: 'major',
        mechanismAr: 'يقلل البنسلين من إفراز الميثوتريكسات في الكلى مما يرفع مستواه في الدم ويزيد خطر سميته الشديدة.',
        mechanismEn: 'Penicillins reduce renal clearance of methotrexate, risking severe hematologic toxicity.',
        recommendationAr: 'تجنب الاستخدام المتزامن أو مراقبة مستوى الميثوتريكسات عن كثب.',
        recommendationEn: 'Avoid combination; monitor methotrexate serum levels and signs of toxicity.'
      },
      {
        interactingDrug: 'Oral Contraceptives (Birth Control Pills)',
        severity: 'minor',
        mechanismAr: 'المضادات الحيوية واسعة المجال قد تؤثر على الفلورا المعوية وتقلل امتصاص حبوب منع الحمل الهرمونية.',
        mechanismEn: 'Broad-spectrum antibiotics may decrease enterohepatic recirculation of estrogen.',
        recommendationAr: 'يُنصح باستخدام وسيلة حماية إضافية (مثل العازل) طوال فترة المضاد الحيوي ولمدة أسبوع بعدها.',
        recommendationEn: 'Consider barrier contraception during course and for 7 days post-therapy.'
      },
      {
        interactingDrug: 'Allopurinol (Zyloric)',
        severity: 'moderate',
        mechanismAr: 'يزيد التناول المتزامن من احتمالية حدوث طفح جلدي تحسسي.',
        mechanismEn: 'Increased incidence of erythematous skin rashes.',
        recommendationAr: 'ملاحظة أي طفح جلدي ومراجعة الطبيب لتغيير المضاد الحيوي.',
        recommendationEn: 'Watch for rash; evaluate alternative antimicrobial if rash develops.'
      }
    ],
    pregnancyCategory: 'B (Generally considered safe when clinically indicated)',
    lactationSafetyAr: 'يفرز بكميات ضئيلة في حليب الأم؛ قد يسبب إسهالاً أو فطريات فموية خفيفة للرضيع.',
    commonSideEffectsAr: ['إسهال خفيف أو براز لين', 'غثيان وقئ', 'داء المبيضات الجلدي أو المهبلي (فطريات)'],
    storageInstructionsAr: 'تحفظ الأقراص في مكان جاف أقل من 25 درجة مئوية. المعلق المحضر يحفظ بالثلاجة ويستعمل خلال 7 أيام.',
    sourceReference: 'Egyptian Drug Authority (EDA) / FDA Prescribing Guide',
    lastVerificationDate: '2025-10-20',
    samplePackageImage: '/src/assets/images/sample_medicine_antibiotic_1797465967795.jpg',
    barcode: '5000158068940'
  },
  {
    id: 'cataflam-50',
    brandNameAr: 'كتافلام 50 مجم',
    brandNameEn: 'Cataflam 50mg',
    genericNameAr: 'ديكلوفيناك بوتاسيوم',
    genericNameEn: 'Diclofenac Potassium',
    activeIngredients: [
      { nameAr: 'ديكلوفيناك بوتاسيوم', nameEn: 'Diclofenac Potassium', strength: '50 mg' },
    ],
    category: 'NSAIDs (Anti-inflammatory)',
    categoryAr: 'مضادات الالتهاب غير الستيرويدية',
    forms: ['أقراص ملبسة (Sugar-coated tablets)', 'فوار (Sachets 50mg)', 'حقن عضلية (75mg/3ml)'],
    approvedUsesAr: [
      'علاج سريع للآلام والالتهابات الحادة (الأسنان، الروماتيزم، المفاصل)',
      'تخفيف آلام الصداع النصفي الحادة',
      'تسكين آلام ما بعد الجراحة والإصابات الرضحية',
      'علاج عسر الطمث الأولي'
    ],
    approvedUsesEn: [
      'Rapid relief of acute pain and inflammatory states (dental, rheumatic, arthritis)',
      'Acute migraine attacks',
      'Post-operative and post-traumatic painful inflammation',
      'Primary dysmenorrhea'
    ],
    warningsAr: [
      'يؤخذ بعد الأكل مباشرة مع كوب ماء كامل لحماية جدار المعدة.',
      'يحذر في مرضى قرحة المعدة أو نزيف الجهاز الهضمي النشط.',
      'قد يزيد من خطر الحوادث القلبية الوعائية (تجلطات، جلطات قلبية) مع الاستخدام الطويل بجرعات عالية.',
      'يجب الحذر مع مرضى ارتفاع ضغط الدم والقصور القلبي والكلوي.'
    ],
    warningsEn: [
      'Take immediately after meals with a full glass of water to reduce gastric irritation.',
      'Contraindicated in active peptic ulcer or GI bleeding.',
      'Increased cardiovascular thrombotic risk with long-term high doses.',
      'Use with caution in hypertension, heart failure, and renal insufficiency.'
    ],
    contraindicationsAr: [
      'قرحة هضمية نشطة أو تاريخ نزيف معوي متكرر',
      'قصور حاد في وظائف الكبد أو الكلى أو القلب',
      'الثلث الأخير من الحمل (خطر إغلاق القناة الشريانية الجنينية مبكراً)',
      'المرضى الذين يصابون بنوبات ربو أو حساسية عند تناول الأسبرين'
    ],
    contraindicationsEn: [
      'Active peptic ulceration or history of recurrent gastrointestinal hemorrhage',
      'Severe cardiac, hepatic or renal failure',
      'Third trimester of pregnancy',
      'Aspirin-induced asthma or hypersensitivity'
    ],
    knownInteractions: [
      {
        interactingDrug: 'Aspirin (Acetylsalicylic acid)',
        severity: 'major',
        mechanismAr: 'تناول مضادين للالتهاب معاً يضاعف خطر حدوث قرح ونزيف حاد في المعدة دون فائدة علاجية إضافية.',
        mechanismEn: 'Concurrent NSAIDs synergistically increase gastrointestinal mucosal damage and ulceration/bleeding risk.',
        recommendationAr: 'تجنب الجمع بينهما نهائياً واستشر الطبيب بشأن استخدام مسكن بديل مثل الباراسيتامول.',
        recommendationEn: 'Avoid concurrent use. Use paracetamol for simple analgesia if antiplatelet aspirin is indicated.'
      },
      {
        interactingDrug: 'Concor (Bisoprolol) / Antihypertensives',
        severity: 'moderate',
        mechanismAr: 'الديكلوفيناك يقلل من تأثير أدوية ضغط الدم بسبب احتباس السوائل وتثبيط البروستاجلاندين الكلوي.',
        mechanismEn: 'NSAIDs reduce antihypertensive efficacy via renal prostaglandin inhibition and sodium retention.',
        recommendationAr: 'متابعة قياس ضغط الدم بانتظام عند الحاجة لمسكنات NSAIDs لفترة قصيرة.',
        recommendationEn: 'Monitor blood pressure closely; limit NSAID duration to lowest effective dose.'
      },
      {
        interactingDrug: 'Anticoagulants (Warfarin, Rivaroxaban)',
        severity: 'major',
        mechanismAr: 'تثبيط وظيفة الصفائح الدموية وتهيج بطانة المعدة يؤدي لخطر نزيف خطير.',
        mechanismEn: 'Inhibition of platelet aggregation combined with GI irritation drastically elevates hemorrhage risk.',
        recommendationAr: 'ممنوع الاستخدام المتزامن بدون استشارة طبيب وتوفير حماية معدية (PPI).',
        recommendationEn: 'Avoid combination or use gastroprotection with strict clinical supervision.'
      }
    ],
    pregnancyCategory: 'D in 3rd trimester / C in 1st & 2nd',
    lactationSafetyAr: 'يفرز بكميات قليلة جداً في الحليب؛ يفضل استخدام الباراسيتامول كخيار أول للمرضع.',
    commonSideEffectsAr: ['ألم وحرقة في فم المعدة', 'غثيان وعسر هضم', 'دوار خفيف أو صداع'],
    storageInstructionsAr: 'يحفظ في مكان جاف في درجة حرارة أقل من 25 درجة مئوية.',
    sourceReference: 'Novartis Prescribing Information & EDA Egypt',
    lastVerificationDate: '2025-12-01',
    samplePackageImage: '/src/assets/images/sample_medicine_panadol_1797465967567.jpg',
    barcode: '7611156004123'
  },
  {
    id: 'concor-5',
    brandNameAr: 'كونكور 5 مجم',
    brandNameEn: 'Concor 5mg',
    genericNameAr: 'بيسوبرولول فومارات',
    genericNameEn: 'Bisoprolol Fumarate',
    activeIngredients: [
      { nameAr: 'بيسوبرولول فومارات', nameEn: 'Bisoprolol Fumarate', strength: '5 mg' }
    ],
    category: 'Cardiovascular (Beta-blockers)',
    categoryAr: 'أدوية القلب والضغط (حاصرات بيتا)',
    forms: ['أقراص مقسمة على شكل قلب (Heart-shaped scored tablets)'],
    approvedUsesAr: [
      'علاج ارتفاع ضغط الدم الشرياني',
      'علاج الذبحة الصدرية ومرض الشريان التاجي',
      'علاج قصور القلب المزمن المستقر بالتزامن مع أدوية أخرى'
    ],
    approvedUsesEn: [
      'Management of arterial hypertension',
      'Chronic stable angina pectoris',
      'Treatment of stable chronic heart failure with reduced systolic left ventricular function'
    ],
    warningsAr: [
      'يحظر التوقف المفاجئ عن الدواء لأنه قد يسبب تسارعاً خطيراً في نبضات القلب أو ارتفاعاً حاداً في الضغط.',
      'يجب قياس النبض وضغط الدم بانتظام قبل تناول الجرعة.',
      'قد يحجب علامات انخفاض السكر في الدم لدى مرضى السكري (باستثناء التعرق).',
      'يؤخذ صباحاً مع أو بدون طعام في نفس التوقيت يومياً.'
    ],
    warningsEn: [
      'Do not abruptly discontinue therapy due to risk of rebound hypertension and tachycardia.',
      'Regularly monitor resting heart rate and blood pressure.',
      'May mask early warning symptoms of hypoglycemia in diabetic patients (except sweating).',
      'Take once daily in the morning with or without food.'
    ],
    contraindicationsAr: [
      'الربو الشعبي الشديد أو الانسداد الرئوي المزمن الشديد',
      'بطء القلب الشديد (أقل من 50 نبضة في الدقيقة)',
      'الصدمة القلبية أو الحصار الأذيني البطيني من الدرجة الثانية أو الثالثة',
      'قصور القلب الحاد غير المستقر'
    ],
    contraindicationsEn: [
      'Severe bronchial asthma or severe chronic obstructive pulmonary disease',
      'Severe bradycardia (<50 bpm before therapy)',
      'Cardiogenic shock or 2nd/3rd degree AV block',
      'Acute decompensated heart failure'
    ],
    knownInteractions: [
      {
        interactingDrug: 'Verapamil / Diltiazem (Calcium Channel Blockers)',
        severity: 'major',
        mechanismAr: 'تناولهما معاً يسبب هبوطاً شديداً في ضغط الدم وبطء خطير في نبضات القلب واضطراب التوصيل القلبي.',
        mechanismEn: 'Potent synergistic negative inotropic and dromotropic effects leading to severe bradycardia, AV block, and hypotension.',
        recommendationAr: 'يمنع الجمع بين بيسوبرولول والفيراباميل أو الديلتيازيم إلا تحت إشراف أخصائي قلب دقيق.',
        recommendationEn: 'Avoid concurrent use due to AV conduction depression risks.'
      },
      {
        interactingDrug: 'Cataflam / Brufen (NSAIDs)',
        severity: 'moderate',
        mechanismAr: 'مضادات الالتهاب غير الستيرويدية تقلل من فاعلية خفض ضغط الدم لاحتباس الصوديوم والماء.',
        mechanismEn: 'NSAIDs diminish antihypertensive efficacy by inhibiting renal prostaglandins.',
        recommendationAr: 'استخدم الباراسيتامول كمسكن ألم عند الحاجة وتجنب كثرة المسكنات الالتهابية.',
        recommendationEn: 'Use paracetamol for pain relief instead of NSAIDs where feasible.'
      }
    ],
    pregnancyCategory: 'C',
    lactationSafetyAr: 'لا ينصح به أثناء الرضاعة لعدم توفر بيانات كافية عن مروره في الحليب.',
    commonSideEffectsAr: ['بطء في نبضات القلب', 'الشعور بالتعب والبرودة في الأطراف', 'دوار عند الوقوف المفاجئ'],
    storageInstructionsAr: 'يحفظ في درجة حرارة لا تزيد عن 30 مئوية وبعيداً عن الرطوبة.',
    sourceReference: 'Merck KGaA & Egyptian Ministry of Health',
    lastVerificationDate: '2025-09-12',
    barcode: '4022495000523'
  },
  {
    id: 'glucophage-1000',
    brandNameAr: 'جلوكوفاج 1000 مجم',
    brandNameEn: 'Glucophage 1000mg',
    genericNameAr: 'ميتفورمين هيدروكلوريد',
    genericNameEn: 'Metformin Hydrochloride',
    activeIngredients: [
      { nameAr: 'ميتفورمين هيدروكلوريد', nameEn: 'Metformin Hydrochloride', strength: '1000 mg' }
    ],
    category: 'Antidiabetic (Biguanides)',
    categoryAr: 'أدوية السكري (بيجوانيد)',
    forms: ['أقراص مغلفة ممتدة المفعول (XR) أو سريعة التحرر'],
    approvedUsesAr: [
      'الخط العلاجي الأول للتحكم في سكر الدم لدى مرضى السكري من النوع الثاني',
      'متلازمة تكيس المبايض (PCOS) لتحسين حساسية الإنسولين وتنظيم التبويض',
      'مرحلة ما قبل السكري للأشخاص الأكثر عرضة للإصابة'
    ],
    approvedUsesEn: [
      'First-line treatment for glycemic control in Type 2 Diabetes Mellitus',
      'Polycystic ovary syndrome (PCOS) to improve insulin sensitivity',
      'Prediabetes management in high-risk individuals'
    ],
    warningsAr: [
      'يجب تناوله مع الطعام أو بعده مباشرة لتقليل الاضطرابات المعوية (الانتفاخ والغثيان).',
      'يجب إيقاف الدواء قبل الخضوع لأشعة الصبغة اليودية بـ 48 ساعة لتجنب الحماض اللبني.',
      'يحظر في مرضى القصور الكلوي الشديد (eGFR أقل من 30 مل/دقيقة).',
      'الاستخدام طويل الأمد قد يؤدي لنقص فيتامين ب12؛ يُنصح بفحصه سنوياً.'
    ],
    warningsEn: [
      'Take with or immediately after meals to minimize gastrointestinal disturbances.',
      'Discontinue 48 hours prior to iodinated radiocontrast procedures due to lactic acidosis risk.',
      'Contraindicated in severe renal impairment (eGFR <30 mL/min).',
      'Long-term use can reduce Vitamin B12 absorption; annual monitoring recommended.'
    ],
    contraindicationsAr: [
      'القصور الكلوي الشديد أو الفشل الكلوي الحاد',
      'الحماض الكيتوني السكري أو الحماض اللبني الحاد',
      'القصور الكبدي الحاد أو التسمم الكحولي'
    ],
    contraindicationsEn: [
      'Severe renal impairment (eGFR <30 mL/min/1.73m²)',
      'Metabolic acidosis, diabetic ketoacidosis, or lactic acidosis history',
      'Severe hepatic insufficiency or acute alcohol intoxication'
    ],
    knownInteractions: [
      {
        interactingDrug: 'Iodinated Contrast Media (Medical CT Scans with Dye)',
        severity: 'major',
        mechanismAr: 'صبغات الأشعة قد تسبب فشلاً كلوياً حاداً يؤدي لتراكم الميتفورمين وحدوث الحماض اللبني المميت.',
        mechanismEn: 'Intravascular administration of iodinated contrast may lead to renal failure and metformin-associated lactic acidosis.',
        recommendationAr: 'يجب إيقاف الميتفورمين قبل الفحص بيومين ولا يستأنف إلا بعد التأكد من وظائف الكلى.',
        recommendationEn: 'Withhold metformin prior to procedure and resume at least 48h after if renal function is stable.'
      },
      {
        interactingDrug: 'Alcohol',
        severity: 'major',
        mechanismAr: 'الكحول يزيد بشكل ملحوظ من خطر حدوث الحماض اللبني الحاد وانخفاض السكر في الدم.',
        mechanismEn: 'Alcohol potentiates the effect of metformin on lactate metabolism and increases lactic acidosis risk.',
        recommendationAr: 'تجنب تناول الكحوليات نهائياً أثناء العلاج بالميتفورمين.',
        recommendationEn: 'Strictly avoid excessive alcohol consumption.'
      }
    ],
    pregnancyCategory: 'B (Often used under specialist obstetrician care in gestational diabetes)',
    lactationSafetyAr: 'يفرز بكميات صغيرة في الحليب؛ يُعد آمناً بشكل عام تحت إشراف الطبيب.',
    commonSideEffectsAr: ['إسهال خفيف أو انتفاخ في بداية الاستخدام', 'غثيان وطعم معدني في الفم', 'فقدان طفيف في الشهية'],
    storageInstructionsAr: 'يحفظ في درجة حرارة الغرفة أقل من 25 درجة مئوية في مكان جاف.',
    sourceReference: 'ADA Standards of Care & Egyptian Drug Authority',
    lastVerificationDate: '2025-11-05',
    barcode: '3582910008412'
  },
  {
    id: 'controloc-40',
    brandNameAr: 'كونترولوك 40 مجم',
    brandNameEn: 'Controloc 40mg',
    genericNameAr: 'بانتوبرازول صوديوم',
    genericNameEn: 'Pantoprazole Sodium',
    activeIngredients: [
      { nameAr: 'بانتوبرازول صوديوم', nameEn: 'Pantoprazole Sodium', strength: '40 mg' }
    ],
    category: 'Gastrointestinal (Proton Pump Inhibitors)',
    categoryAr: 'أدوية الجهاز الهضمي (مثبطات مضخة البروتون)',
    forms: ['أقراص مقاومة لإفرازات المعدة (Enteric-coated tablets)', 'حقن وريدية (Vials 40mg)'],
    approvedUsesAr: [
      'علاج الارتجاع المعدي المريئي (GERD) وحرقة فم المعدة',
      'علاج قرحة المعدة وقرحة الاثني عشر',
      'الوقاية من تقرحات المعدة المصاحبة لمسكنات NSAIDs لدى المرضى المعرضين للخطر',
      'جزء من العلاج الثلاثي للقضاء على جرثومة المعدة (H. Pylori)'
    ],
    approvedUsesEn: [
      'Gastroesophageal reflux disease (GERD) and reflux esophagitis',
      'Gastric and duodenal ulcer healing',
      'Prevention of NSAID-induced gastroduodenal ulcers in high-risk patients',
      'Eradication of Helicobacter pylori in combination with antibiotics'
    ],
    warningsAr: [
      'يؤخذ القرص كاملاً قبل وجبة الإفطار بنصف ساعة ولا يُمضغ أو يُكسر.',
      'الاستخدام المستمر لأكثر من سنة قد يزيد من خطر هشاشة العظام ونقص المغنيسيوم وفيتامين ب12.',
      'قد يزيد من خطر عدوى المطثية العسيرة (C. Difficile) المعوية عند استخدامه لفترات طويلة.',
      'يجب استشارة الطبيب إذا استمرت الأعراض لأكثر من أسبوعين.'
    ],
    warningsEn: [
      'Swallow whole with water 30 minutes before breakfast; do not crush or chew.',
      'Long-term continuous therapy (>1 year) may increase fracture risk and hypomagnesemia.',
      'Slight increase in risk of Clostridioides difficile diarrhea with prolonged use.',
      'Consult physician if symptoms do not improve within 14 days.'
    ],
    contraindicationsAr: [
      'فرط الحساسية للبانتوبرازول أو أي من مشتقات البنزيميدازول'
    ],
    contraindicationsEn: [
      'Known hypersensitivity to pantoprazole or substituted benzimidazoles'
    ],
    knownInteractions: [
      {
        interactingDrug: 'Clopidogrel (Plavix)',
        severity: 'minor',
        mechanismAr: 'البانتوبرازول يُعد الأقل تأثيراً على إنزيم CYP2C19 مقارنة بالأوميبرازول، ومع ذلك يجب الحذر.',
        mechanismEn: 'Pantoprazole has minimal inhibitory effect on CYP2C19 compared to omeprazole.',
        recommendationAr: 'يُفضل البانتوبرازول عند حاجة مريض البلافيكس لحماية المعدة.',
        recommendationEn: 'Preferred PPI over omeprazole when co-prescribed with clopidogrel.'
      },
      {
        interactingDrug: 'Iron Supplements / Ketoconazole',
        severity: 'moderate',
        mechanismAr: 'تقليل حموضة المعدة يعيق امتصاص الحديد وبعض الأدوية التي تحتاج لوسط حمضي للامتصاص.',
        mechanismEn: 'Elevated gastric pH reduces absorption of drugs dependent on acid environment.',
        recommendationAr: 'الفصل الزمني بساعتين على الأقل ومتابعة نسبة الهيموجلوبين.',
        recommendationEn: 'Separate administration timing by at least 2 hours.'
      }
    ],
    pregnancyCategory: 'B',
    lactationSafetyAr: 'يفرز بنسبة ضئيلة جداً في اللبن؛ الاستخدام قصير الأمد آمن نسبياً بإشراف الطبيب.',
    commonSideEffectsAr: ['صداع خفيف', 'إسهال أو إمساك مؤقت', 'غازات وانتفاخ في البطن'],
    storageInstructionsAr: 'يحفظ في درجة حرارة أقل من 30 مئوية بعيداً عن الرطوبة.',
    sourceReference: 'Takeda Pharmaceuticals & EDA',
    lastVerificationDate: '2025-10-18',
    barcode: '4030096123456'
  },
  {
    id: 'zyrtec-10',
    brandNameAr: 'زيرتك 10 مجم',
    brandNameEn: 'Zyrtec 10mg',
    genericNameAr: 'سيتريزين ثنائي الهيدروكلوريد',
    genericNameEn: 'Cetirizine Dihydrochloride',
    activeIngredients: [
      { nameAr: 'سيتريزين هيدروكلوريد', nameEn: 'Cetirizine Hydrochloride', strength: '10 mg' }
    ],
    category: 'Antihistamines',
    categoryAr: 'مضادات الحساسية والهستامين',
    forms: ['أقراص مغلفة (10mg)', 'نقط فموية للأطفال (10mg/ml)', 'شراب فموي (1mg/ml)'],
    approvedUsesAr: [
      'تخفيف أعراض التهاب الأنف التحسسي الموسمي والدائم (العطس، الرشح، الحكة الأنفية)',
      'تخفيف أعراض حساسية العين (الحكة والاحمرار وتدميع العين)',
      'علاج الارتيكاريا والطفح الجلدي التحسسي المزمن وتخفيف الحكة'
    ],
    approvedUsesEn: [
      'Seasonal and perennial allergic rhinitis (sneezing, rhinorrhea, nasal pruritus)',
      'Allergic conjunctivitis (itchy, watery, red eyes)',
      'Chronic idiopathic urticaria and pruritus'
    ],
    warningsAr: [
      'مضاد هستامين من الجيل الثاني قليل النعاس، لكنه قد يسبب النعاس لدى بعض الأشخاص؛ تجنب قيادة السيارة إذا شعرت بالدوار.',
      'تجنب تناول المهدئات أو الكحول معه لزيادة تأثير التثبيط العصبي.',
      'يحتاج لتقليل الجرعة بمقدار النصف لدى كبار السن ومرضى القصور الكلوي المتوسط إلى الشديد.'
    ],
    warningsEn: [
      'Second-generation non-sedating antihistamine, though mild somnolence may occur; exercise caution driving.',
      'Avoid CNS depressants and alcohol.',
      'Dose reduction required in moderate-to-severe renal impairment.'
    ],
    contraindicationsAr: [
      'فرط الحساسية للسيتريزين أو الهيدروكسيزين',
      'الفشل الكلوي في المرحلة النهائية (تصفية الكرياتينين أقل من 10 مل/دقيقة)'
    ],
    contraindicationsEn: [
      'Hypersensitivity to cetirizine, hydroxyzine or piperazine derivatives',
      'End-stage renal disease (CrCl <10 mL/min)'
    ],
    knownInteractions: [
      {
        interactingDrug: 'CNS Depressants (Sedatives, Benzodiazepines)',
        severity: 'moderate',
        mechanismAr: 'زيادة تأثير النعاس وبطء ردود الفعل الحركية.',
        mechanismEn: 'Additive CNS depression and sedation.',
        recommendationAr: 'تجنب الجمع بينهما إلا إذا كان مقرراً طبياً مع عدم القيادة.',
        recommendationEn: 'Advise patient against driving or operating machinery.'
      }
    ],
    pregnancyCategory: 'B',
    lactationSafetyAr: 'يفرز في حليب الأم؛ يُفضل استخدام بدائل مثل اللوراتادين عند الرضاعة.',
    commonSideEffectsAr: ['نعاس خفيف لدى نسبة قليلة', 'جفاف في الفم', 'تعب عام وصداع'],
    storageInstructionsAr: 'يحفظ في درجة حرارة الغرفة دون 25 درجة مئوية.',
    sourceReference: 'UCB Pharma & Egyptian Drug Authority',
    lastVerificationDate: '2025-08-30',
    barcode: '5413787012348'
  },
  {
    id: 'aspirin-protect-100',
    brandNameAr: 'أسبرين بروتكت 100 مجم',
    brandNameEn: 'Aspirin Protect 100mg',
    genericNameAr: 'حمض أسيتيل ساليسيليك',
    genericNameEn: 'Acetylsalicylic Acid',
    activeIngredients: [
      { nameAr: 'حمض أسيتيل ساليسيليك', nameEn: 'Acetylsalicylic Acid', strength: '100 mg' }
    ],
    category: 'Antiplatelet (Cardiovascular)',
    categoryAr: 'مضادات الصفائح الدموية وسيولة الدم',
    forms: ['أقراص مغلفة معوياً لحماية المعدة (Gastro-resistant tablets)'],
    approvedUsesAr: [
      'الوقاية الثانوية من النوبات القلبية والجلطات الدماغية المتكررة',
      'الوقاية من انسداد الدعامات والشرايين بعد القسطرة وجراحات القلب',
      'الوقاية من التجلطات لدى المرضى المعرضين لخطر قلبي وعائي مرتفع حسب تقييم الطبيب'
    ],
    approvedUsesEn: [
      'Secondary prevention of myocardial infarction and ischemic stroke',
      'Prevention of vascular graft occlusion after CABG or stent placement',
      'Cardiovascular risk reduction in indicated patients'
    ],
    warningsAr: [
      'يبلع القرص كاملاً مع كوب ماء قبل الطعام بنصف ساعة دون تكسير للحفاظ على الغلاف المعوي.',
      'يحظر استخدامه للأطفال والمراهقين أثناء العدوى الفيروسية لتجنب متلازمة راي (Reye syndrome) الخطيرة.',
      'يجب إبلاغ طبيب الأسنان أو الجراح بتناوله قبل أي تدخل جراحي بخمسة إلى سبعة أيام.',
      'راجع الطبيب فوراً إذا ظهر براز داكن أسود أو قيء شبيه بتفل القهوة (علامات نزيف داخلي).'
    ],
    warningsEn: [
      'Swallow whole with plenty of water before meals; do not chew or crush to preserve enteric coating.',
      'Never give to children/adolescents with viral illness due to fatal Reye syndrome risk.',
      'Discontinue 5-7 days before elective surgeries per surgical team advice.',
      'Seek emergency care immediately if experiencing black tarry stools or coffee-ground emesis.'
    ],
    contraindicationsAr: [
      'قرحة هضمية نشطة أو تاريخ نزيف دماغي حديث',
      'أهبة النزف وسيولة الدم الشديدة (مثل الهيموفيليا)',
      'الأطفال والمراهقون في حالات العدوى الفيروسية',
      'الثلث الأخير من الحمل'
    ],
    contraindicationsEn: [
      'Active peptic ulcer or recent hemorrhagic stroke',
      'Bleeding diatheses (hemophilia, thrombocytopenia)',
      'Children and adolescents with chickenpox or influenza symptoms',
      'Third trimester of pregnancy'
    ],
    knownInteractions: [
      {
        interactingDrug: 'Cataflam / Brufen (NSAIDs)',
        severity: 'major',
        mechanismAr: 'تناول الإيبوبروفين أو الديكلوفيناك مع الأسبرين يمنع الارتباط بالصفائح ويقلل حماية القلب ويزيد خطر النزيف المعوي.',
        mechanismEn: 'Ibuprofen may competitively inhibit aspirin platelet inhibition, while combining NSAIDs drastically elevates GI bleed risk.',
        recommendationAr: 'تناول الأسبرين أولاً قبل الإيبوبروفين بـ 30 دقيقة، ويُفضل تجنب الـ NSAIDs واستخدام الباراسيتامول.',
        recommendationEn: 'Avoid regular NSAIDs; take aspirin at least 30 minutes before ibuprofen, or switch to paracetamol.'
      },
      {
        interactingDrug: 'Warfarin / Eliquis / Xarelto',
        severity: 'major',
        mechanismAr: 'تأثير تآزري قوي يضاعف من احتمالية النزيف الحاد الخطير.',
        mechanismEn: 'Synergistic antithrombotic effect significantly elevates severe bleeding risk.',
        recommendationAr: 'يمنع الجمع إلا ببروتوكول طبي محدد جداً لحالات معينة (مثل بعد القسطرة) وتحت إشراف مباشر.',
        recommendationEn: 'Only prescribed jointly under strict cardiology/hematology surveillance with gastroprotection.'
      }
    ],
    pregnancyCategory: 'D in 3rd trimester / C in 1st & 2nd',
    lactationSafetyAr: 'الجرعات المنخفضة (100 مجم) تفرز بكميات ضئيلة؛ تُستخدم فقط تحت إشراف طبي.',
    commonSideEffectsAr: ['اضطراب خفيف في المعدة أو حموضة', 'زيادة طفيفة في وقت النزف عند الجروح البسيطة'],
    storageInstructionsAr: 'يحفظ في درجة حرارة لا تزيد عن 25 مئوية في مكان جاف.',
    sourceReference: 'Bayer HealthCare & WHO Essential Medicines',
    lastVerificationDate: '2025-11-28',
    barcode: '4000539002235'
  },
  {
    id: 'otrivin-adult',
    brandNameAr: 'أوترفين للبالغين 0.1%',
    brandNameEn: 'Otrivin Adult 0.1%',
    genericNameAr: 'زيلوميتازولين هيدروكلوريد',
    genericNameEn: 'Xylometazoline Hydrochloride',
    activeIngredients: [
      { nameAr: 'زيلوميتازولين هيدروكلوريد', nameEn: 'Xylometazoline Hydrochloride', strength: '0.1% (1 mg/ml)' }
    ],
    category: 'Nasal Decongestants',
    categoryAr: 'مضادات احتقان الأنف',
    forms: ['بخاخ أنفي (Nasal Spray)', 'نقط للأنف (Nasal Drops)'],
    approvedUsesAr: [
      'تخفيف سريع لانسداد الأنف الناجم عن نزلات البرد والإنفلونزا',
      'تخفيف احتقان الجيوب الأنفية والتهاب الأنف التحسسي',
      'المساعدة في تصريف الإفرازات في التهابات الأذن الوسطى'
    ],
    approvedUsesEn: [
      'Fast relief of nasal congestion due to colds and influenza',
      'Sinus congestion relief and rhinitis',
      'Facilitating sinus and Eustachian drainage in otitis media'
    ],
    warningsAr: [
      'تحذير حاسم: لا يُستخدم لأكثر من 3 إلى 5 أيام متتالية إطلاقاً لتجنب الاحتقان الارتدادي المزمن (Rhinitis Medicamentosa).',
      'الاستخدام المفرط يسبب اعتماداً وتلفاً في الغشاء المخاطي للأنف.',
      'يحذر في مرضى ارتفاع ضغط الدم وأمراض القلب الشديدة وزيادة نشاط الغدة الدرقية والجلوكوما.',
      'مخصص للبالغين والأطفال فوق سن 12 عاماً فقط.'
    ],
    warningsEn: [
      'CRITICAL: Do not exceed 3 to 5 consecutive days of use to avoid rebound congestion (Rhinitis Medicamentosa).',
      'Overuse leads to chronic dependence and mucosal atrophy.',
      'Use with extreme caution in hypertension, cardiovascular disease, hyperthyroidism, and glaucoma.',
      'Intended strictly for adults and adolescents aged 12 and above.'
    ],
    contraindicationsAr: [
      'الأطفال دون سن 12 عاماً بتركيز 0.1% (يوجد تركيز مخصص للأطفال 0.05%)',
      'التهاب الأنف الضموري الجاف (Rhinitis Sicca)',
      'جراحات المخ والأنف الحديثة من خلال الجيوب الأنفية'
    ],
    contraindicationsEn: [
      'Children under 12 years for 0.1% formulation',
      'Rhinitis sicca or atrophic mucosal inflammation',
      'Recent transsphenoidal hypophysectomy'
    ],
    knownInteractions: [
      {
        interactingDrug: 'MAO Inhibitors (Certain Antidepressants)',
        severity: 'major',
        mechanismAr: 'قد يؤدي لارتفاع مفاجئ وحاد في ضغط الدم (أزمة فرط ضغط الدم).',
        mechanismEn: 'Potentiation of systemic sympathomimetic effects resulting in hypertensive crisis.',
        recommendationAr: 'يمنع الاستخدام إذا كان المريض يتناول مثبطات MAO أو أوقفها قبل أقل من أسبوعين.',
        recommendationEn: 'Strictly avoid in patients on MAOIs or within 14 days of cessation.'
      }
    ],
    pregnancyCategory: 'C (Avoid unless strictly directed by physician)',
    lactationSafetyAr: 'يفضل استخدام بخاخات المحلول الملحي (Saline) كبديل أكثر أماناً للأم المرضع.',
    commonSideEffectsAr: ['شعور مؤقت بالحرقة أو الجفاف داخل الأنف', 'عطس خفيف', 'صداع نادر'],
    storageInstructionsAr: 'يحفظ في درجة حرارة الغرفة أقل من 30 درجة مئوية. لا تشارك العبوة مع شخص آخر لتجنب نقل العدوى.',
    sourceReference: 'GSK Consumer Healthcare & EDA',
    lastVerificationDate: '2025-07-10',
    barcode: '7611156007890'
  }
];

// Helper search and query functions
export function getAllMedicines(): Medicine[] {
  return MEDICINE_DATABASE;
}

export function getMedicineById(id: string): Medicine | undefined {
  return MEDICINE_DATABASE.find(m => m.id.toLowerCase() === id.toLowerCase());
}

export function searchMedicines(query: string, category?: string): Medicine[] {
  const q = query.trim().toLowerCase();
  return MEDICINE_DATABASE.filter(med => {
    const matchesCategory = !category || category === 'All' || med.category === category || med.categoryAr === category;
    if (!q) return matchesCategory;

    const matchesName = 
      med.brandNameEn.toLowerCase().includes(q) ||
      med.brandNameAr.includes(q) ||
      med.genericNameEn.toLowerCase().includes(q) ||
      med.genericNameAr.includes(q);

    const matchesIngredients = med.activeIngredients.some(ing =>
      ing.nameEn.toLowerCase().includes(q) || ing.nameAr.includes(q)
    );

    const matchesUses = med.approvedUsesAr.some(u => u.includes(q)) ||
      med.approvedUsesEn.some(u => u.toLowerCase().includes(q));

    return matchesCategory && (matchesName || matchesIngredients || matchesUses);
  });
}

export function checkInteractions(medicineNames: string[]): Array<{
  drugA: string;
  drugB: string;
  interaction: DrugInteraction;
}> {
  const results: Array<{ drugA: string; drugB: string; interaction: DrugInteraction }> = [];
  const normalizedNames = medicineNames.map(n => n.trim().toLowerCase());

  // Find all matched medicines in the database
  const matchedMeds = MEDICINE_DATABASE.filter(med => 
    normalizedNames.some(name => 
      med.brandNameEn.toLowerCase().includes(name) ||
      name.includes(med.brandNameEn.toLowerCase()) ||
      med.brandNameAr.includes(name) ||
      name.includes(med.brandNameAr) ||
      med.genericNameEn.toLowerCase().includes(name) ||
      name.includes(med.genericNameEn.toLowerCase())
    )
  );

  // Cross-reference interactions
  for (let i = 0; i < matchedMeds.length; i++) {
    for (let j = i + 1; j < matchedMeds.length; j++) {
      const medA = matchedMeds[i];
      const medB = matchedMeds[j];

      // Check medA's known interactions against medB
      for (const interaction of medA.knownInteractions) {
        const target = interaction.interactingDrug.toLowerCase();
        if (
          target.includes(medB.brandNameEn.toLowerCase()) ||
          target.includes(medB.genericNameEn.toLowerCase()) ||
          medB.brandNameEn.toLowerCase().includes(target) ||
          medB.genericNameEn.toLowerCase().includes(target)
        ) {
          results.push({
            drugA: `${medA.brandNameAr} (${medA.brandNameEn})`,
            drugB: `${medB.brandNameAr} (${medB.brandNameEn})`,
            interaction
          });
        }
      }
    }
  }

  return results;
}

export function checkEmergencyWarningSigns(text: string): EmergencyGuidance {
  const emergencyKeywords = [
    'ألم شديد في الصدر', 'ضغط على الصدر', 'ضيق تنفس حاد', 'مش قادر أتنفس',
    'شلل', 'تنميل في نصف الوجه', 'صعوبة في الكلام', 'ثقل في اللسان',
    'فقدان الوعي', 'إغماء', 'نزيف مستمر', 'تسمم دوائي', 'شربت علبة كاملة',
    'حساسية مفرطة', 'تورم اللسان والشفاه', 'تشنجات', 'صدمة تحسسية',
    'chest pain', 'shortness of breath', 'anaphylaxis', 'overdose', 'stroke'
  ];

  const lower = text.toLowerCase();
  const detectedSigns = emergencyKeywords.filter(k => lower.includes(k));

  const isEmergency = detectedSigns.length > 0;

  return {
    isEmergency,
    warningSigns: detectedSigns,
    immediateActionAr: isEmergency 
      ? 'تحذير طبي عاجل: هذه الأعراض قد تشير إلى حالة طوارئ طبية خطيرة. يرجى التوجه فوراً إلى أقرب قسم طوارئ أو الاتصال بالإسعاف على الرقم 123 فوراً وعدم الانتظار.'
      : '',
    emergencyContact: 'الإسعاف المصري: 123 | الطوارئ العامة: 112'
  };
}

export function getAllCategories(): Array<{ id: string; nameAr: string; nameEn: string; count: number }> {
  const catMap = new Map<string, { nameAr: string; count: number }>();
  for (const med of MEDICINE_DATABASE) {
    const existing = catMap.get(med.category) || { nameAr: med.categoryAr, count: 0 };
    existing.count += 1;
    catMap.set(med.category, existing);
  }

  return Array.from(catMap.entries()).map(([nameEn, val]) => ({
    id: nameEn,
    nameEn,
    nameAr: val.nameAr,
    count: val.count
  }));
}
