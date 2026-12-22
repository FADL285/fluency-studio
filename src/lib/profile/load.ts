import "server-only";
import { eq } from "drizzle-orm";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { isInviteOnlyMode, isOwnerEmail } from "@/lib/auth/invitations";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import type { UserProfileDto } from "@/lib/types/domain";

type ProfileRow = typeof schema.userProfile.$inferSelect;

const DEFAULT_CEFR_BY_SKILL = {
  reading: "B2",
  listening: "B2",
  writing: "B1",
  speaking: "B1",
} as const;

/** The learner's profile, created with defaults on first read; the demo profile without a database. */
export async function getProfileForUser(user: AuthenticatedUser): Promise<UserProfileDto> {
  if (!isDatabaseConfigured()) return getDemoStore().profile;
  return loadLiveProfile(user);
}

async function loadLiveProfile(user: AuthenticatedUser): Promise<UserProfileDto> {
  const existing = await selectProfile(user.id);
  if (existing) return toProfileDto(user, existing);

  // Two first requests (e.g. /api/me and /api/profile on a new account) can both miss the
  // row above. user_id is unique, so the slower insert is skipped and both read the same row.
  const now = new Date();
  const [created] = await getDb()
    .insert(schema.userProfile)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      cefrBySkill: { ...DEFAULT_CEFR_BY_SKILL },
      targetIeltsBand: 8.0,
      dailyGoalMinutes: 30,
      preferredAccent: "US",
      ieltsTrack: "general",
      streakCount: 0,
      weeklyMinutes: 0,
      weaknessFocusAr:
        "أهلاً بك في Fluency Studio! ابدأ بأول مراجعة أو سجّل كلمة جديدة من السياق.",
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing({ target: schema.userProfile.userId })
    .returning();

  const row = created ?? (await selectProfile(user.id));
  if (!row) throw new Error(`Profile for user ${user.id} could not be created or read.`);
  return toProfileDto(user, row);
}

async function selectProfile(userId: string): Promise<ProfileRow | undefined> {
  const [row] = await getDb()
    .select()
    .from(schema.userProfile)
    .where(eq(schema.userProfile.userId, userId))
    .limit(1);
  return row;
}

function toProfileDto(user: AuthenticatedUser, row: ProfileRow): UserProfileDto {
  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    cefrBySkill: row.cefrBySkill,
    targetIeltsBand: row.targetIeltsBand,
    dailyGoalMinutes: row.dailyGoalMinutes,
    preferredAccent: row.preferredAccent,
    ieltsTrack: row.ieltsTrack,
    isOwner: isOwnerEmail(user.email),
    inviteOnlyMode: isInviteOnlyMode(),
    isDemoMode: false,
  };
}
