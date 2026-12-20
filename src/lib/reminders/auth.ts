import { NextResponse } from "next/server";
import {
  extractApiKeyToken,
  getCurrentUser,
  type AuthenticatedUser,
} from "@/lib/auth/session";

/**
 * Reminder endpoints add a device that keeps receiving the learner's data after the request,
 * so they take a signed-in browser only, never an API key.
 */
export async function browserSessionUser(request: Request): Promise<AuthenticatedUser | Response> {
  if (extractApiKeyToken(request)) {
    return NextResponse.json({ error: "Browser session required" }, { status: 403 });
  }
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return user;
}
