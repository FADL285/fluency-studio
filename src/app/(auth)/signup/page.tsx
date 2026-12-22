import * as React from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/db";
import { resolveSafeNext } from "@/lib/auth/mode";
import SignupClient from "./signup-client";

export const dynamic = "force-dynamic";

export default async function SignupPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string | string[] }>;
} = {}) {
  const nextPath = resolveSafeNext((await searchParams)?.next);
  if (!isDemoMode() && await getCurrentUser()) redirect(nextPath);
  return <SignupClient nextPath={nextPath} />;
}
