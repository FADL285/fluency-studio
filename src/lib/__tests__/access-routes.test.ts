import { POST as mcp } from "@/app/api/mcp/route";
import { POST as capture } from "@/app/api/capture/route";
import { createHash } from "node:crypto";
import { GET as verify } from "@/app/api/invitations/verify/route";
import { GET as list, POST as create } from "@/app/api/admin/invitations/route";
import { DELETE as revoke } from "@/app/api/admin/invitations/[id]/route";
import { PATCH as update } from "@/app/api/admin/users/[userId]/route";
import { GET as profile } from "@/app/api/profile/route";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getCurrentUser, verifyApiKeyHeader } from "@/lib/auth/session";

const { query, transaction, getSession } = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn((queries: unknown[]) => Promise.all(queries)),
  getSession: vi.fn(),
}));
vi.mock("@neondatabase/serverless", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@neondatabase/serverless")>()),
  neon: () => ({ query, transaction }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth/auth", () => ({
  getAuth: () => ({
    api: {
      getSession,
      verifyApiKey: async () => ({ valid: true, key: { referenceId: "friend" } }),
    },
  }),
}));

const owner = ["owner", "Owner", "owner@example.org", "active"];
const friend = ["friend", "Friend", "friend@example.org", "active"];
const revoked = [...friend.slice(0, 3), "revoked"];
const rows = (...rows: unknown[][]) => query.mockResolvedValueOnce({ rows });
const origin = "https://studio.example.org";
const request = (headers: Record<string, string> = {}, body?: unknown) =>
  new Request(origin, { method: body ? "POST" : "GET", headers, body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://invalid.test/test");
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("OWNER_EMAIL", " OWNER@example.org ");
  getSession.mockResolvedValue({ user: { id: "friend", email: owner[2] } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("refuses a suspended member despite cached browser or API-key credentials", async () => {
  rows(revoked);
  expect(await getCurrentUser()).toBeNull();
  rows(revoked);
  expect(await verifyApiKeyHeader(request({ "x-api-key": "key" }))).toEqual({
    valid: false, userId: null,
  });
});

const invite = { params: Promise.resolve({ id: "invitation" }) };
const member = { params: Promise.resolve({ userId: "friend" }) };

for (const [method, route] of Object.entries({
  list, create,
  revoke: (req: Request) => revoke(req, invite),
  update: (req: Request) => update(req, member),
})) {
  it(`${method} rejects anonymous, member, API-key and mixed callers`, async () => {
    getSession.mockResolvedValueOnce(null);
    expect((await route(request())).status).toBe(401);
    rows(friend);
    expect((await route(request())).status).toBe(403);
    getSession.mockResolvedValue({ user: { id: "owner" } });
    rows(owner);
    expect((await route(request({ authorization: "Bearer token" }))).status).toBe(403);
    expect((await route(request({ "x-api-key": "key", cookie: "session=owner" }))).status).toBe(403);
  });
}

it("creates one link without storing plaintext or returning its digest", async () => {
  rows(owner);
  rows();
  rows();
  rows(["id", friend[2], null, "pending", new Date(), null, null, new Date()]);
  rows();
  const result = await create(request({}, { email: " Friend@Example.org " }));
  expect(result.status).toBe(201);
  const payload = await result.json();
  const url = new URL(payload.inviteUrl);
  expect(url.origin + url.pathname).toBe(origin + "/signup");
  const token = url.searchParams.get("invite")!;
  expect(token).toMatch(/^[\w-]{32}$/);
  const hash = createHash("sha256").update(token).digest("hex");
  expect(JSON.stringify(query.mock.calls)).toContain(hash);
  expect(JSON.stringify(query.mock.calls)).not.toContain(token);
  expect(JSON.stringify(payload)).not.toContain(hash);
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[2][1]).toContain(friend[2]);
  expect(query.mock.calls[2][1]).toContain("pending");
});

it("lists member roles and excludes credentials", async () => {
  rows(owner);
  rows();
  rows([...owner, null, new Date()], [...friend, null, new Date()], [...revoked, null, new Date()]);
  const response = await list(request());
  expect((await response.json()).members.map((m: { isOwner: boolean }) => m.isOwner)).toEqual([true,false]);
  expect(JSON.stringify(query.mock.calls)).not.toContain("token_hash");
});

it("rejects invalid invite targets and expiry", async () => {
  for (const body of [{ email: owner[2] }, { email: friend[2], expiresInDays: 91 }, { email: "bad" }]) {
    rows(owner);
    expect((await create(request({}, body))).status).toBe(400);
  }
  rows(owner);
  rows(["active"]);
  expect((await create(request({}, { email: friend[2] }))).status).toBe(409);
});

it("enforces strict expiry, status and hashed lookup, returning one generic failure", async () => {
  const token = "a".repeat(32);
  const req = new Request(origin + "/api/invitations/verify?token=" + token);
  rows();
  const failure = await (await verify(req)).json();
  expect(failure).toEqual(await (await verify(request())).json());
  expect(failure).toMatchObject({ valid: false, inviteOnlyMode: true });
  const [sql, params] = query.mock.calls[0];
  expect(sql).toContain('"expires_at" >');
  expect(params).toContain("pending");
  expect(params).toContain(createHash("sha256").update(token).digest("hex"));
  rows([friend[2], new Date(), null]);
  expect(await (await verify(req)).json()).toMatchObject({ valid: true, email: friend[2] });
});

it("only revokes pending invitations", async () => {
  rows(owner);
  rows(["id"]);
  const response = await revoke(request(), invite);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(query.mock.calls[1][1]).toContain("pending");
  for (const [records, code] of [[[], 404], [[["accepted"]],409]] as const) {
    rows(owner);
    rows();
    query.mockResolvedValueOnce({ rows: records });
    expect((await revoke(request(), invite)).status).toBe(code);
  }
});

it("suspends with one scoped credential purge and restores without recreating keys", async () => {
  rows(owner);
  rows([friend[2]]);
  rows(["friend"]);
  rows();
  rows();
  const result = await update(request({}, { accessStatus: "revoked" }), member);
  expect(result.status).toBe(200);
  expect(result.headers.get("cache-control")).toBe("no-store");
  expect(transaction).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[3][0]).toContain('delete from "sessions"');
  expect(query.mock.calls[4][0]).toContain('delete from "apikey"');
  for (const [,params] of query.mock.calls.slice(2)) expect(params).toContain("friend");
  rows(owner);
  rows([friend[2]]);
  rows(["friend"]);
  expect((await update(request({}, { accessStatus: "active" }), member)).status).toBe(200);
  expect(transaction).toHaveBeenCalledTimes(1);
});

it("never suspends the owner", async () => {
  rows(owner);
  expect((await update(request({}, { accessStatus: "revoked" }), {
    params: Promise.resolve({ userId: "owner" }),
  })).status).toBe(400);
});

it("disables owner privileges and avoids DB access in demo", async () => {
  vi.stubEnv("DATABASE_URL", "");
  expect((await list(request())).status).toBe(403);
  expect((await (await profile(request())).json()).profile).toMatchObject({
    isOwner: false, inviteOnlyMode: false,
  });
  expect(query).not.toHaveBeenCalled();
});

it("blocks suspended keys at MCP and Capture, including mixed credentials", async () => {
  rows(revoked);
  expect((await mcp(request({ authorization: "Bearer key" }, {}))).status).toBe(401);
  rows(revoked);
  expect((await capture(request({ "x-api-key": "key", cookie: "session=owner" }, {}))).status).toBe(401);
});

it("prevents restoring an account whose invitation never completed", async () => {
  rows(owner);
  rows([friend[2], "revoked", null]);
  expect((await update(request({}, { accessStatus: "active" }), member)).status).toBe(409);
});

it("exposes the owner flag only for the current database identity", async () => {
  for (const user of [owner, friend]) {
    rows(user);
    rows(["id", user[0]]);
    rows();
    const result = await profile(request());
    expect((await result.json()).profile).toMatchObject({
      isOwner: user === owner, inviteOnlyMode: true,
    });
  }
});

it("rejects cross-origin writes even with an owner session", async () => {
  rows(owner);
  expect((await create(request({ origin: "https://other.example" }, {}))).status).toBe(403);
});

it("refuses to create production links without a trusted origin", async () => {
  vi.stubEnv("BETTER_AUTH_URL", "");
  vi.stubEnv("NODE_ENV", "production");
  rows(owner);
  expect((await create(request({}, { email: friend[2] }))).status).toBe(500);
  expect(transaction).not.toHaveBeenCalled();
});

it("reports incomplete signup separately from suspension", async () => {
  rows(owner);
  rows(["revoked", null]);
  const response = await create(request({}, { email: friend[2] }));
  expect(response.status).toBe(409);
  expect((await response.json()).error).toMatch(/incomplete/i);
});

it("withdraws a new invite if registration won the race", async () => {
  rows(owner);
  rows();
  rows();
  rows(["id", friend[2], null, "pending", new Date(), null, null, new Date()]);
  rows(["id"]);
  const response = await create(request({ origin }, { email: friend[2] }));
  expect(response.status).toBe(409);
  expect(await response.json()).not.toHaveProperty("inviteUrl");
  expect(query.mock.calls[4][0]).toContain("exists");
});

it("scopes vault data and curriculum progress to each caller, including the owner", async () => {
  const { GET: exportVault } = await import("@/app/api/export/route");
  const { GET: curriculum } = await import("@/app/api/curriculum/route");
  for (const identity of [owner, friend]) {
    query.mockClear();
    getSession.mockResolvedValue({ user: { id: identity[0] } });
    rows(identity);
    rows();
    rows();
    rows();
    expect((await exportVault(request())).status).toBe(200);
    rows(identity);
    rows();
    const catalog = await (await curriculum(request())).json();
    expect(catalog.units).toHaveLength(43);
    for (const index of [1, 2, 3, 5]) {
      const [sql, params] = query.mock.calls[index];
      expect(sql).toMatch(/where .*"user_id" = \$1/);
      expect(params).toEqual([identity[0]]);
    }
    expect(query.mock.calls[2][0]).toContain('or "grammar_notes"."user_id" is null');
  }
});
