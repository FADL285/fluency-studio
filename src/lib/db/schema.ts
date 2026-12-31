import { sql } from "drizzle-orm";
import type { ExamQuestion, RetakeAnswer } from "@/lib/exams/schemas";
import type { IeltsAttemptDto } from "@/lib/ielts/types";
import type { MediaItemDto } from "@/lib/media/types";
import type { JournalEntryDto } from "@/lib/speaking/types";
import {
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  vector,
} from "drizzle-orm/pg-core";
import type {
  AccentPreference,
  CefrLevel,
  FsrsItemType,
  GrammarMiniQuizItem,
  IeltsTrack,
  RegisterType,
  SourceContext,
  VocabExample,
  VocabMeaning,
  VocabType,
} from "@/lib/types/domain";
import type { SpeakingPersonaId } from "@/lib/speaking/types";

// ============================================================================
// 1-5: Better Auth + @better-auth/api-key tables
// ============================================================================

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  accessStatus: text("access_status").$type<"active" | "revoked">().notNull().default("active"),
  revokedAt: timestamp("revoked_at"),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const accessInvitations = pgTable(
  "access_invitations",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    invitedByUserId: text("invited_by_user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    note: text("note"),
    status: text("status").$type<"pending" | "accepted" | "revoked">().notNull().default("pending"),
    expiresAt: timestamp("expires_at").notNull(),
    acceptedByUserId: text("accepted_by_user_id")
      .references(() => users.id, { onDelete: "set null" }),
    acceptedAt: timestamp("accepted_at"),
    revokedAt: timestamp("revoked_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("access_invitations_email_idx").on(t.email),
    index("access_invitations_status_idx").on(t.status),
    uniqueIndex("access_invitations_pending_email_uidx").on(t.email)
      .where(sql`${t.status} = 'pending'`),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

// Better Auth JWT and MCP provider models (1.7.30).
export const jwks = pgTable("jwks", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
  createdAt: timestamp("created_at").notNull(),
  expiresAt: timestamp("expires_at"),
  alg: text("alg"),
  crv: text("crv"),
});

export const oauthClient = pgTable("oauth_client", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  clientSecret: text("client_secret"),
  clientDiscoveryId: text("client_discovery_id"),
  disabled: boolean("disabled"),
  skipConsent: boolean("skip_consent"),
  enableEndSession: boolean("enable_end_session"),
  subjectType: text("subject_type"),
  scopes: text("scopes").array(),
  clientCredentialsScopes: text("client_credentials_scopes").array(),
  userId: text("user_id")
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  name: text("name"),
  uri: text("uri"),
  icon: text("icon"),
  contacts: text("contacts").array(),
  tos: text("tos"),
  policy: text("policy"),
  softwareId: text("software_id"),
  softwareVersion: text("software_version"),
  softwareStatement: text("software_statement"),
  redirectUris: text("redirect_uris").array().notNull(),
  postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
  backchannelLogoutUri: text("backchannel_logout_uri"),
  backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
  tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
  applicationType: text("application_type"),
  jwks: text("jwks"),
  jwksUri: text("jwks_uri"),
  grantTypes: text("grant_types").array(),
  responseTypes: text("response_types").array(),
  requirePKCE: boolean("require_pkce"),
  dpopBoundAccessTokens: boolean("dpop_bound_access_tokens"),
  referenceId: text("reference_id"),
  metadata: jsonb("metadata"),
}, (t) => [
  index("oauth_client_user_id_idx").on(t.userId),
]);

export const oauthResource = pgTable("oauth_resource", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required"),
  disabled: boolean("disabled"),
  createdAt: timestamp("created_at"),
  updatedAt: timestamp("updated_at"),
  policyVersion: integer("policy_version"),
  metadata: jsonb("metadata"),
});

export const oauthClientResource = pgTable("oauth_client_resource", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull()
    .references(() => oauthClient.clientId, { onDelete: "cascade" }),
  resourceId: text("resource_id").notNull()
    .references(() => oauthResource.identifier, { onDelete: "cascade" }),
  metadata: jsonb("metadata"),
  createdAt: timestamp("created_at"),
}, (t) => [
  index("oauth_client_resource_client_id_idx").on(t.clientId),
  index("oauth_client_resource_resource_id_idx").on(t.resourceId),
]);

export const oauthRefreshToken = pgTable("oauth_refresh_token", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  clientId: text("client_id").notNull()
    .references(() => oauthClient.clientId, { onDelete: "cascade" }),
  sessionId: text("session_id")
    .references(() => sessions.id, { onDelete: "set null" }),
  userId: text("user_id").notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  authorizationCodeId: text("authorization_code_id"),
  resources: text("resources").array(),
  requestedUserInfoClaims: text("requested_user_info_claims").array(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull(),
  revoked: timestamp("revoked"),
  rotatedAt: timestamp("rotated_at"),
  rotationReplayResponse: text("rotation_replay_response"),
  rotationReplayExpiresAt: timestamp("rotation_replay_expires_at"),
  authTime: timestamp("auth_time"),
  confirmation: jsonb("confirmation"),
  scopes: text("scopes").array().notNull(),
}, (t) => [
  index("oauth_refresh_token_client_id_idx").on(t.clientId),
  index("oauth_refresh_token_session_id_idx").on(t.sessionId),
  index("oauth_refresh_token_user_id_idx").on(t.userId),
  index("oauth_refresh_token_authorization_code_id_idx").on(t.authorizationCodeId),
]);

export const oauthAccessToken = pgTable("oauth_access_token", {
  id: text("id").primaryKey(),
  token: text("token").notNull().unique(),
  clientId: text("client_id").notNull()
    .references(() => oauthClient.clientId, { onDelete: "cascade" }),
  sessionId: text("session_id")
    .references(() => sessions.id, { onDelete: "set null" }),
  userId: text("user_id")
    .references(() => users.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  authorizationCodeId: text("authorization_code_id"),
  resources: text("resources").array(),
  requestedUserInfoClaims: text("requested_user_info_claims").array(),
  refreshId: text("refresh_id")
    .references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").notNull(),
  revoked: timestamp("revoked"),
  confirmation: jsonb("confirmation"),
  scopes: text("scopes").array().notNull(),
}, (t) => [
  index("oauth_access_token_client_id_idx").on(t.clientId),
  index("oauth_access_token_session_id_idx").on(t.sessionId),
  index("oauth_access_token_user_id_idx").on(t.userId),
  index("oauth_access_token_authorization_code_id_idx").on(t.authorizationCodeId),
  index("oauth_access_token_refresh_id_idx").on(t.refreshId),
]);

export const oauthConsent = pgTable("oauth_consent", {
  id: text("id").primaryKey(),
  clientId: text("client_id").notNull()
    .references(() => oauthClient.clientId, { onDelete: "cascade" }),
  userId: text("user_id")
    .references(() => users.id, { onDelete: "cascade" }),
  referenceId: text("reference_id"),
  resources: text("resources").array(),
  requestedUserInfoClaims: text("requested_user_info_claims").array(),
  scopes: text("scopes").array().notNull(),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").notNull(),
}, (t) => [
  index("oauth_consent_client_id_idx").on(t.clientId),
  index("oauth_consent_user_id_idx").on(t.userId),
]);

export const oauthClientAssertion = pgTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
});

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("accounts_user_id_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

export const apikey = pgTable(
  "apikey",
  {
    id: text("id").primaryKey(),
    configId: text("config_id").notNull().default("default"),
    name: text("name"),
    start: text("start"),
    referenceId: text("reference_id").notNull(),
    prefix: text("prefix"),
    key: text("key").notNull(),
    refillInterval: integer("refill_interval"),
    refillAmount: integer("refill_amount"),
    lastRefillAt: timestamp("last_refill_at"),
    enabled: boolean("enabled").notNull().default(true),
    rateLimitEnabled: boolean("rate_limit_enabled").notNull().default(true),
    rateLimitTimeWindow: integer("rate_limit_time_window").default(86_400_000),
    rateLimitMax: integer("rate_limit_max").default(100),
    requestCount: integer("request_count").notNull().default(0),
    remaining: integer("remaining"),
    lastRequest: timestamp("last_request"),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
    permissions: text("permissions"),
    metadata: text("metadata"),
  },
  (t) => [
    index("apikey_config_id_idx").on(t.configId),
    index("apikey_reference_id_idx").on(t.referenceId),
    index("apikey_key_idx").on(t.key),
  ],
);

// ============================================================================
// 6-7: User Profile & AI Cache
// ============================================================================

export const userProfile = pgTable("user_profile", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  cefrBySkill: jsonb("cefr_by_skill")
    .$type<Record<string, CefrLevel>>()
    .notNull()
    .default({
      reading: "B2",
      listening: "B2",
      writing: "B1",
      speaking: "B1",
    }),
  targetIeltsBand: doublePrecision("target_ielts_band").notNull().default(8.0),
  dailyGoalMinutes: integer("daily_goal_minutes").notNull().default(30),
  preferredAccent: text("preferred_accent")
    .$type<AccentPreference>()
    .notNull()
    .default("US"),
  ieltsTrack: text("ielts_track").$type<IeltsTrack>().notNull().default("general"),
  streakCount: integer("streak_count").notNull().default(0),
  weeklyMinutes: integer("weekly_minutes").notNull().default(0),
  weaknessFocusAr: text("weakness_focus_ar").notNull().default(""),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const aiCache = pgTable(
  "ai_cache",
  {
    id: text("id").primaryKey(),
    cacheKey: text("cache_key").notNull().unique(),
    task: text("task").notNull(),
    model: text("model").notNull(),
    response: jsonb("response").$type<unknown>().notNull(),
    hitCount: integer("hit_count").notNull().default(0),
    expiresAt: timestamp("expires_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("ai_cache_task_idx").on(t.task)],
);

// ============================================================================
// 8-11: Vocabulary, Grammar Notes, FSRS Cards & Review Logs
// ============================================================================

export const vocabItems = pgTable(
  "vocab_items",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    term: text("term").notNull(),
    normalizedLemma: text("normalized_lemma").notNull(),
    type: text("type").$type<VocabType>().notNull().default("word"),
    register: text("register").$type<RegisterType | null>(),
    region: text("region").$type<"US" | "UK" | "Both">().notNull().default("Both"),
    ipa: text("ipa"),
    primaryMeaningAr: text("primary_meaning_ar").notNull(),
    allMeanings: jsonb("all_meanings").$type<VocabMeaning[]>().notNull().default([]),
    nuanceAr: text("nuance_ar"),
    mnemonicAr: text("mnemonic_ar"),
    examples: jsonb("examples").$type<VocabExample[]>().notNull().default([]),
    cefrLevel: text("cefr_level").$type<CefrLevel | null>(),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    sourceType: text("source_type").notNull().default("manual"),
    sourceUrl: text("source_url"),
    sourceContexts: jsonb("source_contexts")
      .$type<SourceContext[]>()
      .notNull()
      .default([]),
    lookupStruggleCount: integer("lookup_struggle_count").notNull().default(0),
    embedding: vector("embedding", { dimensions: 768 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("vocab_user_lemma_uidx").on(t.userId, t.normalizedLemma),
    index("vocab_embedding_hnsw_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
    index("vocab_user_created_idx").on(t.userId, t.createdAt),
  ],
);

export const grammarNotes = pgTable(
  "grammar_notes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    cefrLevel: text("cefr_level").$type<CefrLevel>().notNull().default("B1"),
    explanationAr: text("explanation_ar").notNull(),
    commonMistakesAr: text("common_mistakes_ar").notNull(),
    examples: jsonb("examples").$type<VocabExample[]>().notNull().default([]),
    youtubeVideoId: text("youtube_video_id"),
    miniQuiz: jsonb("mini_quiz").$type<GrammarMiniQuizItem[]>().notNull().default([]),
    sourceType: text("source_type").notNull().default("curated"),
    embedding: vector("embedding", { dimensions: 768 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("grammar_user_cefr_idx").on(t.userId, t.cefrLevel),
    index("grammar_embedding_hnsw_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
  ],
);

export const fsrsCards = pgTable(
  "fsrs_cards",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemType: text("item_type").$type<FsrsItemType>().notNull(),
    itemId: text("item_id").notNull(),
    state: integer("state").notNull().default(0),
    due: timestamp("due").notNull().defaultNow(),
    stability: doublePrecision("stability").notNull().default(0),
    difficulty: doublePrecision("difficulty").notNull().default(0),
    elapsedDays: integer("elapsed_days").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    lastReview: timestamp("last_review"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("fsrs_cards_user_item_uidx").on(t.userId, t.itemType, t.itemId),
    index("fsrs_cards_user_due_idx").on(t.userId, t.due),
  ],
);

export const reviewLogs = pgTable(
  "review_logs",
  {
    id: text("id").primaryKey(),
    cardId: text("card_id")
      .notNull()
      .references(() => fsrsCards.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: integer("rating").notNull(),
    state: integer("state").notNull(),
    due: timestamp("due").notNull(),
    stability: doublePrecision("stability").notNull(),
    difficulty: doublePrecision("difficulty").notNull(),
    elapsedDays: integer("elapsed_days").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    durationMs: integer("duration_ms"),
    reviewedAt: timestamp("reviewed_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("review_logs_card_reviewed_idx").on(t.cardId, t.reviewedAt),
    index("review_logs_user_reviewed_idx").on(t.userId, t.reviewedAt),
  ],
);

// ============================================================================
// 12-13: Media Immersion & Transcripts
// ============================================================================

export const mediaItems = pgTable(
  "media_items",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    sourceType: text("source_type").notNull().default("youtube"),
    sourceUrl: text("source_url"),
    youtubeVideoId: text("youtube_video_id"),
    durationSec: integer("duration_sec"),
    cefrLevel: text("cefr_level").$type<CefrLevel>().default("B2"),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    thumbnailUrl: text("thumbnail_url"),
    audioUrl: text("audio_url"),
    accent: text("accent").$type<MediaItemDto["accent"]>(),
    creatorName: text("creator_name"),
    comprehensionCheck: jsonb("comprehension_check").$type<MediaItemDto["comprehensionCheck"]>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("media_items_user_idx").on(t.userId)],
);

export const transcriptSegments = pgTable(
  "transcript_segments",
  {
    id: text("id").primaryKey(),
    mediaItemId: text("media_item_id")
      .notNull()
      .references(() => mediaItems.id, { onDelete: "cascade" }),
    segmentIndex: integer("segment_index").notNull(),
    startSec: doublePrecision("start_sec").notNull(),
    endSec: doublePrecision("end_sec").notNull(),
    textEn: text("text_en").notNull(),
    translationAr: text("translation_ar"),
    vocabHighlights: jsonb("vocab_highlights").$type<string[]>().notNull().default([]),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    index("transcript_segments_media_idx").on(t.mediaItemId, t.segmentIndex),
  ],
);

/**
 * Time the learner spent hearing a lesson in Media. Each row covers up to 15 minutes
 * of one study day, and created_at is when that listening began.
 */
export const listeningSessions = pgTable(
  "listening_sessions",
  {
    /** Made by the player, so sending the same row again never counts it twice. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** No foreign key: built-in lessons live in the code, not in media_items. */
    mediaId: text("media_id").notNull(),
    durationSec: integer("duration_sec").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("listening_sessions_user_idx").on(t.userId, t.createdAt)],
);

// ============================================================================
// 14-16: Speaking Coach, Corrections & Pronunciation Weaknesses
// ============================================================================

export const speakingSessions = pgTable(
  "speaking_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    topic: text("topic").notNull(),
    mode: text("mode").notNull().default("free_talk"),
    accent: text("accent").$type<AccentPreference>().notNull().default("US"),
    /** The conversation partner; null on sessions saved before it was stored. */
    personaId: text("persona_id").$type<SpeakingPersonaId>(),
    transcript: text("transcript").notNull(),
    durationSec: integer("duration_sec").notNull().default(0),
    estimatedBand: doublePrecision("estimated_band"),
    cefrEstimate: text("cefr_estimate").$type<CefrLevel>(),
    feedbackAr: text("feedback_ar").notNull().default(""),
    audioUrl: text("audio_url"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("speaking_sessions_user_idx").on(t.userId, t.createdAt)],
);

export const speakingCorrections = pgTable(
  "speaking_corrections",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").references(() => speakingSessions.id, {
      onDelete: "set null",
    }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    userSentence: text("user_sentence").notNull(),
    correctedSentence: text("corrected_sentence").notNull(),
    errorType: text("error_type").notNull().default("grammar"),
    explanationAr: text("explanation_ar").notNull(),
    severity: text("severity").notNull().default("medium"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("speaking_corrections_user_idx").on(t.userId, t.createdAt)],
);

export const pronunciationWeaknesses = pgTable(
  "pronunciation_weaknesses",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    phonemeOrPattern: text("phoneme_or_pattern").notNull(),
    /** The pattern as it is matched (trimmed, lower case): one row per sound per learner. */
    patternKey: text("pattern_key")
      .notNull()
      .generatedAlwaysAs(sql`lower(btrim(phoneme_or_pattern))`),
    exampleWord: text("example_word").notNull(),
    tipAr: text("tip_ar").notNull(),
    /** What to call a sound the app has no name of its own for. */
    label: text("label"),
    /** 0 to 100, moved by errors and drills. Null: estimate it from the error count. */
    masteryScore: integer("mastery_score"),
    errorCount: integer("error_count").notNull().default(1),
    lastPracticedAt: timestamp("last_practiced_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("pronunciation_user_idx").on(t.userId),
    uniqueIndex("pronunciation_user_pattern_uidx").on(t.userId, t.patternKey),
  ],
);

// ============================================================================
// 17-20: IELTS Attempts, Benchmarks & Curriculum
// ============================================================================

export const ieltsAttempts = pgTable(
  "ielts_attempts",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    track: text("track").$type<IeltsTrack>().notNull().default("general"),
    section: text("section").notNull(),
    prompt: text("prompt").notNull(),
    userResponse: text("user_response").notNull(),
    bandScore: doublePrecision("band_score").notNull(),
    criteriaScores: jsonb("criteria_scores")
      .$type<Record<string, number>>()
      .notNull()
      .default({}),
    feedbackAr: text("feedback_ar").notNull(),
    modelAnswer: text("model_answer"),
    lineByLineFixes: jsonb("line_by_line_fixes").$type<IeltsAttemptDto["lineByLineFixes"]>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("ielts_attempts_user_idx").on(t.userId, t.createdAt)],
);

export const benchmarkTests = pgTable(
  "benchmark_tests",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    skill: text("skill").notNull(),
    cefrResult: text("cefr_result").$type<CefrLevel>().notNull(),
    score: integer("score").notNull(),
    totalQuestions: integer("total_questions").notNull(),
    weakAreas: jsonb("weak_areas").$type<string[]>().notNull().default([]),
    answers: jsonb("answers").$type<Record<string, unknown>>().notNull().default({}),
    completedAt: timestamp("completed_at").notNull().defaultNow(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("benchmark_tests_user_idx").on(t.userId, t.completedAt)],
);

export const curriculumUnits = pgTable("curriculum_units", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  descriptionAr: text("description_ar").notNull(),
  cefrLevel: text("cefr_level").$type<CefrLevel>().notNull(),
  orderIndex: integer("order_index").notNull(),
  objectives: jsonb("objectives").$type<string[]>().notNull().default([]),
  vocabIds: jsonb("vocab_ids").$type<string[]>().notNull().default([]),
  grammarIds: jsonb("grammar_ids").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const curriculumProgress = pgTable(
  "curriculum_progress",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    unitId: text("unit_id")
      .notNull()
      .references(() => curriculumUnits.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("not_started"),
    percentComplete: integer("percent_complete").notNull().default(0),
    completedAt: timestamp("completed_at"),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("curriculum_progress_user_unit_uidx").on(t.userId, t.unitId),
  ],
);

// ============================================================================
// 21-25: AI Assistant, Weakness Insights, Journal & Daily Plans
// ============================================================================

export const assistantThreads = pgTable(
  "assistant_threads",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    contextType: text("context_type").notNull().default("general"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index("assistant_threads_user_idx").on(t.userId, t.updatedAt),
    // One coach conversation per learner.
    uniqueIndex("assistant_threads_user_coach_uidx")
      .on(t.userId)
      .where(sql`${t.contextType} = 'rag_coach'`),
  ],
);

export const assistantMessages = pgTable(
  "assistant_messages",
  {
    id: text("id").primaryKey(),
    threadId: text("thread_id")
      .notNull()
      .references(() => assistantThreads.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    content: text("content").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("assistant_messages_thread_idx").on(t.threadId, t.createdAt)],
);

export const weaknessInsights = pgTable(
  "weakness_insights",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: text("category").notNull(),
    title: text("title").notNull(),
    summaryAr: text("summary_ar").notNull(),
    frequencyCount: integer("frequency_count").notNull().default(1),
    priorityScore: doublePrecision("priority_score").notNull().default(1),
    exampleMistakes: jsonb("example_mistakes").$type<string[]>().notNull().default([]),
    recommendedAction: text("recommended_action"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("weakness_insights_user_idx").on(t.userId, t.priorityScore)],
);

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    promptEn: text("prompt_en"),
    entryText: text("entry_text").notNull(),
    correctedText: text("corrected_text"),
    feedbackAr: text("feedback_ar"),
    keyTakeaways: jsonb("key_takeaways").$type<JournalEntryDto["keyTakeaways"]>(),
    cefrEstimate: text("cefr_estimate").$type<CefrLevel>(),
    mood: text("mood"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("journal_entries_user_idx").on(t.userId, t.createdAt)],
);

export const dailyPlans = pgTable(
  "daily_plans",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planDate: text("plan_date").notNull(),
    dueCardsCount: integer("due_cards_count").notNull().default(0),
    streakCount: integer("streak_count").notNull().default(0),
    targetMinutes: integer("target_minutes").notNull().default(30),
    completedMinutes: integer("completed_minutes").notNull().default(0),
    tasks: jsonb("tasks")
      .$type<
        Array<{
          id: string;
          title: string;
          titleAr: string;
          completed: boolean;
          route: string;
          minutes: number;
        }>
      >()
      .notNull()
      .default([]),
    weaknessFocusAr: text("weakness_focus_ar").notNull().default(""),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("daily_plans_user_date_uidx").on(t.userId, t.planDate)],
);

// ============================================================================
// 26-28: Personal Courses (learner's own course → lessons → vocab/grammar items)
// ============================================================================

export const courses = pgTable(
  "courses",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    provider: text("provider"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("courses_user_updated_idx").on(t.userId, t.updatedAt)],
);

export const courseLessons = pgTable(
  "course_lessons",
  {
    id: text("id").primaryKey(),
    courseId: text("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("course_lessons_course_position_idx").on(t.courseId, t.position)],
);

/**
 * Links a lesson to the learner's existing vocab items / grammar notes, so one
 * word can belong to several lessons without duplicating its FSRS card.
 */
export const lessonItems = pgTable(
  "lesson_items",
  {
    id: text("id").primaryKey(),
    lessonId: text("lesson_id")
      .notNull()
      .references(() => courseLessons.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    itemType: text("item_type").$type<FsrsItemType>().notNull(),
    itemId: text("item_id").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("lesson_items_lesson_item_uidx").on(t.lessonId, t.itemType, t.itemId),
    index("lesson_items_user_item_idx").on(t.userId, t.itemType, t.itemId),
  ],
);

/** Finished quizzes at the end of a lesson. */
export const lessonQuizzes = pgTable(
  "lesson_quizzes",
  {
    /** Made by the page, so sending the same result again never saves it twice. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null once the lesson is removed: the study time still counts. */
    lessonId: text("lesson_id").references(() => courseLessons.id, { onDelete: "set null" }),
    /** Questions answered right at the first try. */
    correct: integer("correct").notNull(),
    total: integer("total").notNull(),
    durationSec: integer("duration_sec").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("lesson_quizzes_user_idx").on(t.userId, t.createdAt)],
);

/** Exams the learner took elsewhere, such as at the end of a course level. */
export const exams = pgTable(
  "exams",
  {
    /** Made from the learner, title and day, so saving the same exam again never adds it twice. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: text("course_id").references(() => courses.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    takenOn: date("taken_on", { mode: "string" }).notNull(),
    /** As it was given: "78/100", "Pass". Empty when there was none. */
    score: text("score").notNull().default(""),
    summaryAr: text("summary_ar").notNull().default(""),
    strengths: jsonb("strengths").$type<string[]>().notNull().default([]),
    weakPoints: jsonb("weak_points").$type<string[]>().notNull().default([]),
    /** Never changed after saving: a retake points at them by position. */
    questions: jsonb("questions").$type<ExamQuestion[]>().notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("exams_user_idx").on(t.userId, t.takenOn)],
);

/** An exam answered again, compared with the first time. */
export const examRetakes = pgTable(
  "exam_retakes",
  {
    /** Made by the page, so sending the same retake again never saves it twice. */
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** Null once the exam is removed: the study time still counts. */
    examId: text("exam_id").references(() => exams.id, { onDelete: "set null" }),
    answers: jsonb("answers").$type<RetakeAnswer[]>().notNull(),
    durationSec: integer("duration_sec").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (t) => [index("exam_retakes_user_idx").on(t.userId, t.createdAt)],
);

// ============================================================================
// 29: Review pacing (daily new-card limit and session size)
// ============================================================================

/** One row per learner; missing rows (or a missing table) mean the defaults apply. */
export const reviewSettings = pgTable("review_settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  newCardsPerDay: integer("new_cards_per_day").notNull().default(15),
  sessionSize: integer("session_size").notNull().default(20),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

// ============================================================================
// 30-31: Daily review reminders (Web Push)
// ============================================================================

/** One row per browser/device that allowed notifications. */
export const pushSubscriptions = pgTable(
  "push_subscriptions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    lastSuccessAt: timestamp("last_success_at"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("push_subscriptions_endpoint_uidx").on(t.endpoint),
    index("push_subscriptions_user_idx").on(t.userId),
  ],
);

/** The learner's daily reminder: on/off and the Cairo hour it should arrive. */
export const studyReminders = pgTable(
  "study_reminders",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    /** Local hour (0-23) in the learner's time zone. */
    reminderHour: integer("reminder_hour").notNull().default(20),
    /** IANA time zone of the learner's device, e.g. "Europe/Berlin"; null means Cairo. */
    timeZone: text("time_zone"),
    /** YYYY-MM-DD of the last day a reminder was handled, so each day sends at most once. */
    lastSentDay: text("last_sent_day"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [index("study_reminders_enabled_hour_idx").on(t.enabled, t.reminderHour)],
);

// ============================================================================
// Per-learner daily AI budget
// ============================================================================

/**
 * Gemini requests each learner made on a study day (Cairo time). Every model call counts,
 * cache hits do not. `lib/ai/quota.ts` claims a request with one conditional upsert, so
 * parallel calls cannot pass the limit.
 */
export const aiUsageDaily = pgTable(
  "ai_usage_daily",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** YYYY-MM-DD in the study time zone. */
    day: text("day").notNull(),
    requests: integer("requests").notNull().default(0),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);
