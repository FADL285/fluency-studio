import { POST as mcp } from "@/app/api/mcp/route";
import { POST as capture } from "@/app/api/capture/route";
import { createHash } from "node:crypto";
import { GET as verify } from "@/app/api/invitations/verify/route";
import { GET as list, POST as create } from "@/app/api/admin/invitations/route";
import { DELETE as revoke } from "@/app/api/admin/invitations/[id]/route";
import { PATCH as update } from "@/app/api/admin/users/[userId]/route";
import { GET as profile, POST as manageKey } from "@/app/api/profile/route";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getCurrentUser, verifyApiKeyHeader } from "@/lib/auth/session";

const { query, transaction, getSession, createApiKey, verifyApiKey } = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn((queries: unknown[]) => Promise.all(queries)),
  getSession: vi.fn(),
  createApiKey: vi.fn(),
  verifyApiKey: vi.fn(),
}));
vi.mock("@neondatabase/serverless", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@neondatabase/serverless")>()),
  neon: () => ({ query, transaction }),
}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth/auth", () => ({
  authOrigin: () => origin,
  getAuth: () => ({
    api: {
      getSession,
      verifyApiKey,
      createApiKey,
    },
  }),
}));

const owner = ["owner", "Owner", "owner@example.org", "active"];
const friend = ["friend", "Friend", "friend@example.org", "active"];
const revoked = [...friend.slice(0, 3), "revoked"];
const rows = (...rows: unknown[][]) => query.mockResolvedValueOnce({ rows });
const origin = "https://studio.example.org";
const request = (headers: Record<string, string> = {}, body?: unknown, method = body ? "POST" : "GET") =>
  new Request(origin, { method, headers: { origin, ...headers }, body: JSON.stringify(body) });

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://invalid.test/test");
  vi.stubEnv("BETTER_AUTH_URL", origin);
  vi.stubEnv("GOOGLE_CLIENT_ID", "");
  vi.stubEnv("OWNER_EMAIL", " OWNER@example.org ");
  getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: "owner", email: owner[2] } });
  verifyApiKey.mockResolvedValue({ valid: true, key: { referenceId: "friend" } });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

it("refuses a suspended member despite cached browser or API-key credentials", async () => {
  getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: "friend", email: owner[2] } });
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
    getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: "friend" } });
    rows(friend);
    expect((await route(request())).status).toBe(403);
    getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: "owner" } });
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
  const response = await list(new Request(origin));
  expect(response.status).toBe(200);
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

const verification = (token?: string) => verify(new Request(
  origin + "/api/invitations/verify" + (token === undefined ? "" : "?token=" + encodeURIComponent(token)),
));

it("skips DB queries for absent/malformed tokens and keeps constant failure shape for unknown tokens", async () => {
  vi.stubEnv("OWNER_BOOTSTRAP_SECRET", "  ");
  query.mockResolvedValue({ rows: [] });
  const failure = await (await verification()).json();
  expect(failure).toEqual({
    valid: false, inviteOnlyMode: true, isDemoMode: false,
    googleEnabled: false, ownerBootstrapSecretEnabled: false,
  });
  for (const token of ["", " ", "invalid", "x".repeat(500)]) {
    expect(await (await verification(token)).json()).toEqual(failure);
  }
  expect(transaction).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();

  for (const token of ["a".repeat(32), "b".repeat(64)]) {
    expect(await (await verification(token)).json()).toEqual(failure);
  }
  expect(transaction).toHaveBeenCalledTimes(2);
  expect(query).toHaveBeenCalledTimes(6);
  for (let i = 3; i < 6; i++) expect(query.mock.calls[i][0]).toBe(query.mock.calls[i % 3][0]);
});

it("keeps member labels private and requires a pending unexpired token digest", async () => {
  const token = "a".repeat(32);
  rows([friend[2], new Date(), "private label"]);
  rows();
  rows();
  const payload = await (await verification(token)).json();
  const [sql, params] = query.mock.calls[0];
  expect(sql).toContain('"expires_at" > now()');
  expect(params).toContain("pending");
  expect(params).toContain(createHash("sha256").update(token).digest("hex"));
  expect(payload).toMatchObject({ valid: true, email: friend[2] });
  expect(payload).not.toHaveProperty("note");
  expect(sql).not.toContain('"note"');
});

it("shows a one-time setup link only until an owner exists", async () => {
  vi.stubEnv("OWNER_BOOTSTRAP_SECRET", "configured");
  const token = "b".repeat(64);
  const expires = new Date(Date.now() + 60000);
  rows();
  rows([expires]);
  rows();
  const res = await verification(token);
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(await res.json()).toMatchObject({
    valid: true, isOwnerSetup: true, email: owner[2], expiresAt: expires.toISOString(),
    ownerBootstrapSecretEnabled: true,
  });
  const [sql, params] = query.mock.calls[1];
  expect(sql).toContain('"expires_at" > now()');
  expect(params).toContain("owner-setup:" + owner[2]);
  expect(params).toContain(createHash("sha256").update(token).digest("hex"));
  expect(query.mock.calls[2][0]).toContain('lower(trim("users"."email"))');
  rows();
  rows([expires]);
  rows(["existing"]);
  query.mockResolvedValue({ rows: [] });
  expect(await (await verification(token)).json()).toEqual(await (await verification()).json());
  expect(JSON.stringify(query.mock.calls)).not.toContain(token);
});

it("reports a temporary verification outage cleanly without exposing database errors", async () => {
  const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
  query.mockRejectedValueOnce(new Error("private details")).mockResolvedValue({ rows: [] });
  const res = await verification("f".repeat(64));
  expect(res.status).toBe(503);
  expect(await res.text()).not.toContain("private details");
  expect(errSpy).toHaveBeenCalledWith("[invitations/verify] database query failed");
  errSpy.mockRestore();
});

it.each([
  ["", "owner@example.org", "secret", true, false, false],
  ["postgres://invalid.test/db", " ", "secret", false, false, true],
  ["postgres://invalid.test/db", owner[2], " ", false, true, false],
  ["postgres://invalid.test/db", owner[2], "secret", false, true, true],
] as const)("renders login mode flags on the server (%s, %s, %s)", async (
  database, email, googleSecret, isDemoMode, inviteOnlyMode, googleEnabled,
) => {
  vi.stubEnv("DATABASE_URL", database);
  vi.stubEnv("OWNER_EMAIL", email);
  vi.stubEnv("GOOGLE_CLIENT_ID", "configured");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", googleSecret);
  const login = await import("@/app/(auth)/login/page");
  expect(login.dynamic).toBe("force-dynamic");
  getSession.mockResolvedValue(null);
  expect((await login.default({})).props).toEqual({ nextPath: "/", isDemoMode, inviteOnlyMode, googleEnabled });
  expect(query).not.toHaveBeenCalled();
});

it("only revokes pending invitations", async () => {
  rows(owner);
  rows(["id"]);
  const response = await revoke(new Request(origin, { method: "DELETE", headers: { origin } }), invite);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(query.mock.calls[1][1]).toContain("pending");
  for (const [records, code] of [[[], 404], [[["accepted"]],409]] as const) {
    rows(owner);
    rows();
    query.mockResolvedValueOnce({ rows: records });
    expect((await revoke(request({}, undefined, "DELETE"), invite)).status).toBe(code);
  }
});

it("purges scoped sessions and keys atomically on both suspension and restoration", async () => {
  for (const accessStatus of ["revoked", "active"] as const) {
    query.mockClear();
    transaction.mockClear();
    rows(owner);
    rows(accessStatus === "revoked"
      ? [friend[2], "active", null]
      : [friend[2], "revoked", new Date("2026-01-01")]);
    for (let i = 0; i < 6; i++) rows();
    const response = await update(request({}, { accessStatus }, "PATCH"), member);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction.mock.calls[0][0]).toHaveLength(6);
    expect(query.mock.calls[2][1]).toContain(accessStatus);
    expect(query.mock.calls[3][0]).toMatch(/delete from "sessions" where .*"user_id"/);
    expect(query.mock.calls[4][0]).toMatch(/delete from "apikey" where .*"reference_id"/);
    for (const [i, table] of ["oauth_access_token", "oauth_refresh_token", "oauth_consent"].entries()) {
      expect(query.mock.calls[5 + i][0]).toMatch(new RegExp(`delete from "${table}" where .*"user_id"`));
    }
    for (const [, params] of query.mock.calls.slice(2)) expect(params).toContain("friend");
  }
});

it("never suspends the owner", async () => {
  rows(owner);
  expect((await update(request({}, { accessStatus: "revoked" }, "PATCH"), {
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

it("accepts active personal keys in either MCP header", async () => {
  for (const header of ["authorization", "x-api-key"]) {
    verifyApiKey.mockClear();
    rows(friend);
    const response = await mcp(request({
      [header]: header === "authorization" ? "Bearer fs_live_test" : "fs_live_test",
      accept: "application/json, text/event-stream", "content-type": "application/json",
    }, { jsonrpc: "2.0", id: 1, method: "tools/list" }));
    expect(response.status).toBe(200);
    expect(verifyApiKey).toHaveBeenCalledTimes(1);
    expect(verifyApiKey).toHaveBeenCalledWith({ body: { key: "fs_live_test" } });
  }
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
  expect((await update(request({}, { accessStatus: "active" }, "PATCH"), member)).status).toBe(409);
});

it("exposes the owner flag only for the current database identity", async () => {
  for (const user of [owner, friend]) {
    getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: user[0] } });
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
    getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: identity[0] } });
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

it("deletes only the freshly minted key when suspension races key creation", async () => {
  getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: "friend" } });
  rows(friend);
  createApiKey.mockResolvedValue({
    id: "fresh-key", key: "secret-material", createdAt: new Date(), enabled: true,
  });
  rows(revoked);
  rows();
  const response = await manageKey(request({}, { action: "create_api_key", name: "Capture" }));
  expect(createApiKey).toHaveBeenCalledOnce();
  expect(response.status).toBe(403);
  const payload = await response.json();
  expect(payload).toMatchObject({ code: "ACCESS_SUSPENDED" });
  expect(JSON.stringify(payload)).not.toContain("secret-material");
  const [sql, params] = query.mock.calls[2];
  expect(sql).toMatch(/delete from "apikey" where .*"id" = \$1 and .*"reference_id" = \$2/);
  expect(params).toEqual(["fresh-key", "friend"]);
});

it("returns the fresh key when the member is still active", async () => {
  getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: "friend" } });
  rows(friend);
  createApiKey.mockResolvedValue({
    id: "fresh-key", key: "secret-material", createdAt: new Date(), enabled: true,
  });
  rows(friend);
  const response = await manageKey(request({}, { action: "create_api_key", name: "Capture" }));
  expect(response.status).toBe(201);
  expect((await response.json()).apiKey.key).toBe("secret-material");
  expect(query).toHaveBeenCalledTimes(2);
});

it("rejects a cookie-cached session whose row was deleted (sign-out, suspension, restore)", async () => {
  query.mockResolvedValueOnce({ rows: [] });
  expect(await getCurrentUser()).toBeNull();
});

it("denies revoked owners access through both the session and the API key", async () => {
  const suspendedOwner = [...owner.slice(0, 3), "revoked"];
  rows(suspendedOwner);
  expect(await getCurrentUser()).toBeNull();
  rows(suspendedOwner);
  verifyApiKey.mockResolvedValue({ valid: true, key: { referenceId: "owner" } });
  expect((await verifyApiKeyHeader(request({ "x-api-key": "key" }))).valid).toBe(false);
});

it("rejects non-HTTPS production origins before issuing invitations", async () => {
  const insecure = "http://studio.example.org";
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_URL", insecure);
  rows(owner);
  const response = await create(request({ origin: insecure }, { email: friend[2] }));
  expect(response.status).toBe(500);
  expect(transaction).not.toHaveBeenCalled();
});

it("uses verified owner identity for profile and key metadata without granting admin access", async () => {
  verifyApiKey.mockResolvedValue({
    valid: true, key: { referenceId: "owner", name: "Automation" },
  });
  getSession.mockResolvedValue(null);
  rows(owner);
  rows(["id", "owner"]);
  rows(["key-id", "Automation", "prefix", true, new Date()]);
  const req = request({ "x-api-key": "key" });
  const result = await profile(req);
  expect(result.status).toBe(200);
  const payload = await result.json();
  expect(payload.profile).toMatchObject({
    isOwner: true, inviteOnlyMode: true, userId: owner[0], name: owner[1], email: owner[2],
  });
  expect(payload.apiKeys[0]).toMatchObject({ id: "key-id", name: "Automation" });
  expect(payload.apiKeys[0]).not.toHaveProperty("key");
  expect(query.mock.calls[2][1]).toEqual(["owner"]);
  expect((await list(req)).status).toBe(403);
});

for (const [method, handler] of Object.entries({
  POST: create,
  PATCH: (req: Request) => update(req, member),
  DELETE: (req: Request) => revoke(req, invite),
})) {
  it(`requires a matching Origin for admin ${method}`, async () => {
    query.mockResolvedValue({ rows: [owner] });
    for (const headers of [new Headers(), new Headers({ origin: "null" }), new Headers({ origin: "https://other.example" })]) {
      expect((await handler(new Request(origin, { method, headers }))).status).toBe(403);
    }
    expect(transaction).not.toHaveBeenCalled();
  });
}

it("accepts only single internal destinations outside auth routes", async () => {
  const { resolveSafeNext } = await import("@/lib/auth/mode");
  for (const path of ["/vault", "/learn/gen-b2-1?tab=quiz", "/login-help"]) {
    expect(resolveSafeNext(path)).toBe(path);
  }
  expect(resolveSafeNext("/capture?title=عربي")).toBe("/capture?title=%D8%B9%D8%B1%D8%A8%D9%8A");
  for (const path of [
    undefined, null, "", ["/vault"], "vault", "https://evil.com", "//evil.com",
    "/\\evil", "/\t/evil", "/login", "/signup", "/login?next=/vault",
    "/signup?invite=test", "/login/a", "/signup/a", "/login#x", "/a/../signup",
    "/a/..//evil.com",
  ]) expect(resolveSafeNext(path)).toBe("/");
});

it("preserves share target search params across proxy login redirect", async () => {
  const { NextRequest } = await import("next/server");
  const { proxy } = await import("@/proxy");
  const response = proxy(new NextRequest("https://studio.example/capture?title=hello&text=world"));
  expect(response.headers.get("location")).toBe(
    "https://studio.example/login?next=%2Fcapture%3Ftitle%3Dhello%26text%3Dworld",
  );
});

it.each([undefined, "/vault", "//evil.com"])("redirects active login with next %s", async (next) => {
  const { default: login } = await import("@/app/(auth)/login/page");
  rows(owner);
  await expect(login({ searchParams: Promise.resolve({ next }) })).rejects.toMatchObject({
    digest: `NEXT_REDIRECT;replace;${next === "/vault" ? next : "/"};307;`,
  });
});

it("redirects active signup to home", async () => {
  const signup = await import("@/app/(auth)/signup/page");
  expect(signup.dynamic).toBe("force-dynamic");
  rows(owner);
  await expect(signup.default()).rejects.toMatchObject({ digest: "NEXT_REDIRECT;replace;/;307;" });
});

it.each(["demo", "stale", "revoked", "error"])("renders both auth pages for %s", async (mode) => {
  const { default: login } = await import("@/app/(auth)/login/page");
  const { default: signup } = await import("@/app/(auth)/signup/page");
  if (mode === "demo") vi.stubEnv("DATABASE_URL", undefined);
  if (mode === "stale") getSession.mockResolvedValue(null);
  if (mode === "error") getSession.mockRejectedValue(new Error("offline"));
  if (mode === "revoked") {
    getSession.mockResolvedValue({ session: { id: "session-1" }, user: { id: "friend" } });
    query.mockResolvedValue({ rows: [revoked] });
  }
  expect((await login({ searchParams: Promise.resolve({ next: "/vault" }) })).props.nextPath).toBe("/vault");
  expect((await signup()).type).toBeDefined();
  if (mode === "demo") expect(getSession).not.toHaveBeenCalled();
});
