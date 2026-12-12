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
