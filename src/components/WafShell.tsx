"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Activity,
  FileText,
  Globe,
  Lock,
  LogOut,
  Server,
  Shield,
  Sliders,
} from "lucide-react";
import ThreatMap from "./ThreatMap";
import StatusDonut from "./StatusDonut";
import TrendChart from "./TrendChart";
import EventDetailModal from "./EventDetailModal";
import LoginModal from "./LoginModal";
import LogsView from "./LogsView";
import SitesView from "./SitesView";
import PoliciesView from "./PoliciesView";
import ReportsAuditView from "./ReportsAuditView";
import type {
  DataSourceFilter,
  TimeWindow,
  UnifiedFeedEvent,
  WafOverviewResponse,
} from "@/lib/types";

type ActiveTab = "overview" | "logs" | "sites" | "policies" | "reports";

const WINDOWS: Array<{ value: TimeWindow; label: string }> = [
  { value: "1h", label: "1 Jam" },
  { value: "24h", label: "24 Jam" },
  { value: "7d", label: "7 Hari" },
  { value: "30d", label: "30 Hari" },
];

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "Overview & Peta", icon: Globe },
  { id: "logs", label: "Attack Logs", icon: Activity },
  { id: "sites", label: "Protected Sites", icon: Server },
  { id: "policies", label: "Rules & IP Block", icon: Sliders },
  { id: "reports", label: "Laporan & Audit", icon: FileText },
];

function useAnimatedNumber(target: number, reducedMotion: boolean): number {
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    if (reducedMotion) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }

    const startVal = currentRef.current;
    const diff = target - startVal;
    if (diff === 0) return;

    const duration = 500;
    const startTime = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const nextVal = Math.round(startVal + diff * eased);
      currentRef.current = nextVal;
      setDisplay(nextVal);
      if (t < 1) rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [target, reducedMotion]);

  return display;
}

function getStatusBadgeClasses(code: string, action?: string): string {
  if (action === "deny" || /^5\d{2}$/.test(code) || code.startsWith("L1")) {
    return "bg-[#2c1117] text-[#f87171] border-[#7f1d1d]";
  }
  if (/^4\d{2}$/.test(code)) {
    return "bg-[#2a1f0d] text-[#fbbf24] border-[#78350f]";
  }
  return "bg-[#0d2238] text-[#38bdf8] border-[#1e4976]";
}

function formatWibTime(iso: string): string {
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

export default function WafShell() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("overview");
  const [windowRange, setWindowRange] = useState<TimeWindow>("24h");
  const [selectedSite, setSelectedSite] = useState<string>("all");
  const [selectedAgent, setSelectedAgent] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<DataSourceFilter>("all");
  const [data, setData] = useState<WafOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [clockText, setClockText] = useState<string>("--:--:--");
  const [selectedEvent, setSelectedEvent] = useState<UnifiedFeedEvent | null>(
    null
  );
  const [newEventIds, setNewEventIds] = useState<Set<string>>(new Set());
  const [adminUser, setAdminUser] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState<boolean>(false);

  const prevIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s?.authenticated) setAdminUser(s.user || "admin");
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const updateClock = () =>
      setClockText(formatWibTime(new Date().toISOString()));
    updateClock();
    const timer = setInterval(updateClock, 1000);
    return () => clearInterval(timer);
  }, []);

  const fetchData = useCallback(
    async (isBackground = false, forceSync = false) => {
      if (isBackground) setRefreshing(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({
          window: windowRange,
          site: selectedSite,
          agent: selectedAgent,
          source: sourceFilter,
        });
        if (forceSync) params.set("sync", "1");

        const res = await fetch(`/api/waf/overview?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
        }

        const payload = json as WafOverviewResponse;
        const incomingIds = new Set(payload.events.map((e) => e.id));
        if (prevIdsRef.current.size > 0) {
          const fresh = new Set<string>();
          for (const id of incomingIds) {
            if (!prevIdsRef.current.has(id)) fresh.add(id);
          }
          setNewEventIds(fresh);
        }
        prevIdsRef.current = incomingIds;

        setData(payload);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Gagal mengambil telemetri WAF"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [windowRange, selectedSite, selectedAgent, sourceFilter]
  );

  useEffect(() => {
    fetchData(false, false);
  }, [fetchData]);

  useEffect(() => {
    if (paused) return;
    const interval = setInterval(() => {
      fetchData(true, false);
    }, 8000);
    return () => clearInterval(interval);
  }, [paused, fetchData]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setAdminUser(null);
  };

  const animAccess = useAnimatedNumber(
    data?.summary.totalAccess ?? 0,
    reducedMotion
  );
  const animSlAttacks = useAnimatedNumber(
    data?.summary.safelineAttacks ?? 0,
    reducedMotion
  );
  const animWazuh = useAnimatedNumber(
    data?.summary.wazuhAnomali ?? 0,
    reducedMotion
  );
  const animIps = useAnimatedNumber(
    data?.summary.uniqueIps ?? 0,
    reducedMotion
  );

  const maxCountryCount = Math.max(
    1,
    ...(data?.countries.map((c) => c.count) || [1])
  );
  const maxEndpointCount = Math.max(
    1,
    ...(data?.endpoints.map((ep) => ep.count) || [1])
  );
  const maxAttackCount = Math.max(
    1,
    ...(data?.attackTypes.map((a) => a.count) || [1])
  );

  return (
    <div className="min-h-screen bg-[#060b16] text-[#f1f5f9] flex flex-col lg:flex-row">
      {/* Desktop Navigation Rail */}
      <aside className="hidden lg:flex lg:w-[228px] lg:flex-col lg:shrink-0 border-r border-[#1a2b4c] bg-[#091122] p-4 justify-between">
        <div className="space-y-5">
          <div>
            <div className="flex items-center gap-2 text-[#38bdf8]">
              <Shield className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="text-sm font-bold tracking-tight text-[#f1f5f9]">
                RSMM WAF Full
              </span>
            </div>
            <p className="mt-1 text-[11px] text-[#94a3b8]">
              SafeLine + Wazuh Command Center
            </p>
          </div>

          <nav aria-label="Menu utama WAF" className="space-y-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`w-full min-h-[44px] flex items-center gap-2.5 rounded-md px-3 text-xs font-semibold transition-colors ${
                    active
                      ? "bg-[#0d2238] text-[#38bdf8] border border-[#1e4976]"
                      : "text-[#cbd5e1] hover:bg-[#13203b] border border-transparent"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Engine Health Card */}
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
            <span className="text-[#cbd5e1]">Cache Sync</span>
            <span className="font-mono text-[#38bdf8]">
              {(data?.summary.syncedRecordsCount ?? 0).toLocaleString("id-ID")}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Telemetry Bar */}
        <header className="border-b border-[#1a2b4c] bg-[#091122] px-4 py-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-[#f1f5f9]">
                  {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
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
                  SafeLine {data?.summary.activeSites ?? "-"} Sites (
                  {data?.summary.protectSites ?? 0} Protect /{" "}
                  {data?.summary.observeSites ?? 0} Observe)
                </span>
              </div>
            </div>

            {/* Global Controls */}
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
                <option value="all">Semua Site SafeLine</option>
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
                {refreshing ? "Sync..." : "Sync"}
              </button>

              {adminUser ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[40px] sm:min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-[#065f46] bg-[#064e3b]/50 px-3 text-xs font-semibold text-[#34d399]"
                  title="Klik untuk keluar sesi admin"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{adminUser}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setLoginOpen(true)}
                  className="min-h-[40px] sm:min-h-[36px] inline-flex items-center gap-1.5 rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#fbbf24] hover:bg-[#172c52]"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Masuk Admin</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile / Tablet Navigation Strip */}
          <nav
            aria-label="Navigasi mobile"
            className="flex lg:hidden gap-1.5 overflow-x-auto pb-1"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`min-h-[44px] shrink-0 inline-flex items-center gap-1.5 rounded-md px-3 text-xs font-semibold border ${
                    active
                      ? "bg-[#0d2238] text-[#38bdf8] border-[#1e4976]"
                      : "bg-[#081020] text-[#cbd5e1] border-[#1a2b4c]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 p-4 space-y-4 max-w-[1640px] w-full mx-auto">
          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#7f1d1d] bg-[#2c1117] px-4 py-3 text-xs text-[#f87171]"
            >
              <div>
                <p className="font-semibold">Peringatan Telemetri: {error}</p>
              </div>
              <button
                type="button"
                onClick={() => fetchData(false, true)}
                className="min-h-[40px] rounded border border-[#f87171]/50 bg-[#0b1426] px-3 font-semibold text-[#f1f5f9]"
              >
                Coba Lagi
              </button>
            </div>
          )}

          {activeTab === "overview" && (
            <>
              {/* 5-KPI Command Strip */}
              <section
                aria-label="Ringkasan metrik WAF"
                className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3"
              >
                <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                    Total Access (WAF)
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#f1f5f9] tabular-nums">
                    {data ? animAccess.toLocaleString("id-ID") : "..."}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#94a3b8]">
                    PV {(data?.summary.totalPv ?? 0).toLocaleString("id-ID")} ·{" "}
                    UV {(data?.summary.totalSessions ?? 0).toLocaleString("id-ID")}
                  </p>
                </div>

                <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                    Deteksi SafeLine ({windowRange})
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#38bdf8] tabular-nums">
                    {data ? animSlAttacks.toLocaleString("id-ID") : "..."}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#cbd5e1]">
                    Block {data?.summary.safelineBlocked ?? 0} · Observe{" "}
                    {data?.summary.safelineObserve ?? 0}
                  </p>
                </div>

                <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                    Anomali Wazuh SIEM
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#fbbf24] tabular-nums">
                    {data ? animWazuh.toLocaleString("id-ID") : "..."}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#94a3b8]">
                    4xx {(data?.summary.client4xx ?? 0).toLocaleString("id-ID")} ·{" "}
                    5xx {(data?.summary.server5xx ?? 0).toLocaleString("id-ID")}
                  </p>
                </div>

                <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                    IP Sumber Unik
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-[#f1f5f9] tabular-nums">
                    {data ? animIps.toLocaleString("id-ID") : "..."}
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-[#94a3b8]">
                    {data?.summary.countryCount ?? 0} negara terdeteksi
                  </p>
                </div>

                <div className="col-span-2 sm:col-span-1 rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
                    Wazuh Host Filter
                  </p>
                  <select
                    value={selectedAgent}
                    onChange={(e) => setSelectedAgent(e.target.value)}
                    aria-label="Filter Host Wazuh"
                    className="mt-1.5 w-full h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2 text-xs text-[#f1f5f9]"
                  >
                    <option value="all">Semua Agent Wazuh</option>
                    {(data?.agents || []).map((ag) => (
                      <option key={ag.name} value={ag.name}>
                        {ag.name} ({ag.count.toLocaleString("id-ID")})
                      </option>
                    ))}
                  </select>
                </div>
              </section>

              {/* Main SOC Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Left 8 Cols: Threat Map + Trend Chart + Unified Live Feed */}
                <div className="lg:col-span-8 space-y-4 min-w-0">
                  <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5 sm:p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                        Peta Serangan Terpadu (SafeLine WAF + Wazuh SIEM)
                      </h2>
                      <span className="text-xs text-[#94a3b8]">
                        Target: {data?.summary.targetLabel || "Bogor · RSMM Gateway"}
                      </span>
                    </div>
                    <ThreatMap
                      geoArcs={data?.geoArcs || []}
                      recentEvents={data?.events || []}
                      targetCoords={
                        data?.summary.targetCoords || {
                          lat: -6.5971,
                          lon: 106.806,
                        }
                      }
                      targetLabel={
                        data?.summary.targetLabel || "Bogor · RSMM Gateway"
                      }
                      paused={paused}
                      reducedMotion={reducedMotion}
                      loading={loading}
                    />
                  </section>

                  <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5 sm:p-4">
                    <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                      Tren Trafik &amp; Deteksi Serangan ({windowRange})
                    </h2>
                    <TrendChart trends={data?.trends || []} />
                  </section>

                  <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5 sm:p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                        Live Security Feed (Klik Endpoint untuk Inspeksi &amp; Blokir IP)
                      </h2>
                      <button
                        type="button"
                        onClick={() => setActiveTab("logs")}
                        className="text-xs font-semibold text-[#38bdf8] hover:underline"
                      >
                        Buka Explorer Lengkap →
                      </button>
                    </div>

                    <div className="overflow-x-auto max-h-[340px] overflow-y-auto rounded border border-[#1a2b4c]">
                      <table className="w-full min-w-[680px] border-collapse text-left text-xs">
                        <thead className="sticky top-0 z-10 bg-[#081020] text-[11px] uppercase tracking-wider text-[#94a3b8] border-b border-[#1a2b4c]">
                          <tr>
                            <th className="px-3 py-2.5">Sumber</th>
                            <th className="px-3 py-2.5">Asal</th>
                            <th className="px-3 py-2.5">IP</th>
                            <th className="px-3 py-2.5">Status</th>
                            <th className="px-3 py-2.5">Host &amp; Endpoint</th>
                            <th className="px-3 py-2.5 text-right">Waktu</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#13203b]">
                          {(data?.events || []).map((ev) => {
                            const isNew = newEventIds.has(ev.id);
                            return (
                              <tr
                                key={ev.id}
                                className={`hover:bg-[#13203b]/60 ${
                                  isNew ? "animate-row-enter" : ""
                                }`}
                              >
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <span
                                    className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${
                                      ev.source === "safeline"
                                        ? "border-[#1e4976] bg-[#0d2238] text-[#38bdf8]"
                                        : "border-[#78350f] bg-[#2a1f0d] text-[#fbbf24]"
                                    }`}
                                  >
                                    {ev.source === "safeline" ? "WAF" : "SIEM"}
                                  </span>
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap text-[#f1f5f9]">
                                  <span className="inline-block w-6 font-mono font-semibold text-[#94a3b8]">
                                    {ev.countryCode}
                                  </span>
                                  {ev.country}
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap font-mono text-[#cbd5e1]">
                                  {ev.srcip}
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap">
                                  <span
                                    className={`inline-block rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${getStatusBadgeClasses(
                                      ev.statusCode,
                                      ev.action
                                    )}`}
                                  >
                                    {ev.statusCode}
                                  </span>
                                </td>
                                <td className="px-3 py-2 max-w-[270px]">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedEvent(ev)}
                                    className="w-full text-left truncate font-mono text-[#38bdf8] hover:text-[#7dd3fc] hover:underline py-1"
                                  >
                                    <span className="text-[#94a3b8] mr-1">
                                      {ev.host}
                                    </span>
                                    {ev.url}
                                  </button>
                                </td>
                                <td className="px-3 py-2 whitespace-nowrap text-right font-mono text-[#94a3b8]">
                                  {formatWibTime(ev.timestamp)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>

                {/* Right 4 Cols: Analytical Breakdown */}
                <div className="lg:col-span-4 space-y-4 min-w-0">
                  <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
                    <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                      Kategori Serangan WAF
                    </h2>
                    {!data || data.attackTypes.length === 0 ? (
                      <p className="text-xs text-[#94a3b8]">
                        Belum ada deteksi kategori serangan SafeLine pada rentang ini.
                      </p>
                    ) : (
                      <ul className="space-y-2.5">
                        {data.attackTypes.slice(0, 6).map((a) => {
                          const widthPct = Math.max(
                            5,
                            Math.round((a.count / maxAttackCount) * 100)
                          );
                          return (
                            <li key={a.ruleId} className="text-xs">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="truncate text-[#f1f5f9]">
                                  <span className="font-mono text-[#38bdf8] mr-1.5">
                                    {a.ruleId}
                                  </span>
                                  {a.label}
                                </span>
                                <span className="shrink-0 font-mono text-[#cbd5e1]">
                                  {a.count.toLocaleString("id-ID")}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#13203b]">
                                <div
                                  className="h-full rounded-full bg-[#ef4444]"
                                  style={{ width: `${widthPct}%` }}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>

                  <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
                    <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                      Negara Sumber Serangan
                    </h2>
                    {!data || data.countries.length === 0 ? (
                      <p className="text-xs text-[#94a3b8]">
                        Belum ada data negara sumber.
                      </p>
                    ) : (
                      <ul className="space-y-2.5">
                        {data.countries.slice(0, 6).map((c) => {
                          const widthPct = Math.max(
                            5,
                            Math.round((c.count / maxCountryCount) * 100)
                          );
                          return (
                            <li key={c.country} className="text-xs">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="truncate text-[#f1f5f9]">
                                  <span className="inline-block w-6 font-mono font-semibold text-[#94a3b8]">
                                    {c.countryCode}
                                  </span>
                                  {c.country}
                                </span>
                                <span className="shrink-0 font-mono text-[#cbd5e1]">
                                  <span className="text-[#94a3b8] mr-2">
                                    {c.percentage.toFixed(0)}%
                                  </span>
                                  {c.count.toLocaleString("id-ID")}
                                </span>
                              </div>
                              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#13203b]">
                                <div
                                  className="h-full rounded-full bg-[#38bdf8]"
                                  style={{ width: `${widthPct}%` }}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>

                  <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
                    <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                      Distribusi Status &amp; Aksi
                    </h2>
                    <StatusDonut
                      statusCodes={data?.statusCodes || []}
                      total={
                        sourceFilter === "safeline"
                          ? data?.summary.safelineAttacks ?? 0
                          : data?.summary.wazuhAnomali ?? 0
                      }
                    />
                  </section>

                  <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
                    <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                      Endpoint &amp; ASN Teratas
                    </h2>
                    <ul className="space-y-2.5">
                      {(data?.endpoints || []).slice(0, 5).map((ep) => {
                        const widthPct = Math.max(
                          5,
                          Math.round((ep.count / maxEndpointCount) * 100)
                        );
                        return (
                          <li key={`${ep.host}-${ep.url}`} className="text-xs">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span
                                className="truncate font-mono text-[#f1f5f9]"
                                title={`${ep.host}${ep.url}`}
                              >
                                {ep.host !== "-" ? `${ep.host}` : ""}
                                {ep.url}
                              </span>
                              <span className="shrink-0 font-mono text-[#cbd5e1]">
                                {ep.count.toLocaleString("id-ID")}
                              </span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#13203b]">
                              <div
                                className="h-full rounded-full bg-[#fbbf24]"
                                style={{ width: `${widthPct}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    {data && data.asns.length > 0 && (
                      <div className="mt-4 pt-3 border-t border-[#1a2b4c]">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8] mb-2">
                          Top ASN Penyerang
                        </p>
                        <ul className="space-y-1 text-[11px]">
                          {data.asns.slice(0, 4).map((asn) => (
                            <li
                              key={`${asn.asn}-${asn.org}`}
                              className="flex items-center justify-between gap-2"
                            >
                              <span className="truncate text-[#cbd5e1]">
                                AS{asn.asn} · {asn.org}
                              </span>
                              <span className="font-mono text-[#fbbf24]">
                                {asn.count}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </section>
                </div>
              </div>
            </>
          )}

          {activeTab === "logs" && (
            <LogsView
              sites={data?.sites || []}
              isAdmin={Boolean(adminUser)}
              onRequireLogin={() => setLoginOpen(true)}
              onSelectEvent={(ev) => setSelectedEvent(ev)}
            />
          )}

          {activeTab === "sites" && (
            <SitesView
              isAdmin={Boolean(adminUser)}
              onRequireLogin={() => setLoginOpen(true)}
              onRefreshParent={() => fetchData(true, false)}
            />
          )}

          {activeTab === "policies" && (
            <PoliciesView
              isAdmin={Boolean(adminUser)}
              onRequireLogin={() => setLoginOpen(true)}
            />
          )}

          {activeTab === "reports" && (
            <ReportsAuditView
              windowRange={windowRange}
              isAdmin={Boolean(adminUser)}
              onRequireLogin={() => setLoginOpen(true)}
            />
          )}
        </main>
      </div>

      <EventDetailModal
        event={selectedEvent}
        isAdmin={Boolean(adminUser)}
        onRequireLogin={() => setLoginOpen(true)}
        onIpBlocked={() => fetchData(true, false)}
        onClose={() => setSelectedEvent(null)}
      />

      <LoginModal
        open={loginOpen}
        onClose={() => setLoginOpen(false)}
        onSuccess={(user) => setAdminUser(user)}
      />
    </div>
  );
}
