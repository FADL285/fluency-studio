import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Keep both configuration and Neon offline even while importing the CLI entry point.
const { query, transaction } = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn((queries: unknown[]) => Promise.all(queries)),
}));
vi.mock("dotenv", () => ({ config: vi.fn() }));
vi.mock("@neondatabase/serverless", async (original) => ({
  ...(await original<typeof import("@neondatabase/serverless")>()),
  neon: () => ({ query, transaction }),
}));

const originalArgs = process.argv;
const exitCode = process.exitCode;
const start = new Date("2026-04-10T01:00:00Z");

let lastInsertedDigest: string | null = null;

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://unreachable.invalid/test");
  vi.stubEnv("OWNER_EMAIL", " Owner@Example.org ");
  vi.stubEnv("BETTER_AUTH_URL", "https://studio.example.org");
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(start);
  lastInsertedDigest = null;
  query.mockImplementation(async (sql: string, params: unknown[]) => {
    if (sql.includes('insert into "verifications"')) {
      lastInsertedDigest = String(params[2] ?? "");
      return { rows: [] };
    }
    if (sql.includes('from "verifications"') && lastInsertedDigest) {
      return { rows: [[lastInsertedDigest]] };
    }
    return { rows: [] };
  });
});

afterEach(() => {
  process.argv = originalArgs;
  process.exitCode = exitCode;
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

async function run(...flags: string[]) {
  vi.resetModules();
  process.argv = ["node", "create-owner-link.ts", ...flags];
  await (await import("../../../scripts/create-owner-link")).completion;
  return vi.mocked(console.log).mock.calls.flat().join("\n");
}

it("stores only the digest for 30 minutes, rotating one owner row and removing legacy links", async () => {
  const output = await run("--email=owner@example.org");
  const token = output.match(/https:\/\/studio\.example\.org\/signup\?invite=([a-f0-9]{64})/)?.[1];
  expect(token).toBeDefined();
  const digest = createHash("sha256").update(token!).digest("hex");
  expect(JSON.stringify(query.mock.calls)).not.toContain(token);
  const [, [remove, removed], [insert, values]] = query.mock.calls;
  expect(transaction).toHaveBeenCalledTimes(2);
  expect(remove).toMatch(/delete from "verifications".*"identifier" = .*"id" <>/);
  expect(removed).toContain("owner-setup:owner@example.org");
  expect(insert).toContain('on conflict ("id") do update');
  expect(values).toContain(digest);
  expect(values).toContain("2026-04-10T01:30:00.000Z");
  const id = values[0];
  expect(removed).toContain(id);
  query.mockClear();
  await run();
  expect(query.mock.calls[2][1][0]).toBe(id);
  expect(query.mock.calls[2][1]).not.toContain(digest);
});

it.each([
  "--email=wrong@example.org",
  "--url=http://example.org",
  "--url=ftp://localhost",
  "--url=https://user:secret@example.org",
  "--url=secret",
])("fails before DB access and omits raw invalid input for %s", async (flag) => {
  await run(flag);
  expect(process.exitCode).toBe(1);
  expect(query).not.toHaveBeenCalled();
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("secret");
});

it("rejects --email when OWNER_EMAIL is unset before DB access", async () => {
  vi.stubEnv("OWNER_EMAIL", "");
  await run("--email=me@example.org", "--url=https://studio.example.org");
  expect(process.exitCode).toBe(1);
  expect(query).not.toHaveBeenCalled();
});

it("permits loopback HTTP in development when OWNER_EMAIL is configured", async () => {
  vi.stubEnv("OWNER_EMAIL", "me@example.org");
  vi.stubEnv("NODE_ENV", "development");
  expect(await run("--email=me@example.org", "--url=http://localhost:3000"))
    .toContain("http://localhost:3000/signup?invite=");
});

it("suppresses printing if a concurrent issuance replaced the verification digest", async () => {
  query.mockImplementation(async (sql: string) => {
    if (sql.includes('from "verifications"')) {
      return { rows: [["replaced-by-concurrent-run"]] };
    }
    return { rows: [] };
  });
  const output = await run();
  expect(process.exitCode).toBe(1);
  expect(output).not.toContain("?invite=");
});

it("rejects loopback HTTP in production", async () => {
  vi.stubEnv("NODE_ENV", "production");
  await run("--url=http://localhost");
  expect(process.exitCode).toBe(1);
  expect(query).not.toHaveBeenCalled();
});

it("does not issue setup credentials to an existing owner", async () => {
  query.mockResolvedValueOnce({ rows: [["owner"]] });
  expect(await run()).not.toContain("?invite=");
  expect(transaction).not.toHaveBeenCalled();
});

it("withholds the link if the owner registered during issuance", async () => {
  for (let n = 0; n < 3; n++) query.mockResolvedValueOnce({ rows: [] });
  query.mockResolvedValueOnce({ rows: [["owner"]] });
  expect(await run()).not.toContain("?invite=");
  expect(query.mock.calls[3][0]).toContain('from "users"');
});

it("never prints raw DB errors", async () => {
  query.mockRejectedValueOnce(new Error("sensitive database details"));
  await run();
  expect(process.exitCode).toBe(1);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("sensitive");
});
