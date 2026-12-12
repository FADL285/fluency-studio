import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, exists, sql } from "drizzle-orm";
import { z } from "zod";
import { getOwnerEmail, hashInviteToken, isOwnerEmail, normalizeEmail } from "@/lib/auth/invitations";
import { requireOwnerSession } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

const { accessInvitations: t, users } = schema;
const fields = {
  id: t.id, email: t.email, note: t.note, status: t.status, expiresAt: t.expiresAt,
  acceptedAt: t.acceptedAt, revokedAt: t.revokedAt, createdAt: t.createdAt,
};
const headers = { "Cache-Control": "no-store" };
const input = z.object({
  email: z.string().trim().email().max(255),
  note: z.string().trim().max(120).optional(),
  expiresInDays: z.number().int().min(1).max(90).default(7),
});

export async function GET(request: Request) {
  const owner = await requireOwnerSession(request);
  if (owner instanceof Response) return owner;
  const db = getDb();
  const [invitations, members] = await Promise.all([
    db.select(fields).from(t).orderBy(desc(t.createdAt)),
    db.select({
      id: users.id, name: users.name, email: users.email, accessStatus: users.accessStatus,
      revokedAt: users.revokedAt, createdAt: users.createdAt,
    }).from(users).orderBy(desc(users.createdAt)),
  ]);
  return Response.json({
    inviteOnlyMode: true,
    ownerEmail: getOwnerEmail(),
    invitations,
    members: members
      .filter((member) => member.accessStatus === "active" || member.revokedAt)
      .map((member) => ({ ...member, isOwner: isOwnerEmail(member.email) })),
  }, { headers });
}

export async function POST(request: Request) {
  const owner = await requireOwnerSession(request);
  if (owner instanceof Response) return owner;
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid invitation" }, { status: 400 });
  const { note, expiresInDays } = parsed.data;
  const email = normalizeEmail(parsed.data.email);
  if (isOwnerEmail(email)) return Response.json({ error: "Cannot invite the owner" }, { status: 400 });

  const db = getDb();
  const sameEmail = eq(sql`lower(trim(${users.email}))`, email);
  const [existing] = await db.select({ status: users.accessStatus, revokedAt: users.revokedAt })
    .from(users).where(sameEmail).limit(1);
  if (existing) {
    const error = existing.status === "active" ? "Already a member"
      : existing.revokedAt ? "Restore this suspended member instead" : "Registration incomplete";
    return Response.json({ error }, { status: 409 });
  }

  const id = randomUUID();
  const token = randomBytes(24).toString("base64url");
  const url = new URL("/signup", owner.origin);
  url.searchParams.set("invite", token);
  const now = new Date();
  try {
    const [, [invitation], withdrawn] = await db.batch([
      db.update(t).set({ status: "revoked", revokedAt: now })
        .where(and(eq(t.email, email), eq(t.status, "pending"))),
      db.insert(t).values({
        id, email, note: note || null, invitedByUserId: owner.id,
        tokenHash: hashInviteToken(token),
        expiresAt: new Date(now.getTime() + expiresInDays * 86_400_000),
      }).returning(fields),
      // A signup can complete while the first update waits for the old invitation lock.
      db.update(t).set({ status: "revoked", revokedAt: now }).where(and(
        eq(t.id, id), eq(t.status, "pending"),
        exists(db.select({ id: users.id }).from(users).where(sameEmail)),
      )).returning({ id: t.id }),
    ]);
    if (withdrawn.length) {
      return Response.json({ error: "Registration changed. Refresh and retry." }, { status: 409 });
    }
    return Response.json({ invitation, inviteUrl: url.href }, { status: 201, headers });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "23505") {
      return Response.json({ error: "Invitation changed. Refresh and retry." }, { status: 409 });
    }
    return Response.json({ error: "Could not create invitation" }, { status: 500 });
  }
}
