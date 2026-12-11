import { apiKey } from "@better-auth/api-key";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";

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
    emailAndPassword: {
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
