import { headers } from "next/headers";
import { getAuth } from "@/lib/auth/auth";
import { isDatabaseConfigured } from "@/lib/db";
import { getDemoStore } from "@/lib/demo/store";

export interface AuthenticatedUser {
  id: string;
  name: string;
  email: string;
  isDemoMode: boolean;
}

export interface ApiKeyVerificationResult {
  valid: boolean;
  userId?: string;
  keyName?: string;
}

export const DEMO_USER: AuthenticatedUser = {
  id: "demo-user",
  name: "Ahmed (Demo)",
  email: "demo@fluencystudio.app",
  isDemoMode: true,
};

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
    return {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      isDemoMode: false,
    };
  } catch {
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
