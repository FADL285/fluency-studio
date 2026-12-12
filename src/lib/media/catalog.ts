import type {
  MediaItemDto,
  PodcastFeedSource,
  YouTubeChannelSource,
} from "@/lib/media/types";

export const CURATED_PODCAST_FEEDS: PodcastFeedSource[] = [
  {
    id: "feed-easy-stories",
    title: "Easy Stories in English",
    accent: "UK",
    cefrRange: "A2–B2",
    focus: "Graded British storytelling for effortless listening without subtitles",
    rssUrl: "https://feeds.megaphone.fm/GLSS2276105381",
  },
  {
    id: "feed-culips",
    title: "Culips English Podcast",
    accent: "US/CA",
    cefrRange: "B1–B2",
    focus: "Natural everyday North American conversations slowed just enough for B1–B2 bridges",
    rssUrl: "https://esl.culips.com/feed/podcast/",
  },
  {
    id: "feed-bbc-6-minute",
    title: "BBC 6 Minute English",
    accent: "UK",
    cefrRange: "B1–B2",
    focus: "Topical 6-minute debates with everyday British expressions",
    rssUrl: "https://podcasts.files.bbci.co.uk/p02pc9tn.rss",
  },
  {
    id: "feed-bbc-tews",
    title: "BBC The English We Speak",
    accent: "UK",
    cefrRange: "B1–C1",
    focus: "3-minute deep dives into modern British idioms & slang",
    rssUrl: "https://podcasts.files.bbci.co.uk/p02pc9zn.rss",
  },
  {
    id: "feed-all-ears",
    title: "All Ears English",
    accent: "US",
    cefrRange: "B1–C1",
    focus: "Natural American small talk, idioms & workplace connection",
    rssUrl: "https://feeds.megaphone.fm/all-ears-english",
  },
  {
    id: "feed-ielts-energy",
    title: "IELTS Energy English",
    accent: "US",
    cefrRange: "B2–C2",
    focus: "Band 7–9 Listening & Speaking strategies from former examiners",
    rssUrl: "https://feeds.megaphone.fm/IELTS-Energy",
  },
  {
    id: "feed-lukes-english",
    title: "Luke's English Podcast",
    accent: "UK",
    cefrRange: "B2–C2",
    focus: "Unscripted long-form British humor, accents & real banter",
    rssUrl: "https://feeds.acast.com/public/shows/62b0ada25c7ea10012f541cb",
  },
  {
    id: "feed-syntax-fm",
    title: "Syntax.fm",
    accent: "US/CA",
    cefrRange: "B2–C2",
    focus: "Frontend & full-stack engineering banter with real tech idioms",
    rssUrl: "https://feed.syntax.fm/rss",
  },
  {
    id: "feed-shoptalk",
    title: "ShopTalk Show",
    accent: "US",
    cefrRange: "B2–C2",
    focus: "Web architecture, CSS craft & async team problem-solving",
    rssUrl: "https://shoptalkshow.com/feed/podcast/default-podcast/",
  },
  {
    id: "feed-changelog",
    title: "The Changelog",
    accent: "US",
    cefrRange: "B2–C2",
    focus: "Senior engineering leadership, architecture tradeoffs & open source",
    rssUrl: "https://changelog.com/podcast/feed",
  },
];

export const CURATED_YOUTUBE_CHANNELS: YouTubeChannelSource[] = [
  {
    id: "yt-rachels-english",
    name: "Rachel's English",
    handle: "@rachelsenglish",
    accent: "US",
    cefrRange: "B1–C2",
    bestUsedFor: "American English reductions, linking & mouth placement",
    sampleVideoId: "VGzoIww3B5w",
  },
  {
    id: "yt-hadar-shemesh",
    name: "Hadar Shemesh",
    handle: "@hadar.shemesh",
    accent: "US",
    cefrRange: "B1–C2",
    bestUsedFor: "Speech rhythm, connected speech & pronunciation clarity",
    sampleVideoId: "l69yZ5xabbo",
  },
  {
    id: "yt-bbc-learning",
    name: "BBC Learning English",
    handle: "@bbclearningenglish",
    accent: "UK",
    cefrRange: "A2–C1",
    bestUsedFor: "Grammar masterclasses, news English & crisp UK listening",
    sampleVideoId: "GiI3wjFWSXQ",
  },
  {
    id: "yt-english-with-lucy",
    name: "English with Lucy",
    handle: "@EnglishwithLucy",
    accent: "UK",
    cefrRange: "B1–C2",
    bestUsedFor: "Modern British RP pronunciation, phrasal verbs & C1 nuance",
    sampleVideoId: "1Zq4b2v8SZI",
  },
  {
    id: "yt-vanessa",
    name: "Speak English With Vanessa",
    handle: "@SpeakEnglishWithVanessa",
    accent: "US",
    cefrRange: "A2–B2",
    bestUsedFor: "Relaxed everyday American family & small-talk immersion",
    sampleVideoId: "Dccagre5hVk",
  },
  {
    id: "yt-mmmenglish",
    name: "mmmEnglish",
    handle: "@mmmEnglish_Emma",
    accent: "AU",
    cefrRange: "B1–C1",
    bestUsedFor: "Imitation shadowing technique & practical phrasal verbs",
    sampleVideoId: "dZGf8JY5_ck",
  },
  {
    id: "yt-tv-series",
    name: "Learn English With TV Series",
    handle: "@LearnEnglishWithTVSeries",
    accent: "US",
    cefrRange: "B1–C1",
    bestUsedFor: "Decoding fast movie & sitcom dialogue without subtitles",
    sampleVideoId: "NMujsEzXjtA",
  },
  {
    id: "yt-ielts-advantage",
    name: "IELTS Advantage",
    handle: "@Ieltsadvantage",
    accent: "UK",
    cefrRange: "B2–C2",
    bestUsedFor: "Band 8+ Speaking & Writing strategy breakdowns",
    sampleVideoId: "4nrG6SHM-rY",
  },
  {
    id: "yt-ted-ed",
    name: "TED-Ed",
    handle: "@TEDEd",
    accent: "Global",
    cefrRange: "B2–C2",
    bestUsedFor: "Academic storytelling & IELTS Listening readiness",
    sampleVideoId: "Ytr28t5VzAs",
  },
];

const SEED_CREATED_AT = "2026-05-01T09:00:00.000Z";

export const SEEDED_MEDIA_ITEMS: MediaItemDto[] = [
  {
    id: "media-rachel-fast-speech",
    title: "Rachel's English — Decoding Fast American Connected Speech",
    sourceType: "youtube",
    sourceUrl: "https://www.youtube.com/watch?v=VGzoIww3B5w",
    youtubeVideoId: "VGzoIww3B5w",
    audioUrl: null,
    durationSec: 210,
    cefrLevel: "B2",
    accent: "US",
    creatorName: "Fluency Studio Practice Drill (Rachel's English style)",
    tags: ["connected-speech", "reductions", "movies", "us-accent"],
    thumbnailUrl: "https://i.ytimg.com/vi/VGzoIww3B5w/hqdefault.jpg",
    createdAt: SEED_CREATED_AT,
    segments: [
      {
        id: "rachel-seg-1",
        segmentIndex: 0,
        startSec: 0,
        endSec: 12,
        textEn:
          "Did you notice how Americans sound like they're gonna skip half the words when they talk fast?",
        translationAr:
          "لاحظت إزاي الأمريكان بيبان كأنهم هيطيروا نص الكلام لما بيتكلموا بسرعة؟",
        vocabHighlights: ["did you", "gonna"],
      },
      {
        id: "rachel-seg-2",
        segmentIndex: 1,
        startSec: 12,
        endSec: 25,
        textEn:
          "Let me break down why you wanna train your ear on weak forms before watching movies without subtitles.",
        translationAr:
          "خليني أشرحلك ليه محتاج تمرّن ودنك على الكلمات المخففة قبل ما تتفرج على أفلام من غير ترجمة.",
        vocabHighlights: ["let me", "wanna"],
      },
      {
        id: "rachel-seg-3",
        segmentIndex: 2,
        startSec: 25,
        endSec: 39,
        textEn:
          "I would've missed the whole punchline in that scene if I hadn't slowed down to figure out the linking.",
        translationAr:
          "كنت هفوّت الإفيه كله في المشهد ده لو ما هديتش السرعة عشان أفهم ربط الكلمات ببعض.",
        vocabHighlights: ["would've", "figure out"],
      },
      {
        id: "rachel-seg-4",
        segmentIndex: 3,
        startSec: 39,
        endSec: 52,
        textEn:
          "Function words like 'of', 'for', and 'to' kind of shrink into tiny schwa sounds between stressed verbs.",
        translationAr:
          "الكلمات الوظيفية زي of و for و to بتكش شوية وتتحول لأصوات شوا صغيرة جداً بين الأفعال المتشدد عليها.",
        vocabHighlights: ["kind of"],
      },
      {
        id: "rachel-seg-5",
        segmentIndex: 4,
        startSec: 52,
        endSec: 65,
        textEn:
          "Once you shadow five sentences a day, your brain starts to catch 'should've' and 'gotta' automatically.",
        translationAr:
          "أول ما تتمرن shadowing على خمس جمل في اليوم، مخك بيبدأ يلقط should've و gotta لوحده.",
        vocabHighlights: ["should've", "gotta"],
      },
      {
        id: "rachel-seg-6",
        segmentIndex: 5,
        startSec: 65,
        endSec: 78,
        textEn:
          "Don't cut corners on ear training — give it ten focused minutes and you'll feel the shift right away.",
        translationAr:
          "بلاش تكروت تدريب السمع — اديله عشر دقايق بتركيز وهتحس بالفرق فوراً.",
        vocabHighlights: ["cut corners"],
      },
    ],
    comprehensionCheck: [
      {
        id: "rachel-q1",
        type: "comprehension",
        question: "Why do native speakers seem to 'skip' words in fast speech?",
        options: [
          "They delete all verbs in casual conversation.",
          "They shrink function words into quick weak forms and link adjacent sounds.",
          "They only use slang instead of standard grammar.",
          "They avoid stressing nouns and main verbs.",
        ],
        correctIndex: 1,
        explanationAr:
          "الأمريكان مش بيحذفوا الأفعال، هما بيخففوا الكلمات الوظيفية زي of و for و to لأصوات شوا قصيرة وبيربطوها بالكلمة اللي جنبها.",
      },
      {
        id: "rachel-q2",
        type: "gap_fill",
        question: "Complete the reduction: 'I _____ missed the punchline if I hadn't slowed down.'",
        options: ["would of", "would've", "am gonna", "didja"],
        correctIndex: 1,
        explanationAr:
          "في الكلام السريع would've بتتسمع زي woulda، لكن في الكتابة الصح لازم تبقى would've (أو would have) مش would of.",
      },
      {
        id: "rachel-q3",
        type: "vocab",
        question: "What does 'figure out' mean in segment 3?",
        options: [
          "To give up quickly",
          "To work out and understand something",
          "To skip an episode",
          "To mute the subtitles",
        ],
        correctIndex: 1,
        explanationAr:
          "تعبير figure out معناه يكتشف السبب أو يفهم حاجة كانت مش واضحة.",
      },
    ],
  },
  {
    id: "media-bbc-6min-procrastination",
    title: "BBC 6 Minute English — Why We Put Off Hard Tasks",
    sourceType: "podcast",
    sourceUrl: "https://www.bbc.co.uk/learningenglish/english/features/6-minute-english",
    youtubeVideoId: null,
    audioUrl: null,
    durationSec: 360,
    cefrLevel: "B2",
    accent: "UK",
    creatorName: "Fluency Studio Practice Drill (BBC 6 Minute style)",
    tags: ["bbc", "uk-accent", "psychology", "ielts-listening"],
    thumbnailUrl: null,
    createdAt: SEED_CREATED_AT,
    segments: [
      {
        id: "bbc-seg-1",
        segmentIndex: 0,
        startSec: 0,
        endSec: 14,
        textEn:
          "Welcome to 6 Minute English. Today we're asking why we sort of put off tasks we know we should've started hours ago.",
        translationAr:
          "أهلاً بيكم في 6 Minute English. النهاردة بنسأل ليه بنأجل المهام اللي عارفين إننا كان المفروض نبدأها من ساعات.",
        vocabHighlights: ["sort of", "should've", "put off"],
      },
      {
        id: "bbc-seg-2",
        segmentIndex: 1,
        startSec: 14,
        endSec: 28,
        textEn:
          "Psychologists used to think procrastination was pure laziness, whereas now they figure out it's actually emotion regulation.",
        translationAr:
          "علماء النفس زمان كانوا فاكرين التسويف كسل صافي، بينما دلوقتي اكتشفوا إنه في الحقيقة تنظيم للمشاعر.",
        vocabHighlights: ["used to", "figure out"],
      },
      {
        id: "bbc-seg-3",
        segmentIndex: 2,
        startSec: 28,
        endSec: 42,
        textEn:
          "When you feel swamped by a vague project, your brain treats the discomfort like a threat and looks for a cup of tea instead.",
        translationAr:
          "لما تحس إنك مضغوط ومغرق بمشروع مش واضح، مخك بيتعامل مع التوتر كأنه خطر وبيدوّر على كوباية شاي بدل الشغل.",
        vocabHighlights: ["swamped", "cup of"],
      },
      {
        id: "bbc-seg-4",
        segmentIndex: 3,
        startSec: 42,
        endSec: 56,
        textEn:
          "You don't have to finish the whole thing tonight; just break the bottleneck into a tiny five-minute first step.",
        translationAr:
          "مش لازم تخلّص الموضوع كله الليلة؛ بس اكسر عنق الزجاجة بخطوة أولى صغنتوتة تاخد خمس دقايق.",
        vocabHighlights: ["have to", "bottleneck"],
      },
      {
        id: "bbc-seg-5",
        segmentIndex: 4,
        startSec: 56,
        endSec: 70,
        textEn:
          "Barring an urgent family call, protecting that tiny block of focus builds momentum far faster than waiting for inspiration.",
        translationAr:
          "ما لم تحصل مكالمة عائلية طارئة، المحافظة على مساحة التركيز الصغيرة دي بتبني اندفاع أسرع بكتير من انتظار الإلهام.",
        vocabHighlights: ["barring"],
      },
    ],
    comprehensionCheck: [
      {
        id: "bbc-q1",
        type: "comprehension",
        question: "According to modern psychologists in the clip, what drives procrastination?",
        options: [
          "Managing uncomfortable emotions rather than pure laziness",
          "Drinking too much tea during work",
          "Lack of calendar reminders",
          "Working only five minutes a day",
        ],
        correctIndex: 0,
        explanationAr:
          "المقطع بيوضح إن التسويف سببه تجنّب المشاعر المزعجة زي التوتر أو الغموض، مش مجرد كسل.",
      },
      {
        id: "bbc-q2",
        type: "vocab",
        question: "What does 'swamped' mean in 'When you feel swamped by a vague project'?",
        options: [
          "Completely relaxed",
          "Overwhelmed with too much to handle",
          "Finished early",
          "Confident about every detail",
        ],
        correctIndex: 1,
        explanationAr:
          "كلمة swamped معناها مضغوط وغرقان مهام ومش ملاحق.",
      },
      {
        id: "bbc-q3",
        type: "gap_fill",
        question: "Which formal word means 'unless there is' in segment 5?",
        options: ["Barring", "Swamped", "Sort of", "Used to"],
        correctIndex: 0,
        explanationAr:
          "كلمة barring معناها 'باستثناء لو حصل' أو 'ما لم يحدث'، وممتازة في الـ IELTS.",
      },
    ],
  },
  {
    id: "media-syntax-frontend-bottleneck",
    title: "Syntax.fm — Isolating Frontend Bottlenecks & Ship Calmly",
    sourceType: "podcast",
    sourceUrl: "https://syntax.fm/",
    youtubeVideoId: null,
    audioUrl: null,
    durationSec: 285,
    cefrLevel: "C1",
    accent: "US",
    creatorName: "Fluency Studio Practice Drill (Syntax.fm style)",
    tags: ["tech", "frontend", "standup", "c1-banter"],
    thumbnailUrl: null,
    createdAt: SEED_CREATED_AT,
    segments: [
      {
        id: "syntax-seg-1",
        segmentIndex: 0,
        startSec: 0,
        endSec: 13,
        textEn:
          "Alright, let's cut to the chase: did you see why hydration felt kind of sluggish on mobile yesterday?",
        translationAr:
          "طيب، خلينا ندخل في المفيد: شفت ليه الـ hydration كان حاسس بتقل شوية على الموبايل امبارح؟",
        vocabHighlights: ["cut to the chase", "did you", "kind of"],
      },
      {
        id: "syntax-seg-2",
        segmentIndex: 1,
        startSec: 13,
        endSec: 27,
        textEn:
          "Totally — we were gonna lazy-load the chart bundle, and we probably should've profiled the main thread first.",
        translationAr:
          "جداً — كنا هنعمل lazy-load لحزمة الـ chart، واحتمال كان المفروض نقيس أداء الـ main thread الأول.",
        vocabHighlights: ["gonna", "should've"],
      },
      {
        id: "syntax-seg-3",
        segmentIndex: 2,
        startSec: 27,
        endSec: 41,
        textEn:
          "Once we ran a flamegraph, it was pretty obvious the third-party analytics script was the real bottleneck.",
        translationAr:
          "أول ما شغلنا الـ flamegraph، بان بوضوح إن سكريبت التحليلات الخارجي هو عنق الزجاجة الحقيقي.",
        vocabHighlights: ["bottleneck"],
      },
      {
        id: "syntax-seg-4",
        segmentIndex: 3,
        startSec: 41,
        endSec: 55,
        textEn:
          "We don't wanna play it by ear right before Friday's deploy, so let me push a clean PR with a regression check.",
        translationAr:
          "مش عايزين نمشيها حسب الظروف قبل إطلاق الجمعة مباشرة، فخليني أرفع PR نضيف ومعاه فحص للـ regression.",
        vocabHighlights: ["wanna", "play it by ear", "let me"],
      },
      {
        id: "syntax-seg-5",
        segmentIndex: 4,
        startSec: 55,
        endSec: 69,
        textEn:
          "Yeah, I would've spent half the sprint guessing if we hadn't sat down to figure out the trace together.",
        translationAr:
          "أيوه، كنت هضيع نص السبرينت بخمّن لو ما كناش قعدنا نفك شفرة الـ trace سوا.",
        vocabHighlights: ["would've", "figure out"],
      },
    ],
    comprehensionCheck: [
      {
        id: "syntax-q1",
        type: "comprehension",
        question: "What turned out to be the real performance bottleneck?",
        options: [
          "The CSS typography tokens",
          "A third-party analytics script blocking the main thread",
          "The database migration script",
          "The mobile navigation drawer",
        ],
        correctIndex: 1,
        explanationAr:
          "لما شافوا الـ flamegraph اكتشفوا إن سكريبت الـ third-party analytics هو اللي عامل bottleneck.",
      },
      {
        id: "syntax-q2",
        type: "vocab",
        question: "Why does the speaker say 'let's cut to the chase'?",
        options: [
          "To cancel the Friday deployment",
          "To skip small talk and focus straight on the core issue",
          "To split a pull request into smaller files",
          "To pause the sprint retrospective",
        ],
        correctIndex: 1,
        explanationAr:
          "تعبير cut to the chase معناه ندخل في صلب الموضوع علطول من غير مقدمات.",
      },
      {
        id: "syntax-q3",
        type: "gap_fill",
        question: "Complete the idiom: 'We don't wanna _____ right before Friday's deploy.'",
        options: ["play it by ear", "cut corners", "barring out", "figure up"],
        correctIndex: 0,
        explanationAr:
          "تعبير play it by ear معناه نمشي الأمور حسب الظروف من غير خطة ثابتة، وده مخاطرة قبل الـ deploy.",
      },
    ],
  },
  {
    id: "media-british-council-resilient-teams",
    title: "British Council Tech Essay — Calm Engineering Under Pressure",
    sourceType: "article",
    sourceUrl: "https://learnenglish.britishcouncil.org/",
    youtubeVideoId: null,
    audioUrl: null,
    durationSec: 240,
    cefrLevel: "B2",
    accent: "UK",
    creatorName: "Fluency Studio Practice Drill (British Council essay style)",
    tags: ["article", "ielts-reading", "workplace", "resilience"],
    thumbnailUrl: null,
    createdAt: SEED_CREATED_AT,
    segments: [
      {
        id: "bc-seg-1",
        segmentIndex: 0,
        startSec: 0,
        endSec: 15,
        textEn:
          "Modern engineering teams rarely struggle because they lack talent; they stumble when urgent requests leave everyone swamped.",
        translationAr:
          "فِرق الهندسة الحديثة نادراً ما بتتعثر عشان نقص المهارة؛ بتتعثر لما الطلبات العاجلة تخلّي الكل غرقان شغل ومش ملاحق.",
        vocabHighlights: ["swamped"],
      },
      {
        id: "bc-seg-2",
        segmentIndex: 1,
        startSec: 15,
        endSec: 30,
        textEn:
          "When deadlines tighten, leaders have to protect deep work instead of letting reactive chats become a daily bottleneck.",
        translationAr:
          "لما المواعيد النهائية تضيق، القادة لازم يحموا وقت التركيز العميق بدل ما شاتات الطوارئ تتحول لعنق زجاجة يومي.",
        vocabHighlights: ["have to", "bottleneck"],
      },
      {
        id: "bc-seg-3",
        segmentIndex: 2,
        startSec: 30,
        endSec: 45,
        textEn:
          "Teams that cut corners on documentation often discover they should've spent twenty minutes writing down key decisions.",
        translationAr:
          "الفِرق اللي بتستسهل وتكروت التوثيق غالباً بتكتشف إنهم كان المفروض ياخدوا عشرين دقيقة يكتبوا فيها القرارات المهمة.",
        vocabHighlights: ["cut corners", "should've"],
      },
      {
        id: "bc-seg-4",
        segmentIndex: 3,
        startSec: 45,
        endSec: 60,
        textEn:
          "Barring unforeseen outages, a predictable weekly cadence lets engineers figure out complex problems without burning out.",
        translationAr:
          "ما لم تحصل أعطال غير متوقعة، الإيقاع الأسبوعي الثابت بيخلّي المهندسين يحلوا مشاكل معقدة من غير ما يتحرقوا.",
        vocabHighlights: ["barring", "figure out"],
      },
      {
        id: "bc-seg-5",
        segmentIndex: 4,
        startSec: 60,
        endSec: 75,
        textEn:
          "In short, sustainable velocity comes from clear boundaries, diplomatic feedback, and knowing when to play minor details by ear.",
        translationAr:
          "باختصار، السرعة المستدامة بتيجي من حدود واضحة، ونقد دبلوماسي محترم، ومعرفة إمتى تمشي التفاصيل الصغيرة حسب الظروف.",
        vocabHighlights: ["play it by ear"],
      },
    ],
    comprehensionCheck: [
      {
        id: "bc-q1",
        type: "comprehension",
        question: "What main problem slows down modern engineering teams according to paragraph 1 & 2?",
        options: [
          "Reactive interruptions and excessive workload creating bottlenecks",
          "Too much written documentation",
          "Weekly cadences without meetings",
          "Lack of technical talent",
        ],
        correctIndex: 0,
        explanationAr:
          "المقال بيأكد إن المشكلة مش قلة الكفاءة، إنما الضغط العاجل والرسايل المتقطعة اللي بتعمل عنق زجاجة.",
      },
      {
        id: "bc-q2",
        type: "vocab",
        question: "What does 'cut corners' mean in paragraph 3?",
        options: [
          "Write thorough unit tests",
          "Do something quickly by sacrificing quality",
          "Move office desks around",
          "Schedule extra review sessions",
        ],
        correctIndex: 1,
        explanationAr:
          "تعبير cut corners معناه يكروت الشغل أو يختصر خطوات مهمة على حساب الجودة.",
      },
      {
        id: "bc-q3",
        type: "gap_fill",
        question: "Which preposition fits: '_____ unforeseen outages, the release stays on track.'",
        options: ["Barring", "Swamped", "Gonna", "Played"],
        correctIndex: 0,
        explanationAr:
          "كلمة Barring هنا معناها 'ما لم تحدث أعطال غير متوقعة' وهي تعبير C1 ممتاز.",
      },
    ],
  },
  {
    id: "media-bridge-a2-easy-stories",
    title: "A2–B1 Listening Bridge — The Missed Train & Spare Ticket",
    sourceType: "podcast",
    sourceUrl: "https://www.easystoriesinenglish.com/",
    youtubeVideoId: null,
    audioUrl: null,
    durationSec: 220,
    cefrLevel: "A2",
    accent: "UK",
    creatorName: "Fluency Studio Practice Drill (Easy Stories style)",
    tags: ["a2-bridge", "listening-bridge", "storytelling", "uk-accent"],
    thumbnailUrl: null,
    createdAt: SEED_CREATED_AT,
    segments: [
      {
        id: "bridge-a2-seg-1",
        segmentIndex: 0,
        startSec: 0,
        endSec: 15,
        textEn:
          "Last Friday morning, Nora arrived at Paddington Station at eight fifteen, hoping to catch the quiet early train to Bristol.",
        translationAr:
          "يوم الجمعة الصبح اللي فات، نورا وصلت محطة بادينجتون الساعة 8:15، وكانت بتتمنى تلحق القطر الهادي البدري المتجه لبريستول.",
        vocabHighlights: ["catch the train", "early"],
      },
      {
        id: "bridge-a2-seg-2",
        segmentIndex: 1,
        startSec: 15,
        endSec: 30,
        textEn:
          "However, when she looked up at the departure board, a bright red notice explained that Platform Four was closed for track repairs.",
        translationAr:
          "بس لما بصت لفوق على لوحة المغادرة، تنبيه أحمر واضح شرح إن رصيف 4 مقفول عشان تصليحات في القضبان.",
        vocabHighlights: ["departure board", "track repairs"],
      },
      {
        id: "bridge-a2-seg-3",
        segmentIndex: 2,
        startSec: 30,
        endSec: 46,
        textEn:
          "Instead of panicking, she asked the station attendant if her regular ticket was still valid on the eight forty-five express.",
        translationAr:
          "بدل ما تتوتر وتفزع، سألت موظف المحطة لو تذكرتها العادية لسه سارية على القطر السريع بتاع 8:45.",
        vocabHighlights: ["instead of", "valid"],
      },
      {
        id: "bridge-a2-seg-4",
        segmentIndex: 3,
        startSec: 46,
        endSec: 62,
        textEn:
          "He smiled, stamped the back of her pass, and pointed toward Platform Nine, where passengers were already boarding calmly.",
        translationAr:
          "ابتسم، وختم ضهر التذكرة بتاعتها، وشاور ناحية رصيف 9، حيث الركاب كانوا بالفعل بيركبوا بهدوء.",
        vocabHighlights: ["stamped", "boarding"],
      },
    ],
    comprehensionCheck: [
      {
        id: "bridge-a2-q1",
        type: "comprehension",
        question: "Why couldn't Nora board at Platform Four?",
        options: [
          "Her ticket had expired the week before.",
          "The platform was closed for track repairs.",
          "The express train only stopped in London.",
          "There were too many passengers on Platform Nine.",
        ],
        correctIndex: 1,
        explanationAr:
          "اللوحة وضحت إن Platform Four مقفول عشان track repairs (تصليحات القضبان).",
      },
      {
        id: "bridge-a2-q2",
        type: "gap_fill",
        question: "Complete the sentence: 'She asked whether her ticket remained _____ on the later express train.'",
        options: ["valid", "closed", "crowded", "noisy"],
        correctIndex: 0,
        explanationAr:
          "كلمة valid معناها 'سارية / صالحة للاستخدام' للتذاكر والوثائق.",
      },
      {
        id: "bridge-a2-q3",
        type: "vocab",
        question: "What does 'instead of panicking' tell us about Nora?",
        options: [
          "She shouted at the station attendant.",
          "She stayed calm and looked for a solution.",
          "She went back home immediately.",
          "She bought two brand-new tickets.",
        ],
        correctIndex: 1,
        explanationAr:
          "instead of panicking يعني بدل ما تتوتر وتهلع، اتصرفت بهدوء وسألت الموظف.",
      },
    ],
  },
  {
    id: "media-bridge-b1-culips-cafe",
    title: "B1 Listening Bridge — Ordering & Catching Up in Fast Casual Speech",
    sourceType: "podcast",
    sourceUrl: "https://esl.culips.com/",
    youtubeVideoId: null,
    audioUrl: null,
    durationSec: 260,
    cefrLevel: "B1",
    accent: "US",
    creatorName: "Fluency Studio Practice Drill (Culips Everyday English)",
    tags: ["b1-bridge", "listening-bridge", "connected-speech", "us-accent"],
    thumbnailUrl: null,
    createdAt: SEED_CREATED_AT,
    segments: [
      {
        id: "bridge-b1c-seg-1",
        segmentIndex: 0,
        startSec: 0,
        endSec: 15,
        textEn:
          "Hey Sam, I'm gonna grab an iced coffee before our call — do you wanna come with me or should I pick one up for you?",
        translationAr:
          "يا سام، هروح أجيب قهوة مثلجة قبل المكالمة — عايز تيجي معايا ولا أجيبلك واحدة في طريقي؟",
        vocabHighlights: ["gonna", "wanna", "pick up"],
      },
      {
        id: "bridge-b1c-seg-2",
        segmentIndex: 1,
        startSec: 15,
        endSec: 30,
        textEn:
          "Thanks for asking! Actually, I just made tea at my desk, though could you ask them whether they still have blueberry muffins?",
        translationAr:
          "تسلم إنك سألت! في الحقيقة أنا لسه عامل شاي على مكتبي، بس ممكن تسألهم لو لسه عندهم مافن بالتوت؟",
        vocabHighlights: ["actually", "whether"],
      },
      {
        id: "bridge-b1c-seg-3",
        segmentIndex: 2,
        startSec: 30,
        endSec: 46,
        textEn:
          "For sure, and don't worry about paying me back right now — we can settle up after we wrap up the afternoon demo.",
        translationAr:
          "أكيد طبعاً، وما تشغلش بالك بالفلوس دلوقتي — نبقى نتحاسب بعد ما نخلص عرض الضهر.",
        vocabHighlights: ["for sure", "settle up", "wrap up"],
      },
      {
        id: "bridge-b1c-seg-4",
        segmentIndex: 3,
        startSec: 46,
        endSec: 60,
        textEn:
          "Sounds like a plan. Oh, and remind me to send you those three client notes right after you get back.",
        translationAr:
          "تمام جداً. آه، وفكرني أبعتلك تلات ملاحظات عن العميل أول ما ترجع.",
        vocabHighlights: ["sounds like a plan", "get back"],
      },
    ],
    comprehensionCheck: [
      {
        id: "bridge-b1c-q1",
        type: "comprehension",
        question: "What does Sam ask the speaker to check at the café?",
        options: [
          "Whether the iced coffee is on discount",
          "Whether blueberry muffins are still available",
          "Whether the afternoon demo was postponed",
          "Whether they accept mobile wallets",
        ],
        correctIndex: 1,
        explanationAr:
          "سام عنده شاي أصلاً، فطلب يتأكد لو لسه فيه blueberry muffins.",
      },
      {
        id: "bridge-b1c-q2",
        type: "vocab",
        question: "What does 'we can settle up after we wrap up' mean?",
        options: [
          "We can pay each other back once we finish.",
          "We should cancel the café order.",
          "We need to stay late at the office.",
          "We should brew tea together.",
        ],
        correctIndex: 0,
        explanationAr:
          "settle up معناها يتحاسبوا في الفلوس بعد ما يخلصوا (wrap up).",
      },
      {
        id: "bridge-b1c-q3",
        type: "gap_fill",
        question: "Which spoken reduction stands for 'going to' in segment 1?",
        options: ["gonna", "wanna", "kinda", "sorta"],
        correctIndex: 0,
        explanationAr:
          "في الكلام السريع الأمريكان بيختصروا going to لـ gonna، و want to لـ wanna.",
      },
    ],
  },
  {
    id: "media-bridge-b1-workplace-voicemail",
    title: "B1 Listening Bridge — Client Schedule Update & Detail Traps",
    sourceType: "youtube",
    sourceUrl: "https://www.youtube.com/watch?v=Dccagre5hVk",
    youtubeVideoId: "Dccagre5hVk",
    audioUrl: null,
    durationSec: 195,
    cefrLevel: "B1",
    accent: "US",
    creatorName: "Fluency Studio Practice Drill (A2–B1 Bridge)",
    tags: ["b1-bridge", "listening-bridge", "efset-listening", "detail-traps"],
    thumbnailUrl: "https://i.ytimg.com/vi/Dccagre5hVk/hqdefault.jpg",
    createdAt: SEED_CREATED_AT,
    segments: [
      {
        id: "bridge-b1v-seg-1",
        segmentIndex: 0,
        startSec: 0,
        endSec: 16,
        textEn:
          "Hi Tariq, this is Claire from Northbridge Design calling about Thursday's workshop.",
        translationAr:
          "أهلاً طارق، معاك كلير من Northbridge Design بتكلم بخصوص ورشة يوم الخميس.",
        vocabHighlights: ["calling about", "workshop"],
      },
      {
        id: "bridge-b1v-seg-2",
        segmentIndex: 1,
        startSec: 16,
        endSec: 32,
        textEn:
          "Our agenda originally listed Room 204 at ten o'clock, but because twelve extra engineers joined, we've moved to the main auditorium on Floor Three.",
        translationAr:
          "الجدول في الأول كان كاتب أوضة 204 الساعة عشرة، بس عشان 12 مهندس زيادة انضموا، نقلنا للقاعة الرئيسية في الدور التالت.",
        vocabHighlights: ["originally", "auditorium"],
      },
      {
        id: "bridge-b1v-seg-3",
        segmentIndex: 2,
        startSec: 32,
        endSec: 48,
        textEn:
          "Also, we're keeping the same ten o'clock start, though coffee and laptops setup opens twenty minutes earlier at nine forty.",
        translationAr:
          "وكمان ميعاد البداية الساعة 10 زي ما هو، بس القهوة وتجهيز اللابتوبات هيفتحوا بدري عشرين دقيقة الساعة 9:40.",
        vocabHighlights: ["earlier", "setup"],
      },
      {
        id: "bridge-b1v-seg-4",
        segmentIndex: 3,
        startSec: 48,
        endSec: 64,
        textEn:
          "Please bring your badge for front-desk check-in, and feel free to call my extension, four-two-zero, if you get stuck in traffic.",
        translationAr:
          "يا ريت تجيب الكارنيه بتاعك لتسجيل الدخول في الاستقبال، وكلمني على تحويلة 420 لو علقت في الزحمة.",
        vocabHighlights: ["check-in", "stuck in traffic"],
      },
    ],
    comprehensionCheck: [
      {
        id: "bridge-b1v-q1",
        type: "comprehension",
        question: "Where will Thursday's workshop actually take place?",
        options: [
          "Room 204 on Floor Two",
          "The main auditorium on Floor Three",
          "The front-desk café",
          "Claire's private office",
        ],
        correctIndex: 1,
        explanationAr:
          "أوضة 204 كانت في الجدول القديم (originally)، لكن المكان الجديد هو main auditorium on Floor Three.",
      },
      {
        id: "bridge-b1v-q2",
        type: "comprehension",
        question: "At what time do coffee and laptop setup open?",
        options: ["9:20 AM", "9:40 AM", "10:00 AM", "10:20 AM"],
        correctIndex: 1,
        explanationAr:
          "الورشة بتبدأ 10:00، والتجهيز بيفتح بدري عشرين دقيقة يعني 9:40.",
      },
      {
        id: "bridge-b1v-q3",
        type: "vocab",
        question: "What should Tariq bring to check in at the front desk?",
        options: [
          "Twelve printed agendas",
          "His badge",
          "A spare projector",
          "Room 204 keys",
        ],
        correctIndex: 1,
        explanationAr:
          "قالت 'Please bring your badge for front-desk check-in'.",
      },
    ],
  },
];
