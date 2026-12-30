/** One local study day of review history. */
export interface ProgressDay {
  /** YYYY-MM-DD in the study time zone. */
  day: string;
  reviews: number;
  minutes: number;
}

/** Cards that come due on one local day (today also holds overdue cards). */
export interface ForecastDay {
  day: string;
  due: number;
}

export interface CourseProgress {
  id: string;
  title: string;
  /** Words and grammar points saved in this course. */
  total: number;
  /** Items whose next review is a week or more away. */
  learned: number;
}

export interface ProgressResponse {
  timeZone: string;
  todayKey: string;
  today: {
    /** Everything together: reviews, speaking, listening and lesson quizzes. */
    minutes: number;
    reviews: number;
    speakingMinutes: number;
    listeningMinutes: number;
    quizMinutes: number;
    goalMinutes: number;
  };
  streak: number;
  week: { minutes: number; reviews: number; activeDays: number };
  /** Oldest first, ending today. */
  history: ProgressDay[];
  /** Today first. */
  forecast: ForecastDay[];
  /** Share of recent reviews (not first-time cards) rated Hard, Good or Easy. */
  retention: { rate: number | null; reviews: number };
  cards: { total: number; new: number; learning: number; young: number; mature: number };
  courses: CourseProgress[];
  /** Cards the review queue shows right now (due reviews plus new cards today's limit allows). */
  readyNow: number;
}
