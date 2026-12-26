"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { AlertSettings, AuditEntry, TimeWindow } from "@/lib/types";

interface ReportsAuditViewProps {
  windowRange: TimeWindow;
  isAdmin: boolean;
  onRequireLogin: () => void;
}

export default function ReportsAuditView({
  windowRange,
  isAdmin,
  onRequireLogin,
}: ReportsAuditViewProps) {
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [settings, setSettings] = useState<AlertSettings>({
    telegramEnabled: false,
    telegramBotToken: "",
    telegramChatId: "",
    webhookUrl: "",
    alertOnCriticalAttack: true,
    alertOnConfigChange: true,
    blocklistIpGroupId: null,
    blocklistPolicyId: null,
    syncIntervalSeconds: 30,
  });
  const [reportPreview, setReportPreview] = useState<any>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadAll = useCallback(async () => {
    const [auditRes, setRes, repRes] = await Promise.all([
      fetch("/api/waf/audit", { cache: "no-store" }),
      fetch("/api/waf/settings", { cache: "no-store" }),
      fetch(`/api/waf/reports?window=${windowRange}`, { cache: "no-store" }),
    ]);
    if (auditRes.ok) {
      const a = await auditRes.json();
      setAuditEntries(a.entries || []);
    }
    if (setRes.ok) {
      const s = await setRes.json();
      setSettings((prev) => ({ ...prev, ...s }));
    }
    if (repRes.ok) {
      setReportPreview(await repRes.json());
    }
  }, [windowRange]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) {
      onRequireLogin();
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setFeedback("Pengaturan alert Telegram/Webhook berhasil disimpan.");
      await loadAll();
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal menyimpan pengaturan"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestAlert = async () => {
    if (!isAdmin) {
      onRequireLogin();
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testAlert: true }),
      });
      const json = await res.json();
      setFeedback(
        res.ok
          ? "Notifikasi uji berhasil dikirim."
          : `Gagal mengirim uji alert: ${json?.error || res.status}`
      );
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-[#1e4976] bg-[#0d2238] px-4 py-2.5 text-xs text-[#38bdf8]"
        >
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Executive Security Report */}
        <section className="lg:col-span-6 rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#f1f5f9]">
                Executive Security Report ({windowRange})
              </h2>
              <p className="text-xs text-[#94a3b8]">
                Referensi Kepatuhan IKASANDI BSSN 2026 — Proteksi #7 WAF
              </p>
            </div>
            <a
              href={`/api/waf/reports?window=${windowRange}&format=markdown`}
              className="min-h-[40px] inline-flex items-center rounded-md bg-[#38bdf8] px-3.5 text-xs font-semibold text-[#060b16] hover:bg-[#7dd3fc]"
            >
              Unduh Laporan (.md)
            </a>
          </div>

          {reportPreview && (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded border border-[#1a2b4c] bg-[#081020] p-3">
                <p className="text-[#94a3b8]">Total Access / PV</p>
                <p className="mt-1 font-mono text-base font-bold text-[#f1f5f9]">
                  {Number(reportPreview.summary?.totalAccess || 0).toLocaleString(
                    "id-ID"
                  )}{" "}
                  /{" "}
                  {Number(reportPreview.summary?.totalPv || 0).toLocaleString(
                    "id-ID"
                  )}
                </p>
              </div>
              <div className="rounded border border-[#1a2b4c] bg-[#081020] p-3">
                <p className="text-[#94a3b8]">Deteksi SafeLine / Wazuh</p>
                <p className="mt-1 font-mono text-base font-bold text-[#fbbf24]">
                  {Number(
                    reportPreview.summary?.safelineAttacks || 0
                  ).toLocaleString("id-ID")}{" "}
                  /{" "}
                  {Number(
                    reportPreview.summary?.wazuhAnomali || 0
                  ).toLocaleString("id-ID")}
                </p>
              </div>
              <div className="col-span-2 rounded border border-[#1a2b4c] bg-[#081020] p-3">
                <p className="text-[#94a3b8] mb-1.5">
                  Ringkasan Kategori Serangan Teratas
                </p>
                {(reportPreview.topAttackTypes || []).length === 0 ? (
                  <p className="text-[#94a3b8]">Tidak ada serangan tercatat.</p>
                ) : (
                  <ul className="space-y-1">
                    {reportPreview.topAttackTypes.slice(0, 5).map((a: any) => (
                      <li
                        key={a.ruleId}
                        className="flex justify-between font-mono text-[11px]"
                      >
                        <span className="text-[#cbd5e1]">
                          {a.ruleId} ({a.label})
                        </span>
                        <span className="text-[#fbbf24]">{a.count}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Alerting Config */}
        <section className="lg:col-span-6 rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Notifikasi Alert Telegram &amp; Webhook
          </h2>
          <form onSubmit={handleSaveSettings} className="space-y-3 text-xs">
            <label className="flex items-center gap-2 text-[#cbd5e1]">
              <input
                type="checkbox"
                checked={settings.telegramEnabled}
                onChange={(e) =>
                  setSettings((s) => ({
                    ...s,
                    telegramEnabled: e.target.checked,
                  }))
                }
              />
              Aktifkan notifikasi Telegram Bot
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[#94a3b8] mb-1">
                  Telegram Bot Token
                </label>
                <input
                  type="text"
                  value={settings.telegramBotToken}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      telegramBotToken: e.target.value,
                    }))
                  }
                  placeholder="123456:ABC..."
                  className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
                />
              </div>
              <div>
                <label className="block text-[#94a3b8] mb-1">
                  Telegram Chat ID
                </label>
                <input
                  type="text"
                  value={settings.telegramChatId}
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      telegramChatId: e.target.value,
                    }))
                  }
                  placeholder="1070134979"
                  className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[#94a3b8] mb-1">
                Webhook URL (Opsional)
              </label>
              <input
                type="url"
                value={settings.webhookUrl}
                onChange={(e) =>
                  setSettings((s) => ({ ...s, webhookUrl: e.target.value }))
                }
                placeholder="https://..."
                className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
              />
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="min-h-[40px] rounded-md bg-[#38bdf8] px-4 font-semibold text-[#060b16] hover:bg-[#7dd3fc] disabled:opacity-60"
              >
                Simpan Pengaturan
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleTestAlert}
                className="min-h-[40px] rounded-md border border-[#243b67] bg-[#0f1d36] px-4 font-semibold text-[#f1f5f9] hover:bg-[#172c52]"
              >
                Kirim Uji Alert
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Audit Log */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-3">
          Admin Audit Log (Command Center Actions)
        </h3>
        <div className="overflow-x-auto max-h-[320px] overflow-y-auto rounded border border-[#1a2b4c]">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="sticky top-0 bg-[#081020] text-[11px] uppercase text-[#94a3b8] border-b border-[#1a2b4c]">
              <tr>
                <th className="px-3 py-2">Waktu (WIB)</th>
                <th className="px-3 py-2">Actor</th>
                <th className="px-3 py-2">Aksi</th>
                <th className="px-3 py-2">Target</th>
                <th className="px-3 py-2">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#13203b]">
              {auditEntries.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-[#94a3b8]">
                    Belum ada aktivitas perubahan konfigurasi tercatat.
                  </td>
                </tr>
              ) : (
                auditEntries.map((a) => (
                  <tr key={a.id}>
                    <td className="px-3 py-2 font-mono text-[#94a3b8] whitespace-nowrap">
                      {new Date(a.timestamp).toLocaleString("id-ID", {
                        timeZone: "Asia/Jakarta",
                      })}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#38bdf8]">
                      {a.actor}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#fbbf24]">
                      {a.action}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#cbd5e1]">
                      {a.target}
                    </td>
                    <td className="px-3 py-2 text-[#f1f5f9]">{a.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
