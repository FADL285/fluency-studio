import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { getAuth } from "@/lib/auth/auth";

const records: MemoryDB = {};
vi.mock("better-auth/adapters/drizzle", () => ({
  drizzleAdapter: () => memoryAdapter(records),
}));

const query = vi.fn();
vi.mock("@neondatabase/serverless", () => ({
  neon: () => ({ query, transaction: (queries: unknown[]) => Promise.all(queries) }),
}));

const owner = "owner@example.com";
const friend = "friend+1@example.com";
const secret = "a".repeat(64);
const password = "test-password";
const signup = (email: string, headers: Record<string, string> = {}) =>
  getAuth().api.signUpEmail({ body: { name: "Test", email, password }, headers: new Headers(headers) });

describe("Workspace registration", () => {
  beforeEach(() => {
    query.mockReset();
    vi.stubEnv("GOOGLE_CLIENT_ID", "test");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "test");
    vi.stubEnv("DATABASE_URL", "postgresql://localhost/test");
    vi.stubEnv("BETTER_AUTH_SECRET", "a-repeatable-random-test-secret-only-for-this-test");
    vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
    vi.stubEnv("OWNER_EMAIL", " Owner@Example.COM ");
    vi.stubEnv("OWNER_BOOTSTRAP_SECRET", secret);
    Object.assign(records, { user: [], session: [], verification: [], account: [] });
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, "__fluencyStudioAuth");
    vi.unstubAllEnvs();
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
    vi.stubEnv("OWNER_BOOTSTRAP_SECRET", undefined);
    query.mockResolvedValue({ rows: [[owner, "active"]] });
    const login = await getAuth().api.signInEmail({ body: { email: owner, password } });
    expect(login.token).toBeTruthy();
    expect(records.user).toHaveLength(1);
  });

  it("rejects an unmatched token before creating a password account", async () => {
    query.mockResolvedValue({ rows: [] });
    await expect(signup(friend, { "x-invite-token": "b".repeat(32) })).rejects.toMatchObject({ statusCode: 403 });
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
      .mockResolvedValueOnce({ rows: [[friend, "active"]] });
    const response = await googleCallback(friend.toUpperCase(), true);
    expect(response.headers.get("location")).toBe("/");
    expect(records.session).toHaveLength(1);
    expect(query.mock.calls[0][1]).toContain(friend);
    expect(query.mock.calls.map(([sql]) => sql.split(" ")[0])).toEqual(["select", "update", "update", "delete", "select"]);
  });

  it.each([[owner, false], [friend, false], [friend, true]] as const)(
    "denies unauthorized Google signup for %s verified=%s", async (email, verified) => {
      query.mockResolvedValue({ rows: [] });
      await googleCallback(email, verified);
      expect(records.user).toHaveLength(0);
      expect(records.session).toHaveLength(0);
    });

  it("allows verified Google owner bootstrap without a secret", async () => {
    vi.stubEnv("OWNER_BOOTSTRAP_SECRET", undefined);
    query.mockResolvedValue({ rows: [[owner, "active"]] });
    await googleCallback(owner, true);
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
      .mockResolvedValue({ rows: [[friend, "revoked"]] });
    const result = await signup(friend.toUpperCase(), { "x-invite-token": token });
    expect(result.token).toBeNull();
    expect(query.mock.calls[0][1]).toContain(friend);
    expect(JSON.stringify(query.mock.calls)).not.toContain(token);
    await expect(getAuth().api.signInEmail({ body: { email: friend, password } }))
      .rejects.toMatchObject({ statusCode: 403 });
    expect(records.session).toHaveLength(0);
  });

  it("keeps open registration and auto-login when owner email is blank", async () => {
    vi.stubEnv("OWNER_EMAIL", " ");
    query.mockResolvedValue({ rows: [[friend, "active"]] });
    expect((await signup(friend)).token).toBeTruthy();
  });
});
