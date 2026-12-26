import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { TopBar } from "@/components/layout/top-bar";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/lib/auth/client", () => ({ signOut: vi.fn() }));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ clear: vi.fn() }) }));

it.each([
  [false, true, "Owner", "Sign Out"],
  [false, false, "Member", "Sign Out"],
  [true, false, "Demo Mode", "Sign In"],
] as const)("renders account actions for demo=%s owner=%s", (isDemoMode, isOwner, role, action) => {
  const html = renderToStaticMarkup(
    <TopBar userName="Mona Ali" userEmail="mona@example.org" isDemoMode={isDemoMode} isOwner={isOwner} />,
  );
  expect(html).toContain('aria-haspopup="menu"');
  expect(html).toContain('aria-expanded="false"');
  for (const label of ["MA", "Mona Ali", "mona@example.org", role, action]) {
    expect(html).toContain(label);
  }
  expect(html).toContain('href="/settings"');
  expect(html).not.toContain(isDemoMode ? "Sign Out" : "Sign In");
});

it("sanitizes parenthesized demo initials instead of emitting punctuation", () => {
  const html = renderToStaticMarkup(
    <TopBar userName="Ahmed (Demo)" userEmail="demo@fluencystudio.app" isDemoMode />,
  );
  expect(html).toContain(">AD<");
  expect(html).not.toContain(">A(<");
});

it("shows the IELTS band without a level while the level is only a guess", () => {
  const badge = (overallCefr?: "B1") =>
    renderToStaticMarkup(
      <TopBar overallCefr={overallCefr} estimatedIeltsBand={6} targetIeltsBand={7} showLevelBadge />,
    ).replaceAll("<!-- -->", "");
  expect(badge("B1")).toContain("B1 · IELTS 6.0 → 7.0");
  expect(badge()).toContain(">IELTS 6.0 → 7.0");
});
