"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Bot,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Gauge,
  Globe,
  KeyRound,
  LogOut,
  Server,
  Shield,
  ShieldAlert,
  Sliders,
  Users,
  Waves,
} from "lucide-react";
import { useWaf } from "@/context/WafContext";
import EventDetailModal from "@/components/modals/EventDetailModal";
import ChangePasswordModal from "@/components/modals/ChangePasswordModal";
import type { DataSourceFilter, TimeWindow } from "@/lib/types";

const WINDOWS: Array<{ value: TimeWindow; label: string }> = [
  { value: "1h", label: "1 Jam" },
  { value: "24h", label: "24 Jam" },
  { value: "7d", label: "7 Hari" },
  { value: "30d", label: "30 Hari" },
];

const BASE_NAV_ITEMS = [
  { href: "/statistics", matchPrefix: "/statistics", exactOnly: true, label: "Statistik & Peta", icon: Globe, adminOnly: false },
  { href: "/statistics/security", matchPrefix: "/statistics/security", exactOnly: false, label: "Postur Keamanan", icon: ShieldAlert, adminOnly: false },
  { href: "/events", matchPrefix: "/events", exactOnly: false, label: "Log Serangan", icon: Activity, adminOnly: false },
  { href: "/sites", matchPrefix: "/sites", exactOnly: false, label: "Situs & SSL", icon: Server, adminOnly: false },
  { href: "/rules", matchPrefix: "/rules", exactOnly: false, label: "Rule & Grup IP", icon: Sliders, adminOnly: false },
];

const HTTP_FLOOD_SUBMENU = [
  { href: "/http-flood/limits", label: "Rate Limiting", icon: Gauge },
  { href: "/http-flood/waiting-room", label: "Waiting Room", icon: Clock },
];

const TAIL_NAV_ITEMS = [
  { href: "/bot-defense", matchPrefix: "/bot-defense", exactOnly: false, label: "Bot & Challenge", icon: Bot, adminOnly: false },
  { href: "/reports", matchPrefix: "/reports", exactOnly: false, label: "Laporan & Audit", icon: FileText, adminOnly: false },
  { href: "/users", matchPrefix: "/users", exactOnly: false, label: "Pengguna & Sesi", icon: Users, adminOnly: true },
];

function formatWibClock(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(new Date(iso));
  } catch {
    return "--:--:--";
  }
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const {
    windowRange,
    setWindowRange,
    selectedSite,
    setSelectedSite,
    sourceFilter,
    setSourceFilter,
    paused,
    setPaused,
    data,
    refreshing,
    error,
    fetchData,
    adminUser,
    userRole,
    openLogin,
    logout,
    selectedEvent,
    setSelectedEvent,
  } = useWaf();

  const [clockText, setClockText] = useState("--:--:--");
  const [pwdOpen, setPwdOpen] = useState(false);
  const [httpFloodOpen, setHttpFloodOpen] = useState(true);

  useEffect(() => {
    const tick = () => setClockText(formatWibClock(new Date().toISOString()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  const tailItems = TAIL_NAV_ITEMS.filter(
    (item) => !item.adminOnly || userRole === "admin"
  );

  const isNavActive = (item: { href: string; matchPrefix: string; exactOnly: boolean }) => {
    if (item.href === "/statistics" && pathname === "/") return true;
    if (item.exactOnly) return pathname === item.href;
    return pathname.startsWith(item.matchPrefix);
  };

  const isHttpFloodActive = pathname.startsWith("/http-flood");

  const activeTitle =
    HTTP_FLOOD_SUBMENU.find((s) => pathname.startsWith(s.href))?.label ||
    [...BASE_NAV_ITEMS, ...tailItems].find((item) => isNavActive(item))?.label ||
    "Statistik & Peta";

  const flatMobileItems = [
    ...BASE_NAV_ITEMS.map((i) => ({ href: i.href, label: i.label, icon: i.icon })),
    ...HTTP_FLOOD_SUBMENU.map((s) => ({
      href: s.href,
      label: `HTTP Flood · ${s.label}`,
      icon: s.icon,
    })),
    ...tailItems.map((i) => ({ href: i.href, label: i.label, icon: i.icon })),
  ];

  return (
    <div className="min-h-screen bg-[#060b16] text-[#f1f5f9] flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-[244px] lg:flex-col lg:shrink-0 border-r border-[#1a2b4c] bg-[#091122] p-4 justify-between">
        <div className="space-y-5">
          <div>
            <Link href="/statistics" className="flex items-center gap-2 text-[#38bdf8]">
              <Shield className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="text-sm font-bold tracking-tight text-[#f1f5f9]">
                RSMM WAF Full
              </span>
            </Link>
            <p className="mt-1 text-[11px] text-[#94a3b8]">
              SafeLine + Wazuh Command Center
            </p>
          </div>

          <nav aria-label="Menu utama WAF" className="space-y-1">
            {BASE_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`w-full min-h-[40px] flex items-center gap-2.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#0d2238] text-[#38bdf8] border border-[#1e4976]"
                      : "text-[#cbd5e1] hover:bg-[#13203b] border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}

            {/* HTTP Flood Group + Submenu */}
            <div className="pt-0.5">
              <button
                type="button"
                aria-expanded={httpFloodOpen}
                onClick={() => setHttpFloodOpen((v) => !v)}
                className={`w-full min-h-[40px] flex items-center justify-between gap-2 rounded-md px-3 text-xs font-semibold transition-colors ${
                  isHttpFloodActive
                    ? "bg-[#0d2238]/70 text-[#38bdf8] border border-[#1e4976]"
                    : "text-[#cbd5e1] hover:bg-[#13203b] border border-transparent"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Waves className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>HTTP Flood</span>
                </span>
                {httpFloodOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
              </button>

              {httpFloodOpen && (
                <div className="mt-1 ml-3 pl-3 border-l border-[#1a2b4c] space-y-1">
                  {HTTP_FLOOD_SUBMENU.map((sub) => {
                    const SubIcon = sub.icon;
                    const active = pathname.startsWith(sub.href);
                    return (
                      <Link
                        key={sub.href}
                        href={sub.href}
                        aria-current={active ? "page" : undefined}
                        className={`w-full min-h-[36px] flex items-center gap-2 rounded-md px-2.5 text-xs font-medium transition-colors ${
                          active
                            ? "bg-[#0d2238] text-[#38bdf8] border border-[#1e4976]"
                            : "text-[#cbd5e1] hover:bg-[#13203b] border border-transparent"
                        }`}
                      >
                        <SubIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{sub.label}</span>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>

            {tailItems.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`w-full min-h-[40px] flex items-center gap-2.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#0d2238] text-[#38bdf8] border border-[#1e4976]"
                      : "text-[#cbd5e1] hover:bg-[#13203b] border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="rounded-md border border-[#1a2b4c] bg-[#081020] p-3 space-y-2 text-[11px]">
          <p className="font-bold uppercase tracking-wider text-[#94a3b8]">
            Status Integrasi
          </p>
          <div className="flex items-center justify-between">
            <span className="text-[#cbd5e1]">SafeLine WAF</span>
            <span
              className={`font-mono font-semibold ${
                data?.summary.safelineOnline ? "text-[#34d399]" : "text-[#f87171]"
              }`}
            >
              {data?.summary.safelineOnline
                ? `v${data.summary.safelineVersion}`
                : "Offline"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#cbd5e1]">Wazuh SIEM</span>
            <span
              className={`font-mono font-semibold ${
                data?.summary.wazuhOnline ? "text-[#34d399]" : "text-[#f87171]"
              }`}
            >
              {data?.summary.wazuhOnline ? "Online" : "Offline"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#cbd5e1]">PostgreSQL DB</span>
            <span className="font-mono font-semibold text-[#34d399]">
              waf_db
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[#cbd5e1]">Histori Sync</span>
            <span className="font-mono text-[#38bdf8]">
              {(data?.summary.syncedRecordsCount ?? 0).toLocaleString("id-ID")}
            </span>
          </div>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="border-b border-[#1a2b4c] bg-[#091122] px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-[#f1f5f9]">
                  {activeTitle}
                </h1>
                <span className="rounded bg-[#0d2238] border border-[#1e4976] px-2 py-0.5 font-mono text-[11px] text-[#38bdf8]">
                  DEV · 10.10.114.65:3010
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#cbd5e1]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      paused ? "bg-[#fbbf24]" : "bg-[#34d399]"
                    }`}
                    aria-hidden="true"
                  />
                  {paused ? "JEDA" : "LIVE"}
                </span>
                <span className="text-[#94a3b8]" aria-hidden="true">
                  ·
                </span>
                <time suppressHydrationWarning className="font-mono">
                  {clockText} GMT+7
                </time>
                <span className="text-[#94a3b8]" aria-hidden="true">
                  ·
                </span>
                <span className="text-[#94a3b8]">
                  SafeLine {data?.summary.activeSites ?? "-"} Situs (
                  {data?.summary.protectSites ?? 0} Protect /{" "}
                  {data?.summary.observeSites ?? 0} Observe)
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex rounded-md border border-[#1a2b4c] bg-[#060b16] p-0.5"
                role="group"
                aria-label="Rentang waktu"
              >
                {WINDOWS.map((w) => {
                  const active = windowRange === w.value;
                  return (
                    <button
                      key={w.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setWindowRange(w.value)}
                      className={`min-h-[40px] sm:min-h-[34px] px-2.5 rounded text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[#38bdf8] text-[#060b16]"
                          : "text-[#cbd5e1] hover:bg-[#13203b]"
                      }`}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>

              <select
                value={selectedSite}
                onChange={(e) => setSelectedSite(e.target.value)}
                aria-label="Filter Site SafeLine"
                className="h-[40px] sm:h-[36px] rounded-md border border-[#1a2b4c] bg-[#0b1426] px-2.5 text-xs text-[#f1f5f9] max-w-[190px]"
              >
                <option value="all">Semua Situs SafeLine</option>
                {(data?.sites || []).map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    #{s.id} {s.server_names[0] || s.comment}
                  </option>
                ))}
              </select>

              <select
                value={sourceFilter}
                onChange={(e) =>
                  setSourceFilter(e.target.value as DataSourceFilter)
                }
                aria-label="Filter Sumber Telemetri"
                className="h-[40px] sm:h-[36px] rounded-md border border-[#1a2b4c] bg-[#0b1426] px-2.5 text-xs text-[#f1f5f9]"
              >
                <option value="all">SafeLine + Wazuh</option>
                <option value="safeline">SafeLine WAF Saja</option>
                <option value="wazuh">Wazuh SIEM Saja</option>
              </select>

              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                aria-pressed={paused}
                className="min-h-[40px] sm:min-h-[36px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#f1f5f9] hover:bg-[#172c52]"
              >
                {paused ? "Aktifkan" : "Jeda"}
              </button>

              <button
                type="button"
                onClick={() => fetchData(true, true)}
                disabled={refreshing}
                className="min-h-[40px] sm:min-h-[36px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#38bdf8] hover:bg-[#172c52] disabled:opacity-60"
              >
                {refreshing ? "Sinkron..." : "Sinkron"}
              </button>

              <button
                type="button"
                onClick={() => setPwdOpen(true)}
                className="min-h-[40px] sm:min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#cbd5e1] hover:bg-[#172c52]"
                title="Ganti kata sandi akun"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sandi</span>
              </button>

              <button
                type="button"
                onClick={logout}
                className="min-h-[40px] sm:min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-[#065f46] bg-[#064e3b]/50 px-3 text-xs font-semibold text-[#34d399]"
                title="Keluar sesi"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {adminUser} ({userRole})
                </span>
              </button>
            </div>
          </div>

          <nav
            aria-label="Navigasi mobile"
            className="flex lg:hidden gap-1.5 overflow-x-auto pb-1"
          >
            {flatMobileItems.map((item) => {
              const Icon = item.icon;
              const active =
                pathname === item.href ||
                (item.href === "/statistics" && pathname === "/");
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`min-h-[44px] shrink-0 inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold border ${
                    active
                      ? "bg-[#0d2238] text-[#38bdf8] border-[#1e4976]"
                      : "bg-[#081020] text-[#cbd5e1] border-[#1a2b4c]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </header>

        <main className="flex-1 p-4 space-y-4 max-w-[1640px] w-full mx-auto">
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#7f1d1d] bg-[#2c1117] px-4 py-3 text-xs text-[#f87171]"
            >
              <p className="font-semibold">Peringatan Telemetri: {error}</p>
              <button
                type="button"
                onClick={() => fetchData(false, true)}
                className="min-h-[40px] rounded border border-[#f87171]/50 bg-[#0b1426] px-3 font-semibold text-[#f1f5f9]"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {children}
        </main>
      </div>

      <EventDetailModal
        event={selectedEvent}
        isAdmin={userRole === "admin" || userRole === "operator"}
        onRequireLogin={openLogin}
        onIpBlocked={() => fetchData(true, false)}
        onClose={() => setSelectedEvent(null)}
      />

      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </div>
  );
}
