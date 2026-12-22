import { expect, it, vi } from "vitest";
import { headers } from "next/headers";
import AppGroupLayout, { dynamic } from "@/app/(app)/layout";
import { getCurrentUser } from "@/lib/auth/session";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getCurrentUser: vi.fn() }));
vi.mock("@/app/(app)/_components/app-shell", () => ({ AppShell: vi.fn() }));

it("redirects stale or suspended sessions before rendering the app", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue(null);
  await expect(async () => AppGroupLayout({ children: null })).rejects.toMatchObject({
    digest: expect.stringContaining("/login"),
  });
});

it("renders the app for the demo user", async () => {
  vi.mocked(getCurrentUser).mockResolvedValue({
    id: "demo-user", name: "Demo", email: "demo@example.com", isDemoMode: true,
  });
  expect(await AppGroupLayout({ children: "demo" })).toBeTruthy();
});

it("renders protected pages dynamically even during a demo build", () => {
  expect(dynamic).toBe("force-dynamic");
});

it("propagates Next.js rendering interrupts but fails closed on ordinary errors", async () => {
  const session = await vi.importActual<typeof import("@/lib/auth/session")>("@/lib/auth/session");
  vi.stubEnv("DATABASE_URL", "postgresql://127.0.0.1/dummy");
  try {
    const interrupt = Object.assign(new Error("headers"), { digest: "DYNAMIC_SERVER_USAGE" });
    vi.mocked(headers).mockRejectedValueOnce(interrupt);
    await expect(session.getCurrentUser()).rejects.toBe(interrupt);
    vi.mocked(headers).mockRejectedValueOnce(new Error("Unavailable"));
    await expect(session.getCurrentUser()).resolves.toBeNull();
  } finally {
    vi.unstubAllEnvs();
  }
});
