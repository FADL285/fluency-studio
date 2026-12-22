import * as React from "react";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { isDemoMode } from "@/lib/db";
import { authMode, resolveSafeNext } from "@/lib/auth/mode";
import LoginClient from "./login-client";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams?: Promise<{ next?: string | string[] }>;
}) {
  const nextPath = resolveSafeNext((await searchParams)?.next);
  if (!isDemoMode() && await getCurrentUser()) redirect(nextPath);
  return <LoginClient {...authMode()} nextPath={nextPath} />;
}
