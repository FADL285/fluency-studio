import { randomBytes } from "node:crypto";
import { config } from "dotenv";
import { and, eq, ne, sql } from "drizzle-orm";
import { hashInviteToken, normalizeEmail, ownerSetupIdentifier } from "@/lib/auth/invitations";
import { getDb, isDatabaseConfigured, schema } from "@/lib/db";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

function readFlag(name: string): string | null {
  const prefix = `--${name}=`;
  const hit = process.argv.find((arg) => arg.startsWith(prefix));
  return hit ? hit.slice(prefix.length).trim() : null;
}

function fail(message: string) {
  console.error(message);
  process.exitCode = 1;
}

async function main() {
  if (!isDatabaseConfigured()) {
    return fail("DATABASE_URL is not configured. Set it in .env.local or your environment.");
  }

  const configured = normalizeEmail(process.env.OWNER_EMAIL ?? "");
  if (!configured || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configured)) {
    return fail("OWNER_EMAIL is missing or invalid. Set OWNER_EMAIL in .env.local or your environment.");
  }
  const flagEmail = readFlag("email");
  const ownerEmail = normalizeEmail(flagEmail ?? configured);
  if (configured !== ownerEmail) {
    return fail("--email must match the configured OWNER_EMAIL.");
  }

  const rawUrl = (readFlag("url") ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3000").trim();
  if (!URL.canParse(rawUrl)) return fail("BETTER_AUTH_URL is invalid.");
  const url = new URL(rawUrl);
  const localHttp = url.protocol === "http:" && process.env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !localHttp) || url.username || url.password ||
      url.pathname !== "/" || url.search || url.hash) {
    return fail("Use an HTTPS origin or a development HTTP loopback origin.");
  }

  const db = getDb();
  const { users, verifications } = schema;
  async function ownerExists() {
    const [existing] = await db.select({ id: users.id }).from(users)
      .where(eq(sql`lower(trim(${users.email}))`, ownerEmail)).limit(1);
    if (existing) console.log(`Owner account already exists. Sign in at ${url.origin}/login`);
    return Boolean(existing);
  }
  if (await ownerExists()) return;

  const identifier = ownerSetupIdentifier(ownerEmail);
  // The existing primary key serializes concurrent rotations for this owner.
  const id = hashInviteToken(identifier);
  const rawToken = randomBytes(32).toString("hex");
  const now = new Date();
  const link = {
    value: hashInviteToken(rawToken),
    expiresAt: new Date(now.getTime() + 30 * 60 * 1000),
    updatedAt: now,
  };
  await db.batch([
    db.delete(verifications).where(and(
      eq(verifications.identifier, identifier),
      ne(verifications.id, id),
    )),
    db.insert(verifications).values({ id, identifier, ...link, createdAt: now })
      .onConflictDoUpdate({ target: verifications.id, set: link }),
  ]);

  const [[existingAfter], [stored]] = await db.batch([
    db.select({ id: users.id }).from(users)
      .where(eq(sql`lower(trim(${users.email}))`, ownerEmail)).limit(1),
    db.select({ value: verifications.value }).from(verifications)
      .where(eq(verifications.id, id)).limit(1),
  ]);
  if (existingAfter) {
    await db.delete(verifications).where(and(eq(verifications.id, id), eq(verifications.value, link.value)));
    console.log(`Owner account already exists. Sign in at ${url.origin}/login`);
    return;
  }
  if (stored?.value !== link.value) {
    return fail("Another owner setup link was issued concurrently. Run the command again if needed.");
  }

  const setupUrl = `${url.origin}/signup?invite=${rawToken}`;
  console.log("\nOne-time Owner Setup Link (valid 30 minutes, deletes itself on first use):");
  console.log(`  Owner email: ${ownerEmail}`);
  console.log(`  Setup URL:   ${setupUrl}\n`);
}

export const completion = main().catch(() => {
  fail("Failed to create owner setup link. Check the database configuration and try again.");
});
