import React from "react";
import { redirect } from "next/navigation";
import { getCurrentSession } from "@/lib/auth";
import { WafProvider } from "@/context/WafContext";
import AppShell from "@/components/layout/AppShell";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }

  return (
    <WafProvider
      initialSession={{
        user: session.user,
        displayName: session.displayName,
        role: session.role,
      }}
    >
      <AppShell>{children}</AppShell>
    </WafProvider>
  );
}
