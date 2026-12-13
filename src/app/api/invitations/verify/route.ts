import { and, eq, gt, sql } from "drizzle-orm";
import { getOwnerEmail, hashInviteToken, ownerSetupIdentifier, tokenKind } from "@/lib/auth/invitations";
import { authMode } from "@/lib/auth/mode";
import { getDb, schema } from "@/lib/db";

export async function GET(request: Request) {
  const flags = authMode();
  const mode = {
    ...flags,
    ownerBootstrapSecretEnabled:
      flags.inviteOnlyMode && Boolean(process.env.OWNER_BOOTSTRAP_SECRET?.trim()),
  };
  const headers = { "Cache-Control": "no-store" };
  const invalid = () => Response.json({ valid: false, ...mode }, { headers });
  const ownerEmail = getOwnerEmail();
  if (!flags.inviteOnlyMode || !ownerEmail) return invalid();

  const tokens = new URL(request.url).searchParams.getAll("token");
  const token = tokens.length === 1 ? tokens[0] : "";
  const kind = tokenKind(token);
  // Avoid unnecessary database quota on normal /signup visits or malformed tokens.
  if (!kind) return invalid();
  const digest = hashInviteToken(token);
  try {
    const db = getDb();
    const { accessInvitations: t, verifications: v, users } = schema;
    const [[invite], [setup], [owner]] = await db.batch([
      db.select({ email: t.email, expiresAt: t.expiresAt }).from(t)
        .where(and(eq(t.tokenHash, digest), eq(t.status, "pending"), gt(t.expiresAt, sql`now()`)))
        .limit(1),
      db.select({ expiresAt: v.expiresAt }).from(v)
        .where(and(
          eq(v.identifier, ownerSetupIdentifier(ownerEmail)),
          eq(v.value, digest),
          gt(v.expiresAt, sql`now()`),
        )).limit(1),
      db.select({ id: users.id }).from(users)
        .where(eq(sql`lower(trim(${users.email}))`, ownerEmail)).limit(1),
    ]);
    if (kind === "member" && invite && invite.email !== ownerEmail) {
      return Response.json({ valid: true, ...mode, ...invite }, { headers });
    }
    if (kind === "owner" && setup && !owner) {
      return Response.json({
        valid: true, isOwnerSetup: true, email: ownerEmail, expiresAt: setup.expiresAt, ...mode,
      }, { headers });
    }
    return invalid();
  } catch {
    console.error("[invitations/verify] database query failed");
    return Response.json({ error: "Could not verify invitation." }, { status: 503, headers });
  }
}
