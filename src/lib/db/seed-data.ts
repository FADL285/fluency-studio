import { EXPRESSION_UNITS } from "@/lib/curriculum/expression-units";
import type {
  BusinessWritingPrompt,
  CurriculumUnitDto,
} from "@/lib/curriculum/types";

export const CURRICULUM_GENERAL_UNITS: CurriculumUnitDto[] = [
  // ==========================================================================
  // A1 (Units 1-5)
  // ==========================================================================
  {
    id: "gen-a1-1",
    slug: "a1-first-impressions-introductions",
    track: "general",
    cefrLevel: "A1",
    orderIndex: 1,
    title: "First Impressions & Introductions",
    descriptionAr:
      "هتتعلم هنا إزاي تقدم نفسك بثقة في أول مقابلة أو مكالمة شغل، وتفرق في النطق بين الصوت الطويل /iː/ والصوت القصير /ɪ/ عشان كلامك يبان طبيعي ومفهوم.",
    grammarFocus: "Verb 'to be' (am / is / are) & Subject Pronouns",
    grammarExplanationAr:
      "في الإنجليزي مفيش جملة اسمية من غير فعل زي العربي! يعني مينفعش تقول 'I engineer' أو 'He happy' — لازم تحط verb to be (am / is / are) في النص: 'I am an engineer' أو 'He is happy'. في الكلام السريع بنختصرهم دايمًا لـ I'm / He's / They're.",
    commonMistakesAr:
      "أكتر غلطة عند المصريين هي إسقاط 'am / is / are' عشان بنفكر بالعربي ('أنا مصري' -> I Egyptian ❌ الصح: I'm Egyptian ✅). كمان الخلط بين /iː/ زي 'sheep' و /ɪ/ زي 'ship' بيغيّر معنى الكلمة تمامًا.",
    ipaFocus: "/iː/ (sheep, team) vs /ɪ/ (ship, live)",
    sourceReferences: [
      {
        label: "British Council — Verb 'to be'",
        url: "https://learnenglish.britishcouncil.org/grammar/a1-a2-grammar/present-simple-verb-be",
      },
      {
        label: "Oxford Learner's Dictionaries — be",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/be_1",
      },
      {
        label: "BBC Learning English — /iː/ vs /ɪ/",
        url: "https://www.bbc.co.uk/learningenglish/english/features/pronunciation/longvowel1",
      },
    ],
    youtubeVideoId: "GiI3wjFWSXQ",
    vocab: [
      {
        term: "colleague",
        ipa: "/ˈkɒliːɡ/",
        meaningAr: "زميل شغل",
        register: "work_safe",
        region: "Both",
        exampleEn: "This is Omar; he's my colleague on the frontend team.",
        exampleAr: "ده عمر؛ زميلي في تيم الفرونت إند.",
      },
      {
        term: "based in",
        ipa: "/beɪst ɪn/",
        meaningAr: "مقيم أو شغال من (مدينة/بلد)",
        register: "work_safe",
        region: "Both",
        exampleEn: "I'm based in Cairo, but our clients are in London.",
        exampleAr: "أنا شغال من القاهرة، بس عملاءنا في لندن.",
      },
      {
        term: "pleased to meet you",
        ipa: "/pliːzd tə ˈmiːt juː/",
        meaningAr: "اتشرفت بمعرفتك",
        register: "formal",
        region: "Both",
        exampleEn: "Pleased to meet you, Sarah. I've heard great things about your work.",
        exampleAr: "اتشرفت بمعرفتك يا سارة. سمعت كلام حلو كتير عن شغلك.",
      },
      {
        term: "leave vs. live",
        ipa: "/liːv/ vs /lɪv/",
        meaningAr: "يمشي أو يسيب مقابل يعيش",
        register: "work_safe",
        region: "Both",
        exampleEn: "I live in Maadi, and I leave for work at eight.",
        exampleAr: "أنا عايش في المعادي، وبنزل للشغل الساعة تمانية.",
      },
    ],
    examples: [
      {
        sentenceEn: "Hi everyone, I'm Karim and I'm a software developer based in Cairo.",
        meaningAr: "أهلاً يا جماعة، أنا كريم ومطور برمجيات شغال من القاهرة.",
        contextTag: "everyday",
      },
      {
        sentenceEn: "Is this seat free? — Yes, please go ahead.",
        meaningAr: "الكرسي ده فاضي؟ — أيوة، اتفضل.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-a1-1-q1",
        question: "Which sentence is grammatically correct?",
        options: [
          "My brother a graphic designer in Alexandria.",
          "My brother is a graphic designer in Alexandria.",
          "My brother are a graphic designer in Alexandria.",
          "My brother be a graphic designer in Alexandria.",
        ],
        correctIndex: 1,
        explanationAr:
          "في الإنجليزي لازم نستخدم 'is' مع المفرد الغائب (my brother)، مينفعش نشيل الفعل زي الجملة الاسمية في العربي.",
      },
      {
        id: "gen-a1-1-q2",
        question: "Choose the sentence that uses the short vowel /ɪ/ in the verb:",
        options: [
          "We leave near the Nile.",
          "We live near the Nile.",
          "We feel near the Nile.",
          "We meet near the Nile.",
        ],
        correctIndex: 1,
        explanationAr:
          "الفعل 'live' (يعيش) بيتنطق بصوت قصير /lɪv/، عكس 'leave' (يغادر) اللي بيتنطق طويل /liːv/.",
      },
    ],
  },
  {
    id: "gen-a1-2",
    slug: "a1-daily-routines-habits",
    track: "general",
    cefrLevel: "A1",
    orderIndex: 2,
    title: "Daily Routines & Habits",
    descriptionAr:
      "وحدة أساسية عشان تحكي عن روتين يومك وعاداتك في الشغل والحياة، وتظبط نهاية الفعل مع he/she/it ونطق الـ -s في آخر الكلمة.",
    grammarFocus: "Present Simple & Third-Person -s Endings",
    grammarExplanationAr:
      "المضارع البسيط بنستخدمه للحقائق والعادات اليومية. مع he / she / it بنضيف -s أو -es للفعل، ولما ننفي بنستخدم doesn't ونرجّع الفعل لأصله من غير s! ونطق الـ -s بيتغير لـ /s/ زي works، أو /z/ زي goes، أو /ɪz/ زي watches.",
    commonMistakesAr:
      "أشهر غلطة إننا ننسى الـ s مع المفرد ('She work late' ❌ الصح: 'She works late' ✅) أو نسيب الـ s بعد doesn't ('He doesn't likes coffee' ❌ الصح: 'He doesn't like coffee' ✅).",
    ipaFocus: "Final -s: /s/ (works), /z/ (reads), /ɪz/ (watches)",
    sourceReferences: [
      {
        label: "Cambridge Dictionary — Present simple",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/present-simple-i-work",
      },
      {
        label: "British Council — Present simple",
        url: "https://learnenglish.britishcouncil.org/grammar/english-grammar-reference/present-simple",
      },
    ],
    youtubeVideoId: "Dccagre5hVk",
    vocab: [
      {
        term: "commute",
        ipa: "/kəˈmjuːt/",
        meaningAr: "مشوار الشغل اليومي رايح جاي",
        register: "work_safe",
        region: "Both",
        exampleEn: "She commutes by metro every morning.",
        exampleAr: "هي بتروح الشغل بالمترو كل يوم الصبح.",
      },
      {
        term: "grab coffee",
        ipa: "/ɡræb ˈkɒfi/",
        meaningAr: "يشرب أو يجيب قهوة على السريع",
        register: "work_safe",
        region: "Both",
        exampleEn: "I usually grab coffee before my 9 a.m. call.",
        exampleAr: "عادةً بجيب قهوة قبل مكالمة الساعة تسعة الصبح.",
      },
      {
        term: "wind down",
        ipa: "/waɪnd daʊn/",
        meaningAr: "يهدي أعصابه ويريّح بعد الشغل",
        register: "work_safe",
        region: "Both",
        exampleEn: "He reads a book to wind down at night.",
        exampleAr: "هو بيقرأ كتاب عشان يفصل ويريّح بالليل.",
      },
    ],
    examples: [
      {
        sentenceEn: "Our team starts with a quick check-in at ten o'clock.",
        meaningAr: "الفريق بتاعنا بيبدأ بمكالمة متابعة سريعة الساعة عشرة.",
        contextTag: "tech",
      },
      {
        sentenceEn: "Does she work from home on Thursdays?",
        meaningAr: "هل هي بتشتغل من البيت يوم الخميس؟",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-a1-2-q1",
        question: "Complete the sentence: 'Tarek ______ coffee after 4 p.m.'",
        options: [
          "don't drink",
          "doesn't drinks",
          "doesn't drink",
          "not drink",
        ],
        correctIndex: 2,
        explanationAr:
          "بعد 'doesn't' الفعل بيرجع للمصدر من غير s، فالصح 'doesn't drink'.",
      },
      {
        id: "gen-a1-2-q2",
        question: "How is the final -s pronounced in 'watches'?",
        options: ["/s/", "/z/", "/ɪz/", "Silent"],
        correctIndex: 2,
        explanationAr:
          "لما الفعل ينتهي بصوت /tʃ/ أو /ʃ/ أو /s/ أو /z/ بننطق النهاية كمقطع زيادة /ɪz/ زي watches.",
      },
    ],
  },
  {
    id: "gen-a1-3",
    slug: "a1-around-city-home",
    track: "general",
    cefrLevel: "A1",
    orderIndex: 3,
    title: "Around the City & Home",
    descriptionAr:
      "هتتعلم توصف الأماكن والبيت والشارع باستخدام there is/are وأدوات التعريف a/an/the، وهتركز على نطق الـ th الصح عشان متتقلبش s أو t.",
    grammarFocus: "There is / There are & Articles (a / an / the)",
    grammarExplanationAr:
      "لما تقول 'في كذا في المكان الفلاني' بنستخدم There is للمفرد و There are للجمع. بنستخدم a/an لما نتكلم عن حاجة لأول مرة (نكرة)، و the لما الحاجة تبقى معروفة للطرفين أو فريدة.",
    commonMistakesAr:
      "كتير بنقول 'It has a cafe in this street' ترجمةً لـ 'في كافيه' ❌ الصح: 'There's a cafe on this street' ✅. وكمان صوت /θ/ في think و /ð/ في there بيحتاج طرف اللسان يلمس الأسنان الفوقانية بخفة بدل ما تنطقها s أو z أو d.",
    ipaFocus: "/θ/ (think, three) vs /ð/ (there, the, this)",
    sourceReferences: [
      {
        label: "British Council — Articles 'a', 'an', 'the'",
        url: "https://learnenglish.britishcouncil.org/grammar/a1-a2-grammar/articles-1",
      },
      {
        label: "BBC Learning English — The /θ/ & /ð/ sounds",
        url: "https://www.bbc.co.uk/learningenglish/english/features/pronunciation/voicelessth",
      },
    ],
    youtubeVideoId: "VGzoIww3B5w",
    vocab: [
      {
        term: "neighborhood",
        ipa: "/ˈneɪbərhʊd/",
        meaningAr: "الحي أو المنطقة السكنية",
        register: "work_safe",
        region: "US",
        exampleEn: "There are two quiet parks in my neighborhood.",
        exampleAr: "في جنينتين هاديين في المنطقة بتاعتي.",
      },
      {
        term: "within walking distance",
        ipa: "/wɪˈðɪn ˈwɔːkɪŋ ˈdɪstəns/",
        meaningAr: "على بُعد مشي قريب",
        register: "work_safe",
        region: "Both",
        exampleEn: "The pharmacy is within walking distance of the apartment.",
        exampleAr: "الصيدلية قريبة مشي من الشقة.",
      },
      {
        term: "around the corner",
        ipa: "/əˈraʊnd ðə ˈkɔːrnər/",
        meaningAr: "على ناصية الشارع / قريب جداً",
        register: "work_safe",
        region: "Both",
        exampleEn: "There's a bakery just around the corner.",
        exampleAr: "في فرن على الناصية بالظبط.",
      },
    ],
    examples: [
      {
        sentenceEn: "There's a quiet coworking space near the station.",
        meaningAr: "في مساحة عمل مشتركة هادية جنب المحطة.",
        contextTag: "everyday",
      },
      {
        sentenceEn: "The kitchen is bright, and there are three big windows.",
        meaningAr: "المطبخ منوّر وفيه تلات شبابيك كبار.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-a1-3-q1",
        question: "Pick the natural English sentence:",
        options: [
          "It has many cafes in Zamalek.",
          "There is many cafes in Zamalek.",
          "There are many cafes in Zamalek.",
          "They are many cafes in Zamalek.",
        ],
        correctIndex: 2,
        explanationAr:
          "مع الجمع (many cafes) بنستخدم 'There are' مش 'It has' ولا 'There is'.",
      },
      {
        id: "gen-a1-3-q2",
        question: "Which word starts with the voiced /ð/ sound?",
        options: ["think", "three", "thank", "there"],
        correctIndex: 3,
        explanationAr:
          "كلمة 'there' بتبدأ بالصوت المجهور /ð/ (زي حرف الذال)، أما الباقي بيبدأ بالصوت المهموس /θ/ (زي الثاء).",
      },
    ],
  },
  {
    id: "gen-a1-4",
    slug: "a1-food-quantities",
    track: "general",
    cefrLevel: "A1",
    orderIndex: 4,
    title: "Food & Quantities",
    descriptionAr:
      "هنا هتفرق بين الأسماء المعدودة وغير المعدودة وتستخدم some و any صح في الطلبات، مع تدريب عملي على صوت /p/ المنفوخ عكس /b/.",
    grammarFocus: "Countable vs Uncountable Nouns, some / any, much / many",
    grammarExplanationAr:
      "الأسماء غير المعدودة زي water, rice, advice, information مبتتجمعش ومبتاخدش a/an. بنستخدم some في الجمل المثبتة والطلبات المؤدبة ('Can I have some water?'), و any في النفي والسؤال العادي ('Do we have any milk?').",
    commonMistakesAr:
      "العرب بيغلطوا في كلمات زي 'information' و 'advice' و 'bread' وبيحطولها s الجمع ❌. وكمان نطق /p/ من غير نفخة هوا بيخلي 'park' تتسمع 'bark' أو 'pepsi' تتسمع 'bebsi'!",
    ipaFocus: "Aspirated /pʰ/ (park, pasta) vs voiced /b/ (bark, bread)",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — Countable & uncountable",
        url: "https://www.oxfordlearnersdictionaries.com/grammar/practical-english-usage/countable-and-uncountable-nouns-1-basic-information",
      },
      {
        label: "Cambridge — Some and any",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/some-and-any",
      },
    ],
    youtubeVideoId: "GiI3wjFWSXQ",
    vocab: [
      {
        term: "sparkling water",
        ipa: "/ˈspɑːrklɪŋ ˈwɔːtər/",
        meaningAr: "مياه فوارة",
        register: "work_safe",
        region: "Both",
        exampleEn: "Could I get some sparkling water with lemon, please?",
        exampleAr: "ممكن مياه فوارة بالليمون لو سمحت؟",
      },
      {
        term: "ingredient",
        ipa: "/ɪnˈɡriːdiənt/",
        meaningAr: "مكوّن في الأكل",
        register: "work_safe",
        region: "Both",
        exampleEn: "We need a few fresh ingredients for the salad.",
        exampleAr: "محتاجين كام مكوّن طازة للسلطة.",
      },
      {
        term: "portion",
        ipa: "/ˈpɔːrʃn/",
        meaningAr: "حصة أو كمية وجبة",
        register: "work_safe",
        region: "Both",
        exampleEn: "The portions at this restaurant are generous.",
        exampleAr: "حجم الوجبات في المطعم ده كريم ومشبع.",
      },
    ],
    examples: [
      {
        sentenceEn: "We don't have any olive oil left, so let's buy some.",
        meaningAr: "معندناش زيت زيتون خالص باقي، فخلينا نشتري شوية.",
        contextTag: "everyday",
      },
      {
        sentenceEn: "Can you give me some advice before I order?",
        meaningAr: "ممكن تديني نصيحة قبل ما أطلب؟",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-a1-4-q1",
        question: "Choose the correct sentence:",
        options: [
          "She gave me an advice about the menu.",
          "She gave me some advices about the menu.",
          "She gave me some advice about the menu.",
          "She gave me many advice about the menu.",
        ],
        correctIndex: 2,
        explanationAr:
          "كلمة 'advice' غير معدودة في الإنجليزي، فمينفعش تاخد an ولا تتجمع بـ s — بنستخدم معها 'some advice' أو 'a piece of advice'.",
      },
      {
        id: "gen-a1-4-q2",
        question: "Which question sounds natural when politely asking for water?",
        options: [
          "Can I have any water?",
          "Can I have some water?",
          "Can I have many water?",
          "Do I have a water?",
        ],
        correctIndex: 1,
        explanationAr:
          "في العرض والطلب المؤدب بنستخدم 'some' حتى لو الجملة على شكل سؤال: 'Can I have some water?'.",
      },
    ],
  },
  {
    id: "gen-a1-5",
    slug: "a1-right-now-past-memories",
    track: "general",
    cefrLevel: "A1",
    orderIndex: 5,
    title: "Right Now & Past Memories",
    descriptionAr:
      "هتتعلم تفرق بين اللي بيحصل دلوقتي (المضارع المستمر) والروتين العام، وتبدأ تحكي عن ذكريات قريبة بالماضي البسيط المنتظم مع نطق الـ -ed المظبوط.",
    grammarFocus: "Present Continuous vs Present Simple & Regular Past -ed",
    grammarExplanationAr:
      "المضارع المستمر (am/is/are + V-ing) للي بيحصل لحظة الكلام أو الأيام دي مؤقتًا. أما الماضي البسيط المنتظم بنزود فيه -ed، وبيتنطق /t/ بعد الأصوات المهموسة (worked)، أو /d/ بعد الأصوات المجهورة (played)، أو /ɪd/ بعد t و d (started, decided).",
    commonMistakesAr:
      "كتير مننا بينطق كل أفعال الماضي بـ /ɪd/ فيقول 'work-ed' بمقطعين ❌ الصح 'worked' مقطع واحد /wɜːrkt/ ✅. وكمان أفعال الحالة زي know, want, like مبتاخدش ing.",
    ipaFocus: "Past -ed endings: /t/ (worked), /d/ (called), /ɪd/ (wanted)",
    sourceReferences: [
      {
        label: "Cambridge — Present continuous vs present simple",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/present-continuous-or-present-simple",
      },
      {
        label: "BBC Learning English — -ed endings",
        url: "https://www.bbc.co.uk/learningenglish/english/features/pronunciation/pastsimple",
      },
    ],
    youtubeVideoId: "Dccagre5hVk",
    vocab: [
      {
        term: "wrap up",
        ipa: "/ræp ʌp/",
        meaningAr: "يخلص أو يقفل شغل",
        register: "work_safe",
        region: "Both",
        exampleEn: "I'm wrapping up the report right now.",
        exampleAr: "أنا بقفل التقرير دلوقتي حالاً.",
      },
      {
        term: "memory",
        ipa: "/ˈmeməri/",
        meaningAr: "ذكرى",
        register: "work_safe",
        region: "Both",
        exampleEn: "We visited Aswan last winter and made great memories.",
        exampleAr: "زرنا أسوان الشتا اللي فات وعملنا ذكريات جميلة.",
      },
      {
        term: "check in",
        ipa: "/tʃek ɪn/",
        meaningAr: "يطمن / يسجل حضور",
        register: "work_safe",
        region: "Both",
        exampleEn: "She called yesterday just to check in on me.",
        exampleAr: "هي كلمتني إمبارح عشان تطمن عليا بس.",
      },
    ],
    examples: [
      {
        sentenceEn: "Normally I work from home, but today I'm working from a cafe.",
        meaningAr: "في العادي بشتغل من البيت، بس النهاردة شغال من كافيه.",
        contextTag: "everyday",
      },
      {
        sentenceEn: "We finished the sprint early and celebrated with dinner.",
        meaningAr: "خلصنا السبرينت بدري واحتفلنا بعشا.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-a1-5-q1",
        question: "Which sentence is correct?",
        options: [
          "I'm knowing the answer right now.",
          "I know the answer right now.",
          "I'm know the answer right now.",
          "I knowing the answer right now.",
        ],
        correctIndex: 1,
        explanationAr:
          "فعل 'know' من أفعال الحالة (stative verbs) فمبياخدش ing حتى لو بتتكلم عن دلوقتي.",
      },
      {
        id: "gen-a1-5-q2",
        question: "Which verb's -ed ending is pronounced as an extra syllable /ɪd/?",
        options: ["worked", "helped", "decided", "opened"],
        correctIndex: 2,
        explanationAr:
          "فعل 'decide' بينتهي بصوت /d/، عشان كده لما نزود -ed بيتنطق بمقطع زيادة /dɪˈsaɪdɪd/.",
      },
    ],
  },

  // ==========================================================================
  // A2 (Units 6-10)
  // ==========================================================================
  {
    id: "gen-a2-1",
    slug: "a2-stories-past-events",
    track: "general",
    cefrLevel: "A2",
    orderIndex: 6,
    title: "Stories & Past Events",
    descriptionAr:
      "هتحكي حكايات ومواقف حصلتلك في الماضي بسلاسة باستخدام الماضي البسيط مع الماضي المستمر، مع ضبط الأشكال الضعيفة لـ was و were في الكلام السريع.",
    grammarFocus: "Irregular Past Simple & Past Continuous (when / while)",
    grammarExplanationAr:
      "لما تحكي قصة، الحدث الطويل اللي كان شغال في الخلفية بيبقى Past Continuous (was/were + V-ing)، والحدث المفاجئ اللي قطعه بيبقى Past Simple: 'I was walking home when it started to rain'.",
    commonMistakesAr:
      "كتير بننطق 'was' و 'were' بتقل زيادة /wɒz/ أو /wɜːr/ في وسط الجملة؛ في الكلام الطبيعي بنضعفهم لـ /wəz/ و /wər/. وكمان نخلط بين ماضي الأفعال الشاذة زي 'catched' بدل 'caught' ❌.",
    ipaFocus: "Weak forms: was /wəz/, were /wə(r)/",
    sourceReferences: [
      {
        label: "British Council — Past continuous and past simple",
        url: "https://learnenglish.britishcouncil.org/grammar/a1-a2-grammar/past-continuous-and-past-simple",
      },
      {
        label: "Oxford Learner's Dictionaries — Irregular verbs",
        url: "https://www.oxfordlearnersdictionaries.com/grammar/practical-english-usage/irregular-verbs",
      },
    ],
    youtubeVideoId: "Dccagre5hVk",
    vocab: [
      {
        term: "power outage",
        ipa: "/ˈpaʊər ˈaʊtɪdʒ/",
        meaningAr: "قطع الكهربا",
        register: "work_safe",
        region: "Both",
        exampleEn: "I was saving the file when a sudden power outage hit.",
        exampleAr: "كنت بحفظ الملف لما النور قطع فجأة.",
      },
      {
        term: "bump into",
        ipa: "/bʌmp ˈɪntuː/",
        meaningAr: "يقابل حد بالصدفة",
        register: "work_safe",
        region: "Both",
        exampleEn: "I bumped into my old mentor while I was grabbing lunch.",
        exampleAr: "قابلت أستاذي القديم بالصدفة وأنا بجيب الغدا.",
      },
      {
        term: "meanwhile",
        ipa: "/ˈmiːnwaɪl/",
        meaningAr: "في الوقت ده / في الأثناء دي",
        register: "work_safe",
        region: "Both",
        exampleEn: "I restarted the router; meanwhile, my teammate kept the call going.",
        exampleAr: "رسترت الراوتر؛ وفي الوقت ده زميلي كمّل المكالمة.",
      },
    ],
    examples: [
      {
        sentenceEn: "We were deploying the hotfix when the staging server crashed.",
        meaningAr: "كنا بنرفع التعديل السريع لما سيرفر التجارب وقع.",
        contextTag: "tech",
      },
      {
        sentenceEn: "While she was explaining the plan, everyone took notes.",
        meaningAr: "وهي بتشرح الخطة، الكل كان بيكتب ملاحظات.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-a2-1-q1",
        question: "Complete: 'I ______ to music when my manager called.'",
        options: ["listened", "was listening", "am listening", "listen"],
        correctIndex: 1,
        explanationAr:
          "الحدث اللي كان مستمر في الخلفية قبل المكالمة ياخد Past Continuous: 'was listening'.",
      },
      {
        id: "gen-a2-1-q2",
        question: "What is the past simple of 'catch'?",
        options: ["catched", "caught", "cotched", "catching"],
        correctIndex: 1,
        explanationAr:
          "فعل 'catch' شاذ، ماضيه 'caught' /kɔːt/ مش 'catched'.",
      },
    ],
  },
  {
    id: "gen-a2-2",
    slug: "a2-plans-predictions",
    track: "general",
    cefrLevel: "A2",
    orderIndex: 7,
    title: "Plans & Predictions",
    descriptionAr:
      "هتعرف إمتى تستخدم going to وإمتى تستخدم will للخطط والقرارات اللحظية والتوقعات، وهتسمع وتنطق اختصار gonna زي النيتف.",
    grammarFocus: "'be going to' vs 'will' for Future Plans & Decisions",
    grammarExplanationAr:
      "لو مقرر الخطة من قبل كده أو شايف دليل قدامك استخدم 'be going to' ('I'm going to switch jobs next year'). لو أخدت القرار دلوقتي في لحظتها أو بتوعد حد استخدم 'will' ('I'll send you the link right now').",
    commonMistakesAr:
      "ناس كتير بتستخدم 'will' في كل حاجة حتى الخطط المتخططة من زمان ❌، وناس تانية بتنسى الـ verb to be قبل going to ('I going to travel' ❌ الصح: 'I'm going to travel' ✅).",
    ipaFocus: "Reduction: going to -> /ˈɡʌnə/ (gonna) in casual speech",
    sourceReferences: [
      {
        label: "British Council — Future forms: will, be going to",
        url: "https://learnenglish.britishcouncil.org/grammar/english-grammar-reference/talking-about-the-future",
      },
      {
        label: "Cambridge — Future: will and shall vs going to",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/future-will-and-shall",
      },
    ],
    youtubeVideoId: "VGzoIww3B5w",
    vocab: [
      {
        term: "set aside",
        ipa: "/set əˈsaɪd/",
        meaningAr: "يخصص (وقت أو فلوس)",
        register: "work_safe",
        region: "Both",
        exampleEn: "I'm going to set aside thirty minutes every morning for IELTS.",
        exampleAr: "ناوي أخصص نص ساعة كل يوم الصبح للآيلتس.",
      },
      {
        term: "forecast",
        ipa: "/ˈfɔːrkæst/",
        meaningAr: "توقع أو نشرة",
        register: "work_safe",
        region: "Both",
        exampleEn: "According to the forecast, it's going to be windy tomorrow.",
        exampleAr: "حسب النشرة، الجو هيبقى هوا بكرة.",
      },
      {
        term: "sort out",
        ipa: "/sɔːrt aʊt/",
        meaningAr: "يرتب أو يحل مشكلة",
        register: "work_safe",
        region: "Both",
        exampleEn: "Don't worry, I'll sort out the permissions for you right now.",
        exampleAr: "متقلقش، هظبطلك الصلاحيات حالاً.",
      },
    ],
    examples: [
      {
        sentenceEn: "Oh, the build failed? Give me a sec, I'll check the logs.",
        meaningAr: "إيه ده البيلد وقع؟ ثواني، هشوف اللوجز حالاً.",
        contextTag: "tech",
      },
      {
        sentenceEn: "We're going to launch the beta version next Tuesday.",
        meaningAr: "إحنا مخططين نطلق النسخة التجريبية التلات الجاي.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-a2-2-q1",
        question: "Someone drops their laptop bag. What do you say on the spot?",
        options: [
          "Wait, I'm going to pick it up!",
          "Wait, I'll pick it up!",
          "Wait, I pick it up!",
          "Wait, I picked it up!",
        ],
        correctIndex: 1,
        explanationAr:
          "قرار لحظي وقت الموقف (عرض مساعدة فوري) دايماً ياخد 'will' أو اختصارها 'I'll'.",
      },
      {
        id: "gen-a2-2-q2",
        question: "Look at those dark clouds! It ______ rain soon.",
        options: ["will be", "is going to", "going to", "shall"],
        correctIndex: 1,
        explanationAr:
          "لما يكون في دليل حالي واضح قدامك (الغيوم السودة)، بنستخدم 'is going to'.",
      },
    ],
  },
  {
    id: "gen-a2-3",
    slug: "a2-comparing-tech-places",
    track: "general",
    cefrLevel: "A2",
    orderIndex: 8,
    title: "Comparing Tech & Places",
    descriptionAr:
      "هتقارن بين الموبايلات والأدوات والمدن بسلاسة من غير غلطات الدبل مقارنة، وهتظبط نطق صوت الشوا /ə/ في المقاطع غير المشددة.",
    grammarFocus: "Comparatives, Superlatives & (not) as ... as",
    grammarExplanationAr:
      "للصفات القصيرة بنضيف -er و -est (faster, fastest). للصفات الطويلة بنستخدم more / the most (more reliable, the most reliable). وللمساواة أو عكسها بنستخدم as + صفة + as ('This laptop isn't as heavy as my old one').",
    commonMistakesAr:
      "غلطة مشهورة جداً: 'more faster' أو 'more better' ❌ مينفعش نجمع بين more والـ -er! وكمان 'than' مش 'that' في المقارنة ('faster than' ✅ مش 'faster from' أو 'faster that' ❌). وفي النطق، آخر -er و كلمة than بيتنطقوا بصوت شوا خفيف /ə/.",
    ipaFocus: "Schwa /ə/ in '-er' (/ˈfɑːstər/) and weak 'than' (/ðən/)",
    sourceReferences: [
      {
        label: "Cambridge — Comparison: adjectives",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/comparison-adjectives-bigger-biggest-more-interesting",
      },
      {
        label: "BBC Learning English — The schwa sound /ə/",
        url: "https://www.bbc.co.uk/learningenglish/english/features/pronunciation/schwa",
      },
    ],
    youtubeVideoId: "l69yZ5xabbo",
    vocab: [
      {
        term: "lightweight",
        ipa: "/ˈlaɪtweɪt/",
        meaningAr: "خفيف الوزن / خفيف على الجهاز",
        register: "work_safe",
        region: "Both",
        exampleEn: "Vite is much more lightweight than older bundlers.",
        exampleAr: "أداة Vite أخف بكتير من أدوات التجميع القديمة.",
      },
      {
        term: "reliable",
        ipa: "/rɪˈlaɪəbl/",
        meaningAr: "يُعتمد عليه / ثابت في الأداء",
        register: "work_safe",
        region: "Both",
        exampleEn: "Fiber internet is far more reliable than mobile data.",
        exampleAr: "الإنترنت الفايبر أضمن بكتير من باقة الموبايل.",
      },
      {
        term: "affordable",
        ipa: "/əˈfɔːrdəbl/",
        meaningAr: "سعره في المتناول",
        register: "work_safe",
        region: "Both",
        exampleEn: "This plan is the most affordable option for solo builders.",
        exampleAr: "الباقة دي أوفر خيار للمطورين المستقلين.",
      },
    ],
    examples: [
      {
        sentenceEn: "Alexandria is quieter in winter than it is in August.",
        meaningAr: "إسكندرية أهدى في الشتا عن شهر أغسطس.",
        contextTag: "everyday",
      },
      {
        sentenceEn: "The new API isn't as fast as we expected, but it's much cleaner.",
        meaningAr: "الـ API الجديد مش بالسرعة اللي توقعناها، بس أنضف بكتير.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-a2-3-q1",
        question: "Pick the error-free comparison:",
        options: [
          "This SSD is more faster than the old one.",
          "This SSD is faster from the old one.",
          "This SSD is much faster than the old one.",
          "This SSD is the most fast than the old one.",
        ],
        correctIndex: 2,
        explanationAr:
          "الصفة القصيرة 'fast' بتاخد -er من غير 'more'، وبنربط المقارنة بـ 'than' مش 'from'.",
      },
      {
        id: "gen-a2-3-q2",
        question: "Which unstressed vowel is most common in 'than' during natural speech?",
        options: ["/æ/", "/iː/", "/ə/ (schwa)", "/aɪ/"],
        correctIndex: 2,
        explanationAr:
          "كلمة 'than' في الكلام الطبيعي بتتخفف لشوا /ðən/ عشان الإيقاع يطلع سلس.",
      },
    ],
  },
  {
    id: "gen-a2-4",
    slug: "a2-life-experiences-so-far",
    track: "general",
    cefrLevel: "A2",
    orderIndex: 9,
    title: "Life Experiences So Far",
    descriptionAr:
      "هتفرق بدقة بين المضارع التام (Present Perfect) والماضي البسيط لما تحكي عن خبراتك وإنجازاتك من غير ما تذكر وقت محدد، مع تدريب على تجمعات السواكن.",
    grammarFocus: "Present Perfect (ever / never / already / yet) vs Past Simple",
    grammarExplanationAr:
      "المضارع التام (have/has + V3) بنستخدمه لما النتيجة أو الخبرة هي اللي تهم دلوقتي من غير ما نحدد إمتى حصلت ('I've worked with remote teams'). أول ما تذكر وقت انتهى زي last year أو yesterday لازم تقلب للماضي البسيط ('I worked there in 2023').",
    commonMistakesAr:
      "كتير بنقول 'I have visited Dubai last year' ❌ طالما ذكرت 'last year' يبقى ماضي بسيط: 'I visited Dubai last year' ✅. وكمان في النطق، متفكش تجمع السواكن بزيادة زي 'str-' أو '-sts' بإضافة همزة أو كسرة قبلها.",
    ipaFocus: "Consonant clusters: /str/ (street), /sks/ (asks), /sts/ (tests)",
    sourceReferences: [
      {
        label: "British Council — Present perfect",
        url: "https://learnenglish.britishcouncil.org/grammar/english-grammar-reference/present-perfect",
      },
      {
        label: "Oxford Learner's Dictionaries — Present perfect vs past simple",
        url: "https://www.oxfordlearnersdictionaries.com/grammar/practical-english-usage/present-perfect-and-past-simple",
      },
    ],
    youtubeVideoId: "GiI3wjFWSXQ",
    vocab: [
      {
        term: "so far",
        ipa: "/səʊ fɑːr/",
        meaningAr: "لحد دلوقتي",
        register: "work_safe",
        region: "Both",
        exampleEn: "We've fixed twelve bugs so far this week.",
        exampleAr: "صلحنا اتناشر باج لحد دلوقتي الأسبوع ده.",
      },
      {
        term: "hands-on experience",
        ipa: "/ˌhændz ˈɒn ɪkˈspɪəriəns/",
        meaningAr: "خبرة عملية فعلية",
        register: "work_safe",
        region: "Both",
        exampleEn: "Have you ever had hands-on experience with Postgres?",
        exampleAr: "هل عمرك اشتغلت عملي بـ Postgres قبل كده؟",
      },
      {
        term: "yet vs. already",
        ipa: "/jet/ vs /ɔːlˈredi/",
        meaningAr: "لسه (في النفي والسؤال) مقابل بالفعل",
        register: "work_safe",
        region: "Both",
        exampleEn: "I've already pushed the branch, but I haven't opened the PR yet.",
        exampleAr: "أنا رفعت البرانش خلاص، بس لسه مفتحتش الـ PR.",
      },
    ],
    examples: [
      {
        sentenceEn: "Have you ever spoken at a local tech meetup?",
        meaningAr: "هل عمرك طلعت تتكلم في إيفنت تيك محلي قبل كده؟",
        contextTag: "tech",
      },
      {
        sentenceEn: "Yes, I gave a lightning talk in 2024.",
        meaningAr: "أيوة، قدمت توك سريعة في 2024.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-a2-4-q1",
        question: "Which sentence uses the tense correctly?",
        options: [
          "I have graduated from university in 2021.",
          "I graduated from university in 2021.",
          "I am graduate from university in 2021.",
          "I have been graduate in 2021.",
        ],
        correctIndex: 1,
        explanationAr:
          "طالما حددت سنة انتهت في الماضي ('in 2021')، الإنجليزي بيفرض Past Simple.",
      },
      {
        id: "gen-a2-4-q2",
        question: "Complete: 'Have they reviewed the document ______?'",
        options: ["already", "since", "yet", "ever"],
        correctIndex: 2,
        explanationAr:
          "في آخر السؤال لما تسأل إذا الحاجة خلصت ولا لسه، بنستخدم 'yet'.",
      },
    ],
  },
  {
    id: "gen-a2-5",
    slug: "a2-rules-obligations",
    track: "general",
    cefrLevel: "A2",
    orderIndex: 10,
    title: "Rules & Obligations",
    descriptionAr:
      "هتعرف الفرق الحساس بين don't have to (مش لازم) و mustn't (ممنوع) والنصيحة بـ should، عشان ما تديش أمر أو منع بالغلط.",
    grammarFocus: "have to, must, mustn't, don't have to, should",
    grammarExplanationAr:
      "الفرق الدهبي: 'must' و 'have to' الاتنين معناهم لازم، لكن في النفي المعنى بيتشقلب! 'You don't have to stay' معناها براحتك لو عايز تمشي مفيش مشكلة. أما 'You mustn't share passwords' معناها ممنوع تماماً!",
    commonMistakesAr:
      "غلطة خطيرة في الشغل: إنك تقول لزميلك 'You mustn't come early' وانت قصدك 'مش مضطر تيجي بدري' ❌ هنا الصح 'You don't have to come early' ✅. كمان بعد الأفعال الناقصة دي مينفعش نحط 'to' بعد must أو should ('must to go' ❌).",
    ipaFocus: "Silent 't' in mustn't (/ˈmʌsnt/) and silent 'l' in should (/ʃʊd/)",
    sourceReferences: [
      {
        label: "British Council — Modals of obligation",
        url: "https://learnenglish.britishcouncil.org/grammar/a1-a2-grammar/modals-have-to-must-should",
      },
      {
        label: "Cambridge — Must vs have to",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/must-or-have-to",
      },
    ],
    youtubeVideoId: "dZGf8JY5_ck",
    vocab: [
      {
        term: "mandatory",
        ipa: "/ˈmændətɔːri/",
        meaningAr: "إلزامي / إجباري",
        register: "formal",
        region: "Both",
        exampleEn: "Two-factor authentication is mandatory for all accounts.",
        exampleAr: "التحقق بخطوتين إجباري لكل الحسابات.",
      },
      {
        term: "optional",
        ipa: "/ˈɒpʃənl/",
        meaningAr: "اختياري",
        register: "work_safe",
        region: "Both",
        exampleEn: "You don't have to attend the Friday sync; it's optional.",
        exampleAr: "مش لازم تحضر اجتماع الجمعة؛ ده اختياري.",
      },
      {
        term: "strictly prohibited",
        ipa: "/ˈstrɪktli prəˈhɪbɪtɪd/",
        meaningAr: "ممنوع منعاً باتاً",
        register: "formal",
        region: "Both",
        exampleEn: "Committing API keys to Git is strictly prohibited.",
        exampleAr: "ممنوع تماماً ترفع مفاتيح الـ API على Git.",
      },
    ],
    examples: [
      {
        sentenceEn: "You don't have to rewrite the whole module; a small patch is enough.",
        meaningAr: "مش مضطر تعيد كتابة الموديول كله؛ تعديل صغير كفاية.",
        contextTag: "tech",
      },
      {
        sentenceEn: "We mustn't push directly to main without at least one approval.",
        meaningAr: "ممنوع نرفع على main مباشرة من غير موافقة واحدة على الأقل.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-a2-5-q1",
        question: "The meeting is optional. How do you tell a teammate?",
        options: [
          "You mustn't join the meeting.",
          "You don't have to join the meeting.",
          "You shouldn't to join the meeting.",
          "You haven't to join the meeting.",
        ],
        correctIndex: 1,
        explanationAr:
          "'don't have to' معناها مش مضطر أو مش إجباري، إنما 'mustn't' معناها ممنوع.",
      },
      {
        id: "gen-a2-5-q2",
        question: "Which word has a silent 'l' in standard US and UK pronunciation?",
        options: ["rule", "should", "optional", "mandatory"],
        correctIndex: 1,
        explanationAr:
          "في 'should' (و could و would) حرف الـ l صامت تماماً: /ʃʊd/.",
      },
    ],
  },

  // ==========================================================================
  // B1 (Units 11-15)
  // ==========================================================================
  {
    id: "gen-b1-1",
    slug: "b1-connecting-past-present",
    track: "general",
    cefrLevel: "B1",
    orderIndex: 11,
    title: "Connecting Past to Present",
    descriptionAr:
      "هتعرف تحكي عن حاجة بدأتها ولسه مستمرة فيها لحد دلوقتي (Present Perfect Continuous) وتربط بين حدثين في الماضي واحد حصل قبل التاني (Past Perfect).",
    grammarFocus: "Present Perfect Continuous & Past Perfect",
    grammarExplanationAr:
      "لما تركز على المدة أو المجهود المستمر لحد اللحظة دي استخدم 'have/has been + V-ing' ('I've been debugging this for two hours'). ولو بتحكي عن الماضي وعايز تبين إن حدث حصل أقدم من حدث تاني استخدم Past Perfect ('had + V3'): 'By the time I arrived, the call had already started'.",
    commonMistakesAr:
      "أكبر غلطة مصرية هي ترجمة 'بقالي سنتين شغال هنا' بـ 'I am working here since two years' ❌ الصح: 'I've been working here for two years' ✅! افتكر: for + مدة (two years)، إنما since + نقطة بداية (2024).",
    ipaFocus: "Contracted 've been /v bɪn/ and weak 'had' /həd/ or /d/",
    sourceReferences: [
      {
        label: "British Council — Present perfect continuous",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/present-perfect-simple-and-continuous",
      },
      {
        label: "Cambridge — Past perfect simple",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/past-perfect-simple-i-had-worked",
      },
    ],
    youtubeVideoId: "GiI3wjFWSXQ",
    vocab: [
      {
        term: "since vs. for",
        ipa: "/sɪns/ vs /fɔːr/",
        meaningAr: "منذ (نقطة بداية) مقابل لمدة (فترة زمنية)",
        register: "work_safe",
        region: "Both",
        exampleEn: "I've been building React apps for five years, since 2021.",
        exampleAr: "بقالي خمس سنين ببني تطبيقات React، من سنة 2021.",
      },
      {
        term: "by the time",
        ipa: "/baɪ ðə taɪm/",
        meaningAr: "على ما / بحلول وقت كذا",
        register: "work_safe",
        region: "Both",
        exampleEn: "By the time QA checked the build, we had fixed the typo.",
        exampleAr: "على ما تيم الـ QA شاف البيلد، كنا صلحنا الغلطة الإملائية.",
      },
      {
        term: "catch up on",
        ipa: "/kætʃ ʌp ɒn/",
        meaningAr: "يعوّض اللي فاته",
        register: "work_safe",
        region: "Both",
        exampleEn: "I've been catching up on emails all morning.",
        exampleAr: "بقالي الصبح كله بخلص الإيميلات المتراكمة.",
      },
    ],
    examples: [
      {
        sentenceEn: "How long have you been learning TypeScript?",
        meaningAr: "بقالك قد إيه بتتعلم TypeScript؟",
        contextTag: "tech",
      },
      {
        sentenceEn: "She realized she had left her badge on her desk.",
        meaningAr: "اكتشفت إنها كانت نسيت الكارنيه على مكتبها.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-b1-1-q1",
        question: "Choose the natural sentence for an action that started in the past and is still happening:",
        options: [
          "I am living in Cairo since five years.",
          "I have been living in Cairo for five years.",
          "I live in Cairo since five years.",
          "I had lived in Cairo for five years now.",
        ],
        correctIndex: 1,
        explanationAr:
          "مع المدة المستمرة لحد دلوقتي بنستخدم Present Perfect Continuous مع 'for' مش 'since' ومع عدد السنين.",
      },
      {
        id: "gen-b1-1-q2",
        question: "Complete: 'When we opened the ticket, someone ______ it already.'",
        options: ["resolves", "has resolved", "had resolved", "was resolving"],
        correctIndex: 2,
        explanationAr:
          "فتح التيكت حصل في الماضي، والحل حصل قبله، فالأقدم بياخد Past Perfect: 'had resolved'.",
      },
    ],
  },
  {
    id: "gen-b1-2",
    slug: "b1-real-hypothetical-choices",
    track: "general",
    cefrLevel: "B1",
    orderIndex: 12,
    title: "Real & Hypothetical Choices",
    descriptionAr:
      "هتتعلم تعبر عن القواعد الثابتة (Zero)، والاحتمالات الواقعية (1st)، والمواقف التخيلية دلوقتي (2nd Conditional) من غير ما تخلط الأزمنة.",
    grammarFocus: "Zero, First & Second Conditionals (If / Unless)",
    grammarExplanationAr:
      "Zero Conditional للحقائق والمنطق البرمجي (If + Present, Present). 1st Conditional للمستقبل المحتمل (If + Present, will + V). 2nd Conditional للخيال دلوقتي (If + Past Simple, would + V): 'If we had more time, we would refactor this'. وافتكر إن unless معناها if not.",
    commonMistakesAr:
      "ممنوع تحط 'will' أو 'would' جوه جملة if مباشرة في العادي ('If I will see him' ❌ الصح: 'If I see him' ✅). وفي 2nd conditional بيفضل استخدام 'were' مع المفرد في المواقف الرسمية والتخيلية ('If I were you').",
    ipaFocus: "Contracted 'would' (/aɪd/, /wiːd/) and rhythm in if-clauses",
    sourceReferences: [
      {
        label: "British Council — Conditionals: zero, first and second",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/conditionals-zero-first-and-second",
      },
      {
        label: "Cambridge — Unless",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/unless",
      },
    ],
    youtubeVideoId: "dZGf8JY5_ck",
    vocab: [
      {
        term: "unless",
        ipa: "/ənˈles/",
        meaningAr: "إلا لو / ما لم",
        register: "work_safe",
        region: "Both",
        exampleEn: "We won't ship on Friday unless all tests pass.",
        exampleAr: "مش هنطلع لايف يوم الجمعة إلا لو كل الاختبارات عدت.",
      },
      {
        term: "scenario",
        ipa: "/səˈnɑːriəʊ/",
        meaningAr: "سيناريو أو احتمال",
        register: "work_safe",
        region: "Both",
        exampleEn: "In a worst-case scenario, we can roll back in two minutes.",
        exampleAr: "في أسوأ سيناريو، نقدر نرجع للنسخة القديمة في دقيقتين.",
      },
      {
        term: "trade-off",
        ipa: "/ˈtreɪd ɒf/",
        meaningAr: "مقايضة / ميزة قصاد عيب",
        register: "work_safe",
        region: "Both",
        exampleEn: "If we skip caching, speed drops—that's the trade-off.",
        exampleAr: "لو لغينا الكاشينج، السرعة هتقل — ودي المقايضة.",
      },
    ],
    examples: [
      {
        sentenceEn: "If the token expires, the client refreshes it automatically.",
        meaningAr: "لو التوكن انتهى، الكلاينت بيجدده أوتوماتيك.",
        contextTag: "tech",
      },
      {
        sentenceEn: "If I had an extra engineer on this squad, we'd finish by Tuesday.",
        meaningAr: "لو كان معايا مهندس زيادة في الفريق، كنا هنخلص يوم التلات.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-b1-2-q1",
        question: "Complete the 1st conditional: 'If the build ______ green, we'll deploy.'",
        options: ["will turn", "turns", "turned", "would turn"],
        correctIndex: 1,
        explanationAr:
          "في الحالة الشرطية الأولى بنحط مضارع بسيط بعد if، و will في الجزء التاني.",
      },
      {
        id: "gen-b1-2-q2",
        question: "Which sentence expresses an unreal/hypothetical situation now?",
        options: [
          "If I were the PM, I would cut two features.",
          "If I am the PM, I will cut two features.",
          "If I were the PM, I will cut two features.",
          "If I will be the PM, I cut two features.",
        ],
        correctIndex: 0,
        explanationAr:
          "الحالة الثانية للمواقف التخيلية: If + ماضي بسيط (were) مع would + المصدر.",
      },
    ],
  },
  {
    id: "gen-b1-3",
    slug: "b1-how-things-are-made",
    track: "general",
    cefrLevel: "B1",
    orderIndex: 13,
    title: "How Things Are Made & Done",
    descriptionAr:
      "هتستخدم المبني للمجهول (Passive Voice) باحترافية في وصف العمليات التقنية والتقارير، وتتعلم تحريك النبر (Stress Shift) بين الاسم والفعل.",
    grammarFocus: "Passive Voice Across Tenses (be + Past Participle)",
    grammarExplanationAr:
      "بنستخدم المبني للمجهول لما يكون الحدث نفسه أهم من مين اللي عمله، زي في الشغل والتقارير: 'The data is encrypted', 'The server was restarted', 'The feature has been deployed'. ولو هنذكر الفاعل بنحطه في الآخر بعد 'by'.",
    commonMistakesAr:
      "ناس كتير بتنسى تصريف be وتحط التصريف التالت لوحده ('The bug fixed yesterday' ❌ الصح: 'The bug was fixed yesterday' ✅). وفي النطق، نفس الكلمة بتغير نبرها: كاسم بنضغط على المقطع الأول ˈrecord / ˈupdate، وكفعل على التاني reˈcord / upˈdate!",
    ipaFocus: "Noun vs Verb stress shift: ˈre-cord vs re-ˈcord, ˈup-date vs up-ˈdate",
    sourceReferences: [
      {
        label: "British Council — Passives",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/passives",
      },
      {
        label: "Oxford Learner's Dictionaries — Word stress shifts",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/record_1",
      },
    ],
    youtubeVideoId: "l69yZ5xabbo",
    vocab: [
      {
        term: "deploy",
        ipa: "/dɪˈplɔɪ/",
        meaningAr: "ينشر الكود على السيرفر",
        register: "work_safe",
        region: "Both",
        exampleEn: "Every merge to main is automatically deployed to staging.",
        exampleAr: "أي دمج على main بيتنشر أوتوماتيك على سيرفر التجارب.",
      },
      {
        term: "process",
        ipa: "/ˈprəʊses/ (UK) · /ˈprɑːses/ (US)",
        meaningAr: "عملية (اسم) / يعالج بيانات (فعل)",
        register: "work_safe",
        region: "Both",
        exampleEn: "Payments are processed securely on the backend.",
        exampleAr: "المدفوعات بتتعالج بأمان على الباك إند.",
      },
      {
        term: "maintain",
        ipa: "/meɪnˈteɪn/",
        meaningAr: "يصون أو يحافظ على",
        register: "work_safe",
        region: "Both",
        exampleEn: "This legacy service has been maintained by two engineers.",
        exampleAr: "الخدمة القديمة دي بيصونها مهندسين اتنين.",
      },
    ],
    examples: [
      {
        sentenceEn: "All user passwords are hashed before they are stored.",
        meaningAr: "كل كلمات سر المستخدمين بتتشفر قبل ما تتخزن.",
        contextTag: "tech",
      },
      {
        sentenceEn: "The new metro line was opened to the public last month.",
        meaningAr: "خط المترو الجديد اتفتح للجمهور الشهر اللي فات.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-b1-3-q1",
        question: "Turn into passive: 'The team reviewed the pull request.'",
        options: [
          "The pull request reviewed by the team.",
          "The pull request was reviewed by the team.",
          "The pull request is review by the team.",
          "The pull request has reviewed by the team.",
        ],
        correctIndex: 1,
        explanationAr:
          "الجملة في الماضي البسيط، فالمبني للمجهول بتاعها بيكون 'was/were + V3': 'was reviewed'.",
      },
      {
        id: "gen-b1-3-q2",
        question: "Where is the primary stress in 'record' when used as a NOUN?",
        options: [
          "Second syllable: re-ˈCORD",
          "First syllable: ˈRE-cord",
          "Equal stress on both syllables",
          "No stress",
        ],
        correctIndex: 1,
        explanationAr:
          "في الكلمات اللي بتشتغل اسم وفعل زي record و project و update، الاسم بيتنطق بنبر على المقطع الأول (ˈRE-cord) والفعل على التاني (re-ˈCORD).",
      },
    ],
  },
  {
    id: "gen-b1-4",
    slug: "b1-adding-detail-reporting-speech",
    track: "general",
    cefrLevel: "B1",
    orderIndex: 14,
    title: "Adding Detail & Reporting Speech",
    descriptionAr:
      "هتربط أفكارك بجمل وصل احترافية (who, which, that, where) وتنقل كلام المدير أو العميل (Reported Speech) بدقة من غير تكرار الضماير.",
    grammarFocus: "Relative Clauses & Reported Speech (say vs tell)",
    grammarExplanationAr:
      "جمل الوصل بتحدد الاسم أو تضيف له معلومة. في جمل الوصل الإضافية (Non-defining) بنحط فواصل وممنوع نستخدم 'that' ('My manager, who lives in Berlin, agreed'). وفي نقل الكلام بنرجّع الزمن خطوة للماضي، ونفتكر إن 'tell' لازم ييجي بعدها شخص (told me) عكس 'say' (said that / said to me).",
    commonMistakesAr:
      "أكبر غلطة جاية من العربي هي الضمير العائد: 'The bug that I fixed it yesterday' ❌ الصح نشيل 'it' تماماً: 'The bug that I fixed yesterday' ✅! وكمان غلطة 'He told that...' ❌ الصح: 'He said that...' أو 'He told me that...' ✅.",
    ipaFocus: "Intonation pause around non-defining clauses & 'that' weak form /ðət/",
    sourceReferences: [
      {
        label: "Cambridge — Relative clauses",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/relative-clauses-defining-and-non-defining",
      },
      {
        label: "British Council — Reported speech",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/reported-speech-statements",
      },
    ],
    youtubeVideoId: "1Zq4b2v8SZI",
    vocab: [
      {
        term: "clarify",
        ipa: "/ˈklærəfaɪ/",
        meaningAr: "يوضّح",
        register: "work_safe",
        region: "Both",
        exampleEn: "She asked me to clarify the timeline we discussed.",
        exampleAr: "طلبت مني أوضّح الجدول الزمني اللي ناقشناه.",
      },
      {
        term: "point out",
        ipa: "/pɔɪnt aʊt/",
        meaningAr: "يلفت النظر إلى",
        register: "work_safe",
        region: "Both",
        exampleEn: "The reviewer pointed out an edge case that we had missed.",
        exampleAr: "المراجع لفت نظرنا لحالة استثنائية كنا نسيناها.",
      },
      {
        term: "accordingly",
        ipa: "/əˈkɔːrdɪŋli/",
        meaningAr: "وبناءً عليه",
        register: "formal",
        region: "Both",
        exampleEn: "The client said they needed it earlier, so we adjusted accordingly.",
        exampleAr: "العميل قال إنه محتاجه بدري، فعدلنا الخطة بناءً عليه.",
      },
    ],
    examples: [
      {
        sentenceEn: "The engineer who built the cache layer moved to another team.",
        meaningAr: "المهندس اللي بنى طبقة الكاش انتقل لتيم تاني.",
        contextTag: "tech",
      },
      {
        sentenceEn: "He told me that he couldn't join the standup because of a flight.",
        meaningAr: "قالي إنه مش هيقدر يدخل الستاند أب عشان عنده طيارة.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-b1-4-q1",
        question: "Fix the Arabic-transfer error: 'The library that we installed it is broken.'",
        options: [
          "The library that we installed is broken.",
          "The library who we installed it is broken.",
          "The library what we installed is broken.",
          "The library which we installed it is broken.",
        ],
        correctIndex: 0,
        explanationAr:
          "في الإنجليزي ضمير الوصل (that/which) بيقوم بدور المفعول به، فمينفعش نحط 'it' في الآخر.",
      },
      {
        id: "gen-b1-4-q2",
        question: "Choose the correct reported sentence:",
        options: [
          "She told that the API was ready.",
          "She said me that the API was ready.",
          "She told me that the API was ready.",
          "She told to me that the API was ready.",
        ],
        correctIndex: 2,
        explanationAr:
          "الفعل 'tell' لازم يتبعه مفعول شخصي مباشر من غير حرف جر ('told me')، إنما 'say' ممكن ييجي بعدها 'that' مباشرة.",
      },
    ],
  },
  {
    id: "gen-b1-5",
    slug: "b1-deductive-reasoning-habits",
    track: "general",
    cefrLevel: "B1",
    orderIndex: 15,
    title: "Deductive Reasoning & Habits",
    descriptionAr:
      "هتعبر عن الاستنتاج المنطقي بدرجاته (أكيد / جايز / مستحيل) وتفرق بين عادة قديمة بطلتها (used to) وحاجة اتعودت عليها دلوقتي (be used to)، مع ربط الكلمات ببعضها في الكلام.",
    grammarFocus: "Modals of Deduction (must/might/can't) & used to vs be used to",
    grammarExplanationAr:
      "للاستنتاج دلوقتي: 'must be' (متأكد إنه أيوة)، 'might/could be' (احتمال)، 'can't be' (مستحيل يكون كده — مش mustn't!). أما للعادات: 'used to + V' معناها كنت بعمل كده زمان وبطلت. أما 'be/get used to + V-ing / noun' معناها اتعودت أو بتعود على حاجة.",
    commonMistakesAr:
      "غلطتين كبار: استخدام 'mustn't be' للاستنتاج المنفي ❌ الصح 'can't be' ✅ ('He mustn't be home' غلط؛ الصح 'He can't be home, his car is gone'). وتاني غلطة كتابة مصدر بعد 'be used to': 'I'm used to wake up early' ❌ الصح: 'I'm used to waking up early' ✅.",
    ipaFocus: "Consonant-to-vowel linking: 'used to it' /ˈjuːst tə wɪt/, 'can't be' /kænt bi/",
    sourceReferences: [
      {
        label: "British Council — Modals: deductions about the present",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/modals-deductions-about-the-present",
      },
      {
        label: "Cambridge — Used to vs be used to",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/used-to",
      },
    ],
    youtubeVideoId: "VGzoIww3B5w",
    vocab: [
      {
        term: "bound to",
        ipa: "/baʊnd tuː/",
        meaningAr: "أكيد هيحصل / لا مفر منه",
        register: "work_safe",
        region: "Both",
        exampleEn: "If you skip tests, bugs are bound to slip into production.",
        exampleAr: "لو فوتت الاختبارات، أكيد هتتسرب باجات للنسخة الحية.",
      },
      {
        term: "get the hang of",
        ipa: "/ɡet ðə hæŋ ʌv/",
        meaningAr: "يتعود ويفهم الفولة بتاعة حاجة",
        register: "work_safe",
        region: "Both",
        exampleEn: "Remote async work felt strange at first, but I'm used to it now.",
        exampleAr: "الشغل الريموت غير المتزامن كان غريب في الأول، بس اتعودت عليه دلوقتي.",
      },
      {
        term: "rule out",
        ipa: "/ruːl aʊt/",
        meaningAr: "يستبعد احتمال",
        register: "work_safe",
        region: "Both",
        exampleEn: "The logs are clean, so it can't be a database crash—let's rule that out.",
        exampleAr: "اللوجز نضيفة، فمستحيل يكون عطل داتابيز — خلينا نستبعد الاحتمال ده.",
      },
    ],
    examples: [
      {
        sentenceEn: "The lights are off; everyone must have left—actually, wait, it's 9 p.m., nobody can be inside.",
        meaningAr: "النور مطفي؛ الساعة 9 بالليل، مستحيل يكون في حد جوه.",
        contextTag: "everyday",
      },
      {
        sentenceEn: "I used to commute two hours a day, so I'm really used to working from home now.",
        meaningAr: "زمان كنت بضيع ساعتين مواصلات في اليوم، فخلاص اتعودت على شغل البيت دلوقتي.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-b1-5-q1",
        question: "The server responded in 10ms, so it ______ down.",
        options: ["mustn't be", "can't be", "might not to be", "doesn't must be"],
        correctIndex: 1,
        explanationAr:
          "عكس 'must be' في الاستنتاج المنطقي هو 'can't be' (مستحيل)، مش 'mustn't be'.",
      },
      {
        id: "gen-b1-5-q2",
        question: "Complete: 'After six months in London, she is finally used to ______ in the rain.'",
        options: ["walk", "walking", "walked", "walks"],
        correctIndex: 1,
        explanationAr:
          "حرف الجر 'to' في تعبير 'be used to' (متعود على) بيتبعه اسم أو V-ing، مش مصدر.",
      },
    ],
  },

  // ==========================================================================
  // B2 (Units 16-20)
  // ==========================================================================
  {
    id: "gen-b2-1",
    slug: "b2-regrets-alternate-outcomes",
    track: "general",
    cefrLevel: "B2",
    orderIndex: 16,
    title: "Regrets & Alternate Outcomes",
    descriptionAr:
      "هتعبر عن الندم والسيناريوهات اللي محصلتش في الماضي ونتايجها على الحاضر باستخدام الحالة التالتة والمختلطة، وهتتقن نطق الاختصارات زي would've /ˈwʊdəv/.",
    grammarFocus: "Third & Mixed Conditionals",
    grammarExplanationAr:
      "الحالة التالتة لخيال الماضي (If + had + V3, would have + V3): 'If we had tested earlier, we wouldn't have missed the deadline'. أما الحالة المختلطة بتربط ماضي بواقع دلوقتي: 'If I had taken that offer, I would be living in Berlin now'.",
    commonMistakesAr:
      "ناس كتير بتكتب 'would of' بدل 'would have / would've' عشان النطق /ˈwʊdəv/ متشابه ❌! كمان خلط الأزمنة في الشرطية التالتة زي 'If I would have known' ❌ الصح 'If I had known' ✅.",
    ipaFocus: "Modal reductions: would've /ˈwʊdəv/, wouldn't've /ˈwʊdntəv/",
    sourceReferences: [
      {
        label: "British Council — Conditionals: third and mixed",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/conditionals-third-and-mixed",
      },
      {
        label: "Cambridge — Conditionals and wishes",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/conditionals-and-wishes",
      },
    ],
    youtubeVideoId: "1Zq4b2v8SZI",
    vocab: [
      {
        term: "in hindsight",
        ipa: "/ɪn ˈhaɪndsaɪt/",
        meaningAr: "بعد فوات الأوان / لما بنبص لورا",
        register: "work_safe",
        region: "Both",
        exampleEn: "In hindsight, we should've added rate limiting from day one.",
        exampleAr: "لما بنبص للموضوع دلوقتي، كان المفروض نضيف تحديد للطلبات من أول يوم.",
      },
      {
        term: "preventable",
        ipa: "/prɪˈventəbl/",
        meaningAr: "كان ممكن منعه / تفاديه",
        register: "work_safe",
        region: "Both",
        exampleEn: "The outage would have been preventable if we'd had alerts.",
        exampleAr: "العطل كان ممكن نتفاداه لو كان عندنا تنبيهات.",
      },
      {
        term: "turn out differently",
        ipa: "/tɜːrn aʊt ˈdɪfrəntli/",
        meaningAr: "يخلص بنتيجة مختلفة",
        register: "work_safe",
        region: "Both",
        exampleEn: "Things might have turned out differently if they had listened.",
        exampleAr: "الأمور كانت ممكن تمشي بشكل مختلف لو كانوا سمعوا الكلام.",
      },
    ],
    examples: [
      {
        sentenceEn: "If we'd caught that race condition in staging, we wouldn't be firefighting now.",
        meaningAr: "لو كنا لقطنا المشكلة دي في مرحلة التجارب، مكناش بقينا بنطفي حرايق دلوقتي.",
        contextTag: "tech",
      },
      {
        sentenceEn: "I would've called you back, only my battery died.",
        meaningAr: "كنت هرجع أكلمك، بس البطارية فصلت.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-b2-1-q1",
        question: "Pick the grammatically sound 3rd conditional:",
        options: [
          "If I would have backed up the database, we hadn't lost data.",
          "If I had backed up the database, we wouldn't have lost data.",
          "If I backed up the database, we wouldn't have lost data.",
          "If I had backed up the database, we wouldn't of lost data.",
        ],
        correctIndex: 1,
        explanationAr:
          "في الحالة التالتة جملة if بتاخد Past Perfect (had backed up) والنتيجة في الماضي بتاخد wouldn't have + V3.",
      },
      {
        id: "gen-b2-1-q2",
        question: "Which sentence is a Mixed Conditional (past action -> present result)?",
        options: [
          "If she had slept earlier, she wouldn't feel exhausted right now.",
          "If she had slept earlier, she wouldn't have felt tired yesterday.",
          "If she sleeps earlier, she will feel great tomorrow.",
          "If she slept earlier, she would wake up on time.",
        ],
        correctIndex: 0,
        explanationAr:
          "السبب في الماضي (had slept) والنتيجة مستمرة دلوقتي (wouldn't feel exhausted right now).",
      },
    ],
  },
  {
    id: "gen-b2-2",
    slug: "b2-looking-back-future",
    track: "general",
    cefrLevel: "B2",
    orderIndex: 17,
    title: "Looking Back on the Future",
    descriptionAr:
      "هتعبر زي المحترفين عن اللي هيكون شغال في نقطة معينة في المستقبل (Future Continuous) أو اللي هيكون خلص بحلول معاد معين (Future Perfect)، مع ملاحظة سقوط صوت /t/ و /d/ في الكلام السريع.",
    grammarFocus: "Future Continuous & Future Perfect",
    grammarExplanationAr:
      "Future Continuous ('will be + V-ing') لحدث هيكون شغال في لحظة مستقبلية ('This time tomorrow I'll be flying to Dubai'). Future Perfect ('will have + V3') لحدث هيكون اكتمل قبل نقطة في المستقبل ('By Q4, we will have migrated all users').",
    commonMistakesAr:
      "كتير من المتعلمين بيتجنبوا المستقبل التام ويستخدموا 'will finish' بدل 'will have finished' مع 'By Friday'، وده بيضيع دقة المعنى. وفي النطق، حرف /t/ و /d/ بين ساكنين بيسقطوا في الكلام الطبيعي زي 'next month' -> /neks mʌnθ/.",
    ipaFocus: "/t/ and /d/ elision in clusters: 'next week' /neks wiːk/, 'stand back' /stæn bæk/",
    sourceReferences: [
      {
        label: "British Council — Future continuous and future perfect",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/future-continuous-and-future-perfect",
      },
      {
        label: "Cambridge — Future perfect",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/future-perfect-simple",
      },
    ],
    youtubeVideoId: "dZGf8JY5_ck",
    vocab: [
      {
        term: "by the end of",
        ipa: "/baɪ ði end ʌv/",
        meaningAr: "بحلول نهاية (فترة)",
        register: "work_safe",
        region: "Both",
        exampleEn: "By the end of the quarter, we'll have launched three integrations.",
        exampleAr: "بنهاية الربع ده، هنكون أطلقنا تلات ربطات جديدة.",
      },
      {
        term: "milestone",
        ipa: "/ˈmaɪlstəʊn/",
        meaningAr: "محطة رئيسية / إنجاز مرحلي",
        register: "work_safe",
        region: "Both",
        exampleEn: "We'll be hitting our biggest milestone right around May.",
        exampleAr: "هنكون بنحقق أكبر محطة في المشروع على شهر مايو.",
      },
      {
        term: "wrap up by",
        ipa: "/ræp ʌp baɪ/",
        meaningAr: "يكون خلص بحلول وقت معين",
        register: "work_safe",
        region: "Both",
        exampleEn: "I'll have wrapped up the audit by noon.",
        exampleAr: "هكون قفلت المراجعة على الضهر.",
      },
    ],
    examples: [
      {
        sentenceEn: "Don't call at 3 p.m.—I'll be presenting the roadmap to leadership.",
        meaningAr: "متتصلش الساعة 3 — هكون بعرض خطة العمل للإدارة.",
        contextTag: "tech",
      },
      {
        sentenceEn: "By next June, she will have been with the company for a decade.",
        meaningAr: "على يونيو الجاي، هتكون كملت عشر سنين في الشركة.",
        contextTag: "ielts",
      },
    ],
    quiz: [
      {
        id: "gen-b2-2-q1",
        question: "Complete: 'By the time you wake up, our script ______ the migration.'",
        options: [
          "will be finish",
          "will have finished",
          "is finishing",
          "has finished",
        ],
        correctIndex: 1,
        explanationAr:
          "عبارة 'By the time + مضارع' للمستقبل بتاخد Future Perfect: 'will have finished'.",
      },
      {
        id: "gen-b2-2-q2",
        question: "What typically happens to /t/ in 'next Tuesday' in fast native speech?",
        options: [
          "It is aspirated strongly",
          "It is often dropped (elided)",
          "It turns into /ʃ/",
          "It adds an extra vowel",
        ],
        correctIndex: 1,
        explanationAr:
          "لما ييجي /t/ أو /d/ محشور بين حرفين ساكنين زي 'next Tuesday' أو 'last month' بيحصل له elision (سقوط خفيف) لتسهيل النطق.",
      },
    ],
  },
  {
    id: "gen-b2-3",
    slug: "b2-nuanced-modality",
    track: "general",
    cefrLevel: "B2",
    orderIndex: 18,
    title: "Nuanced Modality in the Past",
    descriptionAr:
      "هتعبر بدقة عن الاستنتاج في الماضي واللوم والندم باستخدام must have / can't have / shouldn't have / needn't have، وهتفهم ظاهرة إدغام الأصوات (Assimilation).",
    grammarFocus: "Past Modals (must have, can't have, shouldn't have, needn't have)",
    grammarExplanationAr:
      "'must have + V3' استنتاج شبه مؤكد عن الماضي. 'can't/couldn't have + V3' مستحيل يكون ده حصل. والفرق اللطيف: 'didn't need to' معناه مكنش لازم فمعملتوش، أما 'needn't have + V3' معناه عملته على الفاضي ومكنش ليه داعي!",
    commonMistakesAr:
      "كتير مننا بيقول 'He must didn't see my message' ❌ الصح: 'He must not have seen my message' أو 'He can't have seen my message' ✅.",
    ipaFocus: "Assimilation: 'don't you' /ˈdəʊntʃuː/, 'should have' /ˈʃʊdəv/",
    sourceReferences: [
      {
        label: "British Council — Modals: deductions about the past",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/modals-deductions-about-the-past",
      },
      {
        label: "Cambridge — Needn't have vs didn't need to",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/need",
      },
    ],
    youtubeVideoId: "VGzoIww3B5w",
    vocab: [
      {
        term: "overlook",
        ipa: "/ˌəʊvərˈlʊk/",
        meaningAr: "يسهو عن / يفوته تفصيلة",
        register: "work_safe",
        region: "Both",
        exampleEn: "Someone must have overlooked that edge case during review.",
        exampleAr: "أكيد في حد سهى عن الحالة الاستثنائية دي وقت المراجعة.",
      },
      {
        term: "unnecessary",
        ipa: "/ʌnˈnesəseri/",
        meaningAr: "ملوش لازمة / غير ضروري",
        register: "work_safe",
        region: "Both",
        exampleEn: "You needn't have rewritten the tests—they were already passing.",
        exampleAr: "مكنش في داعي تعيد كتابة الاختبارات — كانت شغالة أصلاً.",
      },
      {
        term: "plausible",
        ipa: "/ˈplɔːzəbl/",
        meaningAr: "معقول / منطقي يتصدق",
        register: "formal",
        region: "Both",
        exampleEn: "A network timeout could have caused it; that sounds plausible.",
        exampleAr: "ممكن يكون حصل تايم أوت في الشبكة؛ ده تفسير منطقي.",
      },
    ],
    examples: [
      {
        sentenceEn: "She can't have deleted the table; she only has read-only access.",
        meaningAr: "مستحيل تكون هي اللي مسحت الجدول؛ صلاحياتها قراءة فقط.",
        contextTag: "tech",
      },
      {
        sentenceEn: "We shouldn't have shipped without load-testing the checkout flow.",
        meaningAr: "مكنش المفروض نطلع لايف من غير ما نختبر ضغط صفحة الدفع.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-b2-3-q1",
        question: "You bought extra snacks, and then saw the kitchen was already full. What fits?",
        options: [
          "I mustn't have bought snacks.",
          "I needn't have bought snacks.",
          "I can't have bought snacks.",
          "I wouldn't have bought snacks.",
        ],
        correctIndex: 1,
        explanationAr:
          "'needn't have + V3' معناها إنك عملت الحاجة فعلاً بس اتضح إنها مكنش ليها داعي.",
      },
      {
        id: "gen-b2-3-q2",
        question: "Ali wasn't even in Cairo yesterday. He ______ attended the office workshop.",
        options: [
          "mustn't have",
          "can't have",
          "needn't have",
          "shouldn't have",
        ],
        correctIndex: 1,
        explanationAr:
          "للنفي القاطع في الاستنتاج الماضي بنستخدم 'can't have' أو 'couldn't have'.",
      },
    ],
  },
  {
    id: "gen-b2-4",
    slug: "b2-complex-clauses-emphasis",
    track: "general",
    cefrLevel: "B2",
    orderIndex: 19,
    title: "Complex Clauses & Emphasis",
    descriptionAr:
      "هترفع مستوى كتابتك وكلامك لـ B2+/C1 باستخدام جمل اسم الفاعل والمفعول المختصرة (Participle Clauses) وجمل التوكيد (Cleft Sentences) زي النيتف في البودكاست والآيلتس.",
    grammarFocus: "Participle Clauses & Cleft Sentences (It is... / What...)",
    grammarExplanationAr:
      "بدل ما ترص جمل قصيرة، اختصر بـ Participle Clause: 'Having fixed the leak, we redeployed' (بعد ما صلحنا التسريب...). وللتوكيد على جزء معين من الجملة استخدم Cleft Sentence: 'What matters most is latency' أو 'It was the caching layer that broke'.",
    commonMistakesAr:
      "أشهر غلطة في الـ Participle Clauses هي إن الفاعل في الجملتين ميكونش نفس الشخص (Dangling Participle): 'Walking into the office, the monitor was broken' ❌ ده معناه الشاشة هي اللي كانت ماشية! الصح: 'Walking into the office, I saw the monitor was broken' ✅.",
    ipaFocus: "Pitch step-up on focused element in cleft sentences ('What we NEED is...')",
    sourceReferences: [
      {
        label: "British Council — Participle clauses",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/participle-clauses",
      },
      {
        label: "Cambridge — Cleft sentences",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/cleft-sentences-it-was-in-june-we-got-married",
      },
    ],
    youtubeVideoId: "4nrG6SHM-rY",
    vocab: [
      {
        term: "bottleneck",
        ipa: "/ˈbɒtlnek/",
        meaningAr: "عنق زجاجة / نقطة بتبطّأ السيستم كله",
        register: "work_safe",
        region: "Both",
        exampleEn: "What really slowed the app down was a single database bottleneck.",
        exampleAr: "اللي بطّأ الأبليكيشن فعلاً كان عنق زجاجة واحد في الداتابيز.",
      },
      {
        term: "having said that",
        ipa: "/ˈhævɪŋ sed ðæt/",
        meaningAr: "ومع ذلك / بس برضه",
        register: "work_safe",
        region: "Both",
        exampleEn: "The design is bold; having said that, contrast could be stronger.",
        exampleAr: "التصميم جريء؛ ومع ذلك، التباين ممكن يكون أقوى.",
      },
      {
        term: "root cause",
        ipa: "/ruːt kɔːz/",
        meaningAr: "السبب الجذري",
        register: "work_safe",
        region: "Both",
        exampleEn: "It was a misconfigured header that proved to be the root cause.",
        exampleAr: "السبب الجذري طلع في الآخر هيدر متظبط غلط.",
      },
    ],
    examples: [
      {
        sentenceEn: "Built with accessibility in mind, the new checkout works smoothly on screen readers.",
        meaningAr: "بما إنه اتبنى مع مراعاة إتاحة الوصول، صفحة الدفع الجديدة شغالة بسلاسة على قارئات الشاشة.",
        contextTag: "tech",
      },
      {
        sentenceEn: "What surprised the examiners most was how naturally she connected her ideas.",
        meaningAr: "اللي فاجأ الممتحنين أكتر حاجة كان ربطها الطبيعي للأفكار.",
        contextTag: "ielts",
      },
    ],
    quiz: [
      {
        id: "gen-b2-4-q1",
        question: "Which sentence avoids a dangling participle?",
        options: [
          "Running the benchmark, the CPU hit 100%.",
          "Running the benchmark, we saw the CPU hit 100%.",
          "Finished the review, the PR was merged.",
          "Opening the door, the cat ran outside me.",
        ],
        correctIndex: 1,
        explanationAr:
          "لازم فاعل جملة الفاعل/المفعول ('we') هو نفسه اللي يكون بيعمل الفعل في أول الجملة ('Running').",
      },
      {
        id: "gen-b2-4-q2",
        question: "Pick the natural cleft sentence emphasizing the solution:",
        options: [
          "What we need is simpler onboarding.",
          "What we need simpler onboarding.",
          "It is simpler onboarding what we need.",
          "That we need is simpler onboarding.",
        ],
        correctIndex: 0,
        explanationAr:
          "التركيب السليم: 'What + subject + verb + is/was + focus'.",
      },
    ],
  },
  {
    id: "gen-b2-5",
    slug: "b2-causatives-gerund-infinitive",
    track: "general",
    cefrLevel: "B2",
    orderIndex: 20,
    title: "Causatives & Gerund/Infinitive Shifts",
    descriptionAr:
      "هتفهم إزاي تقول إنك خليت حد يعملك حاجة (have something done) وإمتى معنى الفعل بيتقلب تماماً بين to + مصدر و V-ing، مع مقارنة صوت /ɾ/ الأمريكي و /t/ البريطاني.",
    grammarFocus: "Causative have/get & Verbs Changing Meaning (stop, remember, try)",
    grammarExplanationAr:
      "'I repaired my laptop' معناها انت اللي صلحته بإيدك، أما 'I had my laptop repaired' معناها وديته لحد يصلحهولك! كمان في أفعال معناها بيتغير: 'remember to lock' (تفتكر تعمل حاجة قبلها) مقابل 'remember locking' (تفتكر ذكرى إنك عملتها فعلاً). 'stop to smoke' (تقف عشان تشرب) مقابل 'stop smoking' (تبطل تدخين).",
    commonMistakesAr:
      "لو قلت 'I cut my hair yesterday' في الغالب هيفهموا إنك مسكت المقص وقصيت لنفسك! الصح 'I had my hair cut' ✅. وفي النطق، الأمريكان بيحولوا الـ t بين متحركين لـ flap /ɾ/ زي 'water' /ˈwɑːɾər/، بينما البريطانيين بينطقوها /ˈwɔːtə/.",
    ipaFocus: "US alveolar flap /ɾ/ ('better', 'data') vs UK crisp /t/",
    sourceReferences: [
      {
        label: "Cambridge — Have something done",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/have-something-done",
      },
      {
        label: "British Council — Verbs followed by -ing or infinitive",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/verbs-followed-by-ing-or-to-infinitive-2",
      },
    ],
    youtubeVideoId: "l69yZ5xabbo",
    vocab: [
      {
        term: "audit",
        ipa: "/ˈɔːdɪt/",
        meaningAr: "فحص أو تدقيق شامل",
        register: "work_safe",
        region: "Both",
        exampleEn: "We're having our security posture audited by an external firm.",
        exampleAr: "إحنا جايبين شركة خارجية تعمل تدقيق أمني للسيستم بتاعنا.",
      },
      {
        term: "regret doing vs. regret to say",
        ipa: "/rɪˈɡret/",
        meaningAr: "يندم على حاجة عملها مقابل يأسف إنه هيبلغ خبر",
        register: "formal",
        region: "Both",
        exampleEn: "I regret to inform you that the legacy endpoint is deprecated.",
        exampleAr: "يؤسفني أبلغك إن الـ endpoint القديم اتوقف دعمه.",
      },
      {
        term: "try restarting",
        ipa: "/traɪ riːˈstɑːrtɪŋ/",
        meaningAr: "يجرب حل يشوف هينفع ولا لأ",
        register: "work_safe",
        region: "Both",
        exampleEn: "Have you tried clearing the cache and restarting the dev server?",
        exampleAr: "جربت تمسح الكاش وترستر سيرفر التطوير؟",
      },
    ],
    examples: [
      {
        sentenceEn: "I forgot to attach the screenshot, though I clearly remember taking it.",
        meaningAr: "نسيت أرفق السكرين شوت، مع إني فاكر كويس إني أخدتها.",
        contextTag: "tech",
      },
      {
        sentenceEn: "They got the whole kitchen renovated before moving in.",
        meaningAr: "جددوا المطبخ كله (عن طريق صنايعية) قبل ما ينقلوا.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-b2-5-q1",
        question: "What does 'I stopped to talk to Nadia' mean?",
        options: [
          "I ended my friendship with Nadia.",
          "I paused what I was doing in order to speak with Nadia.",
          "I no longer talk to Nadia.",
          "I forgot talking to Nadia.",
        ],
        correctIndex: 1,
        explanationAr:
          "'stop + to + مصدر' معناها تتوقف عن حركة أو شغل عشان تعمل حاجة تانية (تتكلم مع نادية).",
      },
      {
        id: "gen-b2-5-q2",
        question: "Choose the sentence that means a mechanic fixed your car:",
        options: [
          "I fixed my car at the garage.",
          "I had my car fixed at the garage.",
          "I had fixed my car at the garage.",
          "I got my car fixing at the garage.",
        ],
        correctIndex: 1,
        explanationAr:
          "صيغة Causative: 'have/get + object + V3' معناها خليت متخصص يعملها لك.",
      },
    ],
  },

  // ==========================================================================
  // C1 (Units 21-25)
  // ==========================================================================
  {
    id: "gen-c1-1",
    slug: "c1-rhetorical-emphasis-inversion",
    track: "general",
    cefrLevel: "C1",
    orderIndex: 21,
    title: "Rhetorical Emphasis & Inversion",
    descriptionAr:
      "هتكتسب أسلوب C1 البلاغي القوي بالقلب النحوي (Negative Inversion) زي Not only did... و Seldom have...، اللي بيفرق جداً في مقالات IELTS Band 8+ وعروض القيادة.",
    grammarFocus: "Negative & Restrictive Inversion (Not only, Seldom, Little, Under no circumstances)",
    grammarExplanationAr:
      "لما تبدأ الجملة بظرف نفي أو تقليل للتوكيد زي Not only, Seldom, Rarely, Never, Under no circumstances، لازم تقلب الفعل المساعد قبل الفاعل زي صيغة السؤال: 'Not only did latency drop, but conversion also rose'.",
    commonMistakesAr:
      "أشهر غلطة إنك تبدأ بـ 'Not only' وتنسى تقلب الفعل المساعد فتقول 'Not only he fixed the bug' ❌ الصح: 'Not only did he fix the bug' ✅! وكمان متقلبش الجملة التانية بعد 'but also'.",
    ipaFocus: "Emphatic stress on negative adverbial + rising-falling executive cadence",
    sourceReferences: [
      {
        label: "British Council — Inversion",
        url: "https://learnenglish.britishcouncil.org/grammar/c1-grammar/inversion-after-negative-adverbials",
      },
      {
        label: "Cambridge — Inversion",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/inversion",
      },
    ],
    youtubeVideoId: "4nrG6SHM-rY",
    vocab: [
      {
        term: "seldom",
        ipa: "/ˈseldəm/",
        meaningAr: "نادراً ما",
        register: "formal",
        region: "Both",
        exampleEn: "Seldom have we seen such clean telemetry after a major migration.",
        exampleAr: "نادراً ما شفنا قراءات واضحة ونضيفة كده بعد عملية نقل كبيرة.",
      },
      {
        term: "under no circumstances",
        ipa: "/ˈʌndər nəʊ ˈsɜːrkəmstænsɪz/",
        meaningAr: "تحت أي ظرف من الظروف (ممنوع تماماً)",
        register: "formal",
        region: "Both",
        exampleEn: "Under no circumstances should production secrets be logged.",
        exampleAr: "تحت أي ظرف مينفعش أسرار الإنتاج تتسجل في اللوجز.",
      },
      {
        term: "no sooner ... than",
        ipa: "/nəʊ ˈsuːnər ... ðæn/",
        meaningAr: "يدوب / ما إن ... حتى",
        register: "formal",
        region: "Both",
        exampleEn: "No sooner had we shipped the patch than traffic doubled.",
        exampleAr: "يدوب رفعنا التعديل، والترافيك اتضاعف فوراً.",
      },
    ],
    examples: [
      {
        sentenceEn: "Not only did the redesign cut bounce rates, but it also improved accessibility.",
        meaningAr: "إعادة التصميم مقللتش معدل الخروج وبس، دي كمان حسنت إتاحة الوصول.",
        contextTag: "tech",
      },
      {
        sentenceEn: "Little did they realize how deeply urban noise affects sleep quality.",
        meaningAr: "مكنوش مدركين خالص قد إيه ضوضاء المدن بتأثر على جودة النوم.",
        contextTag: "ielts",
      },
    ],
    quiz: [
      {
        id: "gen-c1-1-q1",
        question: "Complete with correct C1 inversion: 'Rarely ______ such a thorough RFC.'",
        options: [
          "I have read",
          "have I read",
          "I read",
          "did I readed",
        ],
        correctIndex: 1,
        explanationAr:
          "لما الجملة تبدأ بـ 'Rarely' لازم نقدم الفعل المساعد ('have') على الفاعل ('I').",
      },
      {
        id: "gen-c1-1-q2",
        question: "Choose the correct pair: 'No sooner had the release gone live ______ an alert fired.'",
        options: ["when", "than", "then", "that"],
        correctIndex: 1,
        explanationAr:
          "تعبير 'No sooner' دايماً بياخد 'than' مش 'when' ولا 'then'.",
      },
    ],
  },
  {
    id: "gen-c1-2",
    slug: "c1-hedging-diplomacy",
    track: "general",
    cefrLevel: "C1",
    orderIndex: 22,
    title: "Hedging & Diplomacy",
    descriptionAr:
      "هتتعلم فن التحوط الأكاديمي والدبلوماسي (Hedging) عشان تعرض آراءك ونقدك كشخص ناضج مهنياً بدل اللهجة المطلقة الحادة.",
    grammarFocus: "Distancing Passives & Hedging Modifiers (is thought to, arguably, tend to)",
    grammarExplanationAr:
      "في الكتابة الأكاديمية (IELTS) والاجتماعات القيادية، التعميمات المطلقة زي 'Everyone knows' أو 'This will fail' بتبان ساذجة. استخدم صيغ المسافة والتخفيف: 'It is widely thought that...', 'Remote work is believed to have boosted...', 'arguably', 'to some extent'.",
    commonMistakesAr:
      "المتحدثين بالعربي ساعات بيبانوا هجوميين أو جازمين زيادة في النقاش ('This approach is completely wrong' ❌). الدبلوماسية في الإنجليزي بتقول: 'This approach may introduce unnecessary complexity' ✅.",
    ipaFocus: "Softening fall-rise intonation on hedges ('arguably', 'to some extent')",
    sourceReferences: [
      {
        label: "Cambridge — Hedging",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/hedges-just",
      },
      {
        label: "Oxford Learner's Dictionaries — arguably",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/arguably",
      },
    ],
    youtubeVideoId: "1Zq4b2v8SZI",
    vocab: [
      {
        term: "arguably",
        ipa: "/ˈɑːrɡjuəbli/",
        meaningAr: "يمكن القول / على الأرجح (بشكل قابل للنقاش)",
        register: "formal",
        region: "Both",
        exampleEn: "Caching is arguably the trickiest part of distributed systems.",
        exampleAr: "الكاشينج يمكن اعتباره أصعب جزء في الأنظمة الموزعة.",
      },
      {
        term: "is thought to have",
        ipa: "/ɪz θɔːt tə hæv/",
        meaningAr: "يُعتقد إنه حصل",
        register: "formal",
        region: "Both",
        exampleEn: "The memory leak is thought to have originated in a third-party SDK.",
        exampleAr: "يُعتقد إن تسريب الذاكرة بدأ من مكتبة طرف تالت.",
      },
      {
        term: "to a certain extent",
        ipa: "/tuː ə ˈsɜːrtn ɪkˈstent/",
        meaningAr: "إلى حد ما",
        register: "formal",
        region: "Both",
        exampleEn: "Automation helps to a certain extent, yet human judgment remains vital.",
        exampleAr: "الأتمتة بتساعد لحد ما، بس الحكم البشري لسه أساسي.",
      },
    ],
    examples: [
      {
        sentenceEn: "While stricter regulations may slow short-term growth, they tend to protect consumers.",
        meaningAr: "رغم إن القوانين الأشد ممكن تبطّأ النمو على المدى القصير، إلا إنها بتميل لحماية المستهلكين.",
        contextTag: "ielts",
      },
      {
        sentenceEn: "There appears to be a mismatch between the Figma spec and the live component.",
        meaningAr: "يبدو إن في اختلاف بين تصميم فيجما والمكون اللي على الموقع.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-c1-2-q1",
        question: "Which sentence uses hedging appropriately for an IELTS Task 2 essay?",
        options: [
          "Social media always destroys attention spans for every teenager.",
          "Excessive social media use is widely thought to impair teenagers' focus.",
          "Social media definitely ruins 100% of young brains.",
          "Obviously, nobody can focus because of phones.",
        ],
        correctIndex: 1,
        explanationAr:
          "استخدام 'Excessive' و 'is widely thought to' بيحمي حجتك من التعميم غير المثبت وبيرفع تقييم Task Response.",
      },
      {
        id: "gen-c1-2-q2",
        question: "Transform into a distancing passive: 'People believe the outage began at 02:00 UTC.'",
        options: [
          "The outage is believed to have begun at 02:00 UTC.",
          "The outage believed to begin at 02:00 UTC.",
          "The outage is believing to begin at 02:00 UTC.",
          "The outage was believe to begun at 02:00 UTC.",
        ],
        correctIndex: 0,
        explanationAr:
          "لما يكون الفعل التاني أقدم في الماضي، بنستخدم perfect infinitive: 'is believed to have begun'.",
      },
    ],
  },
  {
    id: "gen-c1-3",
    slug: "c1-subjunctive-ellipsis",
    track: "general",
    cefrLevel: "C1",
    orderIndex: 23,
    title: "Subjunctive & Natural Ellipsis",
    descriptionAr:
      "هتتعلم صيغة الإلزام والاقتراح الرسمية (Mandative Subjunctive) زي 'insist that he be'، وكمان إزاي تختصر الجمل بحذف الكلمات المكررة (Ellipsis) عشان كلامك يبقى سريع وأنيق.",
    grammarFocus: "Mandative Subjunctive & Verb/Infinitive Ellipsis",
    grammarExplanationAr:
      "بعد أفعال وتعابير التوصية والضرورة (insist, recommend, suggest, essential that) في الإنجليزي الرسمي والأمريكي بنحط مصدر من غير s ولا to ولا are: 'They recommended that the key be rotated', 'It is vital that she attend'. وفي الحوار بنختصر المكرر بـ 'to' أو الفعل المساعد بس: 'I'd help if I could, though I don't think I need to'.",
    commonMistakesAr:
      "خلط 'suggest' بـ to: 'I suggest you to check' ❌ دي غلطة كلاسيكية! الصح: 'I suggest (that) you check' أو 'I suggest checking' ✅.",
    ipaFocus: "Unreduced final auxiliary in ellipsis: 'Yes, I WILL' / 'I'd love TO'",
    sourceReferences: [
      {
        label: "Cambridge — Subjunctive",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/subjunctive",
      },
      {
        label: "Oxford Learner's Dictionaries — Ellipsis",
        url: "https://www.oxfordlearnersdictionaries.com/grammar/practical-english-usage/ellipsis-1-introduction",
      },
    ],
    youtubeVideoId: "GiI3wjFWSXQ",
    vocab: [
      {
        term: "mandate",
        ipa: "/ˈmændeɪt/",
        meaningAr: "يلزم رسمياً / تفويض",
        register: "formal",
        region: "Both",
        exampleEn: "Security policy mandates that every endpoint be authenticated.",
        exampleAr: "سياسة الأمان بتلزم إن كل نقطة اتصال تكون موثقة.",
      },
      {
        term: "imperative",
        ipa: "/ɪmˈperətɪv/",
        meaningAr: "حتمي / ضروري جداً",
        register: "formal",
        region: "Both",
        exampleEn: "It is imperative that the team agree on a single source of truth.",
        exampleAr: "من الضروري جداً الفريق يتفق على مرجع واحد معتمد.",
      },
      {
        term: "if need be",
        ipa: "/ɪf niːd biː/",
        meaningAr: "لو لزم الأمر",
        register: "work_safe",
        region: "Both",
        exampleEn: "We can roll back the schema, if need be.",
        exampleAr: "ممكن نرجّع تعديل الداتابيز، لو لزم الأمر.",
      },
    ],
    examples: [
      {
        sentenceEn: "Legal requested that the clause be removed before signing.",
        meaningAr: "القسم القانوني طلب إن البند ده يتشال قبل التوقيع.",
        contextTag: "tech",
      },
      {
        sentenceEn: "You don't have to rewrite the spec today, unless you really want to.",
        meaningAr: "مش مضطر تعيد كتابة المواصفات النهاردة، إلا لو حابب فعلاً.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-c1-3-q1",
        question: "Pick the error-free sentence:",
        options: [
          "I suggest you to refactor the hook first.",
          "I suggest that you refactor the hook first.",
          "I suggest you refactoring the hook first.",
          "I suggest that you to refactor the hook first.",
        ],
        correctIndex: 1,
        explanationAr:
          "فعل 'suggest' مبياخدش مفعول + to + مصدر أبداً. يا إما 'suggest that someone do' أو 'suggest doing'.",
      },
      {
        id: "gen-c1-3-q2",
        question: "Which sentence uses the mandative subjunctive correctly?",
        options: [
          "The auditor insisted that the server is patched immediately.",
          "The auditor insisted that the server be patched immediately.",
          "The auditor insisted that the server to be patched immediately.",
          "The auditor insisted that the server being patched immediately.",
        ],
        correctIndex: 1,
        explanationAr:
          "بعد 'insisted that' في الصياغة الرسمية بنستخدم المصدر المجرد 'be' بغض النظر عن الفاعل المفرد.",
      },
    ],
  },
  {
    id: "gen-c1-4",
    slug: "c1-advanced-cohesion-discourse",
    track: "general",
    cefrLevel: "C1",
    orderIndex: 24,
    title: "Advanced Cohesion & Discourse Markers",
    descriptionAr:
      "هتستبدل الروابط المستهلكة زي 'Besides' و 'In addition' بروابط C1 ذكية ودقيقة زي albeit و notwithstanding و thereby و conversely.",
    grammarFocus: "Concessive, Causal & Contrastive Discourse Markers",
    grammarExplanationAr:
      "'albeit' معناها 'وإن كان / بالرغم من' وبييجي بعدها صفة أو عبارة مش جملة كاملة ('a steady, albeit slow, recovery'). 'notwithstanding' معناها 'على الرغم من'. 'thereby + V-ing' بتربط السبب بالنتيجة المترتبة عليه مباشرة.",
    commonMistakesAr:
      "حشر 'Moreover' و 'Furthermore' في بداية كل جملة في الآيلتس بيبان مصطنع وبيسموه mechanical linking! وكمان استخدام 'despite of' ❌ — 'despite' مبتاخدش 'of' أبداً (in spite of ✅ أو despite ✅).",
    ipaFocus: "Smooth clause-boundary pausing without robotic filler drops",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — albeit",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/albeit",
      },
      {
        label: "Cambridge — In spite of and despite",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/in-spite-of-and-despite",
      },
    ],
    youtubeVideoId: "4nrG6SHM-rY",
    vocab: [
      {
        term: "albeit",
        ipa: "/ˌɔːlˈbiːɪt/",
        meaningAr: "ولو إن / وإن كان",
        register: "formal",
        region: "Both",
        exampleEn: "Latency dropped significantly, albeit at the cost of higher memory use.",
        exampleAr: "زمن الاستجابة قل بشكل ملحوظ، ولو إن ده جه على حساب استهلاك أعلى للذاكرة.",
      },
      {
        term: "notwithstanding",
        ipa: "/ˌnɒtwɪθˈstændɪŋ/",
        meaningAr: "على الرغم من / بغض النظر عن",
        register: "formal",
        region: "Both",
        exampleEn: "Budget constraints notwithstanding, the team delivered ahead of schedule.",
        exampleAr: "رغم قيود الميزانية، الفريق سلم الشغل قبل المعاد.",
      },
      {
        term: "thereby",
        ipa: "/ˌðeərˈbaɪ/",
        meaningAr: "وبالتالي / وبكده",
        register: "formal",
        region: "Both",
        exampleEn: "We memoized the selector, thereby eliminating redundant re-renders.",
        exampleAr: "حفظنا نتيجة الـ selector، وبكده لغينا إعادة الرسم الزيادة.",
      },
    ],
    examples: [
      {
        sentenceEn: "Public transit reduces emissions; conversely, poorly connected suburbs force car reliance.",
        meaningAr: "المواصلات العامة بتقلل الانبعاثات؛ وعلى العكس، الضواحي غير المتصلة بتجبر الناس على العربيات.",
        contextTag: "ielts",
      },
      {
        sentenceEn: "Despite early skepticism, the migration went off without a hitch.",
        meaningAr: "رغم التشكيك في الأول، عملية النقل عدت من غير ولا غلطة.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-c1-4-q1",
        question: "Complete: 'It was a valuable, ______ exhausting, two-week sprint.'",
        options: ["despite", "albeit", "whereas", "moreover"],
        correctIndex: 1,
        explanationAr:
          "'albeit' مثالية قبل صفة أو عبارة متناقضة جوه نفس الجملة من غير فعل.",
      },
      {
        id: "gen-c1-4-q2",
        question: "Pick the grammatically correct sentence:",
        options: [
          "Despite of the tight deadline, quality stayed high.",
          "In spite the tight deadline, quality stayed high.",
          "Despite the tight deadline, quality stayed high.",
          "Although the tight deadline, quality stayed high.",
        ],
        correctIndex: 2,
        explanationAr:
          "'Despite' بتيجي من غير 'of'، وعكسها 'In spite of' لازم تاخد 'of'، أما 'Although' فلازم ييجي بعدها جملة كاملة (فاعل وفعل).",
      },
    ],
  },
  {
    id: "gen-c1-5",
    slug: "c1-register-shifting-collocations",
    track: "general",
    cefrLevel: "C1",
    orderIndex: 25,
    title: "Register Shifting & Collocations",
    descriptionAr:
      "هتعرف تختار التركيبة اللي النيتف بيقولوها مع بعض (Collocations) وتتنقل بسلاسة بين نبرة البريد التنفيذي (Formal) ونبرة السلاك والزملاء (Work-Safe Casual).",
    grammarFocus: "High-Precision Collocations & Register Calibration",
    grammarExplanationAr:
      "الطلاقة الحقيقية مش إنك تحفظ كلمات صعبة لوحدها، لكن تعرف إيه بيجي مع إيه: بنقول 'mitigate a risk' (مش decrease a risk)، 'draw a conclusion' (مش take a conclusion)، 'address an issue'، 'strike a balance'. نفس الفكرة بتتقال رسمي ('We encountered unforeseen delays') أو عملي دافي ('We ran into a couple of unexpected hiccups').",
    commonMistakesAr:
      "الترجمة الحرفية من العربي بتبوظ الـ Collocations: 'do a mistake' ❌ الصح 'make a mistake' ✅، 'make a research' ❌ الصح 'conduct/do research' ✅، 'strong rain' ❌ الصح 'heavy rain' ✅.",
    ipaFocus: "Collocation chunking — stressing the lexical content word inside fixed phrases",
    sourceReferences: [
      {
        label: "Oxford Collocations Dictionary — Collocation guide",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/collocation",
      },
      {
        label: "Cambridge — Formal and informal language",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/formal-and-informal-language",
      },
    ],
    youtubeVideoId: "1Zq4b2v8SZI",
    vocab: [
      {
        term: "mitigate a risk",
        ipa: "/ˈmɪtɪɡeɪt ə rɪsk/",
        meaningAr: "يخفف من حدة مخاطرة",
        register: "formal",
        region: "Both",
        exampleEn: "Feature flags help us mitigate the risk of a bad rollout.",
        exampleAr: "الـ Feature flags بتساعدنا نقلل خطورة أي إطلاق فيه مشكلة.",
      },
      {
        term: "strike a balance",
        ipa: "/straɪk ə ˈbæləns/",
        meaningAr: "يوازن بين حاجتين",
        register: "work_safe",
        region: "Both",
        exampleEn: "You have to strike a balance between shipping fast and keeping code clean.",
        exampleAr: "لازم توازن بين سرعة التسليم ونضافة الكود.",
      },
      {
        term: "address an issue",
        ipa: "/əˈdres ən ˈɪʃuː/",
        meaningAr: "يعالج أو يتعامل مع مشكلة",
        register: "work_safe",
        region: "Both",
        exampleEn: "Let's address the memory spike before onboarding more tenants.",
        exampleAr: "خلينا نعالج مشكلة استهلاك الذاكرة قبل ما ندخل عملاء أكتر.",
      },
    ],
    examples: [
      {
        sentenceEn: "Formal: Please find attached the revised proposal. / Casual: Just attached the updated draft!",
        meaningAr: "رسمي: مرفق المقترح المعدّل. / عملي: لسه رافعلك المسودة المحدثة!",
        contextTag: "tech",
      },
      {
        sentenceEn: "Governments must bridge the gap between rural schools and urban hubs.",
        meaningAr: "الحكومات لازم تسد الفجوة بين مدارس الريف ومراكز المدن.",
        contextTag: "ielts",
      },
    ],
    quiz: [
      {
        id: "gen-c1-5-q1",
        question: "Which verb collocates naturally with 'a balance'?",
        options: ["hit", "strike", "beat", "throw"],
        correctIndex: 1,
        explanationAr:
          "التعبير الأصيل في الإنجليزي هو 'strike a balance between X and Y'.",
      },
      {
        id: "gen-c1-5-q2",
        question: "Replace the L1 transfer 'do a research' with the natural collocation:",
        options: [
          "make a research",
          "conduct research",
          "perform a researches",
          "write a research",
        ],
        correctIndex: 1,
        explanationAr:
          "كلمة 'research' غير معدودة وبتيجي مع 'do research' أو 'conduct research' (أكثر رسمية).",
      },
    ],
  },

  // ==========================================================================
  // C2 (Units 26-30)
  // ==========================================================================
  {
    id: "gen-c2-1",
    slug: "c2-subtlety-irony-implied",
    track: "general",
    cefrLevel: "C2",
    orderIndex: 26,
    title: "Subtlety, Irony & Implied Meaning",
    descriptionAr:
      "على مستوى C2 هتفهم اللي بين السطور: التهوين البلاغي (Litotes)، السخرية البريطانية الهادية، والدلالات الضمنية اللي ممكن تعدي على السامع لو خد الكلام حرفي.",
    grammarFocus: "Litotes, Understatement & Pragmatic Implicature",
    grammarExplanationAr:
      "في ثقافة الشغل الإنجليزية (بالذات البريطانية)، المعاني التقيلة بتتقال بهدوء! 'Not ideal' معناها غالباً 'كارثة'، 'That's an interesting choice' ممكن تبقى انتقاد مهذب، و'not inconsiderable' (نفي النفي) معناها 'كبير جداً'. فهم النبرة والسياق بيحميك من سوء الفهم.",
    commonMistakesAr:
      "إنك تاخد العبارات المهذبة المبطنة بشكل حرفي! لما مدير بريطاني يقولك 'With the greatest respect, I wonder if we might revisit this' ده معناه 'أنت ماشي في سكة غلط تماماً، لازم نغيرها'، مش مجرد سؤال عابر!",
    ipaFocus: "Flat / dry British understatement vs emphatic contrast pitch",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — litotes",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/litotes",
      },
      {
        label: "BBC Learning English — Indirectness & politeness",
        url: "https://www.bbc.co.uk/learningenglish/english/features/english-at-work",
      },
    ],
    youtubeVideoId: "1Zq4b2v8SZI",
    vocab: [
      {
        term: "not inconsiderable",
        ipa: "/nɒt ˌɪnkənˈsɪdərəbl/",
        meaningAr: "مش قليل خالص / معتبر جداً",
        register: "formal",
        region: "UK",
        exampleEn: "Rewriting the core engine involves a not inconsiderable risk.",
        exampleAr: "إعادة كتابة المحرك الأساسي فيها مخاطرة مش قليلة خالص.",
      },
      {
        term: "subtext",
        ipa: "/ˈsʌbtekst/",
        meaningAr: "المعنى الخفي بين السطور",
        register: "work_safe",
        region: "Both",
        exampleEn: "Read the subtext of her email—she's signaling a hard deadline.",
        exampleAr: "اقرأ ما بين سطور إيميلها — هي بتلمح لمعاد تسليم نهائي مفيهوش نقاش.",
      },
      {
        term: "for want of a better word",
        ipa: "/fər wɒnt ʌv ə ˈbetər wɜːrd/",
        meaningAr: "إذا جاز التعبير / مفيش وصف أدق",
        register: "work_safe",
        region: "Both",
        exampleEn: "The rollout was, for want of a better word, chaotic.",
        exampleAr: "الإطلاق كان، لو جاز التعبير، فوضوي.",
      },
    ],
    examples: [
      {
        sentenceEn: "Deploying on a Friday without rollback scripts wasn't our finest hour.",
        meaningAr: "النشر يوم الجمعة من غير خطة رجوع مكنش أحسن قرار أخدناه (تهوين ساخر).",
        contextTag: "tech",
      },
      {
        sentenceEn: "I wouldn't say no to an extension if the client is offering one.",
        meaningAr: "أكيد مش هقول لأ لتمديد الوقت لو العميل عارضه (نعم بحماس بس بشكل مهذب).",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "gen-c2-1-q1",
        question: "A UK tech lead says, 'We have a slight challenge with the timeline.' What do they likely mean?",
        options: [
          "Everything is ahead of schedule.",
          "There is a serious risk of missing the deadline.",
          "The timeline needs a slightly nicer font.",
          "They are praising your speed.",
        ],
        correctIndex: 1,
        explanationAr:
          "أسلوب الـ understatement البريطاني بيستخدم كلمات ناعمة زي 'slight challenge' أو 'not ideal' للإشارة لمشاكل حقيقية جدية.",
      },
      {
        id: "gen-c2-1-q2",
        question: "What does the litotes 'not without merit' mean?",
        options: [
          "Completely useless",
          "Worth considering / has real value",
          "Illegal",
          "Unreadable",
        ],
        correctIndex: 1,
        explanationAr:
          "نفي العكس ('not without merit') صيغة راقية معناها إن الفكرة ليها قيمة وتستحق النظر.",
      },
    ],
  },
  {
    id: "gen-c2-2",
    slug: "c2-architectural-literary-syntax",
    track: "general",
    cefrLevel: "C2",
    orderIndex: 27,
    title: "Architectural & Literary Syntax",
    descriptionAr:
      "هتبني جمل معقدة ومتماسكة زي كتاب المقالات والأوراق الهندسية الكبرى باستخدام الشرط المقلوب (Had we known... / Were we to...) والجمل المطلقة.",
    grammarFocus: "Inverted Conditionals (Had / Were / Should) & Absolute Clauses",
    grammarExplanationAr:
      "في الكتابة الرفيعة بنشيل 'if' ونقلب الجملة عشان يطلع الإيقاع أسرع وأفخم: 'Had we known about the rate limit...' (= If we had known), 'Were this architecture to scale tenfold...' (= If it scaled), 'Should any issues arise...' (= If any issues arise). والجمل المطلقة بتضيف خلفية من غير رابط: 'All things considered, ...' أو 'That being the case, ...'.",
    commonMistakesAr:
      "ما تحاولش تنفي الشرط المقلوب بـ 'Hadn't we known' ❌ في الشرط المقلوب النفي لازم ييجي بعد الفاعل: 'Had we NOT known' ✅!",
    ipaFocus: "Measured clause cadence and breath control across multi-clause syntax",
    sourceReferences: [
      {
        label: "Cambridge — Conditionals without if (inversion)",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/conditionals-other-expressions-unless-should-as-long-as",
      },
      {
        label: "Oxford Learner's Dictionaries — Absolute clauses",
        url: "https://www.oxfordlearnersdictionaries.com/grammar/practical-english-usage/participle-clauses",
      },
    ],
    youtubeVideoId: "4nrG6SHM-rY",
    vocab: [
      {
        term: "all things considered",
        ipa: "/ɔːl θɪŋz kənˈsɪdərd/",
        meaningAr: "بعد ما نحسب كل الجوانب / في المجمل",
        register: "work_safe",
        region: "Both",
        exampleEn: "All things considered, the monolithic start served us well.",
        exampleAr: "في المجمل، البداية بنظام موحد نفعتنا كويس.",
      },
      {
        term: "tenfold",
        ipa: "/ˈtenfəʊld/",
        meaningAr: "عشرة أضعاف",
        register: "formal",
        region: "Both",
        exampleEn: "Were traffic to grow tenfold, our current queue would saturate.",
        exampleAr: "لو الترافيك زاد عشر أضعاف، الطابور الحالي هيتملي على آخره.",
      },
      {
        term: "be that as it may",
        ipa: "/biː ðæt æz ɪt meɪ/",
        meaningAr: "أياً كان الوضع / ومهما يكن",
        register: "formal",
        region: "Both",
        exampleEn: "Be that as it may, we still owe the customer an honest timeline.",
        exampleAr: "ومهما يكن، إحنا لسه مديونين للعميل بجدول زمني صريح.",
      },
    ],
    examples: [
      {
        sentenceEn: "Had we not instrumented the checkout funnel, the drop-off would have gone unnoticed.",
        meaningAr: "لولا إننا ركبنا قياسات على مسار الدفع، كان التراجع ده عدى من غير ما حد ياخد باله.",
        contextTag: "tech",
      },
      {
        sentenceEn: "Should you require further clarification, do not hesitate to reach out.",
        meaningAr: "لو احتجت أي توضيح إضافي، متترددش تتواصل معانا.",
        contextTag: "ielts",
      },
    ],
    quiz: [
      {
        id: "gen-c2-2-q1",
        question: "How do you correctly invert 'If we had not cached the response'?",
        options: [
          "Hadn't we cached the response",
          "Had we not cached the response",
          "Did we not cache the response",
          "Were we not cached the response",
        ],
        correctIndex: 1,
        explanationAr:
          "في الشرط المقلوب الرسمي، بنحط 'not' بعد الفاعل مش مختصرة مع Had: 'Had we not...'.",
      },
      {
        id: "gen-c2-2-q2",
        question: "Which inverted conditional expresses a hypothetical future or present scenario?",
        options: [
          "Were we to adopt GraphQL, client payloads would shrink.",
          "Had we to adopt GraphQL, client payloads would shrink.",
          "Should we adopted GraphQL, client payloads would shrink.",
          "Was we to adopt GraphQL, client payloads would shrink.",
        ],
        correctIndex: 0,
        explanationAr:
          "'Were + subject + to + V' بتعبر عن حالة تخيلية (2nd conditional) بشكل رسمي راقي.",
      },
    ],
  },
  {
    id: "gen-c2-3",
    slug: "c2-idiomatic-fluency-metaphor",
    track: "general",
    cefrLevel: "C2",
    orderIndex: 28,
    title: "Idiomatic Fluency & Metaphorical Framing",
    descriptionAr:
      "هتتعمق في الاستعارات اللي بتشكل تفكير الناطقين الأصليين في البيزنس والسياسة والتكنولوجيا من غير ما تحشر أمثال قديمة أو مستهلكة.",
    grammarFocus: "Extended Conceptual Metaphors & Register-Matched Idioms",
    grammarExplanationAr:
      "الطلاقة في مستوى C2 بتعتمد على تناسق الاستعارة: لو بدأت باستعارة معمارية (foundation, scaffold, brittle) كمّل بنفس الصورة متخلطهاش باستعارة بحرية في نفس الجملة! وكمان اعرف فرق السياق: 'move the needle' تنفع في اجتماع بيزنس، إنما 'kick the bucket' عامية صرف.",
    commonMistakesAr:
      "حشر تعبيرات محفوظة في مواضيع آيلتس زي 'Every coin has two sides' أو 'Last but not least' ❌؛ المصححين بيشوفوها كليشيهات محفوظة، عكس الاستعارة الدقيقة المرتبطة بالموضوع.",
    ipaFocus: "Natural rhythm without over-emphasizing idiomatic metaphors",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — Metaphor & idiom usage",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/metaphor",
      },
      {
        label: "Cambridge Dictionary — double-edged sword",
        url: "https://dictionary.cambridge.org/dictionary/english/double-edged-sword",
      },
    ],
    youtubeVideoId: "NMujsEzXjtA",
    vocab: [
      {
        term: "move the needle",
        ipa: "/muːv ðə ˈniːdl/",
        meaningAr: "يعمل فرق ملموس في النتيجة",
        register: "work_safe",
        region: "US",
        exampleEn: "Micro-optimizing icons won't move the needle; fix LCP first.",
        exampleAr: "تظبيط الأيقونات الصغير مش هيفرق في النتيجة؛ صلح الـ LCP الأول.",
      },
      {
        term: "double-edged sword",
        ipa: "/ˌdʌbl edʒd ˈsɔːrd/",
        meaningAr: "سلاح ذو حدين",
        register: "work_safe",
        region: "Both",
        exampleEn: "Client-side caching is a double-edged sword when data mutates often.",
        exampleAr: "الكاش على المتصفح سلاح ذو حدين لما الداتا بتتغير كتير.",
      },
      {
        term: "paper over the cracks",
        ipa: "/ˈpeɪpər ˈəʊvər ðə kræks/",
        meaningAr: "يداري المشكلة مؤقتاً من غير ما يحلها",
        register: "work_safe",
        region: "UK",
        exampleEn: "Adding retries only papers over the cracks in a flaky service.",
        exampleAr: "إضافة محاولات الإعادة مجرد ترقيع بيداري عيب خدمة غير مستقرة.",
      },
    ],
    examples: [
      {
        sentenceEn: "Without a solid schema foundation, extra caching just papers over the cracks.",
        meaningAr: "من غير أساس سليم للداتابيز، الكاش الزيادة مجرد ترقيع للشروخ.",
        contextTag: "tech",
      },
      {
        sentenceEn: "Short-term subsidies may cushion the blow, yet structural reform is what moves the needle.",
        meaningAr: "الدعم قصير المدى ممكن يخفف الصدمة، بس الإصلاح الهيكلي هو اللي بيفرق بجد.",
        contextTag: "ielts",
      },
    ],
    quiz: [
      {
        id: "gen-c2-3-q1",
        question: "What does 'paper over the cracks' mean?",
        options: [
          "Write thorough documentation",
          "Hide a deeper problem with a temporary surface fix",
          "Design a minimalist layout",
          "Encrypt sensitive fields",
        ],
        correctIndex: 1,
        explanationAr:
          "الاستعارة جاية من لزق ورق حائط فوق شروخ الحيطة — يعني حل ظاهري مؤقت بيداري المشكلة الحقيقية.",
      },
      {
        id: "gen-c2-3-q2",
        question: "Which metaphor works best for avoiding mixed metaphors alongside 'solid foundation'?",
        options: [
          "build on top of it",
          "sail smoothly through it",
          "score a touchdown on it",
          "digest it quickly",
        ],
        correctIndex: 0,
        explanationAr:
          "الاتساق الاستعاري (architecture/building) بيخلي الأسلوب سلس وطبيعي على مستوى C2.",
      },
    ],
  },
  {
    id: "gen-c2-4",
    slug: "c2-zero-error-nuance-editing",
    track: "general",
    cefrLevel: "C2",
    orderIndex: 29,
    title: "Zero-Error Nuance & Style Editing",
    descriptionAr:
      "هتنظف كلامك وكتابتك من آثار الترجمة الحرفية من العربي (L1 Arabic Calques) والحشو، وتظبط الفرق الدقيق بين مترادفات متقاربة.",
    grammarFocus: "Eliminating L1 Arabic Calques, Pleonasms & Precision Word Choice",
    grammarExplanationAr:
      "حتى في مستوى C1 بتفضل بصمات عربي خفيفة زي تكرار المترادفات ('clear and obvious', 'each and every', 'return back') أو حروف الجر المترجمة ('discuss about', 'emphasize on'). التحرير على مستوى C2 بيشيل الزوائد دي ويختار الكلمة الدقيقة ('continuous' المتواصل مقابل 'continual' المتكرر).",
    commonMistakesAr:
      "أمثلة حقيقية من كتابة المصريين: 'discuss about the architecture' ❌ (الصح: discuss the architecture)، 'return back' ❌ (return)، 'raise up the issue' ❌ (raise the issue)، 'in the fact' ❌ (in fact)، 'open/close the light' ❌ (turn on/off the light)!",
    ipaFocus: "Precision stress distinguishing near-homophones ('effect' /ɪˈfekt/ vs 'affect' /əˈfekt/)",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — affect vs effect",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/affect",
      },
      {
        label: "Cambridge — Discuss (no preposition)",
        url: "https://dictionary.cambridge.org/dictionary/english/discuss",
      },
    ],
    youtubeVideoId: "l69yZ5xabbo",
    vocab: [
      {
        term: "continual vs. continuous",
        ipa: "/kənˈtɪnjuəl/ vs /kənˈtɪnjuəs/",
        meaningAr: "متكرر على فترات مقابل مستمر بلا توقف",
        register: "formal",
        region: "Both",
        exampleEn: "Continual interruptions broke my focus during the continuous six-hour outage.",
        exampleAr: "المقاطعات المتكررة شتت تركيزي أثناء العطل المستمر لست ساعات.",
      },
      {
        term: "redundancy",
        ipa: "/rɪˈdʌndənsi/",
        meaningAr: "حشو لغوي / أو تكرار احتياطي في الأنظمة",
        register: "work_safe",
        region: "Both",
        exampleEn: "Cut verbal redundancy in your doc, but keep redundancy in your servers.",
        exampleAr: "شيل الحشو من كلامك، بس سيب النسخ الاحتياطية في السيرفرات.",
      },
      {
        term: "calque",
        ipa: "/kælk/",
        meaningAr: "ترجمة حرفية لتعبير من لغة تانية",
        register: "formal",
        region: "Both",
        exampleEn: "'Open the light' is a classic L1 calque for 'turn on the light'.",
        exampleAr: "'Open the light' ترجمة حرفية كلاسيكية لـ 'افتح النور'.",
      },
    ],
    examples: [
      {
        sentenceEn: "Let's discuss the migration timeline (not 'discuss about').",
        meaningAr: "خلينا نناقش الجدول الزمني للنقل (من غير about).",
        contextTag: "tech",
      },
      {
        sentenceEn: "The new policy adversely affected small vendors (not 'effected').",
        meaningAr: "السياسة الجديدة أثرت بالسلب على البائعين الصغيرين.",
        contextTag: "ielts",
      },
    ],
    quiz: [
      {
        id: "gen-c2-4-q1",
        question: "Which sentence is completely free of L1 calques and redundancy?",
        options: [
          "We need to discuss about this issue and return back to the client.",
          "We need to emphasize on the basic fundamentals first.",
          "We need to discuss this issue and get back to the client.",
          "Please close the light before you leave out the room.",
        ],
        correctIndex: 2,
        explanationAr:
          "'discuss' و 'emphasize' مبياخدوش حرف جر، و'return back' و'basic fundamentals' فيهم حشو، و'close the light' ترجمة حرفية.",
      },
      {
        id: "gen-c2-4-q2",
        question: "Choose the correct word: 'The latency spike didn't ______ conversion rates.'",
        options: ["effect", "affect", "effecting", "affection"],
        correctIndex: 1,
        explanationAr:
          "الفعل بمعنى 'يؤثر على' هو 'affect'، أما 'effect' فهي غالباً اسم بمعنى 'تأثير'.",
      },
    ],
  },
  {
    id: "gen-c2-5",
    slug: "c2-spontaneous-debate-synthesis",
    track: "general",
    cefrLevel: "C2",
    orderIndex: 30,
    title: "Spontaneous Debate & Abstract Synthesis",
    descriptionAr:
      "تتويج المسار العام: إزاي تسمع رأيين متعارضين وتجمعهم في خلاصة متزنة وترد على الاعتراضات تلقائياً (Concession-Rebuttal) في مناظرات الـ C2 والـ IELTS Band 8.5+.",
    grammarFocus: "Concessive Framing, Counter-Argument Rebuttal & Nominalization",
    grammarExplanationAr:
      "في النقاش رفيع المستوى، مابتنكرش وجهة نظر خصمك؛ بتستوعبها الأول وتقلبها لصالحك: 'Granted, X is true; yet when weighed against Y, ...' أو 'While I appreciate the concern regarding cost, failing to invest now risks...'. واستخدام الأسماء المجردة (Nominalization) بيلخص فكرة طويلة في كلمتين ('the proliferation of...', 'the erosion of trust').",
    commonMistakesAr:
      "إنك ترد على سؤال صعب في الـ Speaking بسرد أمثلة شخصية سطحية بس؛ مستوى C2 محتاج تقف خطوة لورا وتلخص المبدأ العام ثم تدعمه بمثال دقيق.",
    ipaFocus: "Deliberate pause before the pivot ('Granted... — HOWEVER, ...')",
    sourceReferences: [
      {
        label: "Cambridge — Nominalisation",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/nominalisation",
      },
      {
        label: "Cambridge — Although or though (concession)",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/although-or-though",
      },
    ],
    youtubeVideoId: "4nrG6SHM-rY",
    vocab: [
      {
        term: "granted",
        ipa: "/ˈɡræntɪd/",
        meaningAr: "مسلّم بيه / صحيح إن",
        register: "work_safe",
        region: "Both",
        exampleEn: "Granted, serverless cold starts exist, yet for spiky workloads it's unbeatable.",
        exampleAr: "صحيح إن في تأخير في بداية تشغيل الـ serverless، بس للأحمال المتقلبة ميتفوقش عليه.",
      },
      {
        term: "synthesize",
        ipa: "/ˈsɪnθəsaɪz/",
        meaningAr: "يدمج ويلخص أفكار متعددة في رؤية واحدة",
        register: "formal",
        region: "Both",
        exampleEn: "Let me synthesize what both engineering and product are saying.",
        exampleAr: "خليني أجمع وألخص اللي تيم الهندسة وتيم البرودكت بيقولوه.",
      },
      {
        term: "proliferate",
        ipa: "/prəˈlɪfəreɪt/",
        meaningAr: "ينتشر ويتكاثر بسرعة",
        register: "formal",
        region: "Both",
        exampleEn: "As AI coding tools proliferate, architectural judgment becomes the real moat.",
        exampleAr: "مع انتشار أدوات البرمجة بالذكاء الاصطناعي، الحكم المعماري بقى هو الميزة الحقيقية.",
      },
    ],
    examples: [
      {
        sentenceEn: "While automation undeniably displaces routine tasks, it simultaneously creates demand for higher-order oversight.",
        meaningAr: "رغم إن الأتمتة بتلغي المهام الروتينية بلا شك، فهي في نفس الوقت بتخلق طلب على الإشراف الأعلى.",
        contextTag: "ielts",
      },
      {
        sentenceEn: "To synthesize both viewpoints: speed matters this month, maintainability matters this year.",
        meaningAr: "عشان نجمع الرأيين: السرعة مهمة الشهر ده، وقابلية الصيانة مهمة السنة دي.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "gen-c2-5-q1",
        question: "Which opening demonstrates C2 concession-rebuttal framing?",
        options: [
          "You are wrong because cost is high.",
          "Granted, the upfront cost is steep; however, amortized over three years it saves 40%.",
          "Maybe yes, maybe no, I don't know.",
          "Cost is high and I hate spending money.",
        ],
        correctIndex: 1,
        explanationAr:
          "الاعتراف بنقطة الخصم الأول ('Granted...') وبعدين قلب الميزان بحجة رقمية ومنطقية ('however...') قمة الإقناع في C2.",
      },
      {
        id: "gen-c2-5-q2",
        question: "Which nominalized phrase best elevates 'People use AI tools more and more rapidly'?",
        options: [
          "People's doing of AI tools",
          "The rapid proliferation of AI tools",
          "AI tools going fast",
          "More using AI tools",
        ],
        correctIndex: 1,
        explanationAr:
          "تحويل الفكرة لاسم مجرد دقيق ('The rapid proliferation of AI tools') بيضغط المعنى بأسلوب أكاديمي وتنفيذي رفيع.",
      },
    ],
  },
];

export const BUSINESS_TECH_UNITS: CurriculumUnitDto[] = [
  {
    id: "biz-be-1",
    slug: "be-1-daily-standups-async-updates",
    track: "business_tech",
    cefrLevel: "B2",
    orderIndex: 1,
    title: "BE.1 Daily Standups & Async Updates",
    descriptionAr:
      "هتتعلم تقول تحديث الستاند أب اليومي في 30 ثانية أو تكتبه على سلاك بوضوح وإيجاز من غير رغي: إيه خلص، إيه شغال دلوقتي، وإيه اللي معطلك.",
    grammarFocus: "Concise Past Simple / Present Perfect & Blocker Framing",
    grammarExplanationAr:
      "في الستاند أب السريع، النيتف مبيحكوش قصة حياتهم! بيستخدموا جمل مقتضبة بتبدأ بالنتيجة: 'Wrapped up X, focusing on Y today, blocked on Z'. استخدم Present Perfect لسه مخلص ('I've pushed the fix') و Present Continuous لشغل النهاردة ('I'm wiring up the tests').",
    commonMistakesAr:
      "تطويل الستاند أب بتفاصيل ملهاش لازمة ('Yesterday I opened VS Code and tried three things...' ❌)، أو قول 'I have a problem' من غير ما تحدد أنت مستني مين يفكلك البلوك (Actionable blocker).",
    ipaFocus: "Crisp rhythm and falling intonation at the end of status bullets",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — progress",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/progress_1",
      },
      {
        label: "BBC Learning English — Business English Meetings",
        url: "https://www.bbc.co.uk/learningenglish/english/features/english-at-work",
      },
    ],
    youtubeVideoId: "VGzoIww3B5w",
    vocab: [
      {
        term: "blocked on",
        ipa: "/blɒkt ɒn/",
        meaningAr: "واقف/متعطل مستني كذا",
        register: "work_safe",
        region: "Both",
        exampleEn: "I'm currently blocked on backend approval for the webhook payload.",
        exampleAr: "أنا واقف حالياً مستني موافقة الباك إند على شكل داتا الويب هوك.",
      },
      {
        term: "carry over",
        ipa: "/ˈkæri ˈəʊvər/",
        meaningAr: "يترحّل لبكرة أو السبرينت الجاي",
        register: "work_safe",
        region: "Both",
        exampleEn: "That ticket will carry over to tomorrow since QA found an edge case.",
        exampleAr: "التيكت ده هيترحل لبكرة عشان الـ QA لقى حالة استثنائية.",
      },
      {
        term: "in progress / up for review",
        ipa: "/ɪn ˈprəʊɡres/",
        meaningAr: "شغال عليه / مرفوع للمراجعة",
        register: "work_safe",
        region: "Both",
        exampleEn: "Auth refactor is up for review; integration tests are in progress.",
        exampleAr: "إعادة هيكلة المصادقة مرفوعة للمراجعة؛ واختبارات الدمج شغال عليها.",
      },
      {
        term: "unblock",
        ipa: "/ʌnˈblɒk/",
        meaningAr: "يفك العطلة عن حد",
        register: "work_safe",
        region: "Both",
        exampleEn: "Could someone from Infra unblock my staging credentials after standup?",
        exampleAr: "ممكن حد من تيم الـ Infra يظبطلي صلاحيات الـ staging بعد الستاند أب؟",
      },
    ],
    examples: [
      {
        sentenceEn: "Yesterday I wrapped up the pagination hook; today I'm tackling mobile layout tweaks—no blockers.",
        meaningAr: "إمبارح خلصت هوك تقسيم الصفحات؛ النهاردة شغال على تظبيطات الموبايل — ومفيش أي معوقات.",
        contextTag: "tech",
      },
      {
        sentenceEn: "Quick async update: PR #412 is ready for a second pair of eyes.",
        meaningAr: "تحديث سريع: الـ PR رقم 412 جاهز حد تاني يبص عليه.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "biz-be-1-q1",
        question: "Which standup update is clearest and most actionable?",
        options: [
          "I worked a lot on things yesterday and today I will continue working.",
          "I finished the auth form; today I'm adding E2E tests. Blocked on staging API keys from @sara.",
          "I have many problems in my code so maybe I won't finish soon.",
          "Yesterday I am fixing a bug and today I fixed it.",
        ],
        correctIndex: 1,
        explanationAr:
          "محدد، مختصر، وبيذكر بالظبط إيه خلص، إيه شغال، ومين يقدر يفك البلوك.",
      },
      {
        id: "biz-be-1-q2",
        question: "What does 'a second pair of eyes' mean in a Slack PR update?",
        options: [
          "Buying new monitors",
          "Asking a teammate to review your work",
          "Running an automated linter",
          "Rewriting the ticket",
        ],
        correctIndex: 1,
        explanationAr:
          "مصطلح طبيعي ومحبب في التيمات معناه: محتاج زميل يراجع الكود أو الشغل بنظرة جديدة.",
      },
    ],
  },
  {
    id: "biz-be-2",
    slug: "be-2-diplomatic-pr-code-reviews",
    track: "business_tech",
    cefrLevel: "B2",
    orderIndex: 2,
    title: "Diplomatic PR & Code Reviews",
    descriptionAr:
      "هتتعلم تكتب تعليقات مراجعة كود محترمة وتبني الثقة في التيم من غير ما تبان هجومي، وتفرق بين ملاحظة تافهة (nit) ومشكلة حقيقية.",
    grammarFocus: "Polite Imperatives, Question Softeners & Modals (might / could / would)",
    grammarExplanationAr:
      "في الـ PR review، الكود مش ملك صاحبه شخصياً، والنقد المباشر ('Change this! Why did you write this?') بيعمل توتر. حوّل الأمر لسؤال أو اقتراح: 'What do you think about extracting this?', 'Might we guard against null here?', 'Nit: minor typo'.",
    commonMistakesAr:
      "استخدام 'Why didn't you...' (بيبان اتهام) ❌، أو 'This is wrong' من غير اقتراح بديل. الأحسن دايماً تشرح السبب وتعرض بديل: 'To avoid unnecessary re-renders, could we memoize this?' ✅.",
    ipaFocus: "Rising question intonation on collaborative prompts ('Could we...?')",
    sourceReferences: [
      {
        label: "Cambridge — Polite requests and suggestions",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/requests",
      },
      {
        label: "Oxford Learner's Dictionaries — nitpick",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/nitpick",
      },
    ],
    youtubeVideoId: "l69yZ5xabbo",
    vocab: [
      {
        term: "nit (nitpick)",
        ipa: "/nɪt/",
        meaningAr: "ملاحظة شكلية بسيطة متوقفش الدمج",
        register: "work_safe",
        region: "Both",
        exampleEn: "Nit: we could rename `d` to `durationMs` for readability.",
        exampleAr: "ملاحظة بسيطة: ممكن نسمي `d` `durationMs` عشان القراءة تبقى أوضح.",
      },
      {
        term: "non-blocking",
        ipa: "/nɒn ˈblɒkɪŋ/",
        meaningAr: "ملاحظة متوقفش الموافقة على الـ PR",
        register: "work_safe",
        region: "Both",
        exampleEn: "Approved with one non-blocking suggestion for a follow-up PR.",
        exampleAr: "وافقت على الدمج مع اقتراح بسيط ممكن يتعمل في PR جاي.",
      },
      {
        term: "edge case",
        ipa: "/edʒ keɪs/",
        meaningAr: "حالة استثنائية على الحافة",
        register: "work_safe",
        region: "Both",
        exampleEn: "How does this behave in the edge case where the array is empty?",
        exampleAr: "الجزء ده هيتصرف إزاي في حالة لو المصفوفة فاضية؟",
      },
      {
        term: "good catch",
        ipa: "/ɡʊd kætʃ/",
        meaningAr: "لقطة ممتازة / كويس إنك أخدت بالك",
        register: "work_safe",
        region: "Both",
        exampleEn: "Good catch! Let me add a guard clause and push an update.",
        exampleAr: "لقطة حلوة! خليني أضيف شرط حماية وأرفع تعديل.",
      },
    ],
    examples: [
      {
        sentenceEn: "Love how clean this state machine is! One quick question: what happens if the request aborts mid-flight?",
        meaningAr: "عاجبني قد إيه الـ state machine نضيفة! سؤال سريع: إيه اللي هيحصل لو الطلب اتلغى في النص؟",
        contextTag: "tech",
      },
      {
        sentenceEn: "Suggesting a small tweak to avoid mutating the prop directly—happy to approve once that's addressed.",
        meaningAr: "بقترح تعديل بسيط عشان منغيرش الـ prop مباشرة — وهوافق فوراً بعد ما يتظبط.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "biz-be-2-q1",
        question: "Which PR comment is most diplomatic and constructive?",
        options: [
          "Why did you put this inside useEffect? That's bad practice.",
          "Fix line 42 immediately.",
          "Could we derive this during render instead of using useEffect? That'd save an extra render pass.",
          "This code makes no sense to me.",
        ],
        correctIndex: 2,
        explanationAr:
          "استخدام 'Could we...' مع شرح الفايدة التقنية بيحول النقاش لتعاون مش هجوم.",
      },
      {
        id: "biz-be-2-q2",
        question: "What does prefixing a comment with 'Nit:' signal to the author?",
        options: [
          "The entire PR must be rewritten.",
          "It's a minor style/naming detail and shouldn't block merging.",
          "There is a critical security vulnerability.",
          "The author broke CI.",
        ],
        correctIndex: 1,
        explanationAr:
          "'Nit' (اختصار nitpick) معناها ملاحظة شكلية صغيرة للتحسين ومش مانعة للدمج.",
      },
    ],
  },
  {
    id: "biz-be-3",
    slug: "be-3-system-design-architecture",
    track: "business_tech",
    cefrLevel: "C1",
    orderIndex: 3,
    title: "System Design & Architecture Explanations",
    descriptionAr:
      "هتشرح قرارات المعمار والـ Frontend/System Architecture بوضوح في اجتماعات الـ RFC ومقابلات الـ Senior، وتربط بين المتطلبات والمقايضات والبدائل المرفوضة.",
    grammarFocus: "Cause-and-Effect Structuring & Comparative Tradeoff Clauses",
    grammarExplanationAr:
      "شرح السيستم ديزاين الناجح بيمشي من فوق لتحت: الهدف -> القرار -> البديل -> المقايضة. استخدم تراكيب زي: 'To decouple X from Y, we opted for...', 'Rather than polling every second, we chose...', 'The upside is..., whereas the trade-off is...'.",
    commonMistakesAr:
      "القفز جوه تفاصيل الكود من غير ما توضح الـ constraints والـ scale الأول! وكمان قول 'We did it because it is better' من غير معايير (latency, bundle size, maintainability).",
    ipaFocus: "Technical stress clarity: 'a-syn-chro-nous' /eɪˈsɪŋkrənəs/, 'i-dem-po-tent' /ˌaɪdɪmˈpəʊtənt/",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — architecture",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/architecture",
      },
      {
        label: "Cambridge — Whereas & while for contrast",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/whereas",
      },
    ],
    youtubeVideoId: "1Zq4b2v8SZI",
    vocab: [
      {
        term: "decouple",
        ipa: "/diːˈkʌpl/",
        meaningAr: "يفصل اعتمادية جزئين عن بعض",
        register: "work_safe",
        region: "Both",
        exampleEn: "We introduced an event bus to decouple notifications from checkout.",
        exampleAr: "أضفنا event bus عشان نفصل الإشعارات عن خطوة الدفع.",
      },
      {
        term: "single point of failure",
        ipa: "/ˈsɪŋɡl pɔɪnt ʌv ˈfeɪljər/",
        meaningAr: "نقطة فشل وحيدة لو وقعت توقع السيستم كله",
        register: "work_safe",
        region: "Both",
        exampleEn: "Keeping session state in one memory node creates a single point of failure.",
        exampleAr: "تخزين السيشن في نود واحدة بيعمل نقطة فشل وحيدة.",
      },
      {
        term: "latency vs. throughput",
        ipa: "/ˈleɪtənsi/ vs /ˈθruːpʊt/",
        meaningAr: "زمن الاستجابة مقابل حجم الطلبات في الثانية",
        register: "work_safe",
        region: "Both",
        exampleEn: "Batching boosts throughput, though it can add a few milliseconds of latency.",
        exampleAr: "تجميع الطلبات بيرفع السعة الكلية، بس ممكن يزود كام ملي ثانية في زمن الاستجابة.",
      },
      {
        term: "opt for",
        ipa: "/ɒpt fɔːr/",
        meaningAr: "يختار (بين بدائل)",
        register: "work_safe",
        region: "Both",
        exampleEn: "We opted for server-side rendering on product pages to protect SEO.",
        exampleAr: "اخترنا الريندر من السيرفر لصفحات المنتجات عشان نحافظ على الـ SEO.",
      },
    ],
    examples: [
      {
        sentenceEn: "Rather than fetching everything upfront, we stream above-the-fold data first and hydrate secondary widgets lazily.",
        meaningAr: "بدل ما نحمل كل حاجة في الأول، بنبعت بيانات الجزء الظاهر الأول وبنحمل الباقي عند الحاجة.",
        contextTag: "tech",
      },
      {
        sentenceEn: "That keeps the bundle lean while leaving room to swap the provider later.",
        meaningAr: "ده بيحافظ على حجم الباندل خفيف وفي نفس الوقت يسيب مرونة لتبديل المزود بعدين.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "biz-be-3-q1",
        question: "Which sentence explains an architectural decision like a senior engineer?",
        options: [
          "We used Redis because Redis is really good and fast.",
          "We opted for Redis to cut p95 read latency under 20ms, accepting eventual consistency on view counts.",
          "Redis is better than Postgres for everything.",
          "I like Redis so I put it in the RFC.",
        ],
        correctIndex: 1,
        explanationAr:
          "الجملة بتربط الاختيار بالهدف الرقمي (p95 < 20ms) وبالمقايضة المقبولة (eventual consistency).",
      },
      {
        id: "biz-be-3-q2",
        question: "What does 'decouple' mean in system design?",
        options: [
          "Delete two services completely",
          "Reduce direct dependency so modules can evolve or fail independently",
          "Merge frontend and database into one file",
          "Duplicate every API route",
        ],
        correctIndex: 1,
        explanationAr:
          "'Decoupling' معناه فك الارتباط المباشر عشان كل جزء يتطور أو يتغير من غير ما يكسر التاني.",
      },
    ],
  },
  {
    id: "biz-be-4",
    slug: "be-4-stakeholder-pushback-tradeoffs",
    track: "business_tech",
    cefrLevel: "C1",
    orderIndex: 4,
    title: "Stakeholder Pushback & Tradeoffs",
    descriptionAr:
      "هتعرف إزاي تقول 'لأ' لمدير المنتج أو العميل لما يطلب ميزة مستعجلة من غير ما تبان صدامي: تحوّل الرفض لاختيارات واضحة (Scope vs Time vs Quality).",
    grammarFocus: "Conditional Tradeoff Framing & Polite Pushback Phrases",
    grammarExplanationAr:
      "بدل 'No, that's impossible'، قدم خيارات بمبدأ 'Yes, if...': 'We can certainly ship X by Friday, provided we defer Y to next sprint.' أو 'To hit that date without sacrificing stability, I'd recommend...'.",
    commonMistakesAr:
      "أكبر غلطة عند المطورين إنهم يا إما يوافقوا على طلب مستحيل وبعدين يتأخروا، أو يرفضوا بنشفان ('We don't have time, stop adding scope' ❌). اعرض المثلث بوضوح وخلي الـ stakeholder يختار!",
    ipaFocus: "Calm, neutral tone on tradeoffs—never defensive pitch",
    sourceReferences: [
      {
        label: "Cambridge — Provided (that) / as long as",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/provided-that",
      },
      {
        label: "BBC Learning English — Negotiating politely",
        url: "https://www.bbc.co.uk/learningenglish/english/features/english-at-work",
      },
    ],
    youtubeVideoId: "dZGf8JY5_ck",
    vocab: [
      {
        term: "scope creep",
        ipa: "/skəʊp kriːp/",
        meaningAr: "تمدد المتطلبات في نص الشغل من غير زيادة وقت",
        register: "work_safe",
        region: "Both",
        exampleEn: "Adding custom export filters mid-sprint introduces scope creep.",
        exampleAr: "إضافة فلاتر تصدير مخصصة في نص السبرينت بيسبب تمدد غير محسوب في الشغل.",
      },
      {
        term: "push back",
        ipa: "/pʊʃ bæk/",
        meaningAr: "يعترض أو يفاوض على طلب غير واقعي",
        register: "work_safe",
        region: "Both",
        exampleEn: "I had to push back on the two-day estimate for the payment rewrite.",
        exampleAr: "اضطريت أعترض على تقدير اليومين لإعادة كتابة نظام الدفع.",
      },
      {
        term: "defer to",
        ipa: "/dɪˈfɜːr tuː/",
        meaningAr: "يأجّل لمرحلة جاية / أو يرجع لقرار حد",
        register: "work_safe",
        region: "Both",
        exampleEn: "Let's defer multi-currency support to Phase 2 so we hit launch.",
        exampleAr: "خلينا نأجل دعم العملات المتعددة للمرحلة التانية عشان نلحق معاد الإطلاق.",
      },
      {
        term: "bandwidth",
        ipa: "/ˈbændwɪdθ/",
        meaningAr: "طاقة أو وقت متاح للشغل",
        register: "work_safe",
        region: "Both",
        exampleEn: "The frontend squad doesn't have the bandwidth to absorb another epic right now.",
        exampleAr: "تيم الفرونت إند معندوش وقت فاضي يشيل ميزة كبيرة جديدة دلوقتي.",
      },
    ],
    examples: [
      {
        sentenceEn: "I totally see why marketing wants this by Monday. To hit that safely, we'd need to drop the CSV export from this release.",
        meaningAr: "فاهم جداً ليه الماركتنج عايزها يوم الاتنين. عشان نطلعها بأمان في المعاد، هنحتاج نشيل تصدير الـ CSV من الإصدار ده.",
        contextTag: "tech",
      },
      {
        sentenceEn: "Which of the two deliverables is higher priority for Friday?",
        meaningAr: "أنهي واحد من التسليمين أولوية أعلى ليوم الجمعة؟",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "biz-be-4-q1",
        question: "A PM asks for a major new dashboard two days before release. How do you push back constructively?",
        options: [
          "Impossible. Please stop changing requirements.",
          "Sure, we'll squeeze it in somehow and skip testing.",
          "We can add it next sprint, or hit Friday if we defer the analytics export—which path works best for launch goals?",
          "Maybe later if I feel like it.",
        ],
        correctIndex: 2,
        explanationAr:
          "ربط الطلب بالمقايضة وإعطاء صاحب القرار حرية ترتيب الأولويات هو أسلوب السينيور المحترف.",
      },
      {
        id: "biz-be-4-q2",
        question: "What does 'bandwidth' mean when an engineer says 'I don't have the bandwidth this week'?",
        options: [
          "Their internet Wi-Fi is slow.",
          "They lack available time/capacity due to existing commitments.",
          "Their laptop RAM is full.",
          "They forgot their VPN password.",
        ],
        correctIndex: 1,
        explanationAr:
          "في بيزنس التيك، 'bandwidth' معناها المتاح من الوقت والطاقة وسط الشغل الحالي.",
      },
    ],
  },
  {
    id: "biz-be-5",
    slug: "be-5-blameless-incident-postmortems",
    track: "business_tech",
    cefrLevel: "C1",
    orderIndex: 5,
    title: "Blameless Incident & Bug Postmortems",
    descriptionAr:
      "هتكتب وتناقش تقارير الأعطال (Postmortems) بأسلوب هندسي ناضج يركز على النظام والعملية (Blameless) مش على مين اللي غلط، مع دقة في التسلسل الزمني والأفعال الوقائية.",
    grammarFocus: "Agentless Passives & Objective Timeline Language",
    grammarExplanationAr:
      "ثقافة الـ Blameless Postmortem بتستخدم جمل بتوصف السيستم مش الشخص: بدل 'Ahmed broke prod', بنقول 'An unvalidated config change bypassed staging checks and triggered the outage'. ودايماً بنختم بـ Action Items بملكية واضحة ومعاد.",
    commonMistakesAr:
      "البحث عن كبش فداء ('It was the junior's fault' ❌) أو كتابة وعود عايمة في الآخر ('We will be more careful next time' ❌ — دي مش خطة هندسية! الصح: 'Add automated schema validation in CI by May 12' ✅).",
    ipaFocus: "Objective, measured delivery on incident metrics (MTTR, blast radius)",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — mitigate",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/mitigate",
      },
      {
        label: "British Council — Passive voice for objectivity",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/passives",
      },
    ],
    youtubeVideoId: "GiI3wjFWSXQ",
    vocab: [
      {
        term: "blast radius",
        ipa: "/blɑːst ˈreɪdiəs/",
        meaningAr: "نطاق التأثير والضرر بتاع العطل",
        register: "work_safe",
        region: "Both",
        exampleEn: "Feature-flagging by region shrank the blast radius to 5% of traffic.",
        exampleAr: "تفعيل الميزة حسب المنطقة قلل نطاق التأثير لـ 5% بس من المستخدمين.",
      },
      {
        term: "root cause analysis (RCA)",
        ipa: "/ruːt kɔːz əˈnæləsɪs/",
        meaningAr: "تحليل السبب الجذري للعطل",
        register: "work_safe",
        region: "Both",
        exampleEn: "Our RCA showed that missing timeouts exhausted the connection pool.",
        exampleAr: "تحليل السبب الجذري بيّن إن غياب حدود الوقت خلصت الاتصالات المتاحة.",
      },
      {
        term: "remediation",
        ipa: "/rɪˌmiːdiˈeɪʃn/",
        meaningAr: "إجراءات الإصلاح والوقاية",
        register: "formal",
        region: "Both",
        exampleEn: "Immediate remediation involved rolling back the release and flushing Redis.",
        exampleAr: "الإصلاح الفوري تضمن الرجوع للنسخة السابقة وتنظيف كاش Redis.",
      },
      {
        term: "safeguard",
        ipa: "/ˈseɪfɡɑːrd/",
        meaningAr: "ضمانة أو حاجز حماية",
        register: "work_safe",
        region: "Both",
        exampleEn: "We're adding a CI safeguard so empty env vars fail the build.",
        exampleAr: "هنضيف حاجز أمان في الـ CI عشان أي متغير بيئة فاضي يوقف البيلد.",
      },
    ],
    examples: [
      {
        sentenceEn: "At 14:08 UTC, elevated 502 errors were observed; service was restored at 14:21 UTC via rollback.",
        meaningAr: "الساعة 14:08 بتوقيت UTC اترصدت أخطاء 502 عالية؛ الخدمة رجعت 14:21 بالرجوع للنسخة السابقة.",
        contextTag: "tech",
      },
      {
        sentenceEn: "Rather than relying on manual checklists, we'll automate pre-deploy smoke tests.",
        meaningAr: "بدل الاعتماد على مراجعة يدوية، هنأتمت اختبارات الدخان قبل النشر.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "biz-be-5-q1",
        question: "Which postmortem sentence follows a blameless engineering culture?",
        options: [
          "Karim carelessly deleted the index without thinking.",
          "The migration lacked a dry-run gate in CI, allowing a destructive drop to reach prod.",
          "Everyone needs to try harder not to break production.",
          "It wasn't our team's fault; blame QA.",
        ],
        correctIndex: 1,
        explanationAr:
          "الجملة بتركز على ثغرة العملية والنظام (غياب dry-run gate) مش اتهام شخص أو وعود عايمة.",
      },
      {
        id: "biz-be-5-q2",
        question: "What does 'blast radius' refer to in an incident review?",
        options: [
          "The server room temperature",
          "The scope of users, services, or regions affected by the outage",
          "The size of the Docker image",
          "The length of the Slack thread",
        ],
        correctIndex: 1,
        explanationAr:
          "'Blast radius' هو مدى انتشار تأثير العطل — كام خدمة أو مستخدم اتأثروا.",
      },
    ],
  },
  {
    id: "biz-be-6",
    slug: "be-6-technical-behavioral-interviews",
    track: "business_tech",
    cefrLevel: "B2",
    orderIndex: 6,
    title: "Technical & Behavioral Interviews (STAR)",
    descriptionAr:
      "هتحكي إنجازاتك في مقابلات الشغل الدولية بطريقة STAR (الموقف، المهمة، الفعل اللي عملته إنت، والنتيجة بالأرقام) بدل ما تضيع في تفاصيل عامة.",
    grammarFocus: "Action Verbs in Past Simple & Quantified Impact Statements",
    grammarExplanationAr:
      "المُحاور بيدور على 'I' مش 'We' بس! وضح دورك تحديداً بأفعال قوية في الماضي: architected, spearheaded, refactored, benchmarked, cut. واربط النتيجة برقم: 'which cut LCP from 4.2s to 1.6s' أو 'saving 6 hours a week'.",
    commonMistakesAr:
      "قول 'We built the whole app' (المُحاور مش هيعرف إنت شخصياً عملت إيه ❌)، أو البدء بخلفيات طويلة جداً عن الشركة لحد ما وقت الإجابة يخلص قبل النتيجة!",
    ipaFocus: "Confident pacing — slight pause before delivering the quantified Result",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — spearhead",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/spearhead_2",
      },
      {
        label: "British Council — Job interview English",
        url: "https://learnenglish.britishcouncil.org/business-english/english-work/job-interviews",
      },
    ],
    youtubeVideoId: "4nrG6SHM-rY",
    vocab: [
      {
        term: "spearhead",
        ipa: "/ˈspɪərhed/",
        meaningAr: "يقود أو يتصدر مبادرة",
        register: "formal",
        region: "Both",
        exampleEn: "I spearheaded our migration from Pages Router to App Router.",
        exampleAr: "قدت عملية النقل بتاعتنا من Pages Router لـ App Router.",
      },
      {
        term: "streamline",
        ipa: "/ˈstriːmlaɪn/",
        meaningAr: "يبسّط ويسرّع مسار شغل",
        register: "work_safe",
        region: "Both",
        exampleEn: "I streamlined the onboarding flow from seven steps down to three.",
        exampleAr: "بسطت خطوات التسجيل من سبع خطوات لتلاتة بس.",
      },
      {
        term: "measurable impact",
        ipa: "/ˈmeʒərəbl ˈɪmpækt/",
        meaningAr: "أثر ملموس بيتقاس بالأرقام",
        register: "work_safe",
        region: "Both",
        exampleEn: "The caching layer had a measurable impact, lifting conversion by 9%.",
        exampleAr: "طبقة الكاش عملت فرق ملموس ورفعت التحويل بنسبة 9%.",
      },
      {
        term: "in retrospect",
        ipa: "/ɪn ˈretrəspekt/",
        meaningAr: "لما أرجع أبص على التجربة دلوقتي",
        register: "formal",
        region: "Both",
        exampleEn: "In retrospect, I would have involved design two weeks earlier.",
        exampleAr: "لما أبص لورا دلوقتي، كنت هشرك تيم الديزاين بدري أسبوعين.",
      },
    ],
    examples: [
      {
        sentenceEn: "In my previous role, checkout drop-off hit 18%. I profiled the bundle, lazy-loaded heavy charts, and cut TTI by 45%.",
        meaningAr: "في شغلي اللي فات، نسبة الخروج عند الدفع وصلت 18%. فحصت الباندل، حملت الرسوم التقيلة عند الطلب، وقللت وقت التفاعل 45%.",
        contextTag: "tech",
      },
      {
        sentenceEn: "My specific ownership was the state sync engine and offline retry queue.",
        meaningAr: "مسؤوليتي المحددة كانت محرك مزامنة الحالة وطابور المحاولة أوفلاين.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "biz-be-6-q1",
        question: "Which STAR answer gives the clearest signal to a hiring manager?",
        options: [
          "We worked hard as a team on performance and made the website faster.",
          "Our LCP was 4.8s (S/T). I audited critical CSS and image preloading (A), bringing LCP down to 1.7s and boosting sign-ups 12% (R).",
          "I know React, Next.js, TypeScript, and CSS very well.",
          "Performance was bad because of legacy code, so it took us many months.",
        ],
        correctIndex: 1,
        explanationAr:
          "فيها المشكلة بوضوح، دورك الفردي بضمير 'I'، والنتيجة بالأرقام.",
      },
      {
        id: "biz-be-6-q2",
        question: "Which verb best describes leading a new technical initiative?",
        options: ["spearheaded", "stumbled", "withheld", "postponed"],
        correctIndex: 0,
        explanationAr:
          "'spearheaded' فعل قوي واحترافي معناه قدت وبادرت بتنفيذ المشروع.",
      },
    ],
  },
  {
    id: "biz-be-7",
    slug: "be-7-salary-scope-offer-negotiation",
    track: "business_tech",
    cefrLevel: "C1",
    orderIndex: 7,
    title: "Salary, Scope & Offer Negotiation",
    descriptionAr:
      "هتتفاوض على عرض الشغل والراتب والدرجة الوظيفية (Scope & Total Comp) بأسلوب واثق ومحترف يجيبلك حقك من غير ما تحرق جسور التواصل.",
    grammarFocus: "Collaborative Conditionals & Anchoring Phrases",
    grammarExplanationAr:
      "في التفاوض الناجح بتبدأ بالحماس الحقيقي للدور، وبعدين تفتح الرقم أو المطلب كشراكة: 'I'm genuinely excited about joining the team. Based on the scope and market benchmarks for senior frontend roles, I was hoping to land closer to X. Is there flexibility on base or sign-on?'",
    commonMistakesAr:
      "قول رقم أقل من قيمتك بدافع الخجل، أو إعطاء إنذار حاد ('Pay me X or I walk' ❌)، أو التفاوض على المرتب الأساسي بس ونسيان الأسهم / البونص / ميزانية التعلم / الإجازات.",
    ipaFocus: "Warm, grounded tone—avoid apologetic upward inflection on numbers",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — compensation",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/compensation",
      },
      {
        label: "Cambridge — Negotiating terms",
        url: "https://dictionary.cambridge.org/dictionary/english/negotiate",
      },
    ],
    youtubeVideoId: "1Zq4b2v8SZI",
    vocab: [
      {
        term: "total compensation",
        ipa: "/ˈtəʊtl ˌkɒmpənˈseɪʃn/",
        meaningAr: "إجمالي الباقة المالية (مرتب + بونص + أسهم + مزايا)",
        register: "formal",
        region: "Both",
        exampleEn: "Could you walk me through the full total compensation breakdown?",
        exampleAr: "ممكن تشرحلي تفاصيل إجمالي الحزمة المالية بالكامل؟",
      },
      {
        term: "sign-on bonus",
        ipa: "/saɪn ɒn ˈbəʊnəs/",
        meaningAr: "مكافأة توقيع العقد في أول شهر",
        register: "work_safe",
        region: "US",
        exampleEn: "If the base band is capped, is there room for a sign-on bonus?",
        exampleAr: "لو الحد الأقصى للمرتب الأساسي مقفول، هل في مساحة لمكافأة توقيع؟",
      },
      {
        term: "benchmark",
        ipa: "/ˈbentʃmɑːrk/",
        meaningAr: "معيار أو متوسط السوق",
        register: "work_safe",
        region: "Both",
        exampleEn: "That figure is slightly below current market benchmarks for this scope.",
        exampleAr: "الرقم ده أقل شوية من متوسط السوق الحالي لحجم المسؤوليات دي.",
      },
      {
        term: "align on",
        ipa: "/əˈlaɪn ɒn/",
        meaningAr: "يتفق ويوحّد الرؤية على",
        register: "work_safe",
        region: "Both",
        exampleEn: "Before signing, I'd love to align on 6-month expectations and leveling.",
        exampleAr: "قبل التوقيع، حابب نتفق على توقعات أول 6 شهور والدرجة الوظيفية.",
      },
    ],
    examples: [
      {
        sentenceEn: "Thank you for the offer—I'm thrilled about the product direction. Given my experience leading Core Web Vitals initiatives, could we explore moving the base closer to $X?",
        meaningAr: "شكراً على العرض — متحمس جداً لاتجاه المنتج. ونظراً لخبرتي في قيادة مشاريع الأداء، هل ممكن نشوف إمكانية تقريب الأساسي من X؟",
        contextTag: "tech",
      },
      {
        sentenceEn: "I'd love to take 48 hours to review the full package with my family.",
        meaningAr: "حابب آخد 48 ساعة أراجع العرض بالكامل مع أسرتي.",
        contextTag: "everyday",
      },
    ],
    quiz: [
      {
        id: "biz-be-7-q1",
        question: "When a recruiter gives you an initial offer, what is the smartest response?",
        options: [
          "Accept immediately on the phone before they change their mind.",
          "Say the offer is insulting and hang up.",
          "Express genuine enthusiasm, ask for the full breakdown in writing, and take 24-48 hours to review.",
          "Ask why they pay so little.",
        ],
        correctIndex: 2,
        explanationAr:
          "تأكيد الحماس وطلب التفاصيل مكتوبة وأخذ مهلة للتفكير بيديك مساحة تفاوض محترفة ومريحة.",
      },
      {
        id: "biz-be-7-q2",
        question: "If the salary band for a level is strictly capped, what alternative can you ask for?",
        options: [
          "A sign-on bonus, equity refresh, or an earlier performance review cycle",
          "Refusing to sign a contract",
          "Deleting the job description",
          "Working half the hours for full pay",
        ],
        correctIndex: 0,
        explanationAr:
          "في التفاوض المحترف، لو الـ base salary مقفول بيبقى فيه مرونة في الـ sign-on bonus أو الأسهم أو معاد التقييم.",
      },
    ],
  },
];

export const BUSINESS_WRITING_PROMPTS: BusinessWritingPrompt[] = [
  {
    id: "bwp-slack-update",
    category: "slack_update",
    title: "Async Slack Status & Blocker Update",
    scenarioAr:
      "خلصت شغل على صفحة الدفع بس لسه مستني موافقة الديزاين على شاشة الخطأ، وعندك باج في الـ staging محتاج حد من الباك إند يبص عليه. اكتب تحديث سلاك مختصر وواضح في 4-5 سطور.",
    draftPlaceholder:
      "Quick update on checkout:\n- Done: ...\n- In progress: ...\n- Blocked on: @...",
  },
  {
    id: "bwp-pr-review",
    category: "pr_review",
    title: "Diplomatic PR Review Feedback",
    scenarioAr:
      "زميلك فتح PR نضيف عموماً، بس عامل fetch جوه useEffect من غير cleanup ومستخدم اسم متغير مبهم `res2`. اكتبله تعليق دبلوماسي يشجعه ويشرحله ليه نعدّل الحتتين دول.",
    draftPlaceholder:
      "Great job on splitting the components! One question on the effect hook...",
  },
  {
    id: "bwp-design-doc",
    category: "design_doc",
    title: "Architecture RFC Executive Summary",
    scenarioAr:
      "بتقترح نقل الفلاتر الثقيلة من المتصفح للـ URL + Server Components عشان تسرع الصفحة وتسهل مشاركة اللينك، بس ده هيزود طلبات السيرفر شوية. اكتب ملخص قرار معماري يوضح الهدف والبديل والمقايضة.",
    draftPlaceholder:
      "Context: ... Decision: We propose opting for ... Trade-offs: ...",
  },
  {
    id: "bwp-stakeholder-email",
    category: "stakeholder_email",
    title: "Scope Pushback Email to PM",
    scenarioAr:
      "مدير المنتج بعتلك قبل الإطلاق بتلات أيام يطلب إضافة تصدير PDF مخصص مع الإطلاق. ابعتله إيميل محترم تعرض فيه إما تأجيل الـ PDF للمرحلة التانية أو تأخير الإطلاق 4 أيام مع الحفاظ على الجودة.",
    draftPlaceholder:
      "Hi [Name], thanks for flagging the PDF export idea! To hit Friday's launch safely...",
  },
];

export const NATIVE_SLANG_UNITS: CurriculumUnitDto[] = [
  {
    id: "slang-sl-1",
    slug: "sl-1-conversational-fillers-softeners",
    track: "slang",
    cefrLevel: "B1",
    orderIndex: 1,
    title: "SL.1 Conversational Fillers & Softeners",
    descriptionAr:
      "هتتعلم الكلمات الصغيرة اللي بتخلي كلامك طبيعي زي الأمريكان والبريطانيين (زي kind of, to be honest, I mean) وتنعم بيها أي رأي أو طلب من غير ما تبان روبوت.",
    grammarFocus: "Discourse Softeners & Hedge Fillers in Spoken English",
    grammarExplanationAr:
      "الكتب بتعلمك جمل كاملة ناشفة، لكن النيتف بيستخدموا أدوات تليين (softeners) تديهم ثانية يفكروا وتخلي النبرة ودودة: 'kind of / sorta', 'tbh (to be honest)', 'I mean', 'actually', 'long story short'. بس متزودهاش في الإيميلات الرسمية!",
    commonMistakesAr:
      "السكوت التام أو قول 'aaaaah' طويل كل ثانيتين، أو استخدام 'basically' و 'actually' في كل جملة في الكلام الرسمي أو في الـ PR reviews.",
    ipaFocus: "Reduced fillers: kind of /ˈkaɪndə/, sort of /ˈsɔːrtə/",
    sourceReferences: [
      {
        label: "Cambridge — Discourse markers (like, well, I mean)",
        url: "https://dictionary.cambridge.org/grammar/british-grammar/discourse-markers-so-right-okay",
      },
      {
        label: "Oxford Learner's Dictionaries — kind of",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/kind-of",
      },
    ],
    youtubeVideoId: "NMujsEzXjtA",
    vocab: [
      {
        term: "kind of / kinda",
        ipa: "/ˈkaɪndə/",
        meaningAr: "نوعاً ما / شوية كده",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: It is somewhat confusing. -> Native: It's kinda confusing.",
        exampleEn: "This API doc is kinda confusing at first glance.",
        exampleAr: "توثيق الـ API ده بيلخبط شوية من أول نظرة.",
      },
      {
        term: "to be honest (TBH)",
        ipa: "/tə bi ˈɒnɪst/",
        meaningAr: "بصراحة يعني",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: Frankly speaking, I prefer X. -> Native: To be honest, I'd go with X.",
        exampleEn: "To be honest, I'd rather keep the form simple for now.",
        exampleAr: "بصراحة يعني، أفضل نسيب الفورم بسيطة دلوقتي.",
      },
      {
        term: "long story short",
        ipa: "/lɒŋ ˈstɔːri ʃɔːrt/",
        meaningAr: "الخلاصة / من الآخر يعني",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: To summarize the incident briefly... -> Native: Long story short, we rolled back.",
        exampleEn: "Long story short, the token expired and locked everyone out.",
        exampleAr: "من الآخر كده، التوكن خلص وقفل على الكل.",
      },
      {
        term: "I mean",
        ipa: "/aɪ miːn/",
        meaningAr: "يعني قصدي / بص هو...",
        register: "casual_only",
        region: "Both",
        formalContrastEn: "Textbook: What I intend to say is... -> Native: I mean, it works, just slowly.",
        exampleEn: "I mean, it works on my machine, but let's check prod.",
        exampleAr: "يعني هو شغال عندي على الجهاز، بس خلينا نشوف اللايف.",
      },
    ],
    examples: [
      {
        sentenceEn: "Long story short, the CSS fix was kinda hacky, so we redid it.",
        meaningAr: "الخلاصة، حل الـ CSS كان ترقيع شوية، فعدناه من الأول.",
        contextTag: "slang",
      },
      {
        sentenceEn: "To be honest, I wasn't expecting the interview to go that smoothly.",
        meaningAr: "بصراحة، مكنتش متوقع الإنترفيو يمشي بالسلاسة دي.",
        contextTag: "slang",
      },
    ],
    quiz: [
      {
        id: "slang-sl-1-q1",
        question: "You've been explaining a bug for 2 minutes and want to jump to the ending. What do you say?",
        options: [
          "To summarize my narrative,",
          "Long story short,",
          "In conclusion of the incident,",
          "Kind of story,",
        ],
        correctIndex: 1,
        explanationAr:
          "'Long story short' هي أكتر طريقة طبيعية ومريحة في الحوار عشان تقول 'المهم / من الآخر'.",
      },
      {
        id: "slang-sl-1-q2",
        question: "How does 'kind of' usually sound in fast casual US English?",
        options: ["/kaɪnd ɒv/", "/ˈkaɪndə/", "/kɪnd ʌv/", "/ˈkeɪndə/"],
        correctIndex: 1,
        explanationAr:
          "في الكلام السريع بتتدمج وتبقى /ˈkaɪndə/ ('kinda').",
      },
    ],
  },
  {
    id: "slang-sl-2",
    slug: "sl-2-work-safe-casual-english",
    track: "slang",
    cefrLevel: "B2",
    orderIndex: 2,
    title: "SL.2 Work-Safe Casual English",
    descriptionAr:
      "هتعرف المصطلحات العامية الخفيفة المسموحة والمحبوبة في اجتماعات الشغل وسلاك، اللي بتخلي علاقتك بالتيم دافية ومهنية في نفس الوقت.",
    grammarFocus: "Work-Safe Idiomatic Expressions in Team Communication",
    grammarExplanationAr:
      "مش كل العامية للشوارع! في 'Work-Safe Casual' ده اللي المديرين والمهندسين في لندن ونيويورك بيستخدموه يومياً: 'touch base', 'on my radar', 'loop someone in', 'good to go'. بيخفف رسمية الإيميل من غير ما يقلل الاحترام.",
    commonMistakesAr:
      "استخدام عامية سوشيال ميديا تقيلة (زي 'bro', 'lowkey', 'vibes are off') في إيميل لعميل كبير أو HR؛ لازم نفرق بين `work_safe` و `casual_only`.",
    ipaFocus: "Connected stress in phrasal chunks: 'loop you IN', 'on my RAdar'",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — touch base",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/touch_2",
      },
      {
        label: "Cambridge — on the radar",
        url: "https://dictionary.cambridge.org/dictionary/english/on-someone-s-radar",
      },
    ],
    youtubeVideoId: "VGzoIww3B5w",
    vocab: [
      {
        term: "touch base",
        ipa: "/tʌtʃ beɪs/",
        meaningAr: "نتابع مع بعض سريعاً / نطمن على المستجدات",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: Let us schedule a brief follow-up meeting. -> Native: Let's touch base on Thursday.",
        exampleEn: "Let's touch base after lunch once you've tested the flow.",
        exampleAr: "خلينا نتواصل سريعاً بعد الغدا أول ما تجرب المسار.",
      },
      {
        term: "loop someone in",
        ipa: "/luːp ˈsʌmwʌn ɪn/",
        meaningAr: "يدخّل حد في الصورة / يضيفه في النقاش",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: Please include Sarah in the email thread. -> Native: Let's loop Sarah in.",
        exampleEn: "I'm going to loop Design in so we agree on the spacing.",
        exampleAr: "هدخّل تيم الديزاين معانا في الصورة عشان نتفق على المسافات.",
      },
      {
        term: "on my radar",
        ipa: "/ɒn maɪ ˈreɪdɑːr/",
        meaningAr: "في بالي / واخد بالي منه ومتابعه",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: I am aware of this pending issue. -> Native: Yep, it's on my radar.",
        exampleEn: "Thanks for flagging the slow query—it's definitely on my radar.",
        exampleAr: "شكراً إنك نبهتني للاستعلام البطيء — أكيد في بالي ومتابعه.",
      },
      {
        term: "heads-up",
        ipa: "/hedz ʌp/",
        meaningAr: "تنبيه مسبق / لفت نظر سريع",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: I would like to inform you in advance. -> Native: Just a quick heads-up!",
        exampleEn: "Quick heads-up: I'll be AFK for an hour at 2 p.m.",
        exampleAr: "تنبيه سريع: هبقى مش قدام الجهاز لمدة ساعة الساعة اتنين.",
      },
    ],
    examples: [
      {
        sentenceEn: "Just giving you a quick heads-up—I looped Priya in before we touch base tomorrow.",
        meaningAr: "بديك تنبيه سريع بس — ضفت بريا في الصورة قبل ما نتابع مع بعض بكرة.",
        contextTag: "slang",
      },
      {
        sentenceEn: "Once QA signs off, we're good to go.",
        meaningAr: "أول ما الـ QA يدي التمام، نبقى جاهزين نطلع.",
        contextTag: "tech",
      },
    ],
    quiz: [
      {
        id: "slang-sl-2-q1",
        question: "You want to inform your team in advance that the staging server will restart at noon. What fits?",
        options: [
          "Just a quick heads-up: staging will restart at noon.",
          "Just a quick touch base: staging will restart at noon.",
          "Just a quick radar: staging will restart at noon.",
          "Yo fam, staging is lowkey dead at noon.",
        ],
        correctIndex: 0,
        explanationAr:
          "'Quick heads-up' تعبير شغلي ودود ومعناه تنبيه مسبق بسيط.",
      },
      {
        id: "slang-sl-2-q2",
        question: "What does 'Let's loop Ahmed in' mean?",
        options: [
          "Remove Ahmed from the channel",
          "Add Ahmed to the conversation or email thread",
          "Put Ahmed in an infinite loop",
          "Cancel Ahmed's meeting",
        ],
        correctIndex: 1,
        explanationAr:
          "'Loop someone in' معناها تدخّل الشخص معاك في الصورة أو الإيميل.",
      },
    ],
  },
  {
    id: "slang-sl-3",
    slug: "sl-3-phrasal-verbs-natives-use",
    track: "slang",
    cefrLevel: "B2",
    orderIndex: 3,
    title: "SL.3 Phrasal Verbs Natives Actually Use",
    descriptionAr:
      "هتستبدل الأفعال اللاتينية الرسمية اللي في الكتب بـ Phrasal Verbs طبيعية بيقولها كل متحدث أصلي في كلامه اليومي وفي الشغل.",
    grammarFocus: "Separable vs Inseparable Phrasal Verbs",
    grammarExplanationAr:
      "أهم قاعدة عملية: لو الـ Phrasal Verb بيتفصل وحطيت ضمير (it, them)، لازم الضمير يتحشر في النص! تقول 'figure it out' ✅ ومينفعش تقول 'figure out it' ❌! نفس الكلام في 'wrap it up', 'pull it off', 'bring it up'.",
    commonMistakesAr:
      "اختيار أفعال تقيلة في الحوار العادي زي 'extinguish the fire' بدل 'put out the fire'، أو 'postpone' بدل 'put off'، وكمان نسيان تحط الضمير في النص ('bring up it' ❌).",
    ipaFocus: "Stress on the particle in phrasal verbs: 'figure it OUT', 'pull it OFF'",
    sourceReferences: [
      {
        label: "British Council — Phrasal verbs",
        url: "https://learnenglish.britishcouncil.org/grammar/b1-b2-grammar/phrasal-verbs",
      },
      {
        label: "Oxford Learner's Dictionaries — figure out",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/figure-out",
      },
    ],
    youtubeVideoId: "dZGf8JY5_ck",
    vocab: [
      {
        term: "figure out",
        ipa: "/ˈfɪɡjər aʊt/",
        meaningAr: "يفهم / يوصل للحل / يفك الشفرة",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: We need to determine the cause. -> Native: We need to figure out what broke.",
        exampleEn: "Give me twenty minutes—I'll figure it out.",
        exampleAr: "اديني عشرين دقيقة — هوصل للحل.",
      },
      {
        term: "pull off",
        ipa: "/pʊl ɒf/",
        meaningAr: "ينجح ينفذ حاجة صعبة رغم الظروف",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: They managed to accomplish the task. -> Native: They actually pulled it off!",
        exampleEn: "Nobody thought we'd ship by Friday, yet we pulled it off.",
        exampleAr: "محدش كان مصدق إننا هنطلع لايف الجمعة، بس عملناها والله.",
      },
      {
        term: "bring up",
        ipa: "/brɪŋ ʌp/",
        meaningAr: "يفتح سيرة موضوع / يطرح نقطة",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: I would like to mention a concern. -> Native: Glad you brought that up.",
        exampleEn: "Let's bring up the pricing question during the retro.",
        exampleAr: "خلينا نفتح موضوع التسعير في اجتماع المراجعة.",
      },
      {
        term: "bail on someone",
        ipa: "/beɪl ɒn/",
        meaningAr: "يخلف معاده ويسيب صحابه في آخر لحظة",
        register: "casual_only",
        region: "US",
        formalContrastEn: "Textbook: He canceled our plans unexpectedly. -> Native: He bailed on us last minute.",
        exampleEn: "Don't bail on coffee tonight—you promised!",
        exampleAr: "اوعى تخلع من القعدة بالليل — انت وعدت!",
      },
    ],
    examples: [
      {
        sentenceEn: "I'm glad you brought it up—I've been trying to figure out that memory spike all week.",
        meaningAr: "كويس إنك فتحت الموضوع — بقالي الأسبوع كله بحاول أفهم سبب قفزة الذاكرة دي.",
        contextTag: "slang",
      },
      {
        sentenceEn: "Wait, you pulled off a zero-downtime migration in one afternoon? Wild!",
        meaningAr: "استنى، إنت قدرت تنقل السيستم من غير ولا ثانية توقف في ضهرية واحدة؟ جامد!",
        contextTag: "slang",
      },
    ],
    quiz: [
      {
        id: "slang-sl-3-q1",
        question: "Which placement of the pronoun 'it' is correct?",
        options: [
          "We'll figure out it tomorrow.",
          "We'll figure it out tomorrow.",
          "We'll it figure out tomorrow.",
          "We'll figuring out it tomorrow.",
        ],
        correctIndex: 1,
        explanationAr:
          "مع الأفعال المركبة القابلة للفصل، الضمير (it/them) لازم ييجي بين الفعل وحرف الجر: 'figure it out'.",
      },
      {
        id: "slang-sl-3-q2",
        question: "What does 'He bailed on us' mean?",
        options: [
          "He paid our dinner bill.",
          "He canceled or didn't show up at the last minute.",
          "He helped us debug.",
          "He gave us a ride home.",
        ],
        correctIndex: 1,
        explanationAr:
          "'Bail on someone' معناها بالعامية المصرية: 'خلع مننا / كنسل في آخر لحظة'.",
      },
    ],
  },
  {
    id: "slang-sl-4",
    slug: "sl-4-connected-speech-fast-reductions",
    track: "slang",
    cefrLevel: "B2",
    orderIndex: 4,
    title: "SL.4 Connected Speech & Fast Reductions",
    descriptionAr:
      "هتكسر حاجز الفهم في الأفلام والبودكاست: هتسمع وتفهم الاختصارات السريعة زي didja و shoulda و lemme و gimme، وتعرف إمتى تستخدمها في الكلام وإمتى ما تكتبهاش.",
    grammarFocus: "Spoken Reductions, Elision & Palatalization",
    grammarExplanationAr:
      "الأمريكان والبريطانيين في الكلام السريع مبيقولوش 'Did you eat?' كلمة بكلمة؛ صوت /d/ مع /j/ بيدمجوا لصوت /dʒ/ فتسمعها 'Didja eat?' /ˈdɪdʒə/. وبنفس الطريقة 'let me' -> 'lemme'، 'give me' -> 'gimme'، 'should have' -> 'shoulda'. مهمة جداً لودنك، بس متكتبهاش في إيميلات الشغل!",
    commonMistakesAr:
      "إنك تحاول تفك كل كلمة في البودكاست بنطق القاموس فتضيع الجملة، أو العكس إنك تكتب 'gonna / wanna / shoulda' جوه مقال آيلتس أو بريد عميل ❌.",
    ipaFocus: "/d/ + /j/ -> /dʒ/ ('didja', 'wouldja'), /t/ + /j/ -> /tʃ/ ('gotcha', 'whatcha')",
    sourceReferences: [
      {
        label: "BBC Learning English — Connected speech",
        url: "https://www.bbc.co.uk/learningenglish/english/features/pronunciation/connected-speech",
      },
      {
        label: "Oxford Learner's Dictionaries — gonna / wanna",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/gonna",
      },
    ],
    youtubeVideoId: "Dccagre5hVk",
    vocab: [
      {
        term: "didja (did you)",
        ipa: "/ˈdɪdʒə/",
        meaningAr: "هل إنت...؟ (هو إنت لحقت...؟)",
        register: "casual_only",
        region: "US",
        formalContrastEn: "Textbook: Did you see the new release? -> Native: Didja see the new release?",
        exampleEn: "Didja check if the tests passed before logging off?",
        exampleAr: "هو إنت بصيت لو الاختبارات عدت قبل ما تقفل؟",
      },
      {
        term: "shoulda (should have)",
        ipa: "/ˈʃʊdə/",
        meaningAr: "كان المفروض / يا ريتني كنت...",
        register: "casual_only",
        region: "Both",
        formalContrastEn: "Textbook: I should have taken a screenshot. -> Native: Man, I shoulda taken a screenshot!",
        exampleEn: "I shoulda brought my charger—my battery's at 4%.",
        exampleAr: "يا ريتني جبت الشاحن — البطارية 4%.",
      },
      {
        term: "lemme (let me)",
        ipa: "/ˈlemi/",
        meaningAr: "خليني / استنى أشوف",
        register: "casual_only",
        region: "US",
        formalContrastEn: "Textbook: Allow me to verify that. -> Native: Lemme check that real quick.",
        exampleEn: "Lemme share my screen so you can see the glitch.",
        exampleAr: "خليني أشير الشاشة عشان تشوف الجليتش.",
      },
      {
        term: "gimme (give me)",
        ipa: "/ˈɡɪmi/",
        meaningAr: "اديني / هات",
        register: "casual_only",
        region: "Both",
        formalContrastEn: "Textbook: Please give me a moment. -> Native: Gimme a sec.",
        exampleEn: "Gimme two minutes to reboot and I'll jump right back in.",
        exampleAr: "اديني دقيقتين أرستر الجهاز وهرجعلك حالاً.",
      },
    ],
    examples: [
      {
        sentenceEn: "Whatcha working on? Lemme take a look—oh, I shoulda caught that earlier!",
        meaningAr: "شغال في إيه؟ خليني أبص بصة — ياه، كان المفروض أخد بالي من دي بدري!",
        contextTag: "slang",
      },
      {
        sentenceEn: "Didja hear? They're shipping dark mode tomorrow.",
        meaningAr: "سمعت؟ هيطلعوا الدارك مود بكرة.",
        contextTag: "slang",
      },
    ],
    quiz: [
      {
        id: "slang-sl-4-q1",
        question: "What full phrase is hidden inside 'Couldja pass me the mic?'",
        options: [
          "Could you",
          "Could I",
          "Could they",
          "Would I",
        ],
        correctIndex: 0,
        explanationAr:
          "صوت /d/ في آخر could مع /j/ في أول you بيدمجوا لصوت /dʒ/ فبتتنطق 'couldja'.",
      },
      {
        id: "slang-sl-4-q2",
        question: "Where should you NEVER write 'shoulda' or 'gimme'?",
        options: [
          "Texting a close friend",
          "In an IELTS essay or client proposal",
          "Movie dialogue subtitles",
          "Voice notes to a buddy",
        ],
        correctIndex: 1,
        explanationAr:
          "الاختصارات دي للنطق الطبيعي والرسائل الودودة جداً بين الصحاب، مش للكتابة المهنية أو الأكاديمية.",
      },
    ],
  },
  {
    id: "slang-sl-5",
    slug: "sl-5-us-vs-uk-everyday-slang",
    track: "slang",
    cefrLevel: "B2",
    orderIndex: 5,
    title: "SL.5 US vs. UK Everyday Slang",
    descriptionAr:
      "هتفهم وتربط أشهر التعبيرات اليومية في أمريكا قصاد بريطانيا — من غير ترجمة حرفية، بالمعنى المقابل اللي بنقوله في شوارع مصر!",
    grammarFocus: "Regional Lexical Equivalents (US vs UK Colloquial Register)",
    grammarExplanationAr:
      "كتير من المصريين بيتعاملوا مع تيمات في أمريكا وأوروبا/لندن في نفس الوقت. تعرف إيه المقابل بيخليك تفهم النكتة والانطباع فوراً: الأمريكي يقول 'I'm beat' والبريطاني يقول 'I'm knackered' (الاتنين = هلكان / مضغوط ع الآخر)؛ الأمريكي يقول 'sketchy' والبريطاني يقول 'dodgy' (= مش مريح/مريب).",
    commonMistakesAr:
      "ترجمة التعبيرات دي حرفياً! 'Cheers mate' مش معناها 'نخبك' هنا، دي معناها 'تسلم يا صاحبي / شكراً'! و 'bloody' في بريطانيا توكيد عامي مينفعش في الشغل.",
    ipaFocus: "US rhotic /r/ in 'for sure' vs UK non-rhotic 'cheers mate' /tʃɪəz meɪt/",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — knackered",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/knackered",
      },
      {
        label: "Cambridge — dodgy",
        url: "https://dictionary.cambridge.org/dictionary/english/dodgy",
      },
    ],
    youtubeVideoId: "NMujsEzXjtA",
    vocab: [
      {
        term: "No biggie / Cheers mate",
        ipa: "/nəʊ ˈbɪɡi/ vs /tʃɪəz meɪt/",
        meaningAr: "بسيطة ولا يهمك (US) / تسلم يا صاحبي أو العفو (UK)",
        register: "casual_only",
        region: "Both",
        formalContrastEn: "Textbook: It is no trouble at all. -> US: No biggie! / UK: Cheers mate, no worries.",
        exampleEn: "Sorry for the late ping! — No biggie, happens to all of us.",
        exampleAr: "آسف على المسج المتأخرة! — ولا يهمك يا عم، بتحصلنا كلنا.",
      },
      {
        term: "I'm beat / I'm knackered",
        ipa: "/aɪm biːt/ vs /aɪm ˈnækərd/",
        meaningAr: "أنا ميت من التعب / هلكان حرفياً",
        register: "casual_only",
        region: "Both",
        formalContrastEn: "Textbook: I am extremely fatigued. -> US: I'm beat. / UK: I'm knackered.",
        exampleEn: "After six hours of live debugging, I'm completely knackered.",
        exampleAr: "بعد ست ساعات ديباج لايف، أنا ميت من التعب حرفياً.",
      },
      {
        term: "sketchy / dodgy",
        ipa: "/ˈsketʃi/ vs /ˈdɒdʒi/",
        meaningAr: "مريب / مش مريح / تحسه مضروب",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: This dependency seems unreliable. -> US: Looks sketchy. / UK: Looks a bit dodgy.",
        exampleEn: "That unmaintained npm package looks pretty sketchy—let's skip it.",
        exampleAr: "مكتبة الـ npm المهجورة دي شكلها مش مريح خالص — فكك منها.",
      },
      {
        term: "my bad",
        ipa: "/maɪ bæd/",
        meaningAr: "غلطتي أنا / معلش حقك عليا",
        register: "work_safe",
        region: "US",
        formalContrastEn: "Textbook: Please accept my apologies for the error. -> Native: Oh, my bad!",
        exampleEn: "My bad—I forgot to unmute myself for the first ten seconds.",
        exampleAr: "معلش غلطتي — نسيت أفتح المايك في أول عشر ثواني.",
      },
    ],
    examples: [
      {
        sentenceEn: "US: My bad, that script was sketchy—no biggie, I'm beat anyway, let's fix it tomorrow.",
        meaningAr: "أمريكي: حقك عليا السكربت كان مريب — بسيطة ولا يهمك، كده كده أنا هلكان، نصلحه بكرة.",
        contextTag: "slang",
      },
      {
        sentenceEn: "UK: Cheers mate, that Wi-Fi looked a bit dodgy and I'm knackered.",
        meaningAr: "بريطاني: تسلم يا صاحبي، الواي فاي ده كان باين عليه بعافية وأنا ميت من التعب.",
        contextTag: "slang",
      },
    ],
    quiz: [
      {
        id: "slang-sl-5-q1",
        question: "A British colleague says 'I'm knackered.' What are they telling you?",
        options: [
          "They are extremely tired.",
          "They are furious with you.",
          "They got promoted.",
          "They are hungry.",
        ],
        correctIndex: 0,
        explanationAr:
          "'Knackered' في الإنجليزي البريطاني العامي معناها هلكان / تعبان جداً (زي 'beat' في الأمريكي).",
      },
      {
        id: "slang-sl-5-q2",
        question: "Which pair shares the meaning 'suspicious / unreliable'?",
        options: [
          "beat / knackered",
          "sketchy / dodgy",
          "cheers / my bad",
          "biggie / mate",
        ],
        correctIndex: 1,
        explanationAr:
          "الأمريكان بيقولوا 'sketchy' والبريطانيين بيقولوا 'dodgy' على الحاجة اللي شكلها مريب أو شغلها أي كلام.",
      },
    ],
  },
  {
    id: "slang-sl-6",
    slug: "sl-6-idioms-movies-podcasts-tech",
    track: "slang",
    cefrLevel: "C1",
    orderIndex: 6,
    title: "SL.6 Idioms in Movies, Podcasts & Tech Banter",
    descriptionAr:
      "هتجمع تعبيرات البودكاست والأفلام وهزار المطورين (Tech Banter) اللي بتتقال في الحوارات السريعة، وتعرف معناها الشعبي الحقيقي وإمتى تستعملها.",
    grammarFocus: "High-Frequency Pop Culture & Tech-Banter Idioms",
    grammarExplanationAr:
      "في البودكاستس وفضفضة المطورين، الأفكار بتتعبر بصور سريعة: 'rabbit hole' (دوامة تغرق فيها)، 'ballpark' (رقم تقريبي)، 'silver bullet' (حل سحري لكل حاجة)، 'yak shaving' (تضيع وقت في تظبيط حاجات فرعية قبل المهمة الأساسية). معرفتها بتخليك تضحك وتشارك في الهزار بسلاسة.",
    commonMistakesAr:
      "ترجمة التعبيرات دي كلمة بكلمة ('rabbit hole' مش حفرة أرنب، معناها دوامة بحث ملهاش آخر!) أو استخدام مصطلحات Tech Banter مع ناس بره المجال من غير سياق.",
    ipaFocus: "Playful pitch contrast on punchlines and tech idioms",
    sourceReferences: [
      {
        label: "Oxford Learner's Dictionaries — rabbit hole",
        url: "https://www.oxfordlearnersdictionaries.com/definition/english/rabbit-hole",
      },
      {
        label: "Cambridge — ballpark figure",
        url: "https://dictionary.cambridge.org/dictionary/english/ballpark-figure",
      },
    ],
    youtubeVideoId: "l69yZ5xabbo",
    vocab: [
      {
        term: "go down a rabbit hole",
        ipa: "/ɡəʊ daʊn ə ˈræbɪt həʊl/",
        meaningAr: "يسرح ويغرق في دوامة تفاصيل ملهاش آخر",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: I spent excessive time researching a minor detail. -> Native: I went down a rabbit hole.",
        exampleEn: "I went down a three-hour rabbit hole optimizing Webpack configs.",
        exampleAr: "سرحت تلات ساعات في دوامة تظبيط إعدادات Webpack.",
      },
      {
        term: "ballpark figure",
        ipa: "/ˈbɔːlpɑːrk ˈfɪɡjər/",
        meaningAr: "رقم تقريبي / تقدير كروكي",
        register: "work_safe",
        region: "US",
        formalContrastEn: "Textbook: Could you provide an approximate estimate? -> Native: Give me a ballpark figure.",
        exampleEn: "Just give me a ballpark—are we talking two days or two weeks?",
        exampleAr: "اديني تقدير كروكي كده — بنتكلم في يومين ولا أسبوعين؟",
      },
      {
        term: "silver bullet",
        ipa: "/ˈsɪlvər ˈbʊlɪt/",
        meaningAr: "حل سحري بيحل كل المشاكل بضربة واحدة",
        register: "work_safe",
        region: "Both",
        formalContrastEn: "Textbook: Microservices are not a universal solution. -> Native: Microservices aren't a silver bullet.",
        exampleEn: "AI code review helps, though it's definitely no silver bullet.",
        exampleAr: "مراجعة الكود بالذكاء الاصطناعي بتساعد، بس أكيد مش حل سحري لكل حاجة.",
      },
      {
        term: "bomb (an interview/talk)",
        ipa: "/bɒm/",
        meaningAr: "يعك الدنيا خالص / يجيب العيد في مقابلة أو عرض",
        register: "casual_only",
        region: "US",
        formalContrastEn: "Textbook: I performed poorly in the interview. -> Native: I totally bombed that interview.",
        exampleEn: "I thought I bombed the system design round, yet they called me back!",
        exampleAr: "كنت فاكر إني جبت العيد في جولة السيستم ديزاين، بس رجعوا كلموني تاني!",
      },
    ],
    examples: [
      {
        sentenceEn: "Don't go down a CSS rabbit hole—give me a ballpark on when the form will be ready.",
        meaningAr: "متسرحش في دوامة الـ CSS — اديني رقم تقريبي الفورم هتخلص إمتى.",
        contextTag: "slang",
      },
      {
        sentenceEn: "Thought I'd bomb the podcast interview, but once we started chatting it felt effortless.",
        meaningAr: "كنت فاكر هجيب العيد في حلقة البودكاست، بس أول ما اتكلمنا الموضوع بقى سهل جداً.",
        contextTag: "slang",
      },
    ],
    quiz: [
      {
        id: "slang-sl-6-q1",
        question: "What does 'Give me a ballpark figure' mean?",
        options: [
          "Book tickets for a baseball game",
          "Provide a rough, approximate estimate",
          "Calculate down to the exact cent",
          "Draw a bar chart",
        ],
        correctIndex: 1,
        explanationAr:
          "'Ballpark figure' معناها رقم تقريبي في المضمون من غير حسابات دقيقة.",
      },
      {
        id: "slang-sl-6-q2",
        question: "If a developer says 'I went down a rabbit hole', what happened?",
        options: [
          "They went hiking.",
          "They got sucked into a deep, distracting chain of details.",
          "They deleted the repo.",
          "They finished early.",
        ],
        correctIndex: 1,
        explanationAr:
          "الدخول في 'rabbit hole' يعني اتشديت جوه تفاصيل متشعبة ضيعت فيها وقت طويل.",
      },
    ],
  },
];

export const ALL_SEED_UNITS: CurriculumUnitDto[] = [
  ...CURRICULUM_GENERAL_UNITS,
  ...BUSINESS_TECH_UNITS,
  ...NATIVE_SLANG_UNITS,
  ...EXPRESSION_UNITS,
];
