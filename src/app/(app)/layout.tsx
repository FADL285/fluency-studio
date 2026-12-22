import { redirect } from "next/navigation";
import { isDatabaseConfigured } from "@/lib/db";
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
    <AppShell initialDemoMode={!isDatabaseConfigured()} userId={user.id}>
      {children}
    </AppShell>
  );
}
