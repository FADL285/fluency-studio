export interface DictationTokenDiff {
  target: string;
  actual: string | null;
  status: "correct" | "missed" | "mismatch";
  isWeakForm: boolean;
  weakFormHintAr?: string;
}

export interface DictationDiffResult {
  accuracyPercent: number;
  correctCount: number;
  totalCount: number;
  missedWeakForms: string[];
  extraWords: string[];
  tokens: DictationTokenDiff[];
  feedbackAr: string;
}

export interface ConnectedSpeechPattern {
  pattern: string;
  spokenForm: string;
  explanationAr: string;
}

const WEAK_FORM_HINTS_AR: Record<string, string> = {
  have: "كلمة 'have' في الكلام السريع بتتخفف لصوت /əv/ أو /ə/ زي 'shoulda'، فبتندمج مع الفعل اللي قبلها ومبتبانش.",
  been: "كلمة 'been' بتتنطق قصيرة وسريعة /bɪn/ من غير مد، وبتتبلع وسط السرعة بعد have أو has.",
  for: "كلمة 'for' بتتخفف لـ /fər/ (زي 'fer') بصوت خفيف جداً ومش متشدد عليه.",
  the: "أداة التعريف 'the' بتتنطق /ðə/ سريعة وخفيفة أوي قبل السواكن وبتلزق في الكلمة اللي بعدها.",
  of: "كلمة 'of' في الكلام الطبيعي بتتحول لـ /əv/ أو /ə/ (زي 'cuppa' = cup of) فودنك ممكن تفوّتها.",
  to: "حرف الجر 'to' بيتحول لـ /tə/ خفيف وأحياناً الـ t بتتنطق زي دال خفيفة (flapped t) لو قبلها حرف متحرك.",
  a: "أداة النكرة 'a' بتبقى مجرد صوت شوا سريع /ə/ ملزوق في أول الكلمة اللي بعدها.",
  an: "أداة النكرة 'an' بتتخفف لـ /ən/ بسرعة وبتندمج مع الحرف المتحرك في الكلمة اللي بعدها.",
  and: "كلمة 'and' غالباً بيتشال منها حرف الـ d وتتنطق /ən/ أو 'n' سريعة وسط الجملة.",
  or: "كلمة 'or' بتتخفف لصوت /ər/ قصير وسريع في الكلام المتصل.",
  at: "حرف الجر 'at' بيتنطق /ət/ خفيف جداً من غير ضغط على الصوت.",
  from: "كلمة 'from' بتتخفف لـ /frəm/ خفيفة وسريعة بدل النطق الكامل.",
  that: "كلمة 'that' كأداة ربط بتتحول لـ /ðət/ خفيفة وسريعة من غير مد الألف.",
  can: "في الجمل المثبتة 'can' بتتخفف لـ /kən/ (كِن)، عكس 'can't' اللي بتفضل واضحة.",
  was: "كلمة 'was' بتتخفف لـ /wəz/ قصيرة جداً وسط السياق.",
  were: "كلمة 'were' بتتخفف لـ /wər/ خفيفة وسريعة بين الكلمات.",
  are: "كلمة 'are' بتندمج مع الضماير أو تتنطق /ər/ سريعة.",
  is: "كلمة 'is' بتتلزق في الكلمة اللي قبلها كصوت /z/ أو /s/ خفيف.",
  do: "كلمة 'do' في الأسئلة السريعة بتتخفف لـ /də/ وممكن تندمج زي 'whaddaya'.",
  does: "كلمة 'does' بتتخفف لـ /dəz/ سريعة وخفيفة.",
  you: "كلمة 'you' بتتخفف لـ /jə/ (يا) أو تندمج مع اللي قبلها زي 'didja' و'wouldja'.",
  your: "كلمة 'your' بتتخفف لـ /jər/ سريعة.",
  him: "حرف الـ h في أول 'him' بيقع في الكلام السريع (H-dropping) فبتتسمع كأنها 'im'.",
  her: "حرف الـ h في أول 'her' بيقع في الكلام السريع فبتتسمع 'er'.",
  them: "صوت 'th' في 'them' بيقع كتير في الكلام السريع وبتتسمع 'em'.",
  "would've":
    "اختصار 'would've' بيتنطق في الكلام السريع زي 'woulda' /ˈwʊdə/ — جزء 've بيتحول لشوا خفيفة فبتتسمع كأنها 'would' بس.",
  "should've":
    "اختصار 'should've' بيتنطق 'shoulda' /ˈʃʊdə/ — صوت 've بيخف جداً وممكن تفتكرها 'should' بس.",
  "could've":
    "اختصار 'could've' بيتنطق 'coulda' /ˈkʊdə/ — صوت 've بيتخفف لشوا سريعة.",
  gonna:
    "كلمة 'gonna' هي النطق المتصل لـ 'going to' (/ˈɡʌnə/) وبتتقال بسرعة قبل الفعل الأساسي.",
  wanna:
    "كلمة 'wanna' هي دمج 'want to' (/ˈwɑːnə/) فالتاء بتختفي في الكلام السريع.",
  gotta:
    "كلمة 'gotta' هي دمج 'got to' (/ˈɡɑːtə/) والـ t بتتنطق خفيفة زي d سريعة.",
  in: "حرف الجر 'in' كلمة وظيفية قصيرة صوتها بيبقى واطي وسط الإيقاع.",
  on: "حرف الجر 'on' كلمة وظيفية سريعة وسهل تعدّي من الودن في الجمل السريعة.",
  it: "الضمير 'it' في النص غالباً بيتخفف ويلزق في الفعل اللي قبله أو اللي بعده.",
  but: "كلمة 'but' بتتخفف لـ /bət/ سريعة عشان تدي مساحة للكلمات المهمة.",
  as: "كلمة 'as' بتتخفف لـ /əz/ قصيرة ومش متشدد عليها.",
};

interface ConnectedSpeechRule {
  pattern: string;
  regex: RegExp;
  spokenForm: string;
  explanationAr: string;
}

const CONNECTED_SPEECH_RULES: ConnectedSpeechRule[] = [
  {
    pattern: "did you",
    regex: /\b(did\s+you|didja|didcha)\b/i,
    spokenForm: "didja /ˈdɪdʒə/",
    explanationAr:
      "لما 'did' يجي بعدها 'you'، صوت الـ d مع الـ y بيندمجوا (palatalization) ويتنطقوا 'didja' كأنها كلمة واحدة.",
  },
  {
    pattern: "would you",
    regex: /\b(would\s+you|wouldja)\b/i,
    spokenForm: "wouldja /ˈwʊdʒə/",
    explanationAr:
      "حرف الـ d في آخر 'would' بيندمج مع 'you' ويدي صوت 'j' خفيف زي 'wouldja'.",
  },
  {
    pattern: "could you",
    regex: /\b(could\s+you|couldja)\b/i,
    spokenForm: "couldja /ˈkʊdʒə/",
    explanationAr:
      "صوت الـ d في 'could' بيندمج مع 'you' ويتنطقوا بسرعة كأنهم 'couldja'.",
  },
  {
    pattern: "what are you / what you",
    regex: /\b(what\s+(?:are\s+)?you|whatcha)\b/i,
    spokenForm: "whatcha /ˈwʌtʃə/",
    explanationAr:
      "الـ t في 'what' مع 'you' بتندمج لصوت 'ch' وتتنطق 'whatcha' في الكلام السريع.",
  },
  {
    pattern: "got you",
    regex: /\b(got\s+you|gotcha)\b/i,
    spokenForm: "gotcha /ˈɡɑːtʃə/",
    explanationAr:
      "دمج 'got + you' بيحوّل الـ t + y لصوت 'ch' وتتنطق 'gotcha'.",
  },
  {
    pattern: "gonna (going to)",
    regex: /\b(gonna|going\s+to)\b/i,
    spokenForm: "gonna /ˈɡʌnə/",
    explanationAr:
      "تعبير 'going to' لما ييجي بعده فعل بيتخفف ويتدمج في الكلام السريع لـ 'gonna'.",
  },
  {
    pattern: "wanna (want to)",
    regex: /\b(wanna|want\s+to)\b/i,
    spokenForm: "wanna /ˈwɑːnə/",
    explanationAr:
      "الأمريكان بيشيلوا صوت الـ t بين الـ n والـ t ويدمجوا 'want to' في كلمة واحدة 'wanna'.",
  },
  {
    pattern: "gotta (got to)",
    regex: /\b(gotta|got\s+to)\b/i,
    spokenForm: "gotta /ˈɡɑːtə/",
    explanationAr:
      "تعبير 'got to' بيتدمج لـ 'gotta' وبنسمع التاء فيها زي دال سريعة (flapped t).",
  },
  {
    pattern: "let me",
    regex: /\b(let\s+me|lemme)\b/i,
    spokenForm: "lemme /ˈlemi/",
    explanationAr:
      "صوت الـ t في 'let' بيقع تماماً قدام 'me' وبتتنطق متصلة كأنها 'lemme'.",
  },
  {
    pattern: "give me",
    regex: /\b(give\s+me|gimme)\b/i,
    spokenForm: "gimme /ˈɡɪmi/",
    explanationAr:
      "صوت الـ v في 'give' بيتبلع قدام 'me' فبتتسمع متصلة زي 'gimme'.",
  },
  {
    pattern: "kind of",
    regex: /\b(kind\s+of|kinda)\b/i,
    spokenForm: "kinda /ˈkaɪndə/",
    explanationAr:
      "كلمة 'of' بتتخفف لشوا /ə/ وبتلزق في 'kind' فبتتسمع 'kinda' بدون صوت v واضح.",
  },
  {
    pattern: "sort of",
    regex: /\b(sort\s+of|sorta)\b/i,
    spokenForm: "sorta /ˈsɔːrtə/",
    explanationAr:
      "تعبير 'sort of' بيتخفف في الكلام السريع لـ 'sorta' وصوت 'of' بيتحول لفتحة خفيفة.",
  },
  {
    pattern: "out of",
    regex: /\b(out\s+of|outta)\b/i,
    spokenForm: "outta /ˈaʊtə/",
    explanationAr:
      "كلمة 'out of' بتندمج لـ 'outta' مع تخفيف الـ t والـ of لصوت شوا سريع.",
  },
  {
    pattern: "a lot of",
    regex: /\b(a\s+lot\s+of|lotta)\b/i,
    spokenForm: "a lotta /ə ˈlɑːtə/",
    explanationAr:
      "التركيب 'a lot of' بيتصل مع بعضه ويتنطق 'a lotta' مع flapped t سريعة.",
  },
  {
    pattern: "would've",
    regex: /\b(would've|would’ve|would\s+have|woulda)\b/i,
    spokenForm: "woulda /ˈwʊdə/",
    explanationAr:
      "في 'would've' أو 'would have'، كلمة 'have' بتتخفف لمجرد شوا /ə/ وبتتسمع 'woulda'.",
  },
  {
    pattern: "should've",
    regex: /\b(should've|should’ve|should\s+have|shoulda)\b/i,
    spokenForm: "shoulda /ˈʃʊdə/",
    explanationAr:
      "في 'should've' أو 'should have'، صوت 'have' بيضعف لـ /ə/ فبتتسمع 'shoulda'.",
  },
  {
    pattern: "could've",
    regex: /\b(could've|could’ve|could\s+have|coulda)\b/i,
    spokenForm: "coulda /ˈkʊdə/",
    explanationAr:
      "الاختصار 'could've' بيتخفف في النطق الطبيعي لـ 'coulda' من غير v واضحة.",
  },
  {
    pattern: "don't know",
    regex: /\b(don't\s+know|don’t\s+know|dunno)\b/i,
    spokenForm: "dunno /dəˈnoʊ/",
    explanationAr:
      "جملة 'don't know' في الكلام السريع بتتدمج وتتنطق 'dunno' باختفاء التاء.",
  },
  {
    pattern: "have to",
    regex: /\b(have\s+to|hafta)\b/i,
    spokenForm: "hafta /ˈhæftə/",
    explanationAr:
      "صوت الـ v في 'have' بيتحول لـ f قدام 'to' فبتتنطق متصلة 'hafta'.",
  },
  {
    pattern: "used to",
    regex: /\b(used\s+to|yoosta)\b/i,
    spokenForm: "yoosta /ˈjuːstə/",
    explanationAr:
      "الـ d في 'used' بتندمج في 'to' وبتتسمع كأنها 'yoosta'.",
  },
  {
    pattern: "supposed to",
    regex: /\b(supposed\s+to|supposta)\b/i,
    spokenForm: "supposta /səˈpoʊstə/",
    explanationAr:
      "صوت الـ d في 'supposed' بيتبلع قدام 'to' وتتنطق متصلة 'supposta'.",
  },
  {
    pattern: "cup of",
    regex: /\b(cup\s+of|cuppa)\b/i,
    spokenForm: "cuppa /ˈkʌpə/",
    explanationAr:
      "كلمة 'of' بتتخفف لشوا خفيفة وتندمج في 'cup' فبتتسمع 'cuppa' خاصة في اللهجة البريطانية.",
  },
];

function tokenizeSurfaceWords(text: string): string[] {
  return text
    .trim()
    .replace(/[\u2018\u2019]/g, "'")
    .split(/\s+/)
    .map((raw) => raw.replace(/^[^A-Za-z0-9']+|[^A-Za-z0-9']+$/g, ""))
    .filter(Boolean);
}

function normalizeForComparison(word: string): string {
  return word
    .toLowerCase()
    .replace(/[\u2018\u2019']/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function getWeakFormHint(word: string): { isWeak: boolean; hintAr?: string } {
  const lower = word.toLowerCase().replace(/[\u2018\u2019]/g, "'");
  const direct = WEAK_FORM_HINTS_AR[lower];
  if (direct) {
    return { isWeak: true, hintAr: direct };
  }
  const stripped = normalizeForComparison(lower);
  const alt = WEAK_FORM_HINTS_AR[stripped];
  if (alt) {
    return { isWeak: true, hintAr: alt };
  }
  return { isWeak: false };
}

type AlignStep = "match" | "sub" | "del" | "ins";

function substitutionCost(targetNorm: string, attemptNorm: string): number {
  if (targetNorm === attemptNorm) return 0;
  // Slightly prefer aligning partial-prefix pairs like "would've" vs "would" over delete+insert.
  const minPrefix = Math.min(3, targetNorm.length, attemptNorm.length);
  if (
    minPrefix >= 3 &&
    targetNorm.slice(0, minPrefix) === attemptNorm.slice(0, minPrefix)
  ) {
    return 0.9;
  }
  return 1.25;
}

function alignWords(
  targets: string[],
  attempts: string[],
): Array<{ targetIdx: number | null; attemptIdx: number | null; op: AlignStep }> {
  const m = targets.length;
  const n = attempts.length;
  const targetNorms = targets.map(normalizeForComparison);
  const attemptNorms = attempts.map(normalizeForComparison);

  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0),
  );
  const back: AlignStep[][] = Array.from({ length: m + 1 }, () =>
    new Array<AlignStep>(n + 1).fill("del"),
  );

  for (let i = 1; i <= m; i += 1) {
    dp[i][0] = i;
    back[i][0] = "del";
  }
  for (let j = 1; j <= n; j += 1) {
    dp[0][j] = j;
    back[0][j] = "ins";
  }

  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      const sub = substitutionCost(targetNorms[i - 1], attemptNorms[j - 1]);
      const diagCost = dp[i - 1][j - 1] + sub;
      const delCost = dp[i - 1][j] + 1;
      const insCost = dp[i][j - 1] + 1;

      if (diagCost <= delCost && diagCost <= insCost) {
        dp[i][j] = diagCost;
        back[i][j] = sub === 0 ? "match" : "sub";
      } else if (delCost <= insCost) {
        dp[i][j] = delCost;
        back[i][j] = "del";
      } else {
        dp[i][j] = insCost;
        back[i][j] = "ins";
      }
    }
  }

  const aligned: Array<{
    targetIdx: number | null;
    attemptIdx: number | null;
    op: AlignStep;
  }> = [];

  let i = m;
  let j = n;
  while (i > 0 || j > 0) {
    const op = back[i][j];
    if ((op === "match" || op === "sub") && i > 0 && j > 0) {
      aligned.push({ targetIdx: i - 1, attemptIdx: j - 1, op });
      i -= 1;
      j -= 1;
    } else if (op === "del" && i > 0) {
      aligned.push({ targetIdx: i - 1, attemptIdx: null, op: "del" });
      i -= 1;
    } else if (j > 0) {
      aligned.push({ targetIdx: null, attemptIdx: j - 1, op: "ins" });
      j -= 1;
    } else {
      break;
    }
  }

  return aligned.reverse();
}

function buildDictationFeedbackAr(params: {
  accuracyPercent: number;
  missedWeakForms: string[];
  hasMismatch: boolean;
}): string {
  if (params.accuracyPercent === 100) {
    return "عاش جداً! ودنك لقطت كل كلمة بما فيها الكلمات السريعة والمخففة (100%). كمّل على السرعة دي!";
  }

  const parts: string[] = [];
  if (params.accuracyPercent >= 80) {
    parts.push(
      `ممتاز! لقطت ${params.accuracyPercent}% من الجملة، واللي وقع منك غالباً كلمات قصيرة بتتخفف في النطق السريع.`,
    );
  } else if (params.accuracyPercent >= 50) {
    parts.push(
      `كويس جداً! وصلت لـ ${params.accuracyPercent}% — ودنك بدأت تميّز الكلام الأساسي، دلوقتي ركّز على الكلمات الوظيفية اللي بتتبلع في النص.`,
    );
  } else {
    parts.push(
      `نسبة الدقة ${params.accuracyPercent}%. جرّب تسمع الجملة تاني بسرعة أبطأ (0.85x) عشان تلقط إيقاع الربط بين الكلمات.`,
    );
  }

  if (params.missedWeakForms.length > 0) {
    const listed = params.missedWeakForms.slice(0, 4).join("، ");
    parts.push(
      `الكلمات اللي اتخففت ووقعت منك (${listed}) بتتقال بسرعة بصوت شوا خفيف /ə/ — راجع الشرح تحت كل كلمة متعلّمة.`,
    );
  } else if (params.hasMismatch) {
    parts.push("خد بالك من الكلمات المتلونة بالأحمر عشان فرق بسيط في النطق أو الاختصار غيّر الكلمة.");
  }

  return parts.join(" ");
}

/**
 * Aligns a learner's dictation attempt against a target sentence using DP word alignment,
 * flagging missed weak forms and substitutions with conversational Egyptian Arabic explanations.
 */
export function diffDictationAttempt(
  targetText: string,
  attemptText: string,
): DictationDiffResult {
  const targets = tokenizeSurfaceWords(targetText);
  const attempts = tokenizeSurfaceWords(attemptText);

  if (targets.length === 0) {
    return {
      accuracyPercent: 100,
      correctCount: 0,
      totalCount: 0,
      missedWeakForms: [],
      extraWords: attempts,
      tokens: [],
      feedbackAr: "مفيش نص مستهدف للمقارنة دلوقتي.",
    };
  }

  const aligned = alignWords(targets, attempts);
  const tokens: DictationTokenDiff[] = [];
  const missedWeakForms: string[] = [];
  const extraWords: string[] = [];
  let correctCount = 0;

  for (const step of aligned) {
    if (step.op === "ins" || step.targetIdx === null) {
      if (step.attemptIdx !== null) {
        extraWords.push(attempts[step.attemptIdx]);
      }
      continue;
    }

    const targetWord = targets[step.targetIdx];
    const actualWord = step.attemptIdx !== null ? attempts[step.attemptIdx] : null;
    const weakInfo = getWeakFormHint(targetWord);

    if (step.op === "match") {
      correctCount += 1;
      tokens.push({
        target: targetWord,
        actual: actualWord,
        status: "correct",
        isWeakForm: weakInfo.isWeak,
      });
      continue;
    }

    const status = step.op === "sub" ? "mismatch" : "missed";
    if (weakInfo.isWeak) {
      missedWeakForms.push(targetWord);
    }

    tokens.push({
      target: targetWord,
      actual: actualWord,
      status,
      isWeakForm: weakInfo.isWeak,
      weakFormHintAr:
        weakInfo.hintAr ??
        (status === "mismatch"
          ? `سمعتها "${actualWord ?? ""}" بدل "${targetWord}" بسبب سرعة الربط بين الكلمات.`
          : `الكلمة "${targetWord}" اتقالت بسرعة وسط الإيقاع فعدّت من غير ما تلقطها.`),
    });
  }

  const penalty = extraWords.length * 0.5;
  const rawPercent = Math.round(
    (Math.max(0, correctCount - penalty) / targets.length) * 100,
  );
  const accuracyPercent = Math.min(100, Math.max(0, rawPercent));
  const hasMismatch = tokens.some((t) => t.status === "mismatch");

  return {
    accuracyPercent,
    correctCount,
    totalCount: targets.length,
    missedWeakForms: Array.from(new Set(missedWeakForms)),
    extraWords,
    tokens,
    feedbackAr: buildDictationFeedbackAr({
      accuracyPercent,
      missedWeakForms: Array.from(new Set(missedWeakForms)),
      hasMismatch,
    }),
  };
}

/**
 * Detects fast-speech native reductions, assimilations, and linking patterns in English text
 * and attaches conversational Egyptian Arabic explanations.
 */
export function detectConnectedSpeech(text: string): ConnectedSpeechPattern[] {
  const clean = text.trim();
  if (!clean) return [];

  const matches: ConnectedSpeechPattern[] = [];
  for (const rule of CONNECTED_SPEECH_RULES) {
    if (rule.regex.test(clean)) {
      matches.push({
        pattern: rule.pattern,
        spokenForm: rule.spokenForm,
        explanationAr: rule.explanationAr,
      });
    }
  }

  return matches;
}
