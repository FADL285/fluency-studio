/**
 * Built-in IELTS and EF SET content: placement and benchmark question sets,
 * writing and speaking prompts, and reading/listening drills. Pure data, safe
 * to import from client code.
 */
import type { ObjectiveBenchmarkQuestion } from "@/lib/ielts/scoring";
import type { CefrLevel, IeltsTrack } from "@/lib/types/domain";

export interface BenchmarkQuestionItem extends ObjectiveBenchmarkQuestion {
  prompt: string;
  passageOrAudio?: string;
  options: string[];
  cefrBand: CefrLevel;
  explanationAr: string;
}

export interface BenchmarkQuestionSetDto {
  mode: "placement" | "built_in_efset_quick" | "built_in_efset_full";
  title: string;
  durationMinutes: number;
  subtitleAr: string;
  includesWritingSample: boolean;
  writingPrompt?: string;
  questions: BenchmarkQuestionItem[];
}

export interface AcademicChartSeriesPoint {
  label: string;
  values: Array<{ series: string; value: number }>;
}

export interface IeltsWritingPromptDto {
  id: string;
  track: IeltsTrack;
  section: "writing_t1" | "writing_t2";
  letterTone?: "formal" | "semi_formal" | "informal";
  title: string;
  minWords: number;
  recommendedMinutes: number;
  prompt: string;
  guidanceAr: string;
  sampleDraft: string;
  chartTitle?: string;
  chartUnit?: string;
  chartData?: AcademicChartSeriesPoint[];
}

export interface IeltsSpeakingPromptDto {
  id: string;
  part: "part1" | "part2" | "part3";
  title: string;
  prompt: string;
  cueBullets?: string[];
  prepSeconds: number;
  speechSeconds: number;
  guidanceAr: string;
  sampleResponse: string;
}

interface IeltsDrillQuestionDto {
  id: string;
  type: "tfng" | "matching_headings" | "summary_completion" | "mcq";
  prompt: string;
  options: string[];
  correctAnswer: string;
  explanationAr: string;
}

export interface IeltsReadingDrillDto {
  id: string;
  title: string;
  cefrLevel: CefrLevel;
  recommendedMinutes: number;
  passage: string;
  questions: IeltsDrillQuestionDto[];
}

export interface IeltsListeningDrillDto {
  id: string;
  title: string;
  cefrLevel: CefrLevel;
  accent: "US" | "UK";
  recommendedMinutes: number;
  audioScript: string;
  questions: IeltsDrillQuestionDto[];
}

// ============================================================================
// Question Banks & Prompt Libraries
// ============================================================================

const PLACEMENT_QUESTIONS: BenchmarkQuestionItem[] = [
  {
    id: "pl-1",
    skill: "grammar",
    weight: 1,
    cefrBand: "A2",
    prompt: "Choose the natural sentence:",
    options: [
      "I am working here since three years.",
      "I have worked here for three years.",
      "I work here since three years ago.",
      "I working here for three years.",
    ],
    correctIndex: 1,
    topicLabel: "Present Perfect with for/since",
    explanationAr: "مع المدة المستمرة لحد دلوقتي بنستخدم Present Perfect + for.",
  },
  {
    id: "pl-2",
    skill: "vocab",
    weight: 1,
    cefrBand: "B1",
    prompt: "In a standup meeting, 'Let's figure out why the API timed out' means:",
    options: [
      "Let's ignore the API issue for now.",
      "Let's investigate and solve why the API timed out.",
      "Let's rewrite the entire API from scratch.",
      "Let's schedule another meeting next month.",
    ],
    correctIndex: 1,
    topicLabel: "Workplace phrasal verbs",
    explanationAr: "figure out معناها يفهم السبب ويلاقي حل للمشكلة.",
  },
  {
    id: "pl-3",
    skill: "grammar",
    weight: 1.2,
    cefrBand: "B2",
    prompt: "Which option is most diplomatic in a pull request review?",
    options: [
      "You must rename this helper right now.",
      "Why did you write such a confusing helper?",
      "Would it make sense to rename this helper for clarity?",
      "Rename this helper because it is wrong.",
    ],
    correctIndex: 2,
    topicLabel: "Diplomatic workplace modals",
    explanationAr: "استخدام Would it make sense to... أرقى وأكثر تعاوناً في مراجعة الكود.",
  },
  {
    id: "pl-4",
    skill: "listening",
    weight: 1.2,
    cefrBand: "B2",
    passageOrAudio:
      "Hey team, sorry for the delay — I've been swamped with production logs all morning, so let's play the afternoon demo by ear depending on whether staging clears.",
    prompt: "Listen to the standup update. What is the speaker proposing?",
    options: [
      "Canceling the demo permanently.",
      "Staying flexible on the afternoon demo depending on staging.",
      "Moving the demo to next Friday morning.",
      "Asking another team to present immediately.",
    ],
    correctIndex: 1,
    topicLabel: "Fast workplace idioms (swamped / play it by ear)",
    explanationAr: "swamped يعني مضغوط شغل و play it by ear يعني نمشيها حسب الظروف.",
  },
  {
    id: "pl-5",
    skill: "reading",
    weight: 1.3,
    cefrBand: "B2",
    passageOrAudio:
      "While moving to microservices solved deployment coupling for large teams, it introduced network latency bottlenecks that smaller engineering squads often underestimated.",
    prompt: "According to the excerpt, what surprised smaller squads?",
    options: [
      "Microservices reduced all operational complexity.",
      "Network latency created unexpected slowdowns.",
      "Deployment coupling became impossible to fix.",
      "Large teams refused to adopt microservices.",
    ],
    correctIndex: 1,
    topicLabel: "Reading contrast clauses (While...)",
    explanationAr: "كلمة While بتعرض تناقض بين حل المشكلة وظهور عنق زجاجة في سرعة الشبكة.",
  },
  {
    id: "pl-6",
    skill: "grammar",
    weight: 1.4,
    cefrBand: "C1",
    prompt: "Complete the mixed conditional: 'If we had indexed that column last quarter, queries _____ timing out right now.'",
    options: [
      "won't be",
      "wouldn't be",
      "wouldn't have",
      "aren't",
    ],
    correctIndex: 1,
    topicLabel: "Mixed conditionals",
    explanationAr: "سبب خيالي في الماضي (had indexed) نتيجته في الحاضر دلوقتي بتاخد wouldn't be.",
  },
  {
    id: "pl-7",
    skill: "vocab",
    weight: 1.4,
    cefrBand: "C1",
    prompt: "Choose the most accurate replacement for the underlined phrase: 'Unless an unexpected problem occurs, we will deploy on Thursday.'",
    options: [
      "Barring any unforeseen issues,",
      "Despite any unforeseen issues,",
      "Cutting corners on any issues,",
      "Regardless of any issues,",
    ],
    correctIndex: 0,
    topicLabel: "C1 formal prepositions (Barring)",
    explanationAr: "Barring معناها باستثناء لو حصل مانع غير متوقع — ممتازة في C1 و IELTS.",
  },
  {
    id: "pl-8",
    skill: "listening",
    weight: 1.5,
    cefrBand: "C1",
    passageOrAudio:
      "Look, I know the deadline is tight, but if we cut corners on automated security checks just to hit Friday, we'll only create a bigger bottleneck for support next week.",
    prompt: "Listen carefully. Why does the speaker warn against cutting corners?",
    options: [
      "Automated checks are too expensive to run.",
      "Rushing security checks will overload support later.",
      "The deadline has already been pushed to next month.",
      "Support engineers should write the security checks.",
    ],
    correctIndex: 1,
    topicLabel: "Spoken nuance & cause-effect",
    explanationAr: "cut corners يعني يكروت على حساب الجودة، وده هيعمل bottleneck للدعم.",
  },
  {
    id: "pl-9",
    skill: "reading",
    weight: 1.5,
    cefrBand: "C1",
    passageOrAudio:
      "High-performing remote teams rarely rely on constant synchronous meetings; instead, they cultivate explicit written context so colleagues across time zones can move forward autonomously.",
    prompt: "What does the author imply about synchronous meetings?",
    options: [
      "They should be completely banned in every company.",
      "They are less central when teams write clear async context.",
      "Time zone differences make written context ineffective.",
      "Remote teams prefer more daily calls over documentation.",
    ],
    correctIndex: 1,
    topicLabel: "Academic & professional inference",
    explanationAr: "rarely rely on معناها إن الاعتماد عليها قليل لما التوثيق المكتوب يكون واضح.",
  },
  {
    id: "pl-10",
    skill: "grammar",
    weight: 1.5,
    cefrBand: "C2",
    prompt: "Select the sentence with C2-level inversion and precision:",
    options: [
      "Not only did the caching tier cut latency in half, it also stabilized peak traffic.",
      "Not only the caching tier did cut latency in half, also it stabilized traffic.",
      "Not only did the caching tier cutted latency, but also stabilized peak traffic.",
      "Only not did the caching tier cut latency in half, it stabilized peak traffic.",
    ],
    correctIndex: 0,
    topicLabel: "Negative inversion (Not only did...)",
    explanationAr: "بعد Not only في أول الجملة بنعكس الفعل المساعد قبل الفاعل: Not only did + subject + base verb.",
  },
];

export const EFSET_QUICK_QUESTIONS: BenchmarkQuestionItem[] = [
  PLACEMENT_QUESTIONS[0], // A2 grammar
  PLACEMENT_QUESTIONS[1], // B1 vocab
  {
    id: "efq-b1-listening",
    skill: "listening",
    weight: 1.1,
    cefrBand: "B1",
    passageOrAudio:
      "Hi everyone, our weekly sprint sync was originally set for room 302 at ten o'clock, but since maintenance started painting that floor, please meet on the second-floor terrace at ten fifteen instead.",
    prompt: "Listen to the announcement. Where and when is the meeting now?",
    options: [
      "Room 302 at 10:00 AM",
      "The second-floor terrace at 10:15 AM",
      "The third-floor terrace at 10:15 AM",
      "Room 302 at 10:15 AM",
    ],
    correctIndex: 1,
    topicLabel: "B1 listening self-correction & schedule change",
    explanationAr:
      "أوضة 302 والساعة 10:00 كانت في الخطة القديمة (originally)، لكن الإجابة الجديدة هي الدور التاني الساعة 10:15.",
  },
  PLACEMENT_QUESTIONS[3], // B2 listening
  PLACEMENT_QUESTIONS[4], // B2 reading
  PLACEMENT_QUESTIONS[5], // C1 grammar
  PLACEMENT_QUESTIONS[7], // C1 listening
  PLACEMENT_QUESTIONS[9], // C2 grammar
];

const EFSET_FULL_QUESTIONS: BenchmarkQuestionItem[] = [
  ...PLACEMENT_QUESTIONS,
  {
    id: "ef-11",
    skill: "reading",
    weight: 1.4,
    cefrBand: "B2",
    passageOrAudio:
      "Public bike-sharing networks succeed only when docking stations match commuter flows rather than tourist landmarks; otherwise, morning shortages discourage regular riders within weeks.",
    prompt: "What causes commuters to abandon bike-sharing programs?",
    options: [
      "Too many tourist landmarks in the city center.",
      "Unavailability of bikes at commuter hotspots during rush hours.",
      "High subscription fees compared to private cars.",
      "Lack of mobile payment support at stations.",
    ],
    correctIndex: 1,
    topicLabel: "IELTS/EF SET Reading cause & effect",
    explanationAr: "morning shortages discourage regular riders بتوضح إن نقص العجل الصبح بيطفش الركاب.",
  },
  {
    id: "ef-12",
    skill: "listening",
    weight: 1.4,
    cefrBand: "B2",
    passageOrAudio:
      "Welcome to the city transit briefing. While the northern tram extension won't open until November, express bus lane signals are already live starting Monday morning.",
    prompt: "Listen to the briefing. Which improvement begins on Monday?",
    options: [
      "The northern tram extension.",
      "Express bus lane traffic signals.",
      "New underground ticket machines.",
      "Weekend free rail passes.",
    ],
    correctIndex: 1,
    topicLabel: "Listening distractors (dates & exceptions)",
    explanationAr: "في امتحانات EF SET و IELTS دايماً بيحط تاريخ مستقبلي (November) كمشتت قبل الإجابة الصح (Monday).",
  },
  {
    id: "ef-13",
    skill: "vocab",
    weight: 1.4,
    cefrBand: "C1",
    prompt: "Which collocation fits best? 'Adding connection pooling helped _____ the cold-start bottleneck.'",
    options: [
      "alleviate",
      "exaggerate",
      "improvise",
      "hesitate",
    ],
    correctIndex: 0,
    topicLabel: "C1 Academic & Tech Collocations",
    explanationAr: "alleviate a bottleneck / problem معناها يخفف حدة المشكلة — collocation ممتاز.",
  },
  {
    id: "ef-14",
    skill: "grammar",
    weight: 1.4,
    cefrBand: "C1",
    prompt: "Pick the grammatically natural sentence:",
    options: [
      "Despite of the heavy rain, the outdoor workshop went ahead.",
      "Although the heavy rain, the outdoor workshop went ahead.",
      "Despite the heavy rain, the outdoor workshop went ahead.",
      "In spite the heavy rain, the outdoor workshop went ahead.",
    ],
    correctIndex: 2,
    topicLabel: "Concession prepositions (Despite vs Although)",
    explanationAr: "Despite بيجي بعدها اسم مباشرة من غير of، أما Although بيجي بعدها جملة كاملة.",
  },
  {
    id: "ef-15",
    skill: "reading",
    weight: 1.5,
    cefrBand: "C2",
    passageOrAudio:
      "Linguists note that fluency relies less on memorizing isolated rare words than on mastering multi-word chunks that native speakers retrieve effortlessly under time pressure.",
    prompt: "What is the writer's central claim about fluency?",
    options: [
      "Memorizing rare dictionary words is the fastest path to C2.",
      "Automatic recall of natural multi-word chunks matters more than rare single words.",
      "Time pressure prevents anyone from speaking fluently.",
      "Linguists discourage learning vocabulary chunks.",
    ],
    correctIndex: 1,
    topicLabel: "C2 Main idea synthesis",
    explanationAr: "الكاتب بيأكد إن إتقان العبارات الجاهزة (chunks) أهم في الطلاقة من حفظ كلمات نادرة لوحدها.",
  },
  {
    id: "ef-16",
    skill: "listening",
    weight: 1.5,
    cefrBand: "C2",
    passageOrAudio:
      "To cut to the chase, our user retention held steady at eighty-four percent, barring a brief dip in April when onboarding emails stalled for forty-eight hours.",
    prompt: "Listen to the executive summary. What happened in April?",
    options: [
      "Retention dropped permanently below fifty percent.",
      "Retention dipped briefly due to delayed onboarding emails.",
      "The company discontinued onboarding emails altogether.",
      "Retention doubled during the forty-eight-hour window.",
    ],
    correctIndex: 1,
    topicLabel: "Executive listening comprehension",
    explanationAr: "barring a brief dip in April بتحدد الاستثناء القصير وسببه تأخر إيميلات التسجيل.",
  },
];

export const BENCHMARK_QUESTION_SETS: BenchmarkQuestionSetDto[] = [
  {
    mode: "placement",
    title: "Adaptive Placement Test",
    durationMinutes: 12,
    subtitleAr: "اختبار تحديد مستوى سريع بيقيس القواعد والمفردات والقراءة والاستماع والكتابة.",
    includesWritingSample: true,
    writingPrompt:
      "In 2–4 sentences, explain a challenging problem you solved recently at work or in daily life and what you learned from it.",
    questions: PLACEMENT_QUESTIONS,
  },
  {
    mode: "built_in_efset_quick",
    title: "EF SET Quick Check (15 min)",
    durationMinutes: 15,
    subtitleAr: "تقييم سريع بنظام EF SET (0–100) مع معادل CEFR و IELTS عشان تتابع تقدمك.",
    includesWritingSample: false,
    questions: EFSET_QUICK_QUESTIONS,
  },
  {
    mode: "built_in_efset_full",
    title: "EF SET Full Standardized Mock (50 min)",
    durationMinutes: 50,
    subtitleAr: "محاكاة كاملة شهرية شاملة القراءة والاستماع والقواعد والكتابة بتطلعلك سكور 0–100.",
    includesWritingSample: true,
    writingPrompt:
      "Write 3–5 sentences on how remote collaboration tools have changed productivity for modern teams (weighing one benefit and one drawback).",
    questions: EFSET_FULL_QUESTIONS,
  },
];

export const IELTS_WRITING_PROMPTS: IeltsWritingPromptDto[] = [
  {
    id: "gt-t1-formal",
    track: "general",
    section: "writing_t1",
    letterTone: "formal",
    title: "Formal Letter — Training Course Reimbursement",
    minWords: 150,
    recommendedMinutes: 20,
    prompt:
      "You recently completed an external technical certification that directly supports your team's current project. Write a formal letter to your HR Director requesting partial reimbursement. In your letter:\n- explain what the course covered and why you took it\n- describe how it benefits your current role and team\n- state the exact reimbursement amount and attach the receipt details.",
    guidanceAr:
      "خطاب Formal لـ HR Director: ابدأ بـ Dear Sir or Madam أو Dear [Name], استخدم صيغ رسمية زي I am writing to formally request... واختم بـ Yours faithfully / Yours sincerely.",
    sampleDraft:
      "Dear Ms. Hassan,\n\nI am writing to formally request partial reimbursement for the Cloud Architecture certification I completed last week. Because our engineering team is migrating core services this quarter, the course focused heavily on distributed caching and database reliability.\n\nApplying these practices has already helped us eliminate a major checkout bottleneck and reduce latency by nearly thirty percent. Moreover, I plan to share a concise summary with junior engineers during Friday's knowledge session.\n\nThe total tuition fee was 600 USD, and I am requesting the standard fifty percent professional development allowance. Please find the official invoice and completion certificate attached for your review.\n\nYours sincerely,\nAhmed",
  },
  {
    id: "gt-t1-semi-formal",
    track: "general",
    section: "writing_t1",
    letterTone: "semi_formal",
    title: "Semi-Formal Letter — Neighbor Noise During Remote Calls",
    minWords: 150,
    recommendedMinutes: 20,
    prompt:
      "You work remotely from your apartment, and your neighbor has recently started evening renovations that overlap with your international meetings. Write a letter to your neighbor. In your letter:\n- explain your remote work schedule politely\n- describe how the noise affects your meetings\n- suggest a practical compromise that works for both of you.",
    guidanceAr:
      "خطاب Semi-formal لجار: النبرة لازم تبقى محترمة وودودة في نفس الوقت (Dear [Name], ... Best regards) — ابعد عن اللهجة الهجومية.",
    sampleDraft:
      "Dear Karim,\n\nI hope your week is going well. I am writing to touch base regarding the apartment renovations taking place in the afternoons.\n\nBecause I work remotely with an international team, I usually have client video calls between 4:00 PM and 6:30 PM on weekdays. Although I completely understand that renovation work takes time, the drilling makes it quite difficult to hear colleagues clearly during those hours.\n\nWould it be possible to schedule the noisier work earlier in the day, or perhaps pause heavy drilling after 4:00 PM on Tuesdays and Thursdays? I would really appreciate your help, and please let me know if there is anything I can do on my end.\n\nBest regards,\nAhmed",
  },
  {
    id: "gt-t1-informal",
    track: "general",
    section: "writing_t1",
    letterTone: "informal",
    title: "Informal Letter — Hosting a Friend Visiting Cairo",
    minWords: 150,
    recommendedMinutes: 20,
    prompt:
      "An English-speaking friend from London is visiting Cairo for the first time next month and asked for local tips. Write a letter to your friend. In your letter:\n- express how excited you are about their visit\n- recommend two places or experiences they should not miss\n- explain what your schedule looks like so you can meet up.",
    guidanceAr:
      "خطاب Informal لصاحبك: استخدم لغة طبيعية دافية و contractions (I'm, can't wait, you'll love) واختم بـ Catch you soon / Take care!",
    sampleDraft:
      "Hey Sam,\n\nI was thrilled to hear you're finally flying into Cairo next month! Honestly, it feels like we've been talking about this trip for ages, and you couldn't have picked a better season for the weather.\n\nWhile you're here, we definitely have to catch sunset at the Citadel and grab late-night koshary downtown before wandering around Zamalek. If you're up for it, I can also show you my favorite quiet coffee spot overlooking the Nile.\n\nI'm a bit swamped with a product launch until Tuesday, so let's play Wednesday by ear and plan a full day out on Friday when I'm completely free. Text me your flight details whenever you land!\n\nCheers,\nAhmed",
  },
  {
    id: "ac-t1-remote-work",
    track: "academic",
    section: "writing_t1",
    title: "Academic Task 1 — Engineering Work Modes (2020–2025)",
    minWords: 150,
    recommendedMinutes: 20,
    prompt:
      "The bar chart below compares the percentage of software engineers working Fully Remote, Hybrid, and On-Site across three surveyed years (2020, 2023, and 2025).\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.",
    guidanceAr:
      "في Academic Task 1 ممنوع تدي رأيك الشخصي! اكتب Introduction تعيد صياغة السؤال + فقرة Overview واضحة لأهم الاتجاهات + فقرتين مقارنة بالأرقام الدقيقة.",
    chartTitle: "Software Engineer Work Arrangements (%)",
    chartUnit: "%",
    chartData: [
      {
        label: "2020",
        values: [
          { series: "Remote", value: 62 },
          { series: "Hybrid", value: 24 },
          { series: "On-Site", value: 14 },
        ],
      },
      {
        label: "2023",
        values: [
          { series: "Remote", value: 38 },
          { series: "Hybrid", value: 46 },
          { series: "On-Site", value: 16 },
        ],
      },
      {
        label: "2025",
        values: [
          { series: "Remote", value: 34 },
          { series: "Hybrid", value: 52 },
          { series: "On-Site", value: 14 },
        ],
      },
    ],
    sampleDraft:
      "The grouped bar chart compares the proportions of software engineers working in fully remote, hybrid, and on-site arrangements in 2020, 2023, and 2025.\n\nOverall, hybrid work surged to become the dominant model by the end of the period, overtaking fully remote work, whereas on-site attendance remained consistently low throughout.\n\nIn 2020, fully remote roles accounted for the clear majority at 62%, more than double the share of hybrid arrangements (24%). However, by 2023 this pattern reversed noticeably: remote work fell to 38%, while hybrid schedules climbed to 46%.\n\nBy 2025, hybrid work continued its upward trajectory to reach just over half of all engineers at 52%, compared with 34% working exclusively remotely. In contrast, on-site employment stayed virtually flat across all three years, edging slightly from 14% in 2020 to 16% in 2023 before returning to 14% in 2025.",
  },
  {
    id: "ac-t1-urban-transit",
    track: "academic",
    section: "writing_t1",
    title: "Academic Task 1 — Urban Transit Ridership (Millions / Year)",
    minWords: 150,
    recommendedMinutes: 20,
    prompt:
      "The chart illustrates annual passenger journeys (in millions) across Metro Rail, Electric Buses, and Private Ride-Share in a metropolitan area between 2021 and 2025.\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.",
    guidanceAr:
      "قارن بين القمم والقيعان، واستخدم أفعال وصف الاتجاهات (rose steadily, overtook, plateaued, dipped) عشان ترفع Lexical Resource لباند 8+.",
    chartTitle: "Annual Passenger Journeys (Millions)",
    chartUnit: "M",
    chartData: [
      {
        label: "2021",
        values: [
          { series: "Metro", value: 42 },
          { series: "E-Bus", value: 18 },
          { series: "Ride-Share", value: 29 },
        ],
      },
      {
        label: "2023",
        values: [
          { series: "Metro", value: 58 },
          { series: "E-Bus", value: 31 },
          { series: "Ride-Share", value: 26 },
        ],
      },
      {
        label: "2025",
        values: [
          { series: "Metro", value: 74 },
          { series: "E-Bus", value: 45 },
          { series: "Ride-Share", value: 22 },
        ],
      },
    ],
    sampleDraft:
      "The bar chart tracks annual passenger journeys in millions across metro rail, electric buses, and private ride-share services in 2021, 2023, and 2025.\n\nOverall, public transit modes experienced substantial growth over the five-year span, while ride-share ridership declined steadily.\n\nMetro rail remained the busiest transport option in every surveyed year, climbing from 42 million journeys in 2021 to 58 million in 2023 and reaching 74 million by 2025. Electric buses showed an even steeper percentage increase, more than doubling from 18 million to 45 million over the period.\n\nConversely, private ride-share trips fell from second place in 2021 (29 million) to 26 million in 2023, before dipping further to 22 million in 2025.",
  },
  {
    id: "t2-remote-productivity",
    track: "general",
    section: "writing_t2",
    title: "Task 2 Essay — Remote Work & Urban Balance",
    minWords: 250,
    recommendedMinutes: 40,
    prompt:
      "Many companies now allow employees to work remotely for most of the week. Do the advantages of this trend outweigh the disadvantages?\n\nGive reasons for your answer and include any relevant examples from your own knowledge or experience.",
    guidanceAr:
      "سؤال Advantages vs Disadvantages: حدد موقفك بوضوح من المقدمة (e.g. 'I believe the benefits far outweigh the drawbacks'), وبعدين فقرة للمميزات + فقرة للعيوب مع تفنيدها + خاتمة مختصرة.",
    sampleDraft:
      "Over the past few years, flexible remote work has shifted from a rare perk to a standard expectation in many industries. While working away from a physical office can occasionally blur personal boundaries, I strongly believe that its advantages for productivity and urban sustainability far outweigh the drawbacks.\n\nThe primary benefit of remote work is the elimination of exhausting daily commutes. Professionals who previously spent two hours a day stuck in traffic bottlenecks can redirect that time toward deep focus, continuous learning, or family life. For instance, in software engineering teams I have worked with, quiet uninterrupted mornings at home consistently produce cleaner code and fewer rushed mistakes than noisy open-plan offices.\n\nAdmittedly, critics argue that remote setups weaken spontaneous mentorship and make junior colleagues feel isolated. However, this challenge stems from outdated management habits rather than distance itself. Organizations that invest in clear written documentation, structured onboarding, and thoughtful video check-ins mitigate isolation effectively without forcing everyone back onto crowded highways.\n\nIn conclusion, barring roles that physically require on-site presence, remote work fosters healthier routines, higher output, and less congested cities—benefits that clearly outweigh manageable communication hurdles.",
  },
  {
    id: "t2-ai-learning",
    track: "academic",
    section: "writing_t2",
    title: "Task 2 Essay — AI Tutors vs. Human Teachers",
    minWords: 250,
    recommendedMinutes: 40,
    prompt:
      "Some people believe artificial intelligence tools will eventually replace human teachers in language education, while others argue human guidance remains irreplaceable. Discuss both views and give your own opinion.",
    guidanceAr:
      "سؤال Discuss both views + opinion: ادي كل رأي حقه في فقرة مستقلة بأمثلة واقعية، وخلي رأيك واضح في المقدمة والخاتمة.",
    sampleDraft:
      "Rapid advances in artificial intelligence have sparked debate over whether automated tutors could replace classroom teachers in language learning. While AI systems deliver unprecedented personalization and immediate feedback, I am convinced that human educators remain indispensable for emotional nuance and authentic communication.\n\nSupporters of AI-led instruction highlight its unmatched availability and adaptability. Unlike a traditional class of thirty students, an intelligent tutor can pinpoint an individual learner's recurring grammar bottlenecks, adjust review intervals dynamically, and explain subtle phrasing at any hour. For busy professionals preparing for exams such as IELTS, instant essay scoring and pronunciation drills accelerate progress significantly.\n\nNevertheless, human teachers contribute social and motivational dimensions that software cannot replicate. Experienced instructors read subtle hesitation, foster peer accountability, and model genuine cultural empathy during live conversations. When learners feel discouraged after making repeated mistakes, encouragement from a mentor often sustains long-term commitment far better than automated metrics.\n\nIn my view, the most effective future model combines both strengths: AI tools can handle daily repetition and diagnostic feedback, freeing human teachers to focus on high-value conversation, mentorship, and critical thinking.",
  },
];

export const IELTS_SPEAKING_PROMPTS: IeltsSpeakingPromptDto[] = [
  {
    id: "sp-part1-work",
    part: "part1",
    title: "Part 1 — Work, Tech & Daily Routine",
    prompt:
      "Let's talk about your daily routine and work. What kind of work do you do, and what part of your workday do you enjoy most?",
    prepSeconds: 0,
    speechSeconds: 60,
    guidanceAr:
      "في Part 1 جاوب في 3–4 جمل بس (حوالي 35–45 ثانية): اذكر شغلك + الجزء المفضل ليك + سبب أو مثال صغير.",
    sampleResponse:
      "I work as a software engineer focusing on web applications. Honestly, the part I enjoy most is debugging a tricky performance bottleneck in the morning when my head is fresh and I can solve it calmly with my team.",
  },
  {
    id: "sp-part2-skill",
    part: "part2",
    title: "Part 2 Cue Card — A Useful Skill You Learned",
    prompt: "Describe a practical skill you learned that helped you in your career or daily life.",
    cueBullets: [
      "What the skill was and when you learned it",
      "How you practiced or improved it",
      "Why it was challenging at first",
      "And explain how it benefits you today",
    ],
    prepSeconds: 60,
    speechSeconds: 120,
    guidanceAr:
      "معاك دقيقة تحضير ودقيقتين كلام متواصل! مش لازم تتكلم بالترتيب الحرفي للنقط، المهم تحكي قصة متصلة فيها تفاصيل ومشاعر واستنتاج في الآخر.",
    sampleResponse:
      "One practical skill that transformed my work was learning how to explain complex technical tradeoffs simply to non-technical teammates. I picked it up a couple of years ago after a project stall caused by mismatched expectations. At first, I used to overload meetings with jargon, so I started practicing concise one-minute summaries before standups. It was tough initially because simplifying without losing accuracy takes real clarity, but today it saves our team hours every week.",
  },
  {
    id: "sp-part3-communication",
    part: "part3",
    title: "Part 3 — Discussion on Workplace Communication",
    prompt:
      "How has remote work changed the way professionals communicate across different cultures, and do you think written clarity matters more today than speaking charisma?",
    prepSeconds: 0,
    speechSeconds: 90,
    guidanceAr:
      "في Part 3 الأسئلة تحليلية ومجردة شوية — جاوب برأي متوازن (On the one hand... / That said...) واربط كلامك بمثال عام مش شخصي أوي.",
    sampleResponse:
      "Remote collaboration has definitely raised the bar for clear written communication across time zones. Because teams can no longer rely on tapping someone on the shoulder, concise async updates prevent endless misunderstandings. That said, spoken warmth and active listening still build trust during tricky negotiations, so the strongest communicators combine both skills.",
  },
];

export const IELTS_READING_DRILLS: IeltsReadingDrillDto[] = [
  {
    id: "read-async-engineering",
    title: "The Rise of Asynchronous Engineering Culture",
    cefrLevel: "C1",
    recommendedMinutes: 12,
    passage: `For decades, software organizations equated visible presence with productivity. Teams gathered around physical whiteboards, resolved urgent questions in hallway chats, and scheduled recurring status meetings simply to stay aligned. However, as distributed engineering teams expanded across continents, synchronous interruptions began creating severe cognitive bottlenecks for developers trying to ship complex architecture.\n\nIn response, several high-performing companies pioneered an "async-first" operating model. Instead of calling a thirty-minute meeting whenever a design question surfaced, engineers drafted short written proposals outlining the problem, considered tradeoffs, and a recommended path forward. Colleagues across time zones could then review the document calmly during their peak focus hours without fragmenting their mornings.\n\nCritics initially warned that heavy reliance on written memos might slow down urgent incident response or weaken team camaraderie. Yet longitudinal internal studies at two European fintech firms found the opposite: incident resolution times actually fell by 18% because root-cause logs were documented systematically, while weekly optional social calls preserved morale without crowding the calendar.\n\nCrucially, async culture does not eliminate live conversation altogether. Complex brainstorming, sensitive performance feedback, and architectural disagreements still benefit from real-time dialogue. The real shift lies in reserving live meetings for high-ambiguity moments rather than routine status updates.`,
    questions: [
      {
        id: "r1-q1",
        type: "tfng",
        prompt: "True / False / Not Given: Synchronous hallway chats helped distributed developers maintain deep focus.",
        options: ["True", "False", "Not Given"],
        correctAnswer: "False",
        explanationAr:
          "في الفقرة الأولى مكتوب إن synchronous interruptions عملت severe cognitive bottlenecks، يعني عكس إنها تساعد على التركيز -> False.",
      },
      {
        id: "r1-q2",
        type: "tfng",
        prompt: "True / False / Not Given: All employees at the two European fintech firms worked from home five days a week.",
        options: ["True", "False", "Not Given"],
        correctAnswer: "Not Given",
        explanationAr:
          "القطعة ذكرت إن في دراسات اتعملت في شركتين fintech أوروبيتين، بس ما جابتش سيرة إن كل الموظفين اشتغلوا من البيت 5 أيام -> Not Given.",
      },
      {
        id: "r1-q3",
        type: "matching_headings",
        prompt: "Choose the best heading for Paragraph 3:",
        options: [
          "Why written documentation guarantees faster salaries",
          "Evidence contradicting fears about slower response and isolation",
          "How whiteboard brainstorming replaced written proposals",
          "Legal regulations governing European fintech calendars",
        ],
        correctAnswer: "Evidence contradicting fears about slower response and isolation",
        explanationAr:
          "الفقرة 3 بترد على مخاوف النقاد بالأدلة إن وقت حل الأعطال قل 18% والروح المعنوية فضلت قوية.",
      },
      {
        id: "r1-q4",
        type: "summary_completion",
        prompt: "Summary Completion: Under an async-first model, live conversations are reserved primarily for _____ rather than routine updates.",
        options: [
          "high-ambiguity moments",
          "daily status checklists",
          "hallway interruptions",
          "invoice approvals",
        ],
        correctAnswer: "high-ambiguity moments",
        explanationAr:
          "في آخر سطر: 'reserving live meetings for high-ambiguity moments rather than routine status updates.'",
      },
    ],
  },
  {
    id: "read-urban-heat",
    title: "Cooling Dense Cities with Micro-Forests",
    cefrLevel: "B2",
    recommendedMinutes: 10,
    passage: `As summer heatwaves intensify across major cities, asphalt roads and concrete facades trap solar radiation long after sunset—a phenomenon known as the urban heat island effect. Traditional city parks help lower daytime temperatures, yet dense business districts rarely have spare land for expansive green spaces.\n\nTo work around tight real-estate constraints, urban planners in several Mediterranean and North African cities have turned to pocket "micro-forests." Using dense native tree planting on plots no larger than a tennis court, these mini ecosystems grow rapidly and create natural shade canopies within three years.\n\nMeasurements taken during July heat spikes showed that streets bordering micro-forests were up to 3.4 degrees Celsius cooler at pavement level than adjacent concrete blocks. In addition, native drought-tolerant shrubs required sixty percent less irrigation water than manicured decorative lawns.`,
    questions: [
      {
        id: "r2-q1",
        type: "tfng",
        prompt: "True / False / Not Given: Dense business districts easily find large empty plots for traditional parks.",
        options: ["True", "False", "Not Given"],
        correctAnswer: "False",
        explanationAr:
          "النص بيقول 'dense business districts rarely have spare land for expansive green spaces' -> False.",
      },
      {
        id: "r2-q2",
        type: "summary_completion",
        prompt: "Summary Completion: Native shrubs in micro-forests consume sixty percent less _____ compared with decorative grass lawns.",
        options: [
          "irrigation water",
          "solar radiation",
          "asphalt concrete",
          "tree shade",
        ],
        correctAnswer: "irrigation water",
        explanationAr:
          "الفقرة الأخيرة بتوضح إن الشجيرات المحلية بتحتاج 60% مياه ري (irrigation water) أقل من النجيل الزينة.",
      },
      {
        id: "r2-q3",
        type: "matching_headings",
        prompt: "Choose the best summary of Paragraph 2:",
        options: [
          "Compact native planting solves urban land scarcity",
          "Tennis courts are being banned in city centers",
          "Why Mediterranean cities stopped building roads",
          "How concrete absorbs morning rain",
        ],
        correctAnswer: "Compact native planting solves urban land scarcity",
        explanationAr:
          "الفقرة 2 بتشرح إزاي الغابات المصغرة بتتحايل على قلة المساحات في وسط المدن.",
      },
    ],
  },
  {
    id: "read-coastal-beacons",
    title: "Historic Harbor Beacons & Structural Evolution",
    cefrLevel: "C1",
    recommendedMinutes: 12,
    passage: `Standing along exposed Atlantic headlands since the nineteenth century, stone coastal beacons were rarely designed for visual elegance alone; architects had to reconcile wind resistance with optical range. Opened in 1884 on a granite shoal twelve nautical miles offshore, the Greycliff Beacon was originally fitted with an oil-burning Fresnel lens rotating on a mercury bath.\n\nAlthough harbor records at 1420 Wharf Lane catalog three storm-damage repairs between 1902 and 1914, the masonry tower itself remained structurally intact until the lantern room was automated in 1968—an uninterrupted manual watch spanning eighty-four years. Curators sometimes joke that Greycliff has a quiet twin farther north: the St. Anne Point tower shares its octagonal limestone stair geometry, even though St. Anne stands forty meters inland on a cliffside terrace.\n\nWhy did coastal engineers eventually replace heavy revolving brass assemblies with compact LED arrays in the early 2000s? Far from merely trimming maintenance budgets, solid-state optics eliminated mercury contamination hazards while holding steady visibility across dense coastal fog.`,
    questions: [
      {
        id: "r3-q1",
        type: "tfng",
        prompt: "True / False / Not Given: The Greycliff Beacon operated under continuous manual staffing for 84 years before automation.",
        options: ["True", "False", "Not Given"],
        correctAnswer: "True",
        explanationAr:
          "بدأ التشغيل سنة 1884 واتحول للأتمتة سنة 1968 (1968 - 1884 = 84 سنة)، والنص صرّح بـ 'uninterrupted manual watch spanning eighty-four years' -> True.",
      },
      {
        id: "r3-q2",
        type: "matching_headings",
        prompt: "What does the phrase 'a quiet twin' refer to in Paragraph 2?",
        options: [
          "The St. Anne Point tower sharing the same interior stair geometry",
          "The architect's younger sibling who lived at 1420 Wharf Lane",
          "Two identical mercury baths inside the same lantern room",
          "A pair of automated foghorns installed in 1968",
        ],
        correctAnswer: "The St. Anne Point tower sharing the same interior stair geometry",
        explanationAr:
          "في الامتحانات المتقدمة خد بالك من الاستعارة: 'quiet twin' المقصود بيها برج St. Anne المشابه في التصميم الهندسي مش شخص حقيقي، و1420 مجرد رقم عنوان الشارع!",
      },
      {
        id: "r3-q3",
        type: "summary_completion",
        prompt: "Engineers switched to LED optics not only to cut upkeep costs, but also to remove _____ risks.",
        options: [
          "mercury contamination",
          "granite erosion",
          "cliffside flooding",
          "optical brightness",
        ],
        correctAnswer: "mercury contamination",
        explanationAr:
          "الفقرة الأخيرة بتوضح إن الهدف ماكانش تقليل التكلفة وبس، لكن كمان 'eliminated mercury contamination hazards'.",
      },
    ],
  },
  {
    id: "read-community-notices",
    title: "Workplace Wellness & Skill-Share Notices",
    cefrLevel: "B2",
    recommendedMinutes: 9,
    passage: `Notice A — Riverbank Ergonomics Clinic: Book a 25-minute workstation posture review with a licensed physical therapist. Note that dental and eye checkups are handled separately by HR benefits.\n\nNotice B — Clear Plate Dietary Counseling: Looking for practical guidance on what you should and should not eat during long sprint cycles? Certified dietitians offer personalized meal frameworks every Wednesday afternoon.\n\nNotice C — Harbour Optical Center: Annual vision screenings are open for staff dependents every October. Bring last year's prescription slip to waive the initial frame fitting fee.\n\nNotice D — North Quay Bike Workshop: Free seasonal brake tuning and tire inflation on the first Tuesday of every month—no registration required for commuters riding in before 9:00 AM.`,
    questions: [
      {
        id: "r4-q1",
        type: "matching_headings",
        prompt: "Which notice fits someone seeking professional advice on daily food choices and nutrition?",
        options: [
          "Notice A — Riverbank Ergonomics Clinic",
          "Notice B — Clear Plate Dietary Counseling",
          "Notice C — Harbour Optical Center",
          "Notice D — North Quay Bike Workshop",
        ],
        correctAnswer: "Notice B — Clear Plate Dietary Counseling",
        explanationAr:
          "العبارة 'advice on daily food choices' بتترادف مع 'guidance on what you should and should not eat' و 'dietary counseling' -> Notice B.",
      },
      {
        id: "r4-q2",
        type: "matching_headings",
        prompt: "Which notice describes an annual eyesight examination?",
        options: [
          "Notice A — Riverbank Ergonomics Clinic",
          "Notice B — Clear Plate Dietary Counseling",
          "Notice C — Harbour Optical Center",
          "Notice D — North Quay Bike Workshop",
        ],
        correctAnswer: "Notice C — Harbour Optical Center",
        explanationAr:
          "'Annual vision screenings' هي المرادف المباشر لـ 'annual eyesight examination' -> Notice C.",
      },
      {
        id: "r4-q3",
        type: "tfng",
        prompt: "True / False / Not Given: Employees must book online in advance to get brake tuning before 9:00 AM on the first Tuesday.",
        options: ["True", "False", "Not Given"],
        correctAnswer: "False",
        explanationAr:
          "في Notice D مكتوب بوضوح 'no registration required for commuters riding in before 9:00 AM' -> False.",
      },
    ],
  },
];

export const IELTS_LISTENING_DRILLS: IeltsListeningDrillDto[] = [
  {
    id: "list-library-membership",
    title: "Section 1/2 — Coworking & Study Hub Orientation",
    cefrLevel: "B2",
    accent: "UK",
    recommendedMinutes: 8,
    audioScript:
      "Good morning everyone and welcome to Nile View Study Hub. Before you grab your keycards, just a couple of quick notes on our quiet zones. The main reading terrace on Floor Two is completely silent from 8:00 AM until 6:00 PM, though you are welcome to take calls inside the glass booths near the lift. Also, we originally planned to charge fifteen pounds a month for locker access, however starting this Monday lockers are included free for anyone on a quarterly pass. Lastly, remember that the rooftop café closes promptly at 9:30 PM on weekdays, not 10:00 PM as printed on the older flyers.",
    questions: [
      {
        id: "l1-q1",
        type: "mcq",
        prompt: "Where are members allowed to take phone calls between 8:00 AM and 6:00 PM?",
        options: [
          "On the main reading terrace on Floor Two",
          "Inside the glass booths near the lift",
          "At the rooftop café after 10:00 PM",
          "Anywhere on Floor Two",
        ],
        correctAnswer: "Inside the glass booths near the lift",
        explanationAr:
          "المتحدث قال إن التراس صامت تماماً، بس مسموح بالمكالمات 'inside the glass booths near the lift'.",
      },
      {
        id: "l1-q2",
        type: "summary_completion",
        prompt: "How much do lockers currently cost for quarterly pass members?",
        options: [
          "Free (included in the quarterly pass)",
          "Fifteen pounds per month",
          "Ten pounds per week",
          "Thirty pounds per quarter",
        ],
        correctAnswer: "Free (included in the quarterly pass)",
        explanationAr:
          "خد بالك من المشتت! قال originally 15 pounds، بس كلمة however غيرت المعلومة إلى free.",
      },
      {
        id: "l1-q3",
        type: "mcq",
        prompt: "What time does the rooftop café actually close on weekdays?",
        options: ["8:00 PM", "9:00 PM", "9:30 PM", "10:00 PM"],
        correctAnswer: "9:30 PM",
        explanationAr:
          "10:00 PM كانت في المنشور القديم (older flyers)، والوقت الفعلي هو 9:30 PM.",
      },
    ],
  },
  {
    id: "list-podcast-sleep",
    title: "Section 3/4 — Research Talk on Memory & Spaced Recall",
    cefrLevel: "C1",
    accent: "US",
    recommendedMinutes: 9,
    audioScript:
      "In today's seminar, let's unpack why cramming vocabulary the night before an exam feels productive yet fades within seventy-two hours. Cognitive experiments show that memory traces strengthen most when retrieval happens right before you are about to forget—what modern schedulers call the desirable difficulty threshold. Surprisingly, learners who rated a recall session as slightly effortful scored twenty-four percent higher two weeks later than peers who passively reread highlighted notes. In short, testing yourself with realistic context beats comfortable repetition every time.",
    questions: [
      {
        id: "l2-q1",
        type: "mcq",
        prompt: "According to the speaker, when do memory traces strengthen most?",
        options: [
          "When cramming continuously for seventy-two hours",
          "When retrieval happens just before forgetting",
          "When rereading highlighted notes before sleep",
          "When avoiding difficult vocabulary completely",
        ],
        correctAnswer: "When retrieval happens just before forgetting",
        explanationAr:
          "المتحدث وضح إن الاسترجاع وقت ما تكون على وشك النسيان (desirable difficulty threshold) هو اللي بيثبت المعلومة.",
      },
      {
        id: "l2-q2",
        type: "summary_completion",
        prompt: "Learners who experienced effortful recall scored _____ higher two weeks later.",
        options: ["24%", "18%", "50%", "72%"],
        correctAnswer: "24%",
        explanationAr:
          "ركز مع النسب في IELTS Listening: 72 كانت ساعات، والنتيجة بعد أسبوعين كانت twenty-four percent.",
      },
    ],
  },
  {
    id: "list-museum-gallery-tour",
    title: "B1→B2 Bridge — City Maritime Museum Visitor Briefing",
    cefrLevel: "B1",
    accent: "UK",
    recommendedMinutes: 7,
    audioScript:
      "Hello visitors, and thank you for joining our morning briefing at the City Maritime Museum. We'd originally planned to start the guided tour in Hall C where the historic navigation maps are kept, however the restoration team is still varnishing the display tables there, so we'll gather by the main harbor model in Hall B instead. Audio headsets are normally four pounds each, though student badge holders and anyone visiting before eleven o'clock can borrow one completely free of charge. Finally, please note that photography without flash is welcome across the ground floor, whereas the rare manuscript room upstairs strictly prohibits cameras altogether.",
    questions: [
      {
        id: "l3-q1",
        type: "mcq",
        prompt: "Where will the guided tour actually begin?",
        options: [
          "Hall C near the navigation maps",
          "Hall B by the main harbor model",
          "The rare manuscript room upstairs",
          "The museum ticket desk",
        ],
        correctAnswer: "Hall B by the main harbor model",
        explanationAr:
          "Hall C كان التخطيط الأصلي (originally planned)، بس كلمة however حوّلت التجمع إلى Hall B.",
      },
      {
        id: "l3-q2",
        type: "summary_completion",
        prompt: "Audio headsets cost nothing if you hold a student badge or arrive before _____.",
        options: ["11:00 AM", "4:00 PM", "9:00 AM", "10:30 AM"],
        correctAnswer: "11:00 AM",
        explanationAr:
          "قال بوضوح: 'anyone visiting before eleven o'clock can borrow one completely free of charge'.",
      },
      {
        id: "l3-q3",
        type: "mcq",
        prompt: "What is the photography rule on the ground floor?",
        options: [
          "No cameras are allowed anywhere on the ground floor",
          "Flash photography is encouraged in every gallery",
          "Photos are allowed as long as flash is turned off",
          "Only museum staff may take photographs",
        ],
        correctAnswer: "Photos are allowed as long as flash is turned off",
        explanationAr:
          "الدور الأرضي مسموح فيه بالتصوير بدون فلاش (photography without flash)، عكس الدور العلوي.",
      },
    ],
  },
  {
    id: "list-sprint-postmortem",
    title: "B1→B2 Bridge — Fast Incident Review & Next Steps",
    cefrLevel: "B2",
    accent: "US",
    recommendedMinutes: 8,
    audioScript:
      "Thanks for hopping on early, everyone. Let's quickly align on yesterday's checkout slowdown so we don't repeat the same mistake. At first, telemetry pointed toward the payment webhook queue, yet when Priya checked the database logs, she spotted an unindexed lookup running three times per cart update. Because traffic peaked around forty-five hundred active shoppers at noon, CPU hit ninety-two percent before auto-scaling kicked in. Going forward, Marcus is gonna roll out a migration index by Wednesday morning, and we'll hold off on launching the promo banner until Thursday afternoon once load tests clear cleanly.",
    questions: [
      {
        id: "l4-q1",
        type: "mcq",
        prompt: "What turned out to be the real root cause of yesterday's slowdown?",
        options: [
          "A stalled payment webhook queue",
          "An unindexed database lookup triggered repeatedly per cart update",
          "Launching the promo banner at noon",
          "Auto-scaling failing to spin up",
        ],
        correctAnswer: "An unindexed database lookup triggered repeatedly per cart update",
        explanationAr:
          "الأول شكوا في الـ payment webhook (مشتت 'At first')، بس السبب الحقيقي كان unindexed lookup.",
      },
      {
        id: "l4-q2",
        type: "mcq",
        prompt: "When will the promo banner go live?",
        options: [
          "Wednesday morning right before the index migration",
          "Tuesday afternoon during peak traffic",
          "Thursday afternoon after load tests pass",
          "Friday evening without load testing",
        ],
        correctAnswer: "Thursday afternoon after load tests pass",
        explanationAr:
          "المتحدث قال إن الـ index هينزل الأربعاء، بس البانر هيتأجل لحد الخميس الضهر بعد نجاح اختبار الحمل.",
      },
    ],
  },
];

// ============================================================================
// Demo Store Seeding & Accessors
// ============================================================================

