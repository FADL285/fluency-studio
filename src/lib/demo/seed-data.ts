/**
 * The data Local Demo Mode starts with: a B1/B2 learner ("Ahmed") with a few weeks of study.
 * lib/demo/seed.ts writes it into the demo database.
 */
import { buildSiblingCards } from "@/lib/fsrs/siblings";
import type { BenchmarkTestDto, IeltsAttemptDto } from "@/lib/ielts/types";
import type { SpeakingCorrectionDto, SpeakingSessionDto } from "@/lib/speaking/types";
import type {
  FsrsCardDto,
  GrammarNoteDto,
  UserProfileDto,
  VocabItemDto,
} from "@/lib/types/domain";

export const DEMO_USER_ID = "demo-user";

/**
 * Curated grammar notes. Demo users start with them, and the grammar screen and capture fall
 * back to them for a learner who has no notes yet.
 */
export function createStarterGrammarNotes(): GrammarNoteDto[] {
  const now = new Date();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000).toISOString();
  const fiveDaysAgo = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000).toISOString();
  return [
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
}

export interface DemoStudyData {
  vocab: VocabItemDto[];
  grammar: GrammarNoteDto[];
  cards: FsrsCardDto[];
  profile: UserProfileDto;
  stats: {
    streakCount: number;
    weeklyMinutes: number;
    estimatedIeltsBand: number;
    weaknessFocusAr: string;
  };
}

export function createDemoStudyData(): DemoStudyData {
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

  const grammar = createStarterGrammarNotes();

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
  };
}

export function createDemoBenchmarks(): BenchmarkTestDto[] {
  const now = Date.now();
  const daysAgo = (days: number) =>
    new Date(now - days * 86_400_000).toISOString();

  return [
    {
      id: "seed-bench-placement",
      source: "placement",
      title: "Initial Adaptive Placement",
      testDate: daysAgo(92),
      overallScore100: 48,
      cefrLevel: "B1",
      ieltsEquiv: 5.0,
      skillScores: { reading: 52, listening: 50, writing: 44, speaking: 46 },
      certificateUrl: null,
      notes: "Initial diagnostic placement baseline.",
    },
    {
      id: "seed-bench-efset-quick",
      source: "built_in_efset_quick",
      title: "EF SET Quick Check (15m)",
      testDate: daysAgo(63),
      overallScore100: 55,
      cefrLevel: "B2",
      ieltsEquiv: 6.0,
      skillScores: { reading: 58, listening: 56, writing: 52, speaking: 54 },
      certificateUrl: null,
      notes: "Month 2 progress check — solid B2 jump after FSRS & Voice Lab.",
    },
    {
      id: "seed-bench-external-efset",
      source: "external_efset",
      title: "External EF SET Certificate",
      testDate: daysAgo(34),
      overallScore100: 62,
      cefrLevel: "C1",
      ieltsEquiv: 7.0,
      skillScores: { reading: 68, listening: 66, writing: 56, speaking: 58 },
      certificateUrl: "https://cert.efset.org/demo-ahmed-c1",
      notes: "Imported EF SET certificate — 34 days ago (monthly check due!).",
    },
  ];
}

export function createDemoIeltsAttempts(): IeltsAttemptDto[] {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3_600_000).toISOString();

  return [
    {
      id: "seed-ielts-reading-1",
      track: "general",
      section: "reading",
      prompt: "The Rise of Asynchronous Engineering Culture",
      userResponse: "4/4 questions answered accurately",
      bandScore: 7.5,
      criteriaScores: { accuracy: 88, tfng: 100, summary: 75 },
      feedbackAr:
        "قراءة سريعة وممتازة! استوعبت التفاصيل الدقيقة في True/False/Not Given بوضوح.",
      createdAt: hoursAgo(96),
    },
    {
      id: "seed-ielts-listening-1",
      track: "general",
      section: "listening",
      prompt: "Section 1/2 — Coworking & Study Hub Orientation",
      userResponse: "3/3 listening items",
      bandScore: 7.0,
      criteriaScores: { accuracy: 85, distractors: 80 },
      feedbackAr:
        "أداء قوي جداً! قدرت تلقط المشتتات لما المتحدث غير السعر والوقت في نفس الجملة.",
      createdAt: hoursAgo(72),
    },
    {
      id: "seed-ielts-writing-t2",
      track: "general",
      section: "writing_t2",
      prompt: "Remote Work & Urban Balance (Task 2 Essay)",
      userResponse:
        "I am agree that remote work has many benefits for workers. Yesterday we discuss about how traffic wastes time, and in my opinion I think companies should allow remote days.",
      bandScore: 6.0,
      criteriaScores: {
        taskResponse: 6.5,
        coherenceCohesion: 6.5,
        lexicalResource: 6.0,
        grammaticalRangeAccuracy: 5.5,
      },
      feedbackAr:
        "أفكارك منطقية وواضحة، بس فيه كام غلطة متكررة زي I am agree و discuss about نزلت تقييم الـ Grammar لـ 5.5. ظبط دول وهتطلع لـ 7.0+ فوراً.",
      modelAnswer:
        "While remote work introduces minor coordination challenges, I am convinced that its benefits for deep focus and urban sustainability far outweigh any drawbacks...",
      createdAt: hoursAgo(48),
    },
    {
      id: "seed-ielts-speaking-1",
      track: "general",
      section: "speaking",
      prompt: "Part 1 — Work, Tech & Daily Routine",
      userResponse:
        "I work as a software engineer and I very like solving backend issues with my team, even when deadlines are tight.",
      bandScore: 6.5,
      criteriaScores: {
        fluencyCoherence: 7.0,
        lexicalResource: 6.5,
        grammaticalRangeAccuracy: 6.0,
        pronunciation: 6.5,
      },
      feedbackAr:
        "طلاقتك حلوة جداً وواثق! خد بالك بس من I very like (الأصح I really enjoy) ووسّع إجابتك بمثال سريع.",
      modelAnswer:
        "I work as a software engineer, and what I genuinely enjoy most is diagnosing tricky performance bottlenecks with my team before shipping clean solutions.",
      createdAt: hoursAgo(24),
    },
  ];
}

export function createDemoSpeakingCorrections(): SpeakingCorrectionDto[] {
  const now = Date.now();
  return [
    {
      id: "seed-corr-1",
      sessionId: "seed-session-1",
      userSentence: "I am agree with you on moving the cache layer.",
      correctedSentence: "I completely agree with you on moving the cache layer.",
      errorType: "grammar",
      explanationAr:
        "في الإنجليزي بنقول I agree أو I completely agree على طول من غير am لأن agree فعل مش صفة.",
      severity: "medium",
      savedToFsrs: false,
      createdAt: new Date(now - 27 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: "seed-corr-2",
      sessionId: "seed-session-1",
      userSentence: "Yesterday we discuss about the database bottleneck.",
      correctedSentence: "Yesterday we discussed the database bottleneck.",
      errorType: "grammar",
      explanationAr:
        "طالما الجملة فيها yesterday يبقى نستخدم الماضي (discussed)، والفعل discuss بيجي وراه المفعول على طول من غير about.",
      severity: "high",
      savedToFsrs: false,
      createdAt: new Date(now - 27 * 60 * 60 * 1000 - 1000).toISOString(),
    },
    {
      id: "seed-corr-3",
      sessionId: "seed-session-1",
      userSentence: "I very like how fast the onboarding feels now.",
      correctedSentence: "I really like how smooth the onboarding feels now.",
      errorType: "phrasing",
      explanationAr:
        "قبل الأفعال زي like أو enjoy بنقول really مش very، وكلمة smooth بتدي وصف أشيك لتجربة المستخدم.",
      severity: "medium",
      savedToFsrs: false,
      createdAt: new Date(now - 27 * 60 * 60 * 1000 - 2000).toISOString(),
    },
    {
      id: "seed-corr-4",
      sessionId: "seed-session-1",
      userSentence: "Can you share more informations before tomorrow's standup?",
      correctedSentence: "Can you share a bit more context before tomorrow's standup?",
      errorType: "vocab",
      explanationAr:
        "كلمة information ما بتتجمعش بـ s أبداً، وفي كلام الشغل النيتيف بيحبوا يقولوا more context أو more details.",
      severity: "low",
      savedToFsrs: false,
      createdAt: new Date(now - 27 * 60 * 60 * 1000 - 3000).toISOString(),
    },
  ];
}

export function createDemoSpeakingSessions(): SpeakingSessionDto[] {
  const now = Date.now();
  return [
    {
      id: "seed-session-1",
      topic: "Senior Software Engineer Interviewer",
      mode: "push_to_talk",
      accent: "US",
      personaId: "swe_interviewer",
      transcript: [
        "Coach: Thanks for joining today! Tell me about a tricky bottleneck you navigated recently.",
        "User: Yesterday we discuss about the database bottleneck. I am agree with you on moving the cache layer because I very like how fast the onboarding feels now. Can you share more informations before tomorrow's standup?",
      ].join("\n"),
      durationSec: 185,
      estimatedBand: 6.5,
      cefrEstimate: "B2",
      feedbackAr:
        "بداية قوية وواضحة جداً! قدرت تشرح المشكلة التقنية بثقة، ومع شوية تظبيط في الأزمنة وحروف الجر (زي discussed من غير about) مستواك هينط لـ B2+/C1 بسهولة.",
      createdAt: new Date(now - 27 * 60 * 60 * 1000).toISOString(),
    },
  ];
}
