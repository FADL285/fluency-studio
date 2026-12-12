import { apiKey } from "@better-auth/api-key";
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

function createAuthInstance() {
  const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET?.trim() || undefined,
    baseURL: process.env.BETTER_AUTH_URL?.trim() || "http://localhost:3000",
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
    plugins: [apiKey(), nextCookies()],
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
