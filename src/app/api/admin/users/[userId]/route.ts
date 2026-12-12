import { eq } from "drizzle-orm";
import { z } from "zod";
import { isOwnerEmail } from "@/lib/auth/invitations";
import { requireOwnerSession } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

const input = z.object({ accessStatus: z.enum(["active", "revoked"]) });

export async function PATCH(request: Request, context: { params: Promise<{ userId: string }> }) {
  const owner = await requireOwnerSession(request);
  if (owner instanceof Response) return owner;
  const { userId } = await context.params;
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid access status" }, { status: 400 });
  const forbidden = () => Response.json({ error: "Cannot change owner access" }, { status: 400 });
  if (owner.id === userId) return forbidden();

  const db = getDb();
  const { users, sessions, apikey } = schema;
  const [member] = await db.select({
    email: users.email, accessStatus: users.accessStatus, revokedAt: users.revokedAt,
  }).from(users).where(eq(users.id, userId)).limit(1);
  if (!member) return Response.json({ error: "Member not found" }, { status: 404 });
  if (isOwnerEmail(member.email)) return forbidden();

  // Before successful invitation redemption the account is restricted without a suspension date.
  if (member.accessStatus === "revoked" && !member.revokedAt) {
    return Response.json({ error: "Registration incomplete" }, { status: 409 });
  }

  const { accessStatus } = parsed.data;
  const now = new Date();
  const update = db.update(users).set({
    accessStatus, revokedAt: accessStatus === "revoked" ? now : null, updatedAt: now,
  }).where(eq(users.id, userId));
  if (accessStatus === "revoked") {
    await db.batch([
      update,
      db.delete(sessions).where(eq(sessions.userId, userId)),
      db.delete(apikey).where(eq(apikey.referenceId, userId)),
    ]);
  } else {
    await update;
  }
  return Response.json({ success: true, accessStatus }, { headers: { "Cache-Control": "no-store" } });
}
