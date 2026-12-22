import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import type { BetterAuthOptions } from "better-auth";
import { APIError } from "better-auth/api";
import { and, eq, exists, gt, isNull, not, sql } from "drizzle-orm";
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

export function ownerSetupIdentifier(email: string) {
  return `owner-setup:${normalizeEmail(email)}`;
}

export function tokenKind(token: string): "owner" | "member" | null {
  if (/^[0-9a-f]{64}$/.test(token)) return "owner";
  if (/^[A-Za-z0-9_-]{32}$/.test(token)) return "member";
  return null;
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

export interface RegistrationAuthorization {
  inviteId?: string;
  ownerSetup?: { id: string; tokenHash: string };
}

export async function authorizeRegistration(
  email: string,
  google: boolean,
  headers?: Headers,
): Promise<RegistrationAuthorization> {
  const owner = isOwnerEmail(email);
  const token = headers?.get("x-invite-token");
  // A supplied but invalid token must never fall back to password bootstrap.
  if (token != null && tokenKind(token) !== (owner ? "owner" : "member")) denyRegistration();
  const db = getDb();
  if (owner) {
    if (google) return {};
    const { users, verifications } = schema;
    const [existing] = await db.select({ id: users.id }).from(users)
      .where(eq(sql`lower(trim(${users.email}))`, email)).limit(1);
    if (existing) denyRegistration();

    if (token) {
      const tokenHash = hashInviteToken(token);
      const [setup] = await db.select({ id: verifications.id }).from(verifications)
        .where(and(
          eq(verifications.identifier, ownerSetupIdentifier(email)),
          eq(verifications.value, tokenHash),
          gt(verifications.expiresAt, sql`now()`),
        )).limit(1);
      if (!setup) denyRegistration();
      return { ownerSetup: { id: setup.id, tokenHash } };
    }

    const secret = process.env.OWNER_BOOTSTRAP_SECRET?.trim();
    const supplied = headers?.get("x-owner-bootstrap-secret")?.trim();
    if (!secret || !supplied || !timingSafeEqual(
      Buffer.from(hashInviteToken(secret)), Buffer.from(hashInviteToken(supplied)),
    )) denyRegistration();
    return {};
  }
  if (!google && !token) denyRegistration();
  const [invite] = await db.select({ id: invitations.id }).from(invitations)
    .where(and(
      pending(email),
      !google && token ? eq(invitations.tokenHash, hashInviteToken(token)) : undefined,
    )).limit(1);
  if (!invite) denyRegistration();
  return { inviteId: invite.id };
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

// Pin exact invite or one-time owner setup claims to Better Auth's endpoint context.
const claims = new WeakMap<object, string>();
const ownerSetupClaims = new WeakMap<object, { id: string; tokenHash: string }>();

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
        const result = await authorizeRegistration(email, google, ctx.headers);
        if (result.inviteId) claims.set(ctx, result.inviteId);
        if (result.ownerSetup) ownerSetupClaims.set(ctx, result.ownerSetup);
        const provisional = Boolean(result.inviteId || result.ownerSetup);
        return { data: { ...user, email, accessStatus: provisional ? "revoked" : "active" } };
      },
      async after(user, ctx) {
        if (!isInviteOnlyMode()) return;
        const db = getDb();
        const { users, accounts, verifications } = schema;
        const email = normalizeEmail(user.email);
        const provisional = and(
          eq(users.id, user.id), eq(users.accessStatus, "revoked"), isNull(users.revokedAt),
        );

        // Non-transactional adapters also drain after-hooks on account creation failure.
        const linked = exists(db.select({ id: accounts.id }).from(accounts).where(eq(accounts.userId, user.id)));
        if (isOwnerEmail(email)) {
          const setup = ctx && ownerSetupClaims.get(ctx);
          const identifier = eq(verifications.identifier, ownerSetupIdentifier(email));
          const clearSetup = db.delete(verifications).where(and(
            identifier, linked,
            exists(db.select({ id: users.id }).from(users).where(and(
              eq(users.id, user.id), eq(users.accessStatus, "active"),
            ))),
          ));
          if (!setup) {
            // Google or bootstrap secret registration retires outstanding setup links
            // and removes an unlinked orphan row if account linking failed mid-signup.
            await db.batch([
              clearSetup,
              db.delete(users).where(and(
                eq(users.id, user.id),
                eq(users.accessStatus, "active"),
                isNull(users.revokedAt),
                not(linked),
              )),
            ]);
            return;
          }
          const claimedValue = `claimed:${user.id}`;
          const [claimed, activated] = await db.batch([
            db.update(verifications)
              .set({ value: claimedValue, updatedAt: new Date() })
              .where(and(
                eq(verifications.id, setup.id),
                identifier,
                eq(verifications.value, setup.tokenHash),
                gt(verifications.expiresAt, sql`now()`),
                linked,
                exists(db.select({ id: users.id }).from(users).where(provisional)),
              ))
              .returning({ id: verifications.id }),
            db.update(users)
              .set({ accessStatus: "active" })
              .where(and(
                provisional,
                exists(db.select({ id: verifications.id }).from(verifications).where(and(
                  eq(verifications.id, setup.id),
                  identifier,
                  eq(verifications.value, claimedValue),
                ))),
              ))
              .returning({ id: users.id }),
            clearSetup,
            db.delete(users).where(provisional),
          ]).catch(async (error) => {
            await db.delete(users).where(provisional).catch(() => undefined);
            throw error;
          });
          if (!claimed.length || !activated.length) denyRegistration();
          return;
        }

        const id = ctx && claims.get(ctx);
        if (!id) denyRegistration();
        // Neon HTTP cannot roll back Better Auth's insert. Activate only the winning claimant.
        const [accepted, activated] = await db.batch([
          db.update(invitations)
            .set({ status: "accepted", acceptedByUserId: user.id, acceptedAt: new Date() })
            .where(and(
              eq(invitations.id, id), pending(email),
              linked,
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
