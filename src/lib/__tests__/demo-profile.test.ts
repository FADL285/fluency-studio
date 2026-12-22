import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET, PATCH } from "@/app/api/profile/route";

function request(method: string, body?: unknown) {
  return new Request("http://localhost/api/profile", {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("profile in Local Demo Mode", () => {
  beforeEach(() => {
    vi.stubEnv("DATABASE_URL", "");
    // `next start` without BETTER_AUTH_URL: live-mode origin checks would throw here.
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("BETTER_AUTH_URL", "");
  });

  it("loads without a canonical origin", async () => {
    const response = await GET(request("GET"));
    expect(response.status).toBe(200);
    expect((await response.json()).canonicalOrigin).toBeNull();
  });

  it("keeps a display name saved in Settings", async () => {
    const saved = await PATCH(request("PATCH", { name: "Mona Demo" }));
    expect(saved.status).toBe(200);

    const body = await (await GET(request("GET"))).json();
    expect(body.profile.name).toBe("Mona Demo");
  });
});
