import "server-only";
import { buildSiblingCards } from "@/lib/fsrs/siblings";
import type {
  FsrsCardDto,
  GrammarNoteDto,
  UserProfileDto,
  VocabItemDto,
} from "@/lib/types/domain";

interface DemoApiKeyRecord {
  id: string;
  name: string;
  key: string;
  start: string;
  enabled: boolean;
  createdAt: string;
}

interface DemoReviewLogRecord {
  id: string;
  cardId: string;
  userId: string;
  rating: number;
  state: number;
  due: string;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  durationMs?: number;
  reviewedAt: string;
}

export interface DemoStoreState {
  vocab: VocabItemDto[];
  grammar: GrammarNoteDto[];
  cards: FsrsCardDto[];
  reviewLogs: DemoReviewLogRecord[];
  syncedReviewKeys: Set<string>;
  profile: UserProfileDto;
  stats: {
    streakCount: number;
    weeklyMinutes: number;
    estimatedIeltsBand: number;
    weaknessFocusAr: string;
  };
  apiKeys: DemoApiKeyRecord[];
}

const DEMO_USER_ID = "demo-user";

function createSeededDemoStore(): DemoStoreState {
  const now = new Date();
  const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000).toISOString();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000).toISOString();
  const fiveMinutesAgo = new Date(now.getTime() - 5 * 60 * 1000).toISOString();

  const vocab: VocabItemDto[] = [
    {
      id: "demo-vocab-figure-out",
      userId: DEMO_USER_ID,
      term: "figure out",
      normalizedLemma: "figure out",
      type: "phrasal_verb",
      register: "work_safe",
      region: "Both",
      ipa: "/ˈfɪɡjər aʊt/",
      primaryMeaningAr: "يفهم أو يلاقي حل لمشكلة",
      allMeanings: [
        {
          partOfSpeech: "phrasal verb",
          meaningAr: "يلاقي حل لمشكلة أو يفهم السبب",
          nuanceAr: "أشهر استخدام في الشغل والـ tech، طبيعي جداً وشيك.",
          exampleEn: "We need to figure out why the Neon connection drops on cold starts.",
          exampleAr: "محتاجين نعرف ليه اتصال الداتابيز بيفصل في البداية ونلاقي حل.",
        },
        {
          partOfSpeech: "phrasal verb",
          meaningAr: "يفهم شخصية حد أو نيته",
          nuanceAr: "لما حد يكون محيّرك ومش فاهم دماغه.",
          exampleEn: "I still can't figure him out — he loves the design one day and rejects it the next.",
          exampleAr: "لسه مش عارف أفهمه — يوم يعجبه التصميم ويوم يرفضه.",
        },
        {
          partOfSpeech: "phrasal verb",
          meaningAr: "يحسب رقم أو تكلفة",
          nuanceAr: "مفيدة في حسابات الميزانية والوقت.",
          exampleEn: "Let's figure out the monthly API cost before launching.",
          exampleAr: "يلا نحسب تكلفة الـ API الشهرية قبل ما نطلق.",
        },
      ],
      nuanceAr:
        "أسهل وطبيعي أكتر في الكلام من determine أو ascertain. استخدمها في الـ standups والإيميلات العادية عادي جداً.",
      mnemonicAr: "تخيل نفسك بتحسب figures (أرقام) على ورقة لحد ما يطلع (out) الحل!",
      examples: [
        {
          sentenceEn: "Give me ten minutes to figure out this TypeScript error.",
          meaningAr: "اديني عشر دقايق ألاقي حل لإيرور التايب سكريبت ده.",
          contextTag: "tech",
        },
        {
          sentenceEn: "We'll figure something out for dinner tonight.",
          meaningAr: "هنتصرف ونلاقي حل لعشا النهاردة.",
          contextTag: "everyday",
        },
        {
          sentenceEn: "Urban planners must figure out sustainable ways to reduce traffic congestion.",
          meaningAr: "مخططو المدن لازم يلاقوا حلول مستدامة لتقليل الزحمة.",
          contextTag: "ielts",
        },
      ],
      cefrLevel: "B2",
      tags: ["phrasal-verb", "tech", "everyday"],
      sourceType: "gemini_app",
      sourceUrl: null,
      sourceContexts: [
        {
          sentence: "Let's figure out why the deploy pipeline failed.",
          sourceType: "gemini_app",
          capturedAt: threeDaysAgo,
        },
      ],
      lookupStruggleCount: 2,
      createdAt: fiveDaysAgo,
      updatedAt: threeDaysAgo,
    },
    {
      id: "demo-vocab-swamped",
      userId: DEMO_USER_ID,
      term: "swamped",
      normalizedLemma: "swamped",
      type: "word",
      register: "work_safe",
      region: "Both",
      ipa: "/swɑːmpt/",
      primaryMeaningAr: "مضغوط شغل وغرقان مهام",
      allMeanings: [
        {
          partOfSpeech: "adjective",
          meaningAr: "مشغول جداً ومش ملاحق من كتر الشغل",
          nuanceAr: "بديل طبيعي جداً وذكي لجملة I am very busy.",
          exampleEn: "I'm completely swamped with code reviews this afternoon.",
          exampleAr: "أنا النهاردة بعد الضهر غرقان مراجعة كود ومش ملاحق.",
        },
        {
          partOfSpeech: "verb (passive)",
          meaningAr: "يتملى على الآخر أو يغرق طلبات",
          nuanceAr: "تتقال على الدعم الفني أو السيرفر لما يجيله ضغط كبير.",
          exampleEn: "The server got swamped after the product went viral.",
          exampleAr: "السيرفر اتغرق طلبات بعد ما المنتج انتشر جامد.",
        },
      ],
      nuanceAr:
        "مناسبة جداً في رسايل Slack مع فريقك عشان تعتذر بلطف عن التأخير: Sorry, I've been swamped all morning.",
      mnemonicAr: "جاية من swamp (مستنقع) — كأن الشغل مغرّقك في مستنقع!",
      examples: [
        {
          sentenceEn: "Sorry for the late reply — I've been swamped with client calls.",
          meaningAr: "آسف على التأخير في الرد — كنت مضغوط جداً في مكالمات العملاء.",
          contextTag: "everyday",
        },
        {
          sentenceEn: "Our QA team is swamped right before every major release.",
          meaningAr: "فريق الاختبار بيبقى غرقان شغل قبل كل إطلاق كبير.",
          contextTag: "tech",
        },
        {
          sentenceEn: "Public hospitals are often swamped during winter flu peaks.",
          meaningAr: "المستشفيات العامة غالباً بتبقى مضغوطة جداً وقت ذروة الإنفلونزا.",
          contextTag: "ielts",
        },
      ],
      cefrLevel: "B2",
      tags: ["work", "ielts", "speaking"],
      sourceType: "youtube",
      sourceUrl: "https://www.youtube.com/watch?v=VGzoIww3B5w",
      sourceContexts: [
        {
          sentence: "I'd love to grab coffee, but I'm swamped until Friday.",
          sourceType: "youtube",
          timestampSec: 142,
          capturedAt: twoDaysAgo,
        },
      ],
      lookupStruggleCount: 1,
      createdAt: fiveDaysAgo,
      updatedAt: twoDaysAgo,
    },
    {
      id: "demo-vocab-play-it-by-ear",
      userId: DEMO_USER_ID,
      term: "play it by ear",
      normalizedLemma: "play it by ear",
      type: "idiom",
      register: "work_safe",
      region: "Both",
      ipa: "/pleɪ ɪt baɪ ɪər/",
      primaryMeaningAr: "نمشيها حسب الظروف / بدون خطة جامدة",
      allMeanings: [
        {
          partOfSpeech: "idiom",
          meaningAr: "يتصرف حسب الموقف وقتها بدون تخطيط مسبق",
          nuanceAr: "تعبير إنجليزي طبيعي جداً يخليك تبان واثق ومرن في الكلام.",
          exampleEn: "We don't know if the API will be ready by noon, so let's play it by ear.",
          exampleAr: "مش عارفين الـ API هيجهز الضهر ولا لأ، فخلينا نمشيها حسب الظروف.",
        },
      ],
      nuanceAr:
        "بلاش تستخدمها لو العميل طالب خطة دقيقة بمواعيد؛ مناسبة مع صحابك أو الفريق في الحاجات المرنة.",
      mnemonicAr: "زي العازف اللي بيعزف بودنه (by ear) من غير نوتة مكتوبة قدامه!",
      examples: [
        {
          sentenceEn: "I'm not sure what time the traffic clears, let's play it by ear.",
          meaningAr: "مش متأكد الزحمة هتهدى إمتى، خلينا نشوف ساعتها.",
          contextTag: "everyday",
        },
        {
          sentenceEn: "During user interviews, we follow a loose script and play it by ear.",
          meaningAr: "في مقابلات المستخدمين بنمشي على أسئلة مرنة ونتصرف حسب الكلام.",
          contextTag: "tech",
        },
        {
          sentenceEn: "Flexible travelers often prefer to play their itinerary by ear.",
          meaningAr: "المسافرين المرنين بيفضلوا يمشوا جدول رحلتهم حسب الظروف.",
          contextTag: "ielts",
        },
      ],
      cefrLevel: "C1",
      tags: ["idiom", "speaking", "everyday"],
      sourceType: "podcast",
      sourceUrl: null,
      sourceContexts: [
        {
          sentence: "Let's see how the sprint demo goes and play it by ear.",
          sourceType: "podcast",
          capturedAt: twoDaysAgo,
        },
      ],
      lookupStruggleCount: 0,
      createdAt: threeDaysAgo,
      updatedAt: twoDaysAgo,
    },
    {
      id: "demo-vocab-bottleneck",
      userId: DEMO_USER_ID,
      term: "bottleneck",
      normalizedLemma: "bottleneck",
      type: "word",
      register: "formal",
      region: "Both",
      ipa: "/ˈbɑːtəlnek/",
      primaryMeaningAr: "عنق الزجاجة / النقطة اللي معطلة الشغل كله",
      allMeanings: [
        {
          partOfSpeech: "noun",
          meaningAr: "المرحلة البطيئة اللي بتوقف بقية الشغل أو السيستم",
          nuanceAr: "ممتازة جداً في اجتماعات الهندسة والتقارير و IELTS Task 2.",
          exampleEn: "Unindexed database joins became the biggest bottleneck at scale.",
          exampleAr: "الـ joins اللي من غير فهرس بقت أكبر عنق زجاجة لما الضغط زاد.",
        },
        {
          partOfSpeech: "verb",
          meaningAr: "يعطّل أو يبطّئ التدفق",
          nuanceAr: "أقل استخداماً من الاسم لكنها واضحة ومفهومة.",
          exampleEn: "Manual approvals bottlenecked our entire onboarding flow.",
          exampleAr: "الموافقات اليدوية عطلت عملية تسجيل العملاء كلها.",
        },
      ],
      nuanceAr: "كلمة احترافية بتوصف المشكلة بدقة من غير ما تلوم أشخاص بعينهم.",
      mnemonicAr: "رقبة الإزازة (bottle neck) ضيقة فالمية كلها بتتحشر عندها!",
      examples: [
        {
          sentenceEn: "Profiling helped us spot the CPU bottleneck in seconds.",
          meaningAr: "قياس الأداء ساعدنا نلقط حتة البطء في المعالج في ثواني.",
          contextTag: "tech",
        },
        {
          sentenceEn: "That narrow bridge creates a huge traffic bottleneck every morning.",
          meaningAr: "الكوبري الضيق ده بيعمل زحمة خانقة كل يوم الصبح.",
          contextTag: "everyday",
        },
        {
          sentenceEn: "Removing administrative bottlenecks can accelerate small-business growth.",
          meaningAr: "إزالة العقبات الإدارية ممكن يسرّع نمو المشاريع الصغيرة.",
          contextTag: "ielts",
        },
      ],
      cefrLevel: "B2",
      tags: ["tech", "ielts", "formal"],
      sourceType: "article",
      sourceUrl: "https://neon.tech/blog",
      sourceContexts: [
        {
          sentence: "Connection pooling eliminates the cold-start bottleneck.",
          sourceType: "article",
          capturedAt: oneHourAgo,
        },
      ],
      lookupStruggleCount: 1,
      createdAt: threeDaysAgo,
      updatedAt: oneHourAgo,
    },
    {
      id: "demo-vocab-cut-to-the-chase",
      userId: DEMO_USER_ID,
      term: "cut to the chase",
      normalizedLemma: "cut to the chase",
      type: "idiom",
      register: "work_safe",
      region: "Both",
      ipa: "/kʌt tə ðə tʃeɪs/",
      primaryMeaningAr: "يدخل في المفيد / يوصل للموضوع على طول",
      allMeanings: [
        {
          partOfSpeech: "idiom",
          meaningAr: "يدخل في صلب الموضوع من غير لف ودوران",
          nuanceAr: "لطيفة لو بدأت بيها كلامك أنت: 'To cut to the chase...'",
          exampleEn: "I'll cut to the chase — we need two more days to finish testing.",
          exampleAr: "هدخل في المفيد — محتاجين يومين زيادة عشان نخلص الاختبار.",
        },
      ],
      nuanceAr:
        "استخدمها لما تتكلم عن نفسك ('Let me cut to the chase') أكتر من ما تقولها لحد أعلى منك ('Cut to the chase!') عشان ما تبانش حاد.",
      mnemonicAr: "في أفلام زمان كانوا بيقصوا (cut) المشاهد المملة ويدخلوا علطول على مشهد المطاردة (the chase)!",
      examples: [
        {
          sentenceEn: "Let's cut to the chase: which endpoint is returning 500s?",
          meaningAr: "يلا ندخل في المهم: أنهي endpoint بيرجع 500؟",
          contextTag: "tech",
        },
        {
          sentenceEn: "She skipped the small talk and cut straight to the chase.",
          meaningAr: "فوّتت الكلام الجانبي ودخلت في الموضوع علطول.",
          contextTag: "everyday",
        },
        {
          sentenceEn: "To cut to the chase, investing in public transit benefits everyone.",
          meaningAr: "باختصار وفي المفيد، الاستثمار في المواصلات العامة بيفيد الكل.",
          contextTag: "ielts",
        },
      ],
      cefrLevel: "C1",
      tags: ["idiom", "speaking", "work"],
      sourceType: "manual",
      sourceUrl: null,
      sourceContexts: [
        {
          sentence: "Let's cut to the chase and review the metrics.",
          sourceType: "manual",
          capturedAt: twoDaysAgo,
        },
      ],
      lookupStruggleCount: 0,
      createdAt: fiveDaysAgo,
      updatedAt: twoDaysAgo,
    },
    {
      id: "demo-vocab-barring",
      userId: DEMO_USER_ID,
      term: "barring",
      normalizedLemma: "barring",
      type: "word",
      register: "formal",
      region: "Both",
      ipa: "/ˈbɑːrɪŋ/",
      primaryMeaningAr: "ما لم يحصل / باستثناء لو حصل مانع",
      allMeanings: [
        {
          partOfSpeech: "preposition",
          meaningAr: "ما لم يحدث كذا / إلا لو حصل...",
          nuanceAr: "كلمة C1 شيك جداً في التحديثات الرسمية و IELTS Writing.",
          exampleEn: "Barring any unexpected downtime, the migration finishes tonight.",
          exampleAr: "لو ما حصلش أي عطل مفاجئ، النقل هيخلص الليلة.",
        },
      ],
      nuanceAr: "بديل راقي ومختصر لـ 'except if there is...' أو 'unless there are...'.",
      mnemonicAr: "كلمة bar معناها حاجز — يعني 'إلا لو طلع حاجز في السكة'!",
      examples: [
        {
          sentenceEn: "Barring any regressions, we'll merge the PR before 5 PM.",
          meaningAr: "لو ما طلعش أي باج جديد، هنعمل merge للـ PR قبل 5.",
          contextTag: "tech",
        },
        {
          sentenceEn: "Barring rain, we're having a barbecue on Friday.",
          meaningAr: "لو الدنيا ما مطرتش، هنعمل شوي يوم الجمعة.",
          contextTag: "everyday",
        },
        {
          sentenceEn: "Barring unforeseen economic shocks, renewable energy adoption will double.",
          meaningAr: "ما لم تحدث صدمات اقتصادية مفاجئة، استخدام الطاقة المتجددة هيتضاعف.",
          contextTag: "ielts",
        },
      ],
      cefrLevel: "C1",
      tags: ["ielts", "formal", "work"],
      sourceType: "article",
      sourceUrl: null,
      sourceContexts: [
        {
          sentence: "Barring any last-minute blockers, the release is green.",
          sourceType: "article",
          capturedAt: oneHourAgo,
        },
      ],
      lookupStruggleCount: 0,
      createdAt: threeDaysAgo,
      updatedAt: oneHourAgo,
    },
  ];

  const grammar: GrammarNoteDto[] = [
    {
      id: "demo-grammar-present-perfect",
      userId: DEMO_USER_ID,
      title: "Present Perfect vs. Past Simple",
      cefrLevel: "B1",
      explanationAr:
        "الفرق ببساطة: الـ Past Simple (عملت وخلصت) بنستخدمه لما الحدث انتهى في وقت محدد في الماضي (yesterday, last week, in 2022). أما الـ Present Perfect (have/has + تصريف تالت) فبنستخدمه لما الحدث بدأ في الماضي ولسه شغال، أو حصل في الماضي بس أثره لسه موجود دلوقتي، أو من غير ما نحدد وقت معين.",
      commonMistakesAr:
        "أشهر غلطة للمصريين: بنترجم 'أنا شغال هنا من 3 سنين' حرفياً فنقول 'I work here since 3 years' ❌. الصح: 'I have worked here for 3 years' ✅ (خد بالك: for للمدة الكاملة زي 3 years، و since لنقطة البداية زي 2023).",
      examples: [
        {
          sentenceEn: "I've lived in Cairo for five years, and I still love the late-night energy.",
          meaningAr: "عايش في القاهرة بقالي خمس سنين (ولسه عايش فيها لحد دلوقتي).",
          contextTag: "everyday",
        },
        {
          sentenceEn: "We've just deployed the patch, so please refresh your browser.",
          meaningAr: "لسه حالا رافعين التصليح، فاعمل ريفريش للمتصفح (الحدث أثره موجود دلوقتي).",
          contextTag: "tech",
        },
        {
          sentenceEn: "Last quarter, we migrated our auth system to Neon Postgres.",
          meaningAr: "الربع اللي فات نقلنا نظام الدخول لـ Neon Postgres (وقت محدد خلص -> Past Simple).",
          contextTag: "tech",
        },
      ],
      youtubeVideoId: "GiI3wjFWSXQ",
      miniQuiz: [
        {
          id: "pp-q1",
          question: "I _____ in Alexandria _____ 2019, and I still work remotely from there.",
          options: [
            "live / since",
            "have lived / since",
            "lived / for",
            "have lived / for",
          ],
          correctIndex: 1,
          explanationAr:
            "عشان الحدث بدأ في 2019 ولسه مستمر بنستخدم Present Perfect (have lived)، وعشان 2019 نقطة بداية مش مدة بنستخدم since.",
        },
        {
          id: "pp-q2",
          question: "Which sentence is natural and grammatically accurate?",
          options: [
            "I have pushed the hotfix ten minutes ago.",
            "I pushed the hotfix ten minutes ago.",
            "I am pushing the hotfix ten minutes ago.",
            "I did pushed the hotfix ten minutes ago.",
          ],
          correctIndex: 1,
          explanationAr:
            "كلمة ago بتحدد وقت انتهى في الماضي، فلازم تستخدم Past Simple (pushed) ومينفعش Present Perfect.",
        },
      ],
      sourceType: "curated",
      createdAt: fiveDaysAgo,
    },
    {
      id: "demo-grammar-diplomatic-modals",
      userId: DEMO_USER_ID,
      title: "Diplomatic Modals for PR Reviews & Stakeholders",
      cefrLevel: "B2",
      explanationAr:
        "في الشغل والـ code reviews، الجمل المباشرة أوي زي 'Change this function' أو 'This is wrong' بتبان ناشفة أو هجومية حتى لو نيتك كويسة. أهل اللغة بيلطّفوا الطلب والاقتراح باستخدام أفعال زي could / might / would you mind + -ing / perhaps we could، وده بيرفع ذكاءك الاجتماعي في الإنجليزي جداً.",
      commonMistakesAr:
        "كتير بنقول 'You must fix this' أو 'Why didn't you add tests?' ❌ وده بيحط اللي قدامك في وضع دفاعي. البديل الطبيعي في الشغل: 'Could we add a quick unit test here?' أو 'Would it make sense to extract this helper?' ✅.",
      examples: [
        {
          sentenceEn: "Would it make sense to cache this Gemini response before hitting the API again?",
          meaningAr: "إيه رأيك لو نعمل cache لرد Gemini قبل ما نكلم الـ API تاني؟",
          contextTag: "tech",
        },
        {
          sentenceEn: "We might want to play it by ear until the client confirms the timeline.",
          meaningAr: "يمكن الأفضل نمشيها حسب الظروف لحد ما العميل يأكد الجدول.",
          contextTag: "everyday",
        },
        {
          sentenceEn: "I was wondering if you could walk us through the architecture slide once more.",
          meaningAr: "كنت بسأل لو ممكن تشرحلنا سلايد الـ architecture كمان مرة.",
          contextTag: "ielts",
        },
      ],
      youtubeVideoId: "1Zq4b2v8SZI",
      miniQuiz: [
        {
          id: "dm-q1",
          question: "Pick the most diplomatic way to request a change on a colleague's pull request:",
          options: [
            "You have to rename this variable immediately.",
            "Why did you name this variable x?",
            "Could we rename this variable to something more descriptive?",
            "Rename this variable because it is bad.",
          ],
          correctIndex: 2,
          explanationAr:
            "استخدام 'Could we...' بيحوّل التعليق من أمر شخصي لتعاون جماعي شيك جداً في مراجعة الكود.",
        },
        {
          id: "dm-q2",
          question: "Complete politely: 'Would you mind _____ the staging logs before our standup?'",
          options: ["check", "to check", "checking", "checked"],
          correctIndex: 2,
          explanationAr:
            "بعد 'Would you mind...' دايماً بيجي الفعل مضاف له -ing (gerund): checking.",
        },
      ],
      sourceType: "curated",
      createdAt: threeDaysAgo,
    },
    {
      id: "demo-grammar-mixed-conditionals",
      userId: DEMO_USER_ID,
      title: "Mixed Conditionals & Regrets",
      cefrLevel: "C1",
      explanationAr:
        "الـ Mixed Conditional بنستخدمها لما تربط بين سبب خيالي في الماضي ونتيجته في الحاضر دلوقتي! التركيبة الذهبية: If + Subject + had + تصريف تالت (السبب في الماضي)، Subject + would / wouldn't + المصدر (النتيجة دلوقتي).",
      commonMistakesAr:
        "غلطة منتشرة حتى في مستوى B2: استخدام would جوا جملة If نفسها زي 'If I would have studied...' ❌. الصح دايماً جوا جملة If نحط had + P.P: 'If I had studied harder, I would speak more fluently today' ✅.",
      examples: [
        {
          sentenceEn: "If we had added an index last month, queries wouldn't be timing out now.",
          meaningAr: "لو كنا ضفنا index الشهر اللي فات، الاستعلامات ما كانتش هتعمل timeout دلوقتي.",
          contextTag: "tech",
        },
        {
          sentenceEn: "If I had left home ten minutes earlier, I wouldn't be stuck in traffic right now.",
          meaningAr: "لو كنت نزلت بدري عشر دقايق، ما كنتش هبقى محشور في الزحمة دلوقتي.",
          contextTag: "everyday",
        },
        {
          sentenceEn: "If governments had invested earlier in rail networks, cities would face far less pollution today.",
          meaningAr: "لو الحكومات استثمرت بدري في السكك الحديد، المدن كانت هتواجه تلوث أقل بكتير النهاردة.",
          contextTag: "ielts",
        },
      ],
      youtubeVideoId: "l69yZ5xabbo",
      miniQuiz: [
        {
          id: "mc-q1",
          question: "If I _____ that offer in 2024, I _____ in London right now.",
          options: [
            "would accept / am living",
            "had accepted / would be living",
            "accepted / will live",
            "would have accepted / lived",
          ],
          correctIndex: 1,
          explanationAr:
            "قرار في الماضي (had accepted) نتيجته في الحاضر دلوقتي (would be living) — دي تركيبة الـ Mixed Conditional الصح.",
        },
        {
          id: "mc-q2",
          question: "Which rule is ALWAYS true for standard English conditionals?",
          options: [
            "Put 'would' inside the 'if' clause for regrets.",
            "Never put 'would have' inside the 'if' clause; use 'had + past participle'.",
            "Always end mixed conditionals with 'yesterday'.",
            "Use Present Simple in both clauses for past regrets.",
          ],
          correctIndex: 1,
          explanationAr:
            "في الإنجليزي القياسي والـ IELTS، بنحط had + تصريف تالت جوا جملة If مش would have.",
        },
      ],
      sourceType: "curated",
      createdAt: twoDaysAgo,
    },
  ];

  const cards: FsrsCardDto[] = [
    ...vocab.map((item, idx) => ({
      id: `demo-card-vocab-${idx + 1}`,
      userId: DEMO_USER_ID,
      itemType: "vocab" as const,
      itemId: item.id,
      state: idx % 2 === 0 ? 0 : 2,
      due: idx === 0 ? oneHourAgo : fiveMinutesAgo,
      stability: idx % 2 === 0 ? 0 : 3.2,
      difficulty: idx % 2 === 0 ? 0 : 4.5,
      elapsedDays: idx % 2 === 0 ? 0 : 1,
      scheduledDays: idx % 2 === 0 ? 0 : 2,
      reps: idx % 2 === 0 ? 0 : 2,
      lapses: 0,
      lastReview: idx % 2 === 0 ? null : twoDaysAgo,
    })),
    // Graduated words already earned their recall cards (Arabic -> English, listening).
    ...vocab
      .filter((_, idx) => idx % 2 === 1)
      .flatMap((item, idx) =>
        buildSiblingCards(
          { userId: DEMO_USER_ID, itemId: item.id },
          item.type,
          new Date(),
          (() => {
            let n = 0;
            return () => `demo-card-recall-${idx + 1}-${++n}`;
          })(),
        ).map((card) => ({ ...card, due: fiveMinutesAgo })),
      ),
    {
      id: "demo-card-grammar-1",
      userId: DEMO_USER_ID,
      itemType: "grammar",
      itemId: grammar[0].id,
      state: 0,
      due: fiveMinutesAgo,
      stability: 0,
      difficulty: 0,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      lastReview: null,
    },
  ];

  return {
    vocab,
    grammar,
    cards,
    reviewLogs: [],
    syncedReviewKeys: new Set<string>(),
    profile: {
      userId: DEMO_USER_ID,
      name: "Ahmed (Demo)",
      email: "demo@fluencystudio.app",
      cefrBySkill: {
        reading: "B2",
        listening: "B2",
        writing: "B1",
        speaking: "B1",
      },
      targetIeltsBand: 8.0,
      dailyGoalMinutes: 30,
      preferredAccent: "US",
      ieltsTrack: "general",
      isDemoMode: true,
      isOwner: false,
      inviteOnlyMode: false,
    },
    stats: {
      streakCount: 6,
      weeklyMinutes: 145,
      estimatedIeltsBand: 7.0,
      weaknessFocusAr:
        "تركيز الأسبوع: استخدام Present Perfect بدل الماضي البسيط مع المدة، ورفع نبرة الـ Diplomatic Modals في كلام الشغل.",
    },
    apiKeys: [
      {
        id: "demo-key-1",
        name: "Local Demo Key (Extension & MCP)",
        key: "fs_demo_local_key_2026",
        start: "fs_demo_",
        enabled: true,
        createdAt: fiveDaysAgo,
      },
    ],
  };
}

const globalForDemoStore = globalThis as typeof globalThis & {
  __fluencyStudioDemoStore?: DemoStoreState;
};

/**
 * Returns the persistent globalThis Demo Store so mutations across API calls stay consistent.
 */
export function getDemoStore(): DemoStoreState {
  if (!globalForDemoStore.__fluencyStudioDemoStore) {
    globalForDemoStore.__fluencyStudioDemoStore = createSeededDemoStore();
  }
  return globalForDemoStore.__fluencyStudioDemoStore;
}
