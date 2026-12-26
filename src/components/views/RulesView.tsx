"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWaf } from "@/context/WafContext";
import type {
  SafeLineACLRule,
  SafeLineIPGroup,
  SafeLinePolicy,
  SafeLineSkynetRule,
} from "@/lib/types";

interface SiteAclBundle {
  siteId: number;
  siteName: string;
  rules: SafeLineACLRule[];
}

export default function RulesView() {
  const { adminUser, openLogin } = useWaf();
  const [policies, setPolicies] = useState<SafeLinePolicy[]>([]);
  const [ipGroups, setIpGroups] = useState<SafeLineIPGroup[]>([]);
  const [semantics, setSemantics] = useState<Record<string, string>>({});
  const [skynet, setSkynet] = useState<{
    enabled: boolean;
    rules: SafeLineSkynetRule[];
  }>({ enabled: true, rules: [] });
  const [acls, setAcls] = useState<SiteAclBundle[]>([]);
  const [selectedAclSite, setSelectedAclSite] = useState<number>(11);
  const [aclName, setAclName] = useState("");
  const [aclPeriod, setAclPeriod] = useState("10");
  const [aclCount, setAclCount] = useState("100");
  const [aclBlockMin, setAclBlockMin] = useState("30");
  const [aclAction, setAclAction] = useState("block");

  const [loading, setLoading] = useState(true);
  const [blockIpInput, setBlockIpInput] = useState("");
  const [newGroupComment, setNewGroupComment] = useState("");
  const [newGroupIps, setNewGroupIps] = useState("");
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
      const loadedAcls: SiteAclBundle[] = json.acls || [];
      setAcls(loadedAcls);
      if (loadedAcls.length > 0 && !loadedAcls.some((a) => a.siteId === selectedAclSite)) {
        setSelectedAclSite(loadedAcls[0].siteId);
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal memuat rule & policy"
      );
    } finally {
      setLoading(false);
    }
  }, [selectedAclSite]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const mutate = async (
    url: string,
    payload: Record<string, unknown>,
    okMessage: string
  ) => {
    if (!adminUser) {
      openLogin();
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(url, {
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

  const activeSiteAcl =
    acls.find((a) => a.siteId === selectedAclSite) || acls[0] || null;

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

      {/* IP Groups & Custom Policies */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <section className="lg:col-span-5 rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Blokir IP Cepat &amp; Grup IP SafeLine
          </h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!blockIpInput.trim()) return;
              await mutate(
                "/api/waf/policies",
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
              className="flex-1 min-h-[40px] rounded-md border border-[#243b67] bg-[#060b16] px-3 font-mono text-xs text-[#f1f5f9]"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] rounded-md border border-[#7f1d1d] bg-[#2c1117] px-4 text-xs font-semibold text-[#f87171] hover:bg-[#451a22] disabled:opacity-60"
            >
              Blokir IP
            </button>
          </form>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!newGroupComment.trim()) return;
              await mutate(
                "/api/waf/policies",
                {
                  op: "create-ipgroup",
                  comment: newGroupComment.trim(),
                  ips: newGroupIps,
                },
                `Grup IP "${newGroupComment.trim()}" berhasil dibuat.`
              );
              setNewGroupComment("");
              setNewGroupIps("");
            }}
            className="rounded border border-[#1a2b4c] bg-[#081020] p-3 space-y-2 text-xs"
          >
            <p className="font-semibold text-[#cbd5e1]">Buat Grup IP Baru</p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newGroupComment}
                onChange={(e) => setNewGroupComment(e.target.value)}
                placeholder="Nama grup IP..."
                className="flex-1 min-h-[36px] rounded border border-[#243b67] bg-[#060b16] px-2.5 text-[#f1f5f9]"
              />
              <input
                type="text"
                value={newGroupIps}
                onChange={(e) => setNewGroupIps(e.target.value)}
                placeholder="IP dipisah koma (opsional)"
                className="flex-1 min-h-[36px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
              />
              <button
                type="submit"
                disabled={busy}
                className="min-h-[36px] rounded bg-[#38bdf8] px-3 font-semibold text-[#060b16]"
              >
                Buat
              </button>
            </div>
          </form>

          <div className="space-y-2.5 pt-1">
            {ipGroups.map((g) => (
              <div
                key={g.id}
                className="rounded border border-[#1a2b4c] bg-[#081020] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#f1f5f9]">
                    #{g.id} {g.comment}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[#94a3b8]">
                      {g.ips?.length || g.total || 0} entri
                    </span>
                    {!g.builtin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          mutate(
                            "/api/waf/policies",
                            { op: "delete-ipgroup", id: g.id },
                            `Grup IP #${g.id} dihapus.`
                          )
                        }
                        className="text-[#f87171] hover:underline"
                      >
                        Hapus
                      </button>
                    )}
                  </div>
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
                                "/api/waf/policies",
                                { op: "unblock-ip", ip, groupId: g.id },
                                `IP ${ip} dihapus dari grup #${g.id}.`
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

        <section className="lg:col-span-7 rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Aturan Kustom (Allow / Deny Policies)
          </h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!policyName.trim() || !policyValue.trim()) return;
              await mutate(
                "/api/waf/policies",
                {
                  op: "create-policy",
                  name: policyName.trim(),
                  action: Number(policyAction),
                  field: policyField,
                  operator: "eq",
                  value: policyValue.trim(),
                },
                `Aturan "${policyName.trim()}" berhasil dibuat.`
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
              placeholder="Nama aturan..."
              className="sm:col-span-2 min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 text-xs text-[#f1f5f9]"
            />
            <select
              value={policyField}
              onChange={(e) => setPolicyField(e.target.value)}
              className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2 text-xs text-[#f1f5f9]"
            >
              <option value="src_ip">IP Sumber</option>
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
                <option value="1">Blokir</option>
                <option value="0">Izinkan</option>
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
            <p className="text-xs text-[#94a3b8]">Memuat aturan kustom...</p>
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
                        {p.action === 0 ? "IZINKAN" : "BLOKIR"}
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
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        mutate(
                          "/api/waf/policies",
                          {
                            op: "toggle-policy",
                            id: p.id,
                            enabled: !p.is_enabled,
                          },
                          `Aturan "${p.name}" ${!p.is_enabled ? "diaktifkan" : "dinonaktifkan"}.`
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
                    {!p.builtin && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          mutate(
                            "/api/waf/policies",
                            { op: "delete-policy", id: p.id },
                            `Aturan "${p.name}" dihapus.`
                          )
                        }
                        className="min-h-[36px] rounded border border-[#7f1d1d] bg-[#2c1117] px-2.5 text-xs font-semibold text-[#f87171]"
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
      </div>

      {/* HTTP Flood / Rate Limiting ACL per Site */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-[#f1f5f9]">
              Pembatasan Frekuensi &amp; Anti-DDoS (HTTP Flood ACL)
            </h2>
            <p className="text-xs text-[#94a3b8]">
              Atur batas permintaan per detik/menit untuk mencegah serangan brute
              force atau flood per situs.
            </p>
          </div>
          <select
            value={selectedAclSite}
            onChange={(e) => setSelectedAclSite(Number(e.target.value))}
            aria-label="Pilih situs untuk ACL"
            className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-3 text-xs text-[#f1f5f9]"
          >
            {acls.map((a) => (
              <option key={a.siteId} value={a.siteId}>
                Situs #{a.siteId} · {a.siteName}
              </option>
            ))}
          </select>
        </div>

        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!aclName.trim()) return;
            await mutate(
              "/api/waf/sites/config",
              {
                op: "acl-create",
                siteId: selectedAclSite,
                name: aclName.trim(),
                type: "req",
                period: Number(aclPeriod),
                count: Number(aclCount),
                block_min: Number(aclBlockMin),
                action: aclAction,
              },
              `Aturan Rate Limit "${aclName.trim()}" ditambahkan ke Situs #${selectedAclSite}.`
            );
            setAclName("");
          }}
          className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs"
        >
          <input
            type="text"
            value={aclName}
            onChange={(e) => setAclName(e.target.value)}
            placeholder="Nama batas rate..."
            className="col-span-2 min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 text-[#f1f5f9]"
          />
          <input
            type="number"
            min={1}
            value={aclCount}
            onChange={(e) => setAclCount(e.target.value)}
            placeholder="Maks Req"
            title="Maksimum Request"
            className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
          />
          <input
            type="number"
            min={1}
            value={aclPeriod}
            onChange={(e) => setAclPeriod(e.target.value)}
            placeholder="Detik"
            title="Periode (detik)"
            className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
          />
          <select
            value={aclAction}
            onChange={(e) => setAclAction(e.target.value)}
            className="min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2 text-[#f1f5f9]"
          >
            <option value="block">Blokir ({aclBlockMin}m)</option>
            <option value="challenge_v1">Challenge</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[38px] rounded bg-[#38bdf8] px-3 font-semibold text-[#060b16]"
          >
            Tambah ACL
          </button>
        </form>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {(activeSiteAcl?.rules || []).map((rule) => (
            <div
              key={rule.id}
              className="rounded border border-[#1a2b4c] bg-[#081020] p-3 text-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#f1f5f9] truncate">
                  {rule.name}
                </span>
                <span className="font-mono text-[10px] uppercase text-[#fbbf24]">
                  {rule.action}
                </span>
              </div>
              <p className="font-mono text-[11px] text-[#94a3b8]">
                Batas: {rule.count} req / {rule.period} dtk · Blokir{" "}
                {rule.block_min} mnt
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    mutate(
                      "/api/waf/sites/config",
                      {
                        op: "acl-toggle",
                        siteId: selectedAclSite,
                        aclId: rule.id,
                        enabled: !rule.enabled,
                      },
                      `ACL "${rule.name}" ${!rule.enabled ? "diaktifkan" : "dinonaktifkan"}.`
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
                {!rule.built_in && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      mutate(
                        "/api/waf/sites/config",
                        {
                          op: "acl-delete",
                          siteId: selectedAclSite,
                          aclId: rule.id,
                        },
                        `ACL "${rule.name}" dihapus.`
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
      </section>

      {/* Semantic Engine & Skynet Rules */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-3">
            Modul Analisis Semantik (Global)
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
                      "/api/waf/policies",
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
                Aturan Virtual Patching Skynet ({skynet.rules.length})
              </h3>
              <p className="text-[11px] text-[#94a3b8] mt-0.5">
                Proteksi CVE &amp; tanda tangan kerentanan bawaan SafeLine
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                mutate(
                  "/api/waf/policies",
                  { op: "toggle-skynet", enable: !skynet.enabled },
                  `Aturan Skynet ${!skynet.enabled ? "diaktifkan" : "dinonaktifkan"}.`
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
