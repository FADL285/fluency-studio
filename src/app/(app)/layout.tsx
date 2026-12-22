import { redirect } from "next/navigation";
import { isDemoMode } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth/session";
import * as React from "react";
import { AppShell } from "@/app/(app)/_components/app-shell";

export const dynamic = "force-dynamic";

export default async function AppGroupLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return (
    <AppShell initialDemoMode={isDemoMode()} userId={user.id}>
      {children}
    </AppShell>
  );
}
