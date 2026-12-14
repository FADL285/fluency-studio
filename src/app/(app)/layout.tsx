import { redirect } from "next/navigation";
import { isDatabaseConfigured } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import * as React from "react";
import { AppShell } from "@/components/layout/app-shell";

export const dynamic = "force-dynamic";

export default async function AppGroupLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  if (!(await getCurrentUser())) redirect("/login");
  return <AppShell initialDemoMode={!isDatabaseConfigured()}>{children}</AppShell>;
}
