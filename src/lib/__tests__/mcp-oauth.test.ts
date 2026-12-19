import { createHash } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { memoryAdapter, type MemoryDB } from "better-auth/adapters/memory";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { GET as resource } from "@/app/.well-known/oauth-protected-resource/route";
import { GET as suffix } from "@/app/.well-known/oauth-protected-resource/api/mcp/route";
import { GET as server } from "@/app/.well-known/oauth-authorization-server/route";
import { GET as oidc } from "@/app/.well-known/openid-configuration/route";
import Consent from "@/app/consent/page";
import { POST } from "@/app/api/mcp/route";
import { getAuth } from "@/lib/auth/auth";

const records: MemoryDB = {};
const query = vi.fn();
vi.mock("better-auth/adapters/drizzle", () => ({ drizzleAdapter: () => memoryAdapter(records) }));
vi.mock("@neondatabase/serverless", () => ({ neon: () => ({ query }), neonConfig: {} }));
const requestHeaders = vi.fn();
vi.mock("next/headers", () => ({ headers: () => requestHeaders() }));
const origin = "https://studio.example";
const alias = "https://preview.example";
beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
  vi.stubEnv("BETTER_AUTH_URL", origin + "/");
  vi.stubEnv("BETTER_AUTH_SECRET", "only-for-isolated-tests-with-memory-adapter");
  Object.assign(records, { oauthResource: [], jwks: [], session: [], user: [] });
  query.mockReset();
  requestHeaders.mockResolvedValue(new Headers());
});
afterEach(() => {
  Reflect.deleteProperty(globalThis, "__fluencyStudioAuth");
  vi.unstubAllEnvs();
});

it.each([true, false])("serves public provider and resource metadata, live=%s", async live => {
  if (!live) vi.stubEnv("DATABASE_URL", "");
  const issuer = live ? origin : alias;
  for (const [path, handler] of [
    ["oauth-protected-resource", resource], ["oauth-protected-resource/api/mcp", suffix],
    ["oauth-authorization-server", server], ["openid-configuration", oidc],
  ] as const) {
    const req = new NextRequest(alias + "/.well-known/" + path);
    expect(proxy(req).headers.has("location")).toBe(false);
    const response = await handler(req);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toMatchObject(path.includes("protected") ? {
      resource: issuer + "/api/mcp", authorization_servers: [issuer],
      scopes_supported: ["mcp:tools"],
    } : {
      issuer, authorization_endpoint: issuer + "/api/auth/oauth2/authorize",
      token_endpoint: issuer + "/api/auth/oauth2/token",
      registration_endpoint: issuer + "/api/auth/oauth2/register",
      code_challenge_methods_supported: ["S256"],
    });
  }
});

it("explains demo consent and returns to the complete signed URL after login", async () => {
  const params = { sig: "a+/=", ba_param: ["scope", "state"], state: "x&y" };
  const path = "/consent?sig=a%2B%2F%3D&ba_param=scope&ba_param=state&state=x%26y";
  const location = proxy(new NextRequest(origin + path)).headers.get("location")!;
  expect(new URL(location).searchParams.get("next")).toBe(path);
  const props = { searchParams: Promise.resolve(params) };
  await expect(Consent(props)).rejects.toMatchObject({digest: expect.stringContaining(encodeURIComponent(path))});
  vi.stubEnv("DATABASE_URL", "");
  expect(renderToStaticMarkup(await Consent(props))).toContain("DATABASE_URL");
});

function list(headers: Record<string, string>) {
  return POST(new Request(alias + "/api/mcp", {
    method: "POST", headers: { ...headers, "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
  }));
}

it("challenges anonymous requests and keeps demo credentials local", async () => {
  const response = await list({});
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`);
  expect((await list({"x-demo-mcp":"yes"})).status).toBe(401);
  vi.stubEnv("DATABASE_URL", "");
  for (const headers of [{"x-demo-mcp":"yes"}, {"x-api-key":"demo-api-key"}, {authorization:"Bearer fs_demo_local_key_2026"}] as Record<string,string>[]) {
    expect((await list(headers)).status).toBe(200);
  }
});

it("checks local signatures, resource, issuer, scope, active status and consent revocation", async () => {
  const auth = getAuth();
  const nowSec = Math.floor(Date.now() / 1000);
  const bearer = async (extra = {}) => {
    const { token } = await auth.api.signJWT({body: { payload: {
      sub: "member", azp: "app", aud: origin+"/api/mcp", iss: origin,
      scope: "mcp:tools", iat: nowSec, exp: nowSec + 300, ...extra,
    }}});
    return {authorization: "Bearer " + token};
  };
  const headers = await bearer();
  const active = {rows: [["member", "Test", "member@example.org", "active"]]};
  query.mockResolvedValueOnce(active).mockResolvedValueOnce({rows:[["grant"]]});
  expect((await list(headers)).status).toBe(200);
  expect(query.mock.calls[1][0]).toContain('"oauth_consent"."created_at" <=');
  expect(query.mock.calls[1][0]).toContain('"oauth_consent"."scopes" @>');
  expect(query.mock.calls[1][1]).toEqual(
    expect.arrayContaining(["member", "app", new Date(nowSec * 1000 + 999).toISOString()]),
  );
  const queryTextAndParams = JSON.stringify(query.mock.calls[1]);
  expect(queryTextAndParams).toContain("mcp:tools");
  query.mockResolvedValueOnce({rows:[["member","Test","member@example.org","revoked"]]});
  expect((await list(headers)).status).toBe(401);
  query.mockResolvedValueOnce(active).mockResolvedValueOnce({rows:[]});
  expect((await list(headers)).status).toBe(401);
  expect((await list(await bearer({aud: alias}))).status).toBe(401);
  expect((await list(await bearer({iss: alias}))).status).toBe(401);
  expect((await list(await bearer({scope:"openid"}))).status).toBe(403);
  expect((await list({authorization:headers.authorization+"bad"})).status).toBe(401);
});

it("registers a public client and exchanges an approved PKCE code for usable MCP access", async () => {
  vi.stubEnv("OWNER_EMAIL", "");
  Object.assign(records, { oauthClient: [], oauthClientResource: [], oauthConsent: [],
    oauthRefreshToken: [], oauthAccessToken: [], verification: [], account: [] });
  const auth = getAuth();
  const redirect_uri = "https://client.example/callback";
  const endpoint = origin + "/api/auth/oauth2/";
  const registration = await auth.handler(new Request(endpoint + "register", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Test connector", redirect_uris: [redirect_uri],
      token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"] }),
  }));
  const client = await registration.json();
  expect(client).toMatchObject({ client_id: expect.any(String) });
  query.mockResolvedValue({ rows: [["active"]] });
  const { headers } = await auth.api.signUpEmail({ returnHeaders: true,
    body: { name: "Tester", email: "test@example.org", password: "isolated-test-password" } });
  (records.user[0] as { accessStatus?: string }).accessStatus = "active";
  const cookie = headers.get("set-cookie")!.split(";")[0];
  const code_verifier = "test-verifier".repeat(5);
  const resource = origin + "/api/mcp";
  const params = new URLSearchParams({
    redirect_uri, client_id: client.client_id, response_type: "code", state: "random-state",
    scope: "mcp:tools offline_access", resource, code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(code_verifier).digest("base64url"),
  });
  const authorize = await auth.handler(new Request(endpoint + "authorize?" + params, {
    headers: { cookie, accept: "text/html" },
  }));
  const consent = new URL(authorize.headers.get("location")!, origin);
  expect(consent.pathname + (consent.searchParams.get("error_description") ?? "")).toBe("/consent");
  requestHeaders.mockResolvedValue(new Headers({ cookie }));
  query.mockResolvedValue({ rows: [[records.user[0].id, "Tester", "test@example.org", "active"]] });
  const signed: Record<string, string[]> = {};
  consent.searchParams.forEach((value, name) => (signed[name] ??= []).push(value));
  const render = async (params: typeof signed) =>
    renderToStaticMarkup(await Consent({ searchParams: Promise.resolve(params) }));
  const page = await render(signed);
  expect(page).toContain("Test connector");
  expect(page).toContain("test@example.org");
  expect(page).toContain("mcp:tools");
  expect(page).toContain("Approve");
  expect(await render({ ...signed, scope: ["openid"] })).toContain("Cannot verify");
  const denied = await auth.api.oauth2Consent({
    headers: new Headers({ cookie }), body: { accept: false, oauth_query: consent.search.slice(1) },
  });
  expect(new URL(denied.url!).searchParams.get("error")).toBe("access_denied");
  const decision = await auth.api.oauth2Consent({
    headers: new Headers({cookie}), body: { accept: true, oauth_query: consent.search.slice(1) },
  });
  (records.user[0] as { accessStatus?: string }).accessStatus = "revoked";
  await expect(auth.api.oauth2Consent({
    headers: new Headers({ cookie }), body: { accept: true, oauth_query: consent.search.slice(1) },
  })).rejects.toMatchObject({ status: "FORBIDDEN" });
  (records.user[0] as { accessStatus?: string }).accessStatus = "active";
  const code = new URL(decision.url!).searchParams.get("code")!;
  expect(code).toBeTruthy();
  const exchange = await auth.handler(new Request(endpoint + "token", {
    method: "POST", body: new URLSearchParams({ code, code_verifier, resource, redirect_uri,
      client_id: client.client_id, grant_type: "authorization_code" }),
  }));
  const tokens = await exchange.json();
  expect(tokens).toMatchObject({ access_token: expect.any(String), refresh_token: expect.any(String) });
  query.mockResolvedValueOnce({rows:[["member","Test","member@example.org","active"]]})
    .mockResolvedValueOnce({rows:[["grant"]]});
  expect((await list({ authorization: "Bearer " + tokens.access_token })).status).toBe(200);
});

it("fails closed in production when BETTER_AUTH_URL is missing or uses HTTP", async () => {
  const { authOrigin } = await import("@/lib/auth/auth");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("BETTER_AUTH_URL", "");
  expect(() => authOrigin()).toThrow(/BETTER_AUTH_URL is required/i);
  vi.stubEnv("BETTER_AUTH_URL", "http://studio.example");
  expect(() => authOrigin()).toThrow(/HTTPS/i);
  vi.stubEnv("BETTER_AUTH_URL", "https://studio.example/");
  expect(authOrigin()).toBe("https://studio.example");
});
