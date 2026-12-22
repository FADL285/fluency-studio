import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { cache } from "react";
import { unstable_rethrow } from "next/navigation";
import { headers } from "next/headers";
import { getAuth } from "@/lib/auth/auth";
import { isOwnerEmail, isInviteOnlyMode } from "@/lib/auth/invitations";
import { getDb, schema, isDatabaseConfigured } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  isDemoMode: boolean;
}

export interface ApiKeyVerificationResult {
  valid: boolean;
  userId?: string | null;
  keyName?: string;
  user?: AuthenticatedUser;
}

export const DEMO_USER: AuthenticatedUser = {
  id: "demo-user",
  name: "Ahmed (Demo)",
  email: "demo@fluencystudio.app",
  isDemoMode: true,
};

export async function activeUser(id: string): Promise<AuthenticatedUser | null> {
  const { users } = schema;
  const [user] = await getDb()
    .select({ id: users.id, name: users.name, email: users.email, accessStatus: users.accessStatus })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (user?.accessStatus !== "active") return null;
  return { id: user.id, name: user.name, email: user.email, isDemoMode: false };
}

/**
 * Active user behind a live, unexpired session row, checked with users.accessStatus in one
 * query. Keep this check if Better Auth's session cookie cache is ever turned on: that cache
 * would otherwise vouch for a session that was deleted or a user who was suspended.
 */
async function activeSessionUser(
  sessionId: string,
  userId: string,
): Promise<AuthenticatedUser | null> {
  const { users, sessions } = schema;
  const [user] = await getDb()
    .select({ id: users.id, name: users.name, email: users.email, accessStatus: users.accessStatus })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(
        eq(sessions.id, sessionId),
        eq(sessions.userId, userId),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (user?.accessStatus !== "active") return null;
  return { id: user.id, name: user.name, email: user.email, isDemoMode: false };
}

/**
 * Returns the active session user, or the deterministic Local Demo User when DATABASE_URL is unset.
 * Memoized per server render, so a layout and its page share one lookup.
 */
export const getCurrentUser = cache(readCurrentUser);

async function readCurrentUser(): Promise<AuthenticatedUser | null> {
  if (!isDatabaseConfigured()) {
    return DEMO_USER;
  }

  try {
    const requestHeaders = await headers();
    const session = await getAuth().api.getSession({
      headers: requestHeaders,
    });
    if (!session?.user || !session.session) {
      return null;
    }
    return await activeSessionUser(session.session.id, session.user.id);
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

/**
 * Extracts a raw API key token from either `Authorization: Bearer <token>` or `x-api-key`.
 */
export function extractApiKeyToken(request: Request): string | null {
  const xApiKey = request.headers.get("x-api-key")?.trim();
  if (xApiKey) return xApiKey;

  const authHeader = request.headers.get("authorization")?.trim();
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    return token || null;
  }

  return null;
}

/**
 * Verifies an API key from request headers against the Demo Store (in Demo Mode) or Better Auth (in Live Mode).
 */
export async function verifyApiKeyHeader(
  request: Request,
): Promise<ApiKeyVerificationResult> {
  const token = extractApiKeyToken(request);
  if (!token) {
    return { valid: false };
  }

  if (!isDatabaseConfigured()) {
    if (token === "demo-api-key") {
      return { valid: true, userId: DEMO_USER.id, keyName: "Demo Default Key" };
    }
    const store = getDemoStore();
    const matched = store.apiKeys.find((k) => k.key === token && k.enabled);
    if (matched) {
      return { valid: true, userId: DEMO_USER.id, keyName: matched.name };
    }
    return { valid: false };
  }

  try {
    const verified = await getAuth().api.verifyApiKey({
      body: { key: token },
    });
    if (!verified.valid || !verified.key) {
      return { valid: false };
    }
    const user = await activeUser(verified.key.referenceId);
    if (!user) {
      return { valid: false, userId: null };
    }
    return {
      valid: true,
      user,
      userId: user.id,
      keyName: verified.key.name ?? undefined,
    };
  } catch {
    return { valid: false };
  }
}

/**
 * Resolves the caller from either a valid API key header or the current browser session.
 */
export async function resolveRequestUser(
  request: Request,
): Promise<AuthenticatedUser | null> {
  const hasApiKeyHeader = Boolean(extractApiKeyToken(request));
  if (hasApiKeyHeader) {
    const apiKeyResult = await verifyApiKeyHeader(request);
    if (apiKeyResult.valid && apiKeyResult.userId) {
      return isDatabaseConfigured() ? apiKeyResult.user ?? null : DEMO_USER;
    }
    if (isDatabaseConfigured()) {
      return null;
    }
  }

  return getCurrentUser();
}

export async function requireOwnerSession(request: Request) {
  if (extractApiKeyToken(request)) {
    return Response.json({ error: "Browser session required" }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (!isInviteOnlyMode() || !isOwnerEmail(user.email)) {
    return Response.json({ error: "Owner access required" }, { status: 403 });
  }
  const base = process.env.BETTER_AUTH_URL?.trim() ||
    (process.env.NODE_ENV === "production" ? "" : "http://localhost:3000");
  if (!URL.canParse(base) || !/^https?:\/\//i.test(base)) {
    return Response.json({ error: "Configure BETTER_AUTH_URL" }, { status: 500 });
  }
  const { origin, protocol } = new URL(base);
  if (process.env.NODE_ENV === "production" && protocol !== "https:") {
    return Response.json({ error: "BETTER_AUTH_URL requires HTTPS in production" }, { status: 500 });
  }
  const suppliedOrigin = request.headers.get("origin");
  const readOnly = request.method === "GET" || request.method === "HEAD";
  if (suppliedOrigin !== origin && !(readOnly && suppliedOrigin === null)) {
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  }
  return { ...user, origin };
}
