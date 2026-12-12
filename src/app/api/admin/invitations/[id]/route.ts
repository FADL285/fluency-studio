import { and, eq } from "drizzle-orm";
import { requireOwnerSession } from "@/lib/auth/session";
import { getDb, schema } from "@/lib/db";

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const owner = await requireOwnerSession(request);
  if (owner instanceof Response) return owner;
  const { id } = await context.params;
  const db = getDb();
  const t = schema.accessInvitations;
  const [revoked] = await db.update(t).set({ status: "revoked", revokedAt: new Date() })
    .where(and(eq(t.id, id), eq(t.status, "pending"))).returning({ id: t.id });
  if (revoked) return Response.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  const [existing] = await db.select({ status: t.status }).from(t).where(eq(t.id, id)).limit(1);
  return existing
    ? Response.json({ error: "Invitation is no longer pending" }, { status: 409 })
    : Response.json({ error: "Invitation not found" }, { status: 404 });
}
