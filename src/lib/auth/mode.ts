import "server-only";
import { isDatabaseConfigured } from "@/lib/db";
import { isInviteOnlyMode } from "./invitations";

export function authMode() {
  const isDemoMode = !isDatabaseConfigured();
  return {
    isDemoMode,
    inviteOnlyMode: isInviteOnlyMode(),
    googleEnabled: !isDemoMode && Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim(),
    ),
  };
}

export function resolveSafeNext(next?: string | string[] | null): string {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") ||
      next.includes("\\") || /[\r\n\t]/.test(next)) return "/";

  // Check the browser-normalized path too, including dot segments, and return an encoded URL.
  const parsed = new URL(next, "https://studio.invalid");
  const authPath = /^\/(login|signup)(?:[/?#]|$)/i;
  if (parsed.pathname.startsWith("//") || authPath.test(next) || authPath.test(parsed.pathname)) {
    return "/";
  }
  return `${parsed.pathname}${parsed.search}${parsed.hash}`;
}
