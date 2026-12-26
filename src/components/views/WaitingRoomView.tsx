"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWaf } from "@/context/WafContext";
import type { SafeLineWaitingConfig } from "@/lib/types";

interface WaitingSiteItem {
  id: number;
  name: string;
  domains: string[];
  mode: number;
  waiting: SafeLineWaitingConfig | null;
}

export default function WaitingRoomView() {
  const { userRole, openLogin } = useWaf();
  const [sites, setSites] = useState<WaitingSiteItem[]>([]);
  const [waitingLogs, setWaitingLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<
    Record<
      number,
      {
        is_enabled: boolean;
        max_concurrent: number;
        max_waiting: number;
        session_timeout: number;
      }
    >
  >({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/http-flood", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      const list: WaitingSiteItem[] = json.sites || [];
      setSites(list);
      setWaitingLogs(json.waitingLogs || []);
      const nextDrafts: typeof drafts = {};
      for (const s of list) {
        nextDrafts[s.id] = {
          is_enabled: Boolean(s.waiting?.is_enabled),
          max_concurrent: Number(s.waiting?.max_concurrent || 5),
          max_waiting: Number(s.waiting?.max_waiting || 0),
          session_timeout: Number(s.waiting?.session_timeout || 3),
        };
      }
      setDrafts(nextDrafts);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal memuat data Waiting Room"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const saveSiteWaiting = async (siteId: number, overrideEnabled?: boolean) => {
    if (userRole === "viewer") {
      setFeedback("Role Viewer hanya memiliki akses baca. Gunakan akun Operator/Admin.");
      return;
    }
    if (!userRole) {
      openLogin();
      return;
    }
    const d = drafts[siteId];
    if (!d) return;

    setBusyId(siteId);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "waiting",
          siteId,
          is_enabled:
            overrideEnabled !== undefined ? overrideEnabled : d.is_enabled,
          max_concurrent: d.max_concurrent,
          max_waiting: d.max_waiting,
          session_timeout: d.session_timeout,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal menyimpan Waiting Room Situs #${siteId}: ${json?.error}`);
        return;
      }
      setFeedback(`Konfigurasi Waiting Room Situs #${siteId} berhasil disimpan.`);
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            HTTP Flood — Waiting Room (Antrean Virtual Pengunjung)
          </h2>
          <p className="text-xs text-[#94a3b8] mt-0.5">
            Mengatur batas pengguna bersamaan (*concurrent users*), kapasitas
            antrean, dan timeout sesi per situs saat lonjakan trafik tinggi.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="min-h-[38px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#38bdf8]"
        >
          Muat Ulang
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

      {loading ? (
        <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-8 text-center text-xs text-[#94a3b8]">
          Memuat konfigurasi Waiting Room per situs...
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {sites.map((s) => {
            const d = drafts[s.id] || {
              is_enabled: false,
              max_concurrent: 5,
              max_waiting: 0,
              session_timeout: 3,
            };
            return (
              <section
                key={s.id}
                className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-[200px] flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-[#38bdf8]">
                        Situs #{s.id}
                      </span>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          d.is_enabled
                            ? "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]"
                            : "border-[#243b67] bg-[#0f1d36] text-[#94a3b8]"
                        }`}
                      >
                        {d.is_enabled ? "Aktif" : "Nonaktif"}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-[#f1f5f9]">
                      {s.name}
                    </h3>
                    <p className="font-mono text-[11px] text-[#94a3b8] truncate">
                      {s.domains.join(", ")}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => saveSiteWaiting(s.id, !d.is_enabled)}
                    className={`min-h-[38px] rounded border px-3 text-xs font-semibold ${
                      d.is_enabled
                        ? "border-[#7f1d1d] bg-[#2c1117] text-[#f87171]"
                        : "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]"
                    }`}
                  >
                    {d.is_enabled ? "Nonaktifkan" : "Aktifkan"}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-[#94a3b8] mb-1">
                      Maks Bersamaan
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={d.max_concurrent}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [s.id]: {
                            ...d,
                            max_concurrent: Math.max(1, Number(e.target.value)),
                          },
                        }))
                      }
                      className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#94a3b8] mb-1">
                      Maks Antrean (0=Unl)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={d.max_waiting}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [s.id]: {
                            ...d,
                            max_waiting: Math.max(0, Number(e.target.value)),
                          },
                        }))
                      }
                      className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-[#94a3b8] mb-1">
                      Timeout Sesi (Mnt)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={d.session_timeout}
                      onChange={(e) =>
                        setDrafts((prev) => ({
                          ...prev,
                          [s.id]: {
                            ...d,
                            session_timeout: Math.max(1, Number(e.target.value)),
                          },
                        }))
                      }
                      className="w-full min-h-[38px] rounded border border-[#243b67] bg-[#060b16] px-2.5 font-mono text-[#f1f5f9]"
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => saveSiteWaiting(s.id)}
                    className="min-h-[38px] rounded bg-[#38bdf8] px-4 text-xs font-semibold text-[#060b16] hover:bg-[#7dd3fc] disabled:opacity-60"
                  >
                    Simpan Pengaturan
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
          Log Aktivasi Waiting Room ({waitingLogs.length})
        </h3>
        {waitingLogs.length === 0 ? (
          <p className="text-xs text-[#94a3b8]">
            Belum ada aktivasi Waiting Room tercatat pada periode saat ini.
          </p>
        ) : (
          <div className="overflow-x-auto rounded border border-[#1a2b4c]">
            <table className="w-full min-w-[600px] border-collapse text-left text-xs">
              <thead className="bg-[#081020] text-[11px] uppercase text-[#94a3b8] border-b border-[#1a2b4c]">
                <tr>
                  <th className="px-3 py-2">Detail Log Waiting Room</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#13203b]">
                {waitingLogs.map((log, i) => (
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
