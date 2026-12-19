import { eq } from "drizzle-orm";
import type { AuthenticatedUser } from "@/lib/auth/session";
import { isInviteOnlyMode, isOwnerEmail } from "@/lib/auth/invitations";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";
import type { UserProfileDto } from "@/lib/types/domain";

/** The learner's profile, created with defaults on first read; the demo profile without a database. */
export async function getProfileForUser(user: AuthenticatedUser): Promise<UserProfileDto> {
  if (!isDatabaseConfigured()) return getDemoStore().profile;
  return loadLiveProfile(user);
}

async function loadLiveProfile(user: AuthenticatedUser): Promise<UserProfileDto> {
  const db = getDb();
  const access = { isOwner: isOwnerEmail(user.email), inviteOnlyMode: isInviteOnlyMode() };
  const [existing] = await db
    .select()
    .from(schema.userProfile)
    .where(eq(schema.userProfile.userId, user.id))
    .limit(1);

  if (existing) {
    return {
      userId: user.id,
      name: user.name,
      email: user.email,
      cefrBySkill: existing.cefrBySkill,
      targetIeltsBand: existing.targetIeltsBand,
      dailyGoalMinutes: existing.dailyGoalMinutes,
      preferredAccent: existing.preferredAccent,
      ieltsTrack: existing.ieltsTrack,
      ...access,
      isDemoMode: false,
    };
  }

  const now = new Date();
  const defaultSkill = {
    reading: "B2",
    listening: "B2",
    writing: "B1",
    speaking: "B1",
  } as const;

  await db.insert(schema.userProfile).values({
    id: crypto.randomUUID(),
    userId: user.id,
    cefrBySkill: { ...defaultSkill },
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
  });

  return {
    userId: user.id,
    name: user.name,
    email: user.email,
    cefrBySkill: { ...defaultSkill },
    targetIeltsBand: 8.0,
    dailyGoalMinutes: 30,
    preferredAccent: "US",
    ieltsTrack: "general",
    ...access,
    isDemoMode: false,
  };
}

