import { and, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { cefrLevelSchema } from "@/lib/capture/schemas";
import { authOrigin, getAuth } from "@/lib/auth/auth";
import {
  activeUser,
  extractApiKeyToken,
  getCurrentUser,
  resolveRequestUser,
} from "@/lib/auth/session";
import { getDb, isDemoMode, schema } from "@/lib/db";
import { getProfileForUser } from "@/lib/profile/load";

const profilePatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  targetIeltsBand: z.number().min(4).max(9).optional(),
  dailyGoalMinutes: z.number().int().min(5).max(300).optional(),
  preferredAccent: z.enum(["US", "UK"]).optional(),
  ieltsTrack: z.enum(["general", "academic"]).optional(),
  cefrBySkill: z.record(z.string(), cefrLevelSchema).optional(),
});

const profileActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create_api_key"),
    name: z.string().trim().min(1).max(32),
  }),
  z.object({
    action: z.literal("revoke_api_key"),
    id: z.string().trim().min(1),
  }),
]);

/**
 * GET /api/profile
 * Returns user learning profile + non-secret metadata for API keys.
 */
export async function GET(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const [profile, keyRows] = await Promise.all([
    getProfileForUser(user),
    db
      .select({
        id: schema.apikey.id,
        name: schema.apikey.name,
        start: schema.apikey.start,
        enabled: schema.apikey.enabled,
        createdAt: schema.apikey.createdAt,
      })
      .from(schema.apikey)
      .where(eq(schema.apikey.referenceId, user.id))
      .orderBy(desc(schema.apikey.createdAt)),
  ]);

  return NextResponse.json(
    {
      // Demo runs without BETTER_AUTH_URL, so only live mode has a canonical origin.
      canonicalOrigin: isDemoMode() ? null : authOrigin(),
      profile,
      apiKeys: keyRows.map((row) => ({
        id: row.id,
        name: row.name ?? "API Key",
        start: row.start ?? "fs_live_",
        enabled: row.enabled,
        createdAt: row.createdAt.toISOString(),
      })),
    },
    { status: 200 },
  );
}

/**
 * PATCH /api/profile
 * Updates IELTS target band, daily goal minutes, preferred accent, track, and CEFR levels.
 */
export async function PATCH(request: Request) {
  const user = await resolveRequestUser(request);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = profilePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid profile update.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const updates = parsed.data;

  const db = getDb();
  // Creates the row on a first visit; the update below then changes only the fields this
  // request sent, so two concurrent saves of different settings never undo each other.
  const current = await getProfileForUser(user);
  const now = new Date();

  if (updates.name) {
    await db
      .update(schema.users)
      .set({ name: updates.name, updatedAt: now })
      .where(eq(schema.users.id, user.id));
  }

  const [saved] = await db
    .update(schema.userProfile)
    .set({
      ...(updates.cefrBySkill
        ? {
            cefrBySkill: sql`${schema.userProfile.cefrBySkill} || ${JSON.stringify(updates.cefrBySkill)}::jsonb`,
          }
        : {}),
      ...(updates.targetIeltsBand !== undefined ? { targetIeltsBand: updates.targetIeltsBand } : {}),
      ...(updates.dailyGoalMinutes !== undefined ? { dailyGoalMinutes: updates.dailyGoalMinutes } : {}),
      ...(updates.preferredAccent !== undefined ? { preferredAccent: updates.preferredAccent } : {}),
      ...(updates.ieltsTrack !== undefined ? { ieltsTrack: updates.ieltsTrack } : {}),
      updatedAt: now,
    })
    .where(eq(schema.userProfile.userId, user.id))
    .returning();

  return NextResponse.json(
    {
      profile: {
        ...current,
        name: updates.name ?? current.name,
        ...(saved
          ? {
              cefrBySkill: saved.cefrBySkill,
              targetIeltsBand: saved.targetIeltsBand,
              dailyGoalMinutes: saved.dailyGoalMinutes,
              preferredAccent: saved.preferredAccent,
              ieltsTrack: saved.ieltsTrack,
            }
          : {}),
      },
    },
    { status: 200 },
  );
}

/**
 * POST /api/profile
 * Creates or revokes personal API keys for Chrome Extension / iOS Shortcuts / MCP integration.
 */
export async function POST(request: Request) {
  if (extractApiKeyToken(request)) {
    return NextResponse.json(
      { error: "API keys cannot manage or mint other API keys. Use a browser session." },
      { status: 403 },
    );
  }

  if (isDemoMode()) {
    return NextResponse.json(
      { error: "Local Demo Mode has one fixed API key (fs_demo_local_key_2026). Sign in to a real account to create keys." },
      { status: 403 },
    );
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = profileActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid API key action.", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const auth = getAuth();
  if (parsed.data.action === "create_api_key") {
    let created;
    try {
      created = await auth.api.createApiKey({
        body: {
          name: parsed.data.name,
          userId: user.id,
          prefix: "fs_live_",
        },
      });
    } catch {
      return NextResponse.json(
        { error: "Invalid API key parameters (name must be 1-32 characters)." },
        { status: 400 },
      );
    }

    if (!(await activeUser(user.id))) {
      await getDb().delete(schema.apikey).where(and(
        eq(schema.apikey.id, created.id),
        eq(schema.apikey.referenceId, user.id),
      ));
      return NextResponse.json(
        { code: "ACCESS_SUSPENDED", error: "Workspace access suspended." },
        { status: 403 },
      );
    }
    return NextResponse.json(
      {
        apiKey: {
          id: created.id,
          name: created.name ?? parsed.data.name,
          key: created.key,
          start: created.start ?? "fs_live_",
          enabled: created.enabled,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  }

  const db = getDb();
  await db
    .delete(schema.apikey)
    .where(
      and(
        eq(schema.apikey.id, parsed.data.id),
        eq(schema.apikey.referenceId, user.id),
      ),
    );
  return NextResponse.json({ revoked: true, id: parsed.data.id }, { status: 200 });
}
