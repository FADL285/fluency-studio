import { eq } from "drizzle-orm";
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
}

export const DEMO_USER: AuthenticatedUser = {
  id: "demo-user",
  name: "Ahmed (Demo)",
  email: "demo@fluencystudio.app",
  isDemoMode: true,
};

async function activeUser(id: string): Promise<AuthenticatedUser | null> {
  const { users } = schema;
  const [user] = await getDb()
    .select({ id: users.id, name: users.name, email: users.email, accessStatus: users.accessStatus })
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  if (!user || (user.accessStatus !== "active" && !isOwnerEmail(user.email))) return null;
  return { id: user.id, name: user.name, email: user.email, isDemoMode: false };
}

/**
 * Returns the active session user, or the deterministic Local Demo User when DATABASE_URL is unset.
 */
export async function getCurrentUser(): Promise<AuthenticatedUser | null> {
  if (!isDatabaseConfigured()) {
    return DEMO_USER;
  }

  try {
    const requestHeaders = await headers();
    const session = await getAuth().api.getSession({
      headers: requestHeaders,
    });
    if (!session?.user) {
      return null;
    }
    return await activeUser(session.user.id);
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
    if (!(await activeUser(verified.key.referenceId))) {
      return { valid: false, userId: null };
    }
    return {
      valid: true,
      userId: verified.key.referenceId,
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
      if (!isDatabaseConfigured()) {
        return DEMO_USER;
      }
      return {
        id: apiKeyResult.userId,
        name: apiKeyResult.keyName ?? "API Client",
        email: "",
        isDemoMode: false,
      };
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
  const origin = new URL(base).origin;
  const suppliedOrigin = request.headers.get("origin");
  if (suppliedOrigin !== null && suppliedOrigin !== origin) {
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  }
  return { ...user, origin };
}
