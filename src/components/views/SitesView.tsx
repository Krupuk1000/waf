"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWaf } from "@/context/WafContext";
import type { SafeLineACLRule, SafeLineCert, SafeLineSite } from "@/lib/types";

const MODE_META: Record<number, { label: string; badge: string }> = {
  0: {
    label: "Protect",
    badge: "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]",
  },
  2: {
    label: "Observe",
    badge: "border-[#78350f] bg-[#2a1f0d] text-[#fbbf24]",
  },
  1: {
    label: "Offline",
    badge: "border-[#7f1d1d] bg-[#2c1117] text-[#f87171]",
  },
};

export default function SitesView() {
  const { adminUser, openLogin, fetchData } = useWaf();
  const [sites, setSites] = useState<SafeLineSite[]>([]);
  const [certs, setCerts] = useState<SafeLineCert[]>([]);
  const [aclsBySite, setAclsBySite] = useState<Record<number, SafeLineACLRule[]>>({});
  const [loading, setLoading] = useState(true);
  const [busySiteId, setBusySiteId] = useState<number | null>(null);
  const [editingExcludesSite, setEditingExcludesSite] =
    useState<SafeLineSite | null>(null);
  const [excludePathsInput, setExcludePathsInput] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadSites = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/sites", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setSites(json.sites || []);
      setCerts(json.certs || []);
      setAclsBySite(json.aclsBySite || {});
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal mengambil data situs SafeLine"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSites();
  }, [loadSites]);

  const handleModeChange = async (siteId: number, mode: 0 | 1 | 2) => {
    if (!adminUser) {
      openLogin();
      return;
    }
    setBusySiteId(siteId);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/sites/mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [siteId], mode }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal mengubah mode Situs #${siteId}: ${json?.error || res.status}`);
        return;
      }
      setFeedback(`Situs #${siteId} berhasil diubah ke mode ${json.label}.`);
      await loadSites();
      fetchData(true, false);
    } finally {
      setBusySiteId(null);
    }
  };

  const handleHealthProbe = async (site: SafeLineSite) => {
    if (!adminUser) {
      openLogin();
      return;
    }
    setBusySiteId(site.id);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "healthcheck",
          upstreams: site.upstreams,
          hosts: site.server_names,
        }),
      });
      const json = await res.json();
      setFeedback(
        res.ok
          ? `Uji koneksi upstream Situs #${site.id} selesai: ${JSON.stringify(
              json.result
            )}`
          : `Gagal probe upstream: ${json?.error}`
      );
    } finally {
      setBusySiteId(null);
    }
  };

  const handleSaveExcludes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingExcludesSite) return;
    if (!adminUser) {
      openLogin();
      return;
    }
    setBusySiteId(editingExcludesSite.id);
    try {
      const prefixes = excludePathsInput
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "excludes",
          siteId: editingExcludesSite.id,
          prefixes,
          contentTypes: editingExcludesSite.exclude_content_type || [
            "image/png",
            "image/jpeg",
            "image/gif",
            "image/svg+xml",
            "image/x-icon",
          ],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal menyimpan pengecualian: ${json?.error}`);
        return;
      }
      setFeedback(
        `Pengecualian path untuk Situs #${editingExcludesSite.id} berhasil diperbarui.`
      );
      setEditingExcludesSite(null);
      await loadSites();
    } finally {
      setBusySiteId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Situs Terproteksi &amp; Sertifikat SSL SafeLine (10.10.10.52)
          </h2>
          <p className="text-xs text-[#94a3b8] mt-0.5">
            {sites.length} dari 10 slot situs terpakai · Atur mode{" "}
            <strong className="text-[#34d399]">Protect</strong>,{" "}
            <strong className="text-[#fbbf24]">Observe</strong>, pengecualian
            path, dan cek kesehatan upstream.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSites}
          className="min-h-[40px] sm:min-h-[38px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#38bdf8] hover:bg-[#172c52]"
        >
          Muat Ulang Situs
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-[#1e4976] bg-[#0d2238] px-4 py-2.5 text-xs text-[#38bdf8]"
        >
          {feedback}
        </div>
      )}

      {editingExcludesSite && (
        <form
          onSubmit={handleSaveExcludes}
          className="rounded-lg border border-[#38bdf8]/60 bg-[#0b1426] p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-[#f1f5f9]">
              Edit Pengecualian Path (Bypass Inspeksi) — Situs #
              {editingExcludesSite.id}
            </h3>
            <button
              type="button"
              onClick={() => setEditingExcludesSite(null)}
              className="text-xs text-[#94a3b8] hover:text-[#f1f5f9]"
            >
              Batal
            </button>
          </div>
          <textarea
            rows={3}
            value={excludePathsInput}
            onChange={(e) => setExcludePathsInput(e.target.value)}
            placeholder="Pisahkan dengan baris baru atau koma, misal: /assets/, /health"
            className="w-full rounded border border-[#243b67] bg-[#060b16] p-2.5 font-mono text-xs text-[#f1f5f9]"
          />
          <button
            type="submit"
            disabled={busySiteId === editingExcludesSite.id}
            className="min-h-[38px] rounded bg-[#38bdf8] px-4 text-xs font-semibold text-[#060b16] hover:bg-[#7dd3fc]"
          >
            Simpan Pengecualian
          </button>
        </form>
      )}

      {loading ? (
        <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-8 text-center text-xs text-[#94a3b8]">
          Memuat daftar situs terproteksi dan sertifikat SSL...
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {sites.map((site) => {
            const meta = MODE_META[site.mode] || MODE_META[2];
            const cert = certs.find((c) => c.id === site.cert_id);
            const acls = aclsBySite[site.id] || [];
            const enabledAcls = acls.filter((a) => a.enabled).length;
            const healthEntries = Object.entries(site.health_state || {});

            return (
              <section
                key={site.id}
                className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-[200px] flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-[#38bdf8]">
                        Situs #{site.id}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${meta.badge}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-[#f1f5f9]">
                      {site.comment || site.server_names[0]}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busySiteId === site.id || site.mode === 0}
                      onClick={() => handleModeChange(site.id, 0)}
                      className={`min-h-[38px] rounded px-2.5 text-xs font-semibold border transition-colors ${
                        site.mode === 0
                          ? "border-[#065f46] bg-[#064e3b] text-[#34d399]"
                          : "border-[#243b67] bg-[#0f1d36] text-[#cbd5e1] hover:border-[#34d399]"
                      }`}
                    >
                      Protect
                    </button>
                    <button
                      type="button"
                      disabled={busySiteId === site.id || site.mode === 2}
                      onClick={() => handleModeChange(site.id, 2)}
                      className={`min-h-[38px] rounded px-2.5 text-xs font-semibold border transition-colors ${
                        site.mode === 2
                          ? "border-[#78350f] bg-[#2a1f0d] text-[#fbbf24]"
                          : "border-[#243b67] bg-[#0f1d36] text-[#cbd5e1] hover:border-[#fbbf24]"
                      }`}
                    >
                      Observe
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {site.server_names.map((d) => (
                    <span
                      key={d}
                      className="rounded bg-[#081020] border border-[#1a2b4c] px-2 py-0.5 font-mono text-[11px] text-[#cbd5e1]"
                    >
                      {d}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                  <div className="rounded bg-[#081020] border border-[#1a2b4c] p-2">
                    <p className="text-[11px] text-[#94a3b8]">Permintaan</p>
                    <p className="font-mono font-semibold text-[#f1f5f9]">
                      {Number(site.req_value || 0).toLocaleString("id-ID")}
                    </p>
                  </div>
                  <div className="rounded bg-[#081020] border border-[#1a2b4c] p-2">
                    <p className="text-[11px] text-[#94a3b8]">Ditolak</p>
                    <p className="font-mono font-semibold text-[#f87171]">
                      {Number(site.denied_value || 0).toLocaleString("id-ID")}
                    </p>
                  </div>
                  <div className="rounded bg-[#081020] border border-[#1a2b4c] p-2">
                    <p className="text-[11px] text-[#94a3b8]">Upstream</p>
                    <p className="font-mono text-[11px] text-[#38bdf8] truncate">
                      {site.upstreams[0] || "-"}
                    </p>
                  </div>
                  <div className="rounded bg-[#081020] border border-[#1a2b4c] p-2">
                    <p className="text-[11px] text-[#94a3b8]">SSL / ACL</p>
                    <p className="font-mono text-[11px] text-[#cbd5e1]">
                      {cert
                        ? `s/d ${cert.valid_before.slice(0, 10)}`
                        : "HTTP Saja"}{" "}
                      · {enabledAcls} ACL
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                  <div className="flex flex-wrap items-center gap-3 text-[#94a3b8]">
                    {healthEntries.map(([addr, st]) => (
                      <span
                        key={addr}
                        className="inline-flex items-center gap-1.5 font-mono"
                      >
                        <span
                          className={`h-2 w-2 rounded-full ${
                            st.state === 0 ? "bg-[#34d399]" : "bg-[#ef4444]"
                          }`}
                        />
                        {addr} ({st.state === 0 ? "Sehat" : st.error || "Gangguan"})
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleHealthProbe(site)}
                      disabled={busySiteId === site.id}
                      className="rounded border border-[#243b67] bg-[#0f1d36] px-2.5 py-1 text-[11px] font-semibold text-[#cbd5e1] hover:text-[#f1f5f9]"
                    >
                      Cek Upstream
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingExcludesSite(site);
                        setExcludePathsInput(
                          (site.exclude_paths || []).join("\n")
                        );
                      }}
                      className="rounded border border-[#243b67] bg-[#0f1d36] px-2.5 py-1 text-[11px] font-semibold text-[#38bdf8]"
                    >
                      Pengecualian
                    </button>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-3">
          Inventaris Sertifikat SSL/TLS SafeLine
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead className="bg-[#081020] text-[11px] uppercase text-[#94a3b8] border-b border-[#1a2b4c]">
              <tr>
                <th className="px-3 py-2">ID</th>
                <th className="px-3 py-2">Domain</th>
                <th className="px-3 py-2">Berlaku Hingga</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#13203b]">
              {certs.map((c) => (
                <tr key={c.id}>
                  <td className="px-3 py-2 font-mono text-[#38bdf8]">#{c.id}</td>
                  <td className="px-3 py-2 font-mono text-[#f1f5f9]">
                    {c.domains.join(", ")}
                  </td>
                  <td className="px-3 py-2 font-mono text-[#cbd5e1]">
                    {c.valid_before.slice(0, 10)}
                  </td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                        c.expired
                          ? "border-[#7f1d1d] bg-[#2c1117] text-[#f87171]"
                          : "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]"
                      }`}
                    >
                      {c.expired ? "Kedaluwarsa" : "Aktif"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
