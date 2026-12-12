import { and, eq, gt } from "drizzle-orm";
import { hashInviteToken, isInviteOnlyMode } from "@/lib/auth/invitations";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get("token");
  const mode = {
    inviteOnlyMode: isInviteOnlyMode(),
    isDemoMode: !isDatabaseConfigured(),
    googleEnabled: isDatabaseConfigured() && Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim(),
    ),
  };
  const headers = { "Cache-Control": "no-store" };
  if (mode.inviteOnlyMode && token) {
    const t = schema.accessInvitations;
    const [invite] = await getDb()
      .select({ email: t.email, expiresAt: t.expiresAt, note: t.note })
      .from(t)
      .where(and(eq(t.tokenHash, hashInviteToken(token)), eq(t.status, "pending"), gt(t.expiresAt, new Date())))
      .limit(1);
    if (invite) return Response.json({ valid: true, ...mode, ...invite }, { headers });
  }
  return Response.json({ valid: false, ...mode }, { headers });
}
