"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useWaf } from "@/context/WafContext";
import ThreatMap from "@/components/charts/ThreatMap";
import TrendChart from "@/components/charts/TrendChart";
import StatusDonut from "@/components/charts/StatusDonut";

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

    const duration = 450;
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

export default function StatisticsView() {
  const {
    data,
    loading,
    paused,
    reducedMotion,
    windowRange,
    sourceFilter,
    selectedAgent,
    setSelectedAgent,
    newEventIds,
    setSelectedEvent,
  } = useWaf();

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
  const maxSiteReq = Math.max(
    1,
    ...(data?.siteStats.map((s) => s.requests) || [1])
  );

  return (
    <div className="space-y-4">
      {/* KPI Telemetry Strip */}
      <section
        aria-label="Ringkasan metrik lalu lintas dan keamanan"
        className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3"
      >
        <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
            Total Akses (WAF)
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-[#f1f5f9] tabular-nums">
            {data ? animAccess.toLocaleString("id-ID") : "..."}
          </p>
          <p className="mt-0.5 font-mono text-[11px] text-[#94a3b8]">
            PV {(data?.summary.totalPv ?? 0).toLocaleString("id-ID")} · UV{" "}
            {(data?.summary.totalSessions ?? 0).toLocaleString("id-ID")}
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
            Blokir {data?.summary.safelineBlocked ?? 0} · Pantau{" "}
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
            4xx {(data?.summary.client4xx ?? 0).toLocaleString("id-ID")} · 5xx{" "}
            {(data?.summary.server5xx ?? 0).toLocaleString("id-ID")}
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
            Filter Host Wazuh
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

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left 8 Cols */}
        <div className="lg:col-span-8 space-y-4 min-w-0">
          <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                Peta Serangan Terpadu (SafeLine WAF + Wazuh SIEM)
              </h2>
              <div className="flex items-center gap-3 text-xs">
                <span className="text-[#94a3b8]">
                  Target: {data?.summary.targetLabel || "Bogor · RSMM Gateway"}
                </span>
                <Link
                  href="/statistics/security"
                  className="font-semibold text-[#38bdf8] hover:underline"
                >
                  Lihat Postur Keamanan →
                </Link>
              </div>
            </div>
            <ThreatMap
              geoArcs={data?.geoArcs || []}
              recentEvents={data?.events || []}
              targetCoords={
                data?.summary.targetCoords || { lat: -6.5971, lon: 106.806 }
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
              Tren Lalu Lintas &amp; Deteksi Serangan ({windowRange})
            </h2>
            <TrendChart trends={data?.trends || []} />
          </section>

          {/* Client OS & Browser + Top Sites */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
              <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                Sistem Operasi &amp; Browser Klien (WAF)
              </h2>
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <p className="text-[11px] font-semibold text-[#94a3b8] mb-2">
                    Sistem Operasi
                  </p>
                  <ul className="space-y-1.5">
                    {(data?.clientOs || []).length === 0 ? (
                      <li className="text-[#94a3b8]">Belum ada data</li>
                    ) : (
                      data?.clientOs.map((item) => (
                        <li
                          key={item.name}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate text-[#f1f5f9]">
                            {item.name}
                          </span>
                          <span className="font-mono text-[#38bdf8]">
                            {item.percentage}%
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
                <div>
                  <p className="text-[11px] font-semibold text-[#94a3b8] mb-2">
                    Browser / User-Agent
                  </p>
                  <ul className="space-y-1.5">
                    {(data?.clientBrowsers || []).length === 0 ? (
                      <li className="text-[#94a3b8]">Belum ada data</li>
                    ) : (
                      data?.clientBrowsers.map((item) => (
                        <li
                          key={item.name}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="truncate text-[#f1f5f9]">
                            {item.name}
                          </span>
                          <span className="font-mono text-[#fbbf24]">
                            {item.percentage}%
                          </span>
                        </li>
                      ))
                    )}
                  </ul>
                </div>
              </div>
            </section>

            <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                  Lalu Lintas per Situs Terproteksi
                </h2>
                <Link
                  href="/sites"
                  className="text-xs font-semibold text-[#38bdf8] hover:underline"
                >
                  Kelola Situs →
                </Link>
              </div>
              <ul className="space-y-2 text-xs">
                {(data?.siteStats || []).slice(0, 5).map((s) => {
                  const pct = Math.max(
                    4,
                    Math.round((s.requests / maxSiteReq) * 100)
                  );
                  return (
                    <li key={s.id}>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="truncate font-mono text-[#f1f5f9]">
                          #{s.id} {s.domain}
                        </span>
                        <span className="shrink-0 font-mono text-[#cbd5e1]">
                          {s.requests.toLocaleString("id-ID")} req ·{" "}
                          <span className="text-[#fbbf24]">
                            {s.attacksInWindow} deteksi
                          </span>
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#13203b]">
                        <div
                          className="h-full rounded-full bg-[#38bdf8]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>

          <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                Umpan Keamanan Langsung (Klik Endpoint untuk Inspeksi &amp; Blokir IP)
              </h2>
              <Link
                href="/events"
                className="text-xs font-semibold text-[#38bdf8] hover:underline"
              >
                Buka Explorer Lengkap →
              </Link>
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

        {/* Right 4 Cols */}
        <div className="lg:col-span-4 space-y-4 min-w-0">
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
              Endpoint Terdampak
            </h2>
            <ul className="space-y-2.5">
              {(data?.endpoints || []).slice(0, 6).map((ep) => {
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
          </section>
        </div>
      </div>
    </div>
  );
}
