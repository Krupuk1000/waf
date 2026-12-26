"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWaf } from "@/context/WafContext";
import type { SafeLineSecurityEvent } from "@/lib/types";

interface LogRecordItem {
  event_id: string;
  site_uuid: string;
  src_ip: string;
  country: string;
  countryCode: string;
  countryName: string;
  city: string;
  asn_org: string;
  host: string;
  url_path: string;
  query_string: string;
  method: string;
  status_code: number;
  action: number;
  rule_id: string;
  ruleLabel: string;
  risk_level: number;
  ja4_fingerprint: string;
  timestampIso: string;
  reason: string;
}

interface SecurityEventItem extends SafeLineSecurityEvent {
  countryCode: string;
  countryName: string;
  startIso: string;
  endIso: string;
}

export default function EventsView() {
  const { data, adminUser, openLogin, setSelectedEvent } = useWaf();
  const sites = data?.sites || [];

  const [mode, setMode] = useState<"records" | "sessions">("records");
  const [items, setItems] = useState<LogRecordItem[]>([]);
  const [sessions, setSessions] = useState<SecurityEventItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [site, setSite] = useState("all");
  const [action, setAction] = useState("all");
  const [query, setQuery] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [loading, setLoading] = useState(true);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === "records") {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: "25",
          site,
          action,
          q: query,
        });
        const res = await fetch(`/api/waf/records?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        setItems(json.items || []);
        setTotal(json.total || 0);
        setLastSyncAt(json.lastSyncAt || null);
      } else {
        const res = await fetch(`/api/waf/events?page=${page}&pageSize=25`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        setSessions(json.items || []);
        setTotal(json.total || 0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat log serangan");
    } finally {
      setLoading(false);
    }
  }, [mode, page, site, action, query]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleExport = (format: "csv" | "json") => {
    if (!adminUser) {
      openLogin();
      return;
    }
    window.location.href = `/api/waf/export?format=${format}&window=30d&site=${encodeURIComponent(
      site
    )}`;
  };

  const totalPages = Math.max(1, Math.ceil(total / 25));

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Log Serangan, Sesi Insiden &amp; Ekspor Data
          </h2>
          <p className="text-xs text-[#94a3b8] mt-0.5">
            {total.toLocaleString("id-ID")} entri · Sinkron terakhir:{" "}
            {lastSyncAt
              ? new Date(lastSyncAt).toLocaleTimeString("id-ID", {
                  timeZone: "Asia/Jakarta",
                }) + " WIB"
              : "-"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-[#1a2b4c] bg-[#060b16] p-0.5">
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setMode("records");
              }}
              className={`min-h-[36px] rounded px-3 text-xs font-semibold ${
                mode === "records"
                  ? "bg-[#38bdf8] text-[#060b16]"
                  : "text-[#cbd5e1]"
              }`}
            >
              Record Serangan
            </button>
            <button
              type="button"
              onClick={() => {
                setPage(1);
                setMode("sessions");
              }}
              className={`min-h-[36px] rounded px-3 text-xs font-semibold ${
                mode === "sessions"
                  ? "bg-[#38bdf8] text-[#060b16]"
                  : "text-[#cbd5e1]"
              }`}
            >
              Sesi Insiden
            </button>
          </div>

          <button
            type="button"
            onClick={() => handleExport("csv")}
            className="min-h-[40px] sm:min-h-[38px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#38bdf8] hover:bg-[#172c52]"
          >
            Ekspor CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport("json")}
            className="min-h-[40px] sm:min-h-[38px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#f1f5f9] hover:bg-[#172c52]"
          >
            Ekspor JSON
          </button>
        </div>
      </div>

      {mode === "records" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setQuery(searchInput);
          }}
          className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3 flex flex-wrap items-center gap-2"
        >
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Cari IP, host, URL, ASN, JA4, atau rule..."
            aria-label="Cari log serangan"
            className="flex-1 min-w-[200px] min-h-[44px] sm:min-h-[38px] rounded-md border border-[#243b67] bg-[#060b16] px-3 text-xs text-[#f1f5f9] placeholder:text-[#94a3b8]"
          />
          <select
            value={site}
            onChange={(e) => {
              setPage(1);
              setSite(e.target.value);
            }}
            aria-label="Filter situs"
            className="min-h-[44px] sm:min-h-[38px] rounded-md border border-[#243b67] bg-[#060b16] px-3 text-xs text-[#f1f5f9]"
          >
            <option value="all">Semua Situs</option>
            {sites.map((s) => (
              <option key={s.id} value={String(s.id)}>
                #{s.id} {s.server_names[0] || s.comment}
              </option>
            ))}
          </select>
          <select
            value={action}
            onChange={(e) => {
              setPage(1);
              setAction(e.target.value);
            }}
            aria-label="Filter aksi WAF"
            className="min-h-[44px] sm:min-h-[38px] rounded-md border border-[#243b67] bg-[#060b16] px-3 text-xs text-[#f1f5f9]"
          >
            <option value="all">Semua Aksi</option>
            <option value="deny">Diblokir (Deny)</option>
            <option value="observe">Dipantau (Observe)</option>
          </select>
          <button
            type="submit"
            className="min-h-[44px] sm:min-h-[38px] rounded-md bg-[#38bdf8] px-4 text-xs font-semibold text-[#060b16] hover:bg-[#7dd3fc]"
          >
            Cari
          </button>
        </form>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#7f1d1d] bg-[#2c1117] px-4 py-3 text-xs text-[#f87171]"
        >
          {error}
        </div>
      )}

      <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] overflow-hidden">
        <div className="overflow-x-auto">
          {mode === "records" ? (
            <table className="w-full min-w-[760px] border-collapse text-left text-xs">
              <thead className="bg-[#081020] text-[11px] uppercase tracking-wider text-[#94a3b8] border-b border-[#1a2b4c]">
                <tr>
                  <th className="px-3 py-2.5">Waktu (WIB)</th>
                  <th className="px-3 py-2.5">IP &amp; Geo/ASN</th>
                  <th className="px-3 py-2.5">Aksi</th>
                  <th className="px-3 py-2.5">Kategori / Rule</th>
                  <th className="px-3 py-2.5">Host &amp; Endpoint</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#13203b]">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#94a3b8]">
                      Memuat data serangan...
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#94a3b8]">
                      Tidak ada record yang cocok dengan filter ini.
                    </td>
                  </tr>
                ) : (
                  items.map((r) => {
                    const isBlocked = Number(r.action) === 1;
                    return (
                      <tr key={r.event_id} className="hover:bg-[#13203b]/60">
                        <td className="px-3 py-2.5 font-mono text-[#cbd5e1] whitespace-nowrap">
                          {new Date(r.timestampIso).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                            second: "2-digit",
                            timeZone: "Asia/Jakarta",
                          })}
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono font-semibold text-[#fbbf24]">
                            {r.src_ip}
                          </div>
                          <div className="text-[11px] text-[#94a3b8] truncate max-w-[220px]">
                            [{r.countryCode}] {r.countryName} · {r.asn_org || "-"}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`inline-block rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${
                              isBlocked
                                ? "border-[#7f1d1d] bg-[#2c1117] text-[#f87171]"
                                : "border-[#1e4976] bg-[#0d2238] text-[#38bdf8]"
                            }`}
                          >
                            {isBlocked ? "BLOKIR" : "PANTAU"}
                          </span>
                        </td>
                        <td className="px-3 py-2.5">
                          <div className="font-mono text-[#f1f5f9]">
                            {r.rule_id || "-"}
                          </div>
                          <div className="text-[11px] text-[#94a3b8]">
                            {r.ruleLabel}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 max-w-[300px]">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedEvent({
                                id: `sl:${r.event_id}`,
                                source: "safeline",
                                timestamp: r.timestampIso,
                                srcip: r.src_ip,
                                country: r.countryName,
                                countryCode: r.countryCode,
                                city: r.city,
                                lat: null,
                                lon: null,
                                statusCode: isBlocked ? "403" : "OBS",
                                method: r.method || "HTTP",
                                host: r.host,
                                url: r.url_path,
                                agentName: `Site #${r.site_uuid}`,
                                ruleId: r.rule_id,
                                ruleLevel: Number(r.risk_level || 1) * 3,
                                ruleDescription: `${r.ruleLabel} · ${r.reason}`,
                                action: isBlocked ? "deny" : "observe",
                                asnOrg: r.asn_org,
                                ja4: r.ja4_fingerprint,
                                siteId: r.site_uuid,
                              })
                            }
                            className="w-full text-left truncate font-mono text-[#38bdf8] hover:underline py-1"
                          >
                            {r.host}
                            {r.url_path}
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full min-w-[700px] border-collapse text-left text-xs">
              <thead className="bg-[#081020] text-[11px] uppercase tracking-wider text-[#94a3b8] border-b border-[#1a2b4c]">
                <tr>
                  <th className="px-3 py-2.5">Sesi</th>
                  <th className="px-3 py-2.5">IP &amp; Lokasi</th>
                  <th className="px-3 py-2.5">Host Tujuan</th>
                  <th className="px-3 py-2.5">Diblokir / Lolos</th>
                  <th className="px-3 py-2.5">Waktu Mulai (WIB)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#13203b]">
                {loading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#94a3b8]">
                      Memuat sesi insiden SafeLine...
                    </td>
                  </tr>
                ) : sessions.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-[#94a3b8]">
                      Belum ada sesi insiden tercatat.
                    </td>
                  </tr>
                ) : (
                  sessions.map((s) => (
                    <tr key={s.id} className="hover:bg-[#13203b]/60">
                      <td className="px-3 py-2.5 font-mono text-[#38bdf8]">
                        #{s.id}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-mono font-semibold text-[#fbbf24]">
                          {s.ip}
                        </div>
                        <div className="text-[11px] text-[#94a3b8]">
                          [{s.countryCode}] {s.countryName}
                          {s.city ? `, ${s.city}` : ""}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#f1f5f9]">
                        {s.host}:{s.dst_port}
                      </td>
                      <td className="px-3 py-2.5 font-mono">
                        <span className="text-[#f87171]">
                          {s.deny_count} blokir
                        </span>{" "}
                        ·{" "}
                        <span className="text-[#38bdf8]">
                          {s.pass_count} pantau
                        </span>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[#cbd5e1]">
                        {new Date(s.startIso).toLocaleString("id-ID", {
                          timeZone: "Asia/Jakarta",
                        })}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[#1a2b4c] bg-[#081020] px-4 py-2.5 text-xs text-[#cbd5e1]">
          <span>
            Halaman {page} dari {totalPages}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="min-h-[40px] rounded border border-[#243b67] bg-[#0f1d36] px-3 disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="min-h-[40px] rounded border border-[#243b67] bg-[#0f1d36] px-3 disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
