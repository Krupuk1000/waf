"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWaf } from "@/context/WafContext";

interface BotSiteItem {
  id: number;
  name: string;
  domains: string[];
  challenge_is_enabled: boolean;
  cc_bot: boolean;
  acl_enabled: boolean;
  waiting: {
    is_enabled: boolean;
    max_concurrent: number;
    max_waiting: number;
    session_timeout: number;
  } | null;
  chaos: {
    is_enabled: boolean;
    html_encryption: boolean;
    js_encryption: boolean;
  } | null;
}

export default function BotDefenseView() {
  const { adminUser, openLogin } = useWaf();
  const [sites, setSites] = useState<BotSiteItem[]>([]);
  const [challengeLogs, setChallengeLogs] = useState<any[]>([]);
  const [waitingLogs, setWaitingLogs] = useState<any[]>([]);
  const [aclLogs, setAclLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/bot-defense", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setSites(json.sites || []);
      setChallengeLogs(json.challengeLogs || []);
      setWaitingLogs(json.waitingLogs || []);
      setAclLogs(json.aclLogs || []);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal memuat data Bot & Challenge"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleChallenge = async (siteId: number, enabled: boolean) => {
    if (!adminUser) {
      openLogin();
      return;
    }
    setBusyId(siteId);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "challenge", siteId, enabled }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal mengubah Challenge: ${json?.error}`);
        return;
      }
      setFeedback(
        `Proteksi Bot/Challenge untuk Situs #${siteId} ${enabled ? "diaktifkan" : "dinonaktifkan"}.`
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const toggleWaiting = async (site: BotSiteItem) => {
    if (!adminUser) {
      openLogin();
      return;
    }
    setBusyId(site.id);
    try {
      const nextEnabled = !site.waiting?.is_enabled;
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "waiting",
          siteId: site.id,
          is_enabled: nextEnabled,
          max_concurrent: site.waiting?.max_concurrent || 5,
          max_waiting: site.waiting?.max_waiting || 0,
          session_timeout: site.waiting?.session_timeout || 3,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal mengubah Waiting Room: ${json?.error}`);
        return;
      }
      setFeedback(
        `Waiting Room untuk Situs #${site.id} ${nextEnabled ? "diaktifkan" : "dinonaktifkan"}.`
      );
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
            Anti-Bot, Verifikasi Manusia (Challenge) &amp; Waiting Room
          </h2>
          <p className="text-xs text-[#94a3b8] mt-0.5">
            Kontrol tantangan CAPTCHA, antrean Waiting Room, dan proteksi dinamis
            per situs SafeLine.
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
          Memuat konfigurasi anti-bot dan log tantangan...
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sites.map((s) => (
            <section
              key={s.id}
              className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3 text-xs"
            >
              <div>
                <span className="font-mono font-bold text-[#38bdf8]">
                  Situs #{s.id}
                </span>
                <h3 className="text-sm font-semibold text-[#f1f5f9] mt-0.5">
                  {s.name}
                </h3>
                <p className="font-mono text-[11px] text-[#94a3b8] truncate">
                  {s.domains.join(", ")}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded border border-[#1a2b4c] bg-[#081020] p-2.5">
                  <p className="text-[11px] text-[#94a3b8]">Challenge</p>
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() =>
                      toggleChallenge(s.id, !s.challenge_is_enabled)
                    }
                    className={`mt-1.5 w-full rounded border py-1 font-semibold ${
                      s.challenge_is_enabled
                        ? "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]"
                        : "border-[#243b67] bg-[#0f1d36] text-[#94a3b8]"
                    }`}
                  >
                    {s.challenge_is_enabled ? "Aktif" : "Nonaktif"}
                  </button>
                </div>

                <div className="rounded border border-[#1a2b4c] bg-[#081020] p-2.5">
                  <p className="text-[11px] text-[#94a3b8]">Waiting Room</p>
                  <button
                    type="button"
                    disabled={busyId === s.id}
                    onClick={() => toggleWaiting(s)}
                    className={`mt-1.5 w-full rounded border py-1 font-semibold ${
                      s.waiting?.is_enabled
                        ? "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]"
                        : "border-[#243b67] bg-[#0f1d36] text-[#94a3b8]"
                    }`}
                  >
                    {s.waiting?.is_enabled
                      ? `Aktif (${s.waiting.max_concurrent})`
                      : "Nonaktif"}
                  </button>
                </div>

                <div className="rounded border border-[#1a2b4c] bg-[#081020] p-2.5">
                  <p className="text-[11px] text-[#94a3b8]">Dynamic Chaos</p>
                  <p className="mt-2 font-mono font-semibold text-[#cbd5e1]">
                    {s.chaos?.is_enabled ? "Aktif" : "Nonaktif"}
                  </p>
                </div>
              </div>
            </section>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
        <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-2">
            Log Challenge / CAPTCHA ({challengeLogs.length})
          </h3>
          {challengeLogs.length === 0 ? (
            <p className="text-[#94a3b8]">Belum ada peristiwa Challenge.</p>
          ) : (
            <ul className="space-y-1.5 font-mono text-[11px]">
              {challengeLogs.slice(0, 10).map((l, idx) => (
                <li key={idx} className="text-[#cbd5e1] truncate">
                  {JSON.stringify(l)}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-2">
            Log Rate Limit / ACL ({aclLogs.length})
          </h3>
          {aclLogs.length === 0 ? (
            <p className="text-[#94a3b8]">Belum ada pemicuan ACL Rate Limit.</p>
          ) : (
            <ul className="space-y-1.5 font-mono text-[11px]">
              {aclLogs.slice(0, 10).map((l, idx) => (
                <li key={idx} className="text-[#cbd5e1] truncate">
                  {JSON.stringify(l)}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1] mb-2">
            Log Waiting Room ({waitingLogs.length})
          </h3>
          {waitingLogs.length === 0 ? (
            <p className="text-[#94a3b8]">Belum ada aktivasi Waiting Room.</p>
          ) : (
            <ul className="space-y-1.5 font-mono text-[11px]">
              {waitingLogs.slice(0, 10).map((l, idx) => (
                <li key={idx} className="text-[#cbd5e1] truncate">
                  {JSON.stringify(l)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
