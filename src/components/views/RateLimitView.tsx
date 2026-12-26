"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWaf } from "@/context/WafContext";
import type { SafeLineACLRule } from "@/lib/types";

interface HttpFloodSite {
  id: number;
  name: string;
  domains: string[];
  mode: number;
  acl_enabled: boolean;
  acls: SafeLineACLRule[];
}

export default function RateLimitView() {
  const { userRole, openLogin } = useWaf();
  const [sites, setSites] = useState<HttpFloodSite[]>([]);
  const [aclLogs, setAclLogs] = useState<any[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<number>(11);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [ruleName, setRuleName] = useState("");
  const [ruleType, setRuleType] = useState("req");
  const [period, setPeriod] = useState("10");
  const [count, setCount] = useState("100");
  const [blockMin, setBlockMin] = useState("30");
  const [action, setAction] = useState("block");

  const [editingRule, setEditingRule] = useState<SafeLineACLRule | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/http-flood", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      const list: HttpFloodSite[] = json.sites || [];
      setSites(list);
      setAclLogs(json.aclLogs || []);
      if (list.length > 0 && !list.some((s) => s.id === selectedSiteId)) {
        setSelectedSiteId(list[0].id);
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal memuat data Rate Limiting"
      );
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const mutate = async (payload: Record<string, unknown>, okMessage: string) => {
    if (userRole === "viewer") {
      setFeedback("Role Viewer hanya memiliki akses baca. Gunakan akun Operator/Admin.");
      return;
    }
    if (!userRole) {
      openLogin();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal: ${json?.error || res.status}`);
        return;
      }
      setFeedback(okMessage);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const activeSite =
    sites.find((s) => s.id === selectedSiteId) || sites[0] || null;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            HTTP Flood — Rate Limiting (Pembatasan Frekuensi Akses)
          </h2>
          <p className="text-xs text-[#94a3b8] mt-0.5">
            Konfigurasi batas permintaan per detik/menit (CC / Brute Force /
            Error Flood) untuk setiap situs SafeLine.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSiteId}
            onChange={(e) => {
              setSelectedSiteId(Number(e.target.value));
              setEditingRule(null);
            }}
            aria-label="Pilih situs Rate Limiting"
            className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-3 text-xs text-[#f1f5f9]"
          >
            {sites.map((s) => (
              <option key={s.id} value={s.id}>
                Situs #{s.id} · {s.domains[0] || s.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={loadData}
            className="min-h-[38px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#38bdf8]"
          >
            Muat Ulang
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-[#1e4976] bg-[#0d2238] px-4 py-2.5 text-xs text-[#38bdf8]"
        >
          {feedback}
        </div>
      )}

      {/* Ringkasan seluruh situs */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-3">
          Ringkasan Rate Limiting per Situs
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 text-xs">
          {sites.map((s) => {
            const activeCount = s.acls.filter((a) => a.enabled).length;
            const selected = s.id === activeSite?.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setSelectedSiteId(s.id);
                  setEditingRule(null);
                }}
                className={`text-left rounded border p-3 transition-colors ${
                  selected
                    ? "border-[#38bdf8] bg-[#0d2238]"
                    : "border-[#1a2b4c] bg-[#081020] hover:border-[#2a4575]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#38bdf8]">
                    Situs #{s.id}
                  </span>
                  <span
                    className={`font-mono text-[11px] font-semibold ${
                      activeCount > 0 ? "text-[#34d399]" : "text-[#94a3b8]"
                    }`}
                  >
                    {activeCount}/{s.acls.length} aktif
                  </span>
                </div>
                <p className="mt-1 truncate font-semibold text-[#f1f5f9]">
                  {s.domains[0] || s.name}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Create or Edit Form */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
            {editingRule
              ? `Edit Aturan Rate Limiting (#${editingRule.id})`
              : `Tambah Aturan Rate Limiting — Situs #${activeSite?.id ?? selectedSiteId}`}
          </h3>
          {editingRule && (
            <button
              type="button"
              onClick={() => setEditingRule(null)}
              className="text-xs text-[#94a3b8] hover:text-[#f1f5f9]"
            >
              Batal Edit
            </button>
          )}
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (editingRule) {
              await mutate(
                {
                  op: "acl-update",
                  siteId: activeSite?.id ?? selectedSiteId,
                  aclId: editingRule.id,
                  name: editingRule.name,
                  period: editingRule.period,
                  count: editingRule.count,
                  block_min: editingRule.block_min,
                  action: editingRule.action,
                  enabled: editingRule.enabled,
                },
                `Aturan "${editingRule.name}" berhasil diperbarui.`
              );
              setEditingRule(null);
            } else {
              if (!ruleName.trim()) return;
              await mutate(
                {
                  op: "acl-create",
                  siteId: activeSite?.id ?? selectedSiteId,
                  name: ruleName.trim(),
                  type: ruleType,
                  period: Number(period),
                  count: Number(count),
                  block_min: Number(blockMin),
                  action,
                },
                `Aturan Rate Limit "${ruleName.trim()}" ditambahkan ke Situs #${activeSite?.id ?? selectedSiteId}.`
              );
              setRuleName("");
            }
          }}
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 text-xs"
        >
          <div className="lg:col-span-2">
            <label className="block text-[11px] text-[#94a3b8] mb-1">
              Nama Aturan
            </label>
            <input
              type="text"
              required
              value={editingRule ? editingRule.name : ruleName}
              onChange={(e) =>
                editingRule
                  ? setEditingRule({ ...editingRule, name: e.target.value })
                  : setRuleName(e.target.value)
              }
              placeholder="Contoh: Batas Flood API"
              className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 text-[#f1f5f9]"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#94a3b8] mb-1">
              Tipe Pemicu
            </label>
            <select
              value={editingRule ? editingRule.type : ruleType}
              disabled={Boolean(editingRule)}
              onChange={(e) => setRuleType(e.target.value)}
              className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2 text-[#f1f5f9]"
            >
              <option value="req">Frekuensi Akses</option>
              <option value="attack">Frekuensi Serangan</option>
              <option value="status">Frekuensi Error</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] text-[#94a3b8] mb-1">
              Periode (Detik)
            </label>
            <input
              type="number"
              min={1}
              required
              value={editingRule ? editingRule.period : period}
              onChange={(e) =>
                editingRule
                  ? setEditingRule({
                      ...editingRule,
                      period: Number(e.target.value),
                    })
                  : setPeriod(e.target.value)
              }
              className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#94a3b8] mb-1">
              Maks Permintaan
            </label>
            <input
              type="number"
              min={1}
              required
              value={editingRule ? editingRule.count : count}
              onChange={(e) =>
                editingRule
                  ? setEditingRule({
                      ...editingRule,
                      count: Number(e.target.value),
                    })
                  : setCount(e.target.value)
              }
              className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
            />
          </div>

          <div>
            <label className="block text-[11px] text-[#94a3b8] mb-1">
              Aksi &amp; Durasi (Mnt)
            </label>
            <div className="flex gap-1.5">
              <select
                value={editingRule ? editingRule.action : action}
                onChange={(e) =>
                  editingRule
                    ? setEditingRule({ ...editingRule, action: e.target.value })
                    : setAction(e.target.value)
                }
                className="flex-1 min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-1.5 text-[#f1f5f9]"
              >
                <option value="block">Blokir</option>
                <option value="challenge_v1">Challenge</option>
              </select>
              <input
                type="number"
                min={1}
                required
                value={editingRule ? editingRule.block_min : blockMin}
                onChange={(e) =>
                  editingRule
                    ? setEditingRule({
                        ...editingRule,
                        block_min: Number(e.target.value),
                      })
                    : setBlockMin(e.target.value)
                }
                title="Durasi blokir/challenge (menit)"
                className="w-16 min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2 font-mono text-[#f1f5f9]"
              />
            </div>
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[38px] rounded bg-[#38bdf8] px-3 font-semibold text-[#060b16] hover:bg-[#7dd3fc] disabled:opacity-60"
            >
              {editingRule ? "Simpan Perubahan" : "Tambah Aturan"}
            </button>
          </div>
        </form>
      </section>

      {/* Active Rules for Selected Site */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
          Daftar Aturan Rate Limiting — Situs #{activeSite?.id ?? selectedSiteId}
        </h3>
        {loading ? (
          <p className="text-xs text-[#94a3b8]">Memuat aturan Rate Limiting...</p>
        ) : !activeSite || activeSite.acls.length === 0 ? (
          <p className="text-xs text-[#94a3b8]">
            Belum ada aturan Rate Limiting pada situs ini.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {activeSite.acls.map((rule) => (
              <div
                key={rule.id}
                className="rounded border border-[#1a2b4c] bg-[#081020] p-3.5 text-xs space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#f1f5f9] truncate">
                    {rule.name}
                  </span>
                  <span className="rounded bg-[#13203b] px-2 py-0.5 font-mono text-[10px] uppercase text-[#fbbf24]">
                    {rule.action}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-[#cbd5e1]">
                  Tipe: {rule.type} · Batas {rule.count} req / {rule.period} dtk ·
                  Durasi {rule.block_min} mnt
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      mutate(
                        {
                          op: "acl-toggle",
                          siteId: activeSite.id,
                          aclId: rule.id,
                          enabled: !rule.enabled,
                        },
                        `Rate Limit "${rule.name}" ${!rule.enabled ? "diaktifkan" : "dinonaktifkan"}.`
                      )
                    }
                    className={`rounded border px-2.5 py-1 text-[11px] font-semibold ${
                      rule.enabled
                        ? "border-[#065f46] bg-[#064e3b]/50 text-[#34d399]"
                        : "border-[#243b67] bg-[#0f1d36] text-[#94a3b8]"
                    }`}
                  >
                    {rule.enabled ? "Aktif" : "Nonaktif"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingRule(rule)}
                    className="rounded border border-[#243b67] bg-[#0f1d36] px-2.5 py-1 text-[11px] font-semibold text-[#38bdf8]"
                  >
                    Edit
                  </button>
                  {!rule.built_in && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        mutate(
                          {
                            op: "acl-delete",
                            siteId: activeSite.id,
                            aclId: rule.id,
                          },
                          `Aturan "${rule.name}" dihapus.`
                        )
                      }
                      className="rounded border border-[#7f1d1d] bg-[#2c1117] px-2.5 py-1 text-[11px] font-semibold text-[#f87171]"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ACL Trigger Logs */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
          Riwayat Pemicuan Rate Limiting ({aclLogs.length})
        </h3>
        {aclLogs.length === 0 ? (
          <p className="text-xs text-[#94a3b8]">
            Belum ada IP yang terkena batas Rate Limiting pada periode saat ini.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border border-[#1a2b4c]">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead className="bg-[#081020] text-[11px] uppercase text-[#94a3b8] border-b border-[#1a2b4c]">
                <tr>
                  <th className="px-3 py-2">Detail Log Rate Limit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#13203b]">
                {aclLogs.map((log, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 font-mono text-[11px] text-[#cbd5e1]">
                      {JSON.stringify(log)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
