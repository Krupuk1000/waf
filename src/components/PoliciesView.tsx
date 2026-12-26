"use client";

import React, { useCallback, useEffect, useState } from "react";
import type {
  SafeLineIPGroup,
  SafeLinePolicy,
  SafeLineSkynetRule,
} from "@/lib/types";

interface PoliciesViewProps {
  isAdmin: boolean;
  onRequireLogin: () => void;
}

export default function PoliciesView({
  isAdmin,
  onRequireLogin,
}: PoliciesViewProps) {
  const [policies, setPolicies] = useState<SafeLinePolicy[]>([]);
  const [ipGroups, setIpGroups] = useState<SafeLineIPGroup[]>([]);
  const [semantics, setSemantics] = useState<Record<string, string>>({});
  const [skynet, setSkynet] = useState<{
    enabled: boolean;
    rules: SafeLineSkynetRule[];
  }>({ enabled: true, rules: [] });
  const [loading, setLoading] = useState(true);
  const [blockIpInput, setBlockIpInput] = useState("");
  const [policyName, setPolicyName] = useState("");
  const [policyField, setPolicyField] = useState("src_ip");
  const [policyValue, setPolicyValue] = useState("");
  const [policyAction, setPolicyAction] = useState("1");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/policies", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setPolicies(json.policies || []);
      setIpGroups(json.ipGroups || []);
      setSemantics(json.semantics || {});
      setSkynet(json.skynet || { enabled: true, rules: [] });
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal memuat rule & policy"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const mutate = async (payload: Record<string, unknown>, okMessage: string) => {
    if (!isAdmin) {
      onRequireLogin();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/policies", {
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
    } catch {
      setFeedback("Gagal mengirim perubahan ke SafeLine WAF");
    } finally {
      setBusy(false);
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

      {/* Quick IP Blocker & IP Groups */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-5 rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Blokir IP Cepat (SafeLine IP Group)
          </h2>
          <p className="text-xs text-[#94a3b8]">
            Menambahkan IPv4 atau CIDR langsung ke group{" "}
            <code className="font-mono text-[#cbd5e1]">
              RSMM WAF Command Center Blocklist
            </code>{" "}
            beserta rule Deny aktif.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!blockIpInput.trim()) return;
              await mutate(
                { op: "block-ip", ip: blockIpInput.trim() },
                `IP ${blockIpInput.trim()} berhasil diblokir di SafeLine.`
              );
              setBlockIpInput("");
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={blockIpInput}
              onChange={(e) => setBlockIpInput(e.target.value)}
              placeholder="Contoh: 45.148.10.22 atau 45.148.10.0/24"
              aria-label="IP atau CIDR untuk diblokir"
              className="flex-1 min-h-[44px] sm:min-h-[38px] rounded-md border border-[#243b67] bg-[#060b16] px-3 font-mono text-xs text-[#f1f5f9]"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[44px] sm:min-h-[38px] rounded-md border border-[#7f1d1d] bg-[#2c1117] px-4 text-xs font-semibold text-[#f87171] hover:bg-[#451a22] disabled:opacity-60"
            >
              Blokir IP
            </button>
          </form>

          <div className="space-y-2.5 pt-2">
            {ipGroups.map((g) => (
              <div
                key={g.id}
                className="rounded border border-[#1a2b4c] bg-[#081020] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#f1f5f9]">
                    #{g.id} {g.comment}
                  </span>
                  <span className="font-mono text-[#94a3b8]">
                    {g.ips?.length || g.total || 0} entri
                  </span>
                </div>
                {g.ips && g.ips.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {g.ips.slice(0, 20).map((ip) => (
                      <span
                        key={ip}
                        className="inline-flex items-center gap-1 rounded border border-[#243b67] bg-[#0b1426] px-2 py-0.5 font-mono text-[11px] text-[#cbd5e1]"
                      >
                        {ip}
                        {!g.builtin && (
                          <button
                            type="button"
                            onClick={() =>
                              mutate(
                                { op: "unblock-ip", ip, groupId: g.id },
                                `IP ${ip} dihapus dari group #${g.id}.`
                              )
                            }
                            className="text-[#f87171] hover:text-white ml-1"
                            aria-label={`Hapus ${ip}`}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Custom Policies */}
        <section className="lg:col-span-7 rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Custom Allow / Deny Policies
          </h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!policyName.trim() || !policyValue.trim()) return;
              await mutate(
                {
                  op: "create-policy",
                  name: policyName.trim(),
                  action: Number(policyAction),
                  field: policyField,
                  operator: "eq",
                  value: policyValue.trim(),
                },
                `Policy "${policyName.trim()}" berhasil dibuat.`
              );
              setPolicyName("");
              setPolicyValue("");
            }}
            className="grid grid-cols-1 sm:grid-cols-5 gap-2"
          >
            <input
              type="text"
              value={policyName}
              onChange={(e) => setPolicyName(e.target.value)}
              placeholder="Nama rule..."
              className="sm:col-span-2 min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 text-xs text-[#f1f5f9]"
            />
            <select
              value={policyField}
              onChange={(e) => setPolicyField(e.target.value)}
              className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2 text-xs text-[#f1f5f9]"
            >
              <option value="src_ip">Source IP</option>
              <option value="url_path">URL Path</option>
              <option value="host">Host</option>
            </select>
            <input
              type="text"
              value={policyValue}
              onChange={(e) => setPolicyValue(e.target.value)}
              placeholder="Nilai cocok..."
              className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-xs text-[#f1f5f9]"
            />
            <div className="flex gap-1.5">
              <select
                value={policyAction}
                onChange={(e) => setPolicyAction(e.target.value)}
                className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2 text-xs text-[#f1f5f9]"
              >
                <option value="1">Deny</option>
                <option value="0">Allow</option>
              </select>
              <button
                type="submit"
                disabled={busy}
                className="min-h-[38px] rounded bg-[#38bdf8] px-3 text-xs font-semibold text-[#060b16] hover:bg-[#7dd3fc]"
              >
                Tambah
              </button>
            </div>
          </form>

          {loading ? (
            <p className="text-xs text-[#94a3b8]">Memuat custom policies...</p>
          ) : (
            <div className="space-y-2">
              {policies.map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-[#1a2b4c] bg-[#081020] px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          p.action === 0
                            ? "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]"
                            : "border-[#7f1d1d] bg-[#2c1117] text-[#f87171]"
                        }`}
                      >
                        {p.action === 0 ? "ALLOW" : "DENY"}
                      </span>
                      <span className="font-semibold text-[#f1f5f9] truncate">
                        {p.name}
                      </span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-[#94a3b8]">
                      Hit: {p.req_count.toLocaleString("id-ID")} ·{" "}
                      {JSON.stringify(p.pattern)}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      mutate(
                        {
                          op: "toggle-policy",
                          id: p.id,
                          enabled: !p.is_enabled,
                        },
                        `Policy "${p.name}" ${!p.is_enabled ? "diaktifkan" : "dinonaktifkan"}.`
                      )
                    }
                    className={`min-h-[36px] rounded border px-3 text-xs font-semibold ${
                      p.is_enabled
                        ? "border-[#065f46] bg-[#064e3b]/50 text-[#34d399]"
                        : "border-[#243b67] bg-[#0f1d36] text-[#94a3b8]"
                    }`}
                  >
                    {p.is_enabled ? "Aktif" : "Nonaktif"}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Semantic Engine & Skynet Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-3">
            Semantic Analysis Modules (Global)
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            {Object.entries(semantics).map(([mod, mode]) => (
              <div
                key={mod}
                className="flex items-center justify-between gap-2 rounded border border-[#1a2b4c] bg-[#081020] px-3 py-2"
              >
                <span className="font-mono text-[#f1f5f9] truncate">{mod}</span>
                <select
                  value={mode}
                  disabled={busy}
                  onChange={(e) => {
                    const next = { ...semantics, [mod]: e.target.value };
                    mutate(
                      { op: "update-semantics", semantics: next },
                      `Modul ${mod} diubah ke ${e.target.value}.`
                    );
                  }}
                  aria-label={`Mode untuk ${mod}`}
                  className="rounded border border-[#243b67] bg-[#0b1426] px-2 py-1 text-[11px] font-mono text-[#38bdf8]"
                >
                  <option value="default">default</option>
                  <option value="strict">strict</option>
                  <option value="balance">balance</option>
                  <option value="disable">disable</option>
                </select>
              </div>
            ))}
          </div>
        </section>

        <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
                Skynet Virtual Patching Rules ({skynet.rules.length})
              </h3>
              <p className="text-[11px] text-[#94a3b8] mt-0.5">
                Proteksi CVE &amp; rule bawaan SafeLine
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                mutate(
                  { op: "toggle-skynet", enable: !skynet.enabled },
                  `Skynet rules ${!skynet.enabled ? "diaktifkan" : "dinonaktifkan"}.`
                )
              }
              className={`min-h-[38px] rounded border px-3 text-xs font-semibold ${
                skynet.enabled
                  ? "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]"
                  : "border-[#7f1d1d] bg-[#2c1117] text-[#f87171]"
              }`}
            >
              {skynet.enabled ? "Skynet Aktif" : "Skynet Nonaktif"}
            </button>
          </div>
          <div className="max-h-[300px] overflow-y-auto space-y-1.5 pr-1">
            {skynet.rules.slice(0, 40).map((r) => (
              <div
                key={r.id}
                className="flex items-center justify-between gap-2 rounded border border-[#1a2b4c] bg-[#081020] px-2.5 py-1.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate text-[#f1f5f9]">{r.name}</p>
                  <p className="font-mono text-[10px] text-[#94a3b8]">
                    ID {r.id} · {r.attack_type_name}
                  </p>
                </div>
                <span className="shrink-0 rounded bg-[#13203b] px-2 py-0.5 font-mono text-[10px] uppercase text-[#fbbf24]">
                  {r.mode}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
