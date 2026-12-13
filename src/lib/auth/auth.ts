import { apiKey } from "@better-auth/api-key";
import { cimd } from "@better-auth/cimd";
import { fetchClientMetadataResource } from "@better-auth/cimd/node";
import { mcp } from "@better-auth/mcp";
import { jwt } from "better-auth/plugins";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";
import {
  authorizeRegistration,
  databaseHooks,
  isInviteOnlyMode,
  normalizeEmail,
} from "./invitations";

export const oauthScopes = ["openid", "profile", "email", "offline_access", "mcp:tools"];

export function authOrigin() {
  const baseURL = process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000";
  const url = new URL(baseURL);
  if (url.username || url.password || url.search || url.hash || url.pathname.replace(/\/+$/, "")) {
    throw new Error("BETTER_AUTH_URL must be an origin without credentials, path, query or fragment");
  }
  return url.origin;
}

function createAuthInstance() {
  const baseURL = authOrigin();
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET?.trim() || undefined,
    baseURL,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: {
        ...schema,
        user: schema.users,
        session: schema.sessions,
        account: schema.accounts,
        verification: schema.verifications,
      },
      transaction: false,
    }),
    user: {
      additionalFields: {
        accessStatus: { type: "string", input: false, returned: false },
      },
    },
    databaseHooks,
    hooks: {
      // With autoSignIn off, Better Auth masks create-hook denials as synthetic success.
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-up/email" && isInviteOnlyMode() && typeof ctx.body?.email === "string") {
          await authorizeRegistration(normalizeEmail(ctx.body.email), false, ctx.headers);
        }
      }),
    },
    emailAndPassword: {
      autoSignIn: !isInviteOnlyMode(),
      enabled: true,
    },
    ...(googleClientId && googleClientSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
    plugins: [
      apiKey(),
      jwt({ jwt: { issuer: baseURL } }),
      mcp({
        resource: `${baseURL}/api/mcp`,
        loginPage: "/login",
        consentPage: "/consent",
        scopes: oauthScopes,
        grantTypes: ["authorization_code", "refresh_token"],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
      cimd({ fetchClientMetadataResource, metadataProfile: "mcp-2026-07-28" }),
      nextCookies(),
    ],
  });
}

export type AppAuth = ReturnType<typeof createAuthInstance>;

const globalForAuth = globalThis as typeof globalThis & {
  __fluencyStudioAuth?: AppAuth;
};

/**
 * Lazily creates and caches Better Auth only when DATABASE_URL is configured.
 * Avoids throwing during build time or Local Demo Mode.
 */
export function getAuth(): AppAuth {
  if (!isDatabaseConfigured()) {
    throw new Error(
      "Better Auth requires DATABASE_URL. Check isDatabaseConfigured() before calling getAuth().",
    );
  }

  if (!globalForAuth.__fluencyStudioAuth) {
    globalForAuth.__fluencyStudioAuth = createAuthInstance();
  }

  return globalForAuth.__fluencyStudioAuth;
}
