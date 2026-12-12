import { createHash, timingSafeEqual } from "node:crypto";
import type { BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { and, eq, exists, gt, isNull, sql } from "drizzle-orm";
import { getDb, schema, isDatabaseConfigured } from "@/lib/db";

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function getOwnerEmail() {
  return normalizeEmail(process.env.OWNER_EMAIL ?? "") || null;
}

export function isInviteOnlyMode() {
  return Boolean(getOwnerEmail()) && isDatabaseConfigured();
}

export function isOwnerEmail(email?: string | null) {
  return !!email && normalizeEmail(email) === getOwnerEmail();
}

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function denyRegistration(): never {
  throw new APIError("FORBIDDEN", {
    code: "INVITE_REQUIRED",
    message: "This Fluency Studio workspace is invite-only. Ask the owner for an invitation link.",
  });
}

const invitations = schema.accessInvitations;

function pending(email: string) {
  return and(
    eq(invitations.email, email),
    eq(invitations.status, "pending"),
    gt(invitations.expiresAt, sql`now()`),
  );
}

export async function authorizeRegistration(email: string, google: boolean, headers?: Headers) {
  if (isOwnerEmail(email)) {
    if (google) return;
    const secret = process.env.OWNER_BOOTSTRAP_SECRET?.trim();
    const supplied = headers?.get("x-owner-bootstrap-secret")?.trim();
    if (!secret || !supplied || !timingSafeEqual(
      Buffer.from(hashInviteToken(secret)), Buffer.from(hashInviteToken(supplied)),
    )) denyRegistration();
    const { users } = schema;
    const [existing] = await getDb().select({ id: users.id }).from(users)
      .where(eq(sql`lower(trim(${users.email}))`, email)).limit(1);
    if (existing) denyRegistration();
    return;
  }
  const token = headers?.get("x-invite-token");
  if (!google && !token) denyRegistration();
  const [invite] = await getDb().select({ id: invitations.id }).from(invitations)
    .where(and(
      pending(email),
      !google && token ? eq(invitations.tokenHash, hashInviteToken(token)) : undefined,
    )).limit(1);
  if (!invite) denyRegistration();
  return invite.id;
}

async function requireActiveSessionUser(userId: string, sessionId?: string) {
  const db = getDb();
  const { users, sessions } = schema;
  const [user] = await db.select({ accessStatus: users.accessStatus })
    .from(users).where(eq(users.id, userId)).limit(1);
  if (user?.accessStatus === "active") return;

  // Suspension may have deleted the user's other sessions just before this insert.
  if (sessionId) {
    await db.delete(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)));
  }
  throw new APIError("FORBIDDEN", {
    code: "ACCESS_SUSPENDED",
    message: "Your access has been suspended by the workspace owner.",
  });
}

// Pin the exact invite to Better Auth's endpoint context across the two create hooks.
const claims = new WeakMap<object, string>();

export const databaseHooks: BetterAuthOptions["databaseHooks"] = {
  user: {
    create: {
      async before(user, ctx) {
        const email = normalizeEmail(user.email);
        if (!isInviteOnlyMode()) return { data: { ...user, email } };
        if (!ctx) denyRegistration();
        const google = ctx.path === "/callback/:id" && ctx.params?.id === "google"
          && user.emailVerified === true;
        if (!google && ctx.path !== "/sign-up/email") denyRegistration();
        const id = await authorizeRegistration(email, google, ctx.headers);
        if (id) claims.set(ctx, id);
        return { data: { ...user, email, accessStatus: id ? "revoked" : "active" } };
      },
      async after(user, ctx) {
        if (!isInviteOnlyMode() || isOwnerEmail(user.email)) return;
        const id = ctx && claims.get(ctx);
        if (!id) denyRegistration();
        const db = getDb();
        const { users, accounts } = schema;
        const provisional = and(
          eq(users.id, user.id), eq(users.accessStatus, "revoked"), isNull(users.revokedAt),
        );
        // Neon HTTP cannot roll back Better Auth's insert. Activate only the winning claimant.
        const [accepted, activated] = await db.batch([
          db.update(invitations)
            .set({ status: "accepted", acceptedByUserId: user.id, acceptedAt: new Date() })
            .where(and(
              eq(invitations.id, id), pending(normalizeEmail(user.email)),
              // Non-transactional adapters also drain after-hooks on account creation failure.
              exists(db.select({ id: accounts.id }).from(accounts).where(eq(accounts.userId, user.id))),
            ))
            .returning({ id: invitations.id }),
          db.update(users).set({ accessStatus: "active" })
            .where(and(
              provisional,
              exists(db.select({ id: invitations.id }).from(invitations).where(and(
                eq(invitations.id, id), eq(invitations.acceptedByUserId, user.id),
                eq(invitations.status, "accepted"),
              ))),
            )).returning({ id: users.id }),
          db.delete(users).where(provisional),
        ]).catch(async (error) => {
          // A lost response may hide a committed batch. Never delete an activated user.
          await db.delete(users).where(provisional).catch(() => undefined);
          throw error;
        });
        if (!accepted.length || !activated.length) denyRegistration();
      },
    },
  },
  session: {
    create: {
      async before(session) {
        await requireActiveSessionUser(session.userId);
      },
      async after(session) {
        await requireActiveSessionUser(session.userId, session.id);
      },
    },
  },
};
