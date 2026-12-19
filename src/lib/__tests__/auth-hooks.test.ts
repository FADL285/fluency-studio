import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { tokenKind } from "@/lib/auth/invitations";
import { getAuth } from "@/lib/auth/auth";

const records: MemoryDB = {};
vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: () => memoryAdapter(records),
}));

const query = vi.fn();
vi.mock("@neondatabase/serverless", () => ({
  neon: () => ({ query, transaction: (queries: unknown[]) => Promise.all(queries) }),
  neonConfig: {},
}));

const owner = "owner@example.com";
const friend = "friend+1@example.com";
const ownerToken = "0c".repeat(32);
const setupId = "random-verification-id";
const setupIdentifier = "owner-setup:owner@example.com";
const secret = "a".repeat(64);
const password = "test-password";
const signup = (email: string, headers: Record<string, string> = {}) =>
  getAuth().api.signUpEmail({ body: { name: "Test", email, password }, headers: new Headers(headers) });

function expectInviteLookup([sql, params]: unknown[], token?: string) {
  expect(sql).toContain('"access_invitations"."email" = $1');
  expect(sql).toContain('"access_invitations"."status" = $2');
  expect(sql).toContain('"access_invitations"."expires_at" > now()');
  expect(params).toMatchObject([friend, "pending", ...(token
    ? [createHash("sha256").update(token).digest("hex")]
    : []), 1]);
  if (token) expect(sql).toContain('"access_invitations"."token_hash" = $3');
  else expect(sql).not.toContain("token_hash");
}

describe("Workspace registration", () => {
  beforeEach(() => {
    query.mockReset().mockResolvedValue({ rows: [] });
    vi.stubEnv("GOOGLE_CLIENT_ID", "test");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "test");
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/test");
    vi.stubEnv("BETTER_AUTH_SECRET", "a-repeatable-random-test-secret-only-for-this-test");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
    vi.stubEnv("OWNER_EMAIL", " Owner@Example.COM ");
    vi.stubEnv("OWNER_BOOTSTRAP_SECRET", secret);
    Object.assign(records, { oauthResource: [], user: [], session: [], verification: [], account: [] });
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, "__fluencyStudioAuth");
    vi.unstubAllEnvs();
  });

  it("distinguishes strict owner and member tokens", () => {
    expect(tokenKind(ownerToken)).toBe("owner");
    expect(tokenKind("-_".repeat(16))).toBe("member");
    for (const malformed of ["", " ", ownerToken.toUpperCase(), ownerToken.slice(1), "x".repeat(33),
      "x".repeat(31) + "/", "x".repeat(31) + "=", ownerToken + " "]) {
      expect(tokenKind(malformed)).toBeNull();
    }
  });

  it.each(["", " ", "invalid", "a".repeat(32), ownerToken.toUpperCase(), ownerToken])(
    "never falls back to a valid bootstrap secret when an invite header is supplied (%s)",
    async (token) => {
      await expect(signup(owner, { "x-invite-token": token, "x-owner-bootstrap-secret": secret }))
        .rejects.toMatchObject({ statusCode: 403 });
      expect(records.user).toHaveLength(0);
      if (token !== ownerToken) expect(query).not.toHaveBeenCalled();
    },
  );

  it.each([ownerToken, "x", "x".repeat(33)])("rejects non-member tokens without a lookup (%s)", async (token) => {
    await expect(signup(friend, { "x-invite-token": token })).rejects.toMatchObject({ statusCode: 403 });
    expect(query).not.toHaveBeenCalled();
  });

  function mockOwnerSetup() {
    // Both the endpoint preflight and the create hook check the email and token.
    for (let i = 0; i < 2; i++) {
      query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [[setupId]] });
    }
  }

  it("claims a valid owner setup link without a bootstrap secret", async () => {
    vi.stubEnv("OWNER_BOOTSTRAP_SECRET", undefined);
    mockOwnerSetup();
    query.mockResolvedValueOnce({ rows: [[setupId]] }).mockResolvedValueOnce({ rows: [["user"]] });
    const result = await signup(owner.toUpperCase(), { "x-invite-token": ownerToken });
    expect(result.token).toBeNull();
    expect(records.user[0].accessStatus).toBe("revoked");
    const digest = createHash("sha256").update(ownerToken).digest("hex");
    expect(JSON.stringify(query.mock.calls)).not.toContain(ownerToken);
    const [lookup, lookupArgs] = query.mock.calls[1];
    expect(lookup).toContain('"expires_at" > now()');
    expect(lookupArgs).toEqual([setupIdentifier, digest, 1]);
    const [claim, params] = query.mock.calls[4];
    expect(claim).toContain('update "verifications"');
    expect(claim).toContain('"expires_at" > now()');
    expect(claim).toContain('exists (select "id" from "accounts"');
    expect(claim).toContain('exists (select "id" from "users"');
    expect(params).toEqual(expect.arrayContaining([setupIdentifier, setupId, digest, records.user[0].id]));
    const [activate, activationArgs] = query.mock.calls[5];
    expect(activate).toContain('update "users"');
    expect(activate).toContain('"revoked_at" is null');
    expect(activationArgs).toEqual(expect.arrayContaining([setupIdentifier, setupId, "claimed:" + records.user[0].id]));
    const [cleanup, cleanupArgs] = query.mock.calls[6];
    expect(cleanup).toContain('delete from "verifications"');
    expect(cleanupArgs).toContain(setupIdentifier);
  });

  it("fails closed if an owner link expires or gets replaced after validation", async () => {
    mockOwnerSetup();
    await expect(signup(owner, { "x-invite-token": ownerToken })).rejects.toMatchObject({ statusCode: 403 });
    const [cleanup, params] = query.mock.calls.at(-1)!;
    expect(cleanup).toContain('delete from "users"');
    expect(cleanup).toContain('"revoked_at" is null');
    expect(params).toEqual([records.user[0].id, "revoked"]);
    expect(records.session).toHaveLength(0);
  });

  it("denies password bootstrap without the secret", async () => {
    await expect(signup(owner)).rejects.toMatchObject({ statusCode: 403 });
    expect(records.user).toHaveLength(0);
  });

  it.each(["", " ", undefined])("requires a configured secret for owner password bootstrap", async (value) => {
    vi.stubEnv("OWNER_BOOTSTRAP_SECRET", value);
    await expect(signup(owner, { "x-owner-bootstrap-secret": secret }))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(records.user).toHaveLength(0);
  });

  it("allows owner login after removing the bootstrap secret", async () => {
    query.mockResolvedValue({ rows: [] });
    await signup(owner.toUpperCase(), { "x-owner-bootstrap-secret": secret });
    const [cleanup, params] = query.mock.calls.at(-2)!;
    const [orphanCleanup] = query.mock.calls.at(-1)!;
    expect(cleanup).toContain('delete from "verifications"');
    expect(params).toContain(setupIdentifier);
    expect(orphanCleanup).toContain('delete from "users"');
    expect(orphanCleanup).toContain('not exists (select "id" from "accounts"');
    vi.stubEnv("OWNER_BOOTSTRAP_SECRET", undefined);
    query.mockResolvedValue({ rows: [["active"]] });
    const login = await getAuth().api.signInEmail({ body: { email: owner, password } });
    expect(login.token).toBeTruthy();
    expect(records.user).toHaveLength(1);
  });

  it("does not exempt a revoked owner from the pre-insert check", async () => {
    query.mockResolvedValue({ rows: [] });
    await signup(owner, { "x-owner-bootstrap-secret": secret });
    query.mockResolvedValue({ rows: [["revoked"]] });
    await expect(getAuth().api.signInEmail({ body: { email: owner, password } }))
      .rejects.toMatchObject({ statusCode: 403, body: { code: "ACCESS_SUSPENDED" } });
    expect(records.session).toHaveLength(0);
  });

  it.each(["revoked", "missing"])("cleans up only the new session if the user is %s after insert", async (status) => {
    query.mockResolvedValue({ rows: [] });
    await signup(owner, { "x-owner-bootstrap-secret": secret });
    const memberId = records.user[0].id;
    vi.stubEnv("OWNER_EMAIL", "new-owner@example.com");
    let insertedId: string | undefined;
    query.mockImplementation(async (sql: string, params: string[]) => {
      if (sql.startsWith("select")) {
        expect(params[0]).toBe(memberId);
        if (!records.session.length) return { rows: [["active"]] };
        // Suspension won the race between the pre-check and the new session insert.
        insertedId = records.session[0].id;
        return { rows: status === "missing" ? [] : [[status]] };
      }
      records.session = records.session.filter(s => s.id !== params[0] || s.userId !== params[1]);
      return { rows: [] };
    });
    const response = await getAuth().handler(new Request("http://localhost:3000/api/auth/sign-in/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "http://localhost:3000" },
      body: JSON.stringify({ email: owner, password }),
    }));
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: "ACCESS_SUSPENDED" });
    expect(response.headers.get("set-cookie") ?? "").not.toContain("session_token=");
    const [cleanup, params] = query.mock.calls.at(-1)!;
    expect(cleanup).toContain('delete from "sessions"');
    expect(cleanup).toContain('"sessions"."id" = $1');
    expect(cleanup).toContain('"sessions"."user_id" = $2');
    expect(insertedId).toBeTruthy();
    expect(params).toEqual([insertedId, memberId]);
    expect(records.session).toHaveLength(0);
  });

  it("rejects an unmatched token before creating a password account", async () => {
    query.mockResolvedValue({ rows: [] });
    const token = "b".repeat(32);
    await expect(signup(friend.toUpperCase(), { "x-invite-token": token })).rejects.toMatchObject({ statusCode: 403 });
    expectInviteLookup(query.mock.calls[0], token);
    expect(records.user).toHaveLength(0);
  });

  async function googleCallback(email: string, emailVerified: boolean) {
    const auth = getAuth();
    const provider = (await auth.$context).socialProviders[0];
    Object.assign(provider, {
      validateAuthorizationCode: async () => ({ accessToken: "test" }),
      getUserInfo: async () => ({
        user: { id: "test", email, emailVerified, name: "Test" },
        data: { sub: "test" },
      }),
    });
    const response = await auth.api.signInSocial({
      body: { provider: "google", callbackURL: "/", disableRedirect: true },
      asResponse: true,
    });
    const state = new URL((await response.json()).url).searchParams.get("state");
    const cookie = response.headers.getSetCookie().map(c => c.split(";")[0]).join("; ");
    return auth.handler(new Request(
      "http://localhost:3000/api/auth/callback/google?code=test&state=" + state,
      { headers: { cookie } },
    ));
  }

  it("activates a verified Google invite before creating its first session", async () => {
    query.mockResolvedValueOnce({ rows: [["invite"]] })
      .mockResolvedValueOnce({ rows: [["invite"]] })
      .mockResolvedValueOnce({ rows: [["user"]] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValue({ rows: [["active"]] });
    const response = await googleCallback(friend.toUpperCase(), true);
    expect(response.headers.get("location")).toBe("/");
    expect(records.session).toHaveLength(1);
    expectInviteLookup(query.mock.calls[0]);
    const [claim, params] = query.mock.calls[1];
    expect(claim).toContain('exists (select "id" from "accounts"');
    expect(params).toEqual(expect.arrayContaining(["invite", friend, records.user[0].id, "pending"]));
    expect(query.mock.calls.map(([sql]) => sql.split(" ")[0])).toEqual(["select", "update", "update", "delete", "select", "select"]);
  });

  it.each([[owner, false], [friend, false], [friend, true]] as const)(
    "denies unauthorized Google signup for %s verified=%s", async (email, verified) => {
      query.mockResolvedValue({ rows: verified ? [] : [["invite"]] });
      await googleCallback(email.toUpperCase(), verified);
      if (verified) expectInviteLookup(query.mock.calls[0]);
      else expect(query).not.toHaveBeenCalled();
      expect(records.user).toHaveLength(0);
      expect(records.session).toHaveLength(0);
    });

  it("allows verified Google owner bootstrap without a secret and cleans up unlinked orphans", async () => {
    vi.stubEnv("OWNER_BOOTSTRAP_SECRET", undefined);
    query.mockResolvedValue({ rows: [["active"]] });
    await googleCallback(owner, true);
    const [cleanup, params] = query.mock.calls[0];
    expect(cleanup).toContain('delete from "verifications"');
    expect(params).toContain(setupIdentifier);
    const [orphanCleanup, orphanParams] = query.mock.calls[1];
    expect(orphanCleanup).toContain('delete from "users"');
    expect(orphanCleanup).toContain('not exists (select "id" from "accounts"');
    expect(orphanParams).toContain("active");
    expect(records.session).toHaveLength(1);
  });

  it.each(["", "wrong"])("denies invalid bootstrap credentials", async (value) => {
    await expect(signup(owner, { "x-owner-bootstrap-secret": value })).rejects.toMatchObject({ statusCode: 403 });
  });

  it("rejects secret reuse without adding another account or session", async () => {
    const headers = { "x-owner-bootstrap-secret": secret };
    query.mockResolvedValue({ rows: [] });
    await signup(owner, headers);
    query.mockResolvedValue({ rows: [["existing-owner"]] });
    await expect(signup(owner.toUpperCase(), headers)).rejects.toMatchObject({ statusCode: 403 });
    const [sql, params] = query.mock.calls.at(-1)!;
    expect(sql).toContain('lower(trim("users"."email"))');
    expect(params).toContain(owner);
    expect(records.user).toHaveLength(1);
    expect(records.session).toHaveLength(0);
  });

  it("blocks password signup with only the friend's email", async () => {
    await expect(signup(friend)).rejects.toMatchObject({ statusCode: 403 });
    expect(records.user).toHaveLength(0);
  });

  it("cleans up only a provisional user when the claim batch fails", async () => {
    query.mockResolvedValueOnce({ rows: [["invite"]] })
      .mockResolvedValueOnce({ rows: [["invite"]] })
      .mockRejectedValueOnce(new Error("batch failed"))
      .mockResolvedValue({ rows: [] });
    await expect(signup(friend, { "x-invite-token": "Z".repeat(32) })).rejects.toThrow();
    expect(query).toHaveBeenCalledTimes(6);
    const [cleanup, params] = query.mock.calls.at(-1)!;
    expect(cleanup).toContain('delete from "users"');
    expect(cleanup).toContain('"revoked_at" is null');
    expect(params).toEqual([records.user[0].id, "revoked"]);
    expect(records.session).toHaveLength(0);
  });

  it("fails closed when redemption loses a race", async () => {
    query.mockResolvedValueOnce({ rows: [["invite"]] }).mockResolvedValue({ rows: [] });
    await googleCallback(friend, true);
    expect(records.user[0].accessStatus).toBe("revoked");
    expect(records.session).toHaveLength(0);
  });

  it("permits password signup with a matching invite then denies a suspended login", async () => {
    const token = "S".repeat(32);
    query.mockResolvedValueOnce({ rows: [["invite"]] })
      .mockResolvedValueOnce({ rows: [["invite"]] })
      .mockResolvedValueOnce({ rows: [["invite"]] })
      .mockResolvedValueOnce({ rows: [["user"]] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValue({ rows: [["revoked"]] });
    const result = await signup(friend.toUpperCase(), { "x-invite-token": token });
    expect(result.token).toBeNull();
    expectInviteLookup(query.mock.calls[0], token);
    expectInviteLookup(query.mock.calls[1], token);
    expect(JSON.stringify(query.mock.calls)).not.toContain(token);
    await expect(getAuth().api.signInEmail({ body: { email: friend, password } }))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(records.session).toHaveLength(0);
  });

  it("keeps open registration and auto-login when owner email is blank", async () => {
    vi.stubEnv("OWNER_EMAIL", " ");
    query.mockResolvedValue({ rows: [["active"]] });
    expect((await signup(friend)).token).toBeTruthy();
  });
});
