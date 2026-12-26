import React from "react";
import { WafProvider } from "@/context/WafContext";
import AppShell from "@/components/layout/AppShell";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WafProvider>
      <AppShell>{children}</AppShell>
    </WafProvider>
  );
}
