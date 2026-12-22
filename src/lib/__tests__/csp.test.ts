import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildContentSecurityPolicy, createNonce } from "@/lib/security/csp";
import { proxy } from "@/proxy";

function directives(policy: string): Map<string, string[]> {
  return new Map(
    policy.split(";").map((part) => {
      const [name, ...values] = part.trim().split(/\s+/);
      return [name, values];
    }),
  );
}

describe("buildContentSecurityPolicy", () => {
  it("only runs nonce-stamped scripts in production", () => {
    const policy = directives(
      buildContentSecurityPolicy({ nonce: "abc123", isDev: false, upgradeInsecureRequests: true }),
    );
    expect(policy.get("script-src")).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    expect(policy.get("object-src")).toEqual(["'none'"]);
    expect(policy.get("base-uri")).toEqual(["'self'"]);
    expect(policy.get("frame-ancestors")).toEqual(["'none'"]);
    expect(policy.get("form-action")).toEqual(["'self'"]);
    expect(policy.has("upgrade-insecure-requests")).toBe(true);
  });

  it("allows eval in development only and skips the upgrade on plain http", () => {
    const policy = directives(
      buildContentSecurityPolicy({ nonce: "n", isDev: true, upgradeInsecureRequests: false }),
    );
    expect(policy.get("script-src")).toContain("'unsafe-eval'");
    expect(policy.has("upgrade-insecure-requests")).toBe(false);
  });

  it("lets Live Voice reach Gemini and lessons embed from https hosts", () => {
    const policy = directives(
      buildContentSecurityPolicy({ nonce: "n", isDev: false, upgradeInsecureRequests: true }),
    );
    expect(policy.get("connect-src")).toEqual([
      "'self'",
      "https://generativelanguage.googleapis.com",
      "wss://generativelanguage.googleapis.com",
    ]);
    expect(policy.get("frame-src")).toEqual(["https:"]);
    expect(policy.get("media-src")).toEqual(["'self'", "data:", "blob:", "https:"]);
  });
});

describe("createNonce", () => {
  it("returns a fresh base64 value of 16 random bytes each time", () => {
    const a = createNonce();
    const b = createNonce();
    expect(a).not.toBe(b);
    expect(atob(a)).toHaveLength(16);
  });
});

describe("proxy CSP", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("sends the same nonce to the page renderer and the browser", () => {
    vi.stubEnv("DATABASE_URL", "");
    const response = proxy(new NextRequest("https://studio.example/today"));
    const policy = response.headers.get("content-security-policy");
    expect(policy).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
    const nonce = /'nonce-([^']+)'/.exec(policy!)![1];
    // NextResponse.next({ request }) forwards overridden request headers with this prefix.
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
    expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
  });

  it("gives every page request its own nonce", () => {
    vi.stubEnv("DATABASE_URL", "");
    const first = proxy(new NextRequest("https://studio.example/login"));
    const second = proxy(new NextRequest("https://studio.example/login"));
    expect(first.headers.get("x-middleware-request-x-nonce")).not.toBe(
      second.headers.get("x-middleware-request-x-nonce"),
    );
  });

  it("leaves API routes and the service worker alone", () => {
    for (const path of ["/api/me", "/sw.js", "/manifest.webmanifest", "/.well-known", "/.well-known/openid-configuration"]) {
      const response = proxy(new NextRequest(`https://studio.example${path}`));
      expect(response.headers.get("content-security-policy")).toBeNull();
    }
  });

  it("upgrades insecure requests when a proxy terminated TLS, and not on plain http", () => {
    vi.stubEnv("DATABASE_URL", "");
    const behindProxy = proxy(
      new NextRequest("http://studio.example/today", { headers: { "x-forwarded-proto": "https" } }),
    );
    expect(behindProxy.headers.get("content-security-policy")).toContain("upgrade-insecure-requests");
    const local = proxy(new NextRequest("http://localhost:3000/today"));
    expect(local.headers.get("content-security-policy")).not.toContain("upgrade-insecure-requests");
    const direct = proxy(new NextRequest("https://studio.example/today"));
    expect(direct.headers.get("content-security-policy")).toContain("upgrade-insecure-requests");
  });

  it("still redirects signed-out visitors to login", () => {
    vi.stubEnv("DATABASE_URL", "postgres://example");
    const response = proxy(new NextRequest("https://studio.example/today"));
    expect(response.headers.get("location")).toBe("https://studio.example/login?next=%2Ftoday");
  });
});
