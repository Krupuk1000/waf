"use client";

import React from "react";
import Link from "next/link";
import { useWaf } from "@/context/WafContext";

export default function SecurityPostureView() {
  const { data, windowRange } = useWaf();
  const p = data?.posture;

  const postureCards = [
    {
      label: "Serangan Diblokir",
      value: (p?.attack_deny ?? 0) + (data?.summary.safelineBlocked ?? 0),
      accent: "text-[#f87171]",
    },
    {
      label: "Mode Pantau (Observe)",
      value: (p?.attack_allow ?? 0) + (data?.summary.safelineObserve ?? 0),
      accent: "text-[#38bdf8]",
    },
    {
      label: "Hit Blacklist",
      value: p?.black_hit ?? 0,
      accent: "text-[#fbbf24]",
    },
    {
      label: "Hit Whitelist",
      value: p?.white_hit ?? 0,
      accent: "text-[#34d399]",
    },
    {
      label: "Rate Limit (ACL)",
      value: p?.acl_hit ?? 0,
      accent: "text-[#fbbf24]",
    },
    {
      label: "Challenge / CAPTCHA",
      value: (p?.challenge_deny ?? 0) + (p?.challenge_allow ?? 0),
      accent: "text-[#38bdf8]",
    },
    {
      label: "Waiting Room Hit",
      value: p?.waiting_hit ?? 0,
      accent: "text-[#cbd5e1]",
    },
    {
      label: "Auth Defense",
      value: (p?.auth_deny ?? 0) + (p?.auth_allow ?? 0),
      accent: "text-[#cbd5e1]",
    },
  ];

  const maxAttackCount = Math.max(
    1,
    ...(data?.attackTypes.map((a) => a.count) || [1])
  );

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Postur Keamanan &amp; Analisis Ancaman ({windowRange})
          </h2>
          <p className="text-xs text-[#94a3b8] mt-0.5">
            Rincian intersepsi pertahanan SafeLine WAF, kategori serangan, ASN
            penyerang, dan sidik jari TLS JA4.
          </p>
        </div>
        <Link
          href="/rules"
          className="min-h-[38px] inline-flex items-center rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#38bdf8] hover:bg-[#172c52]"
        >
          Kelola Rule &amp; Blokir IP →
        </Link>
      </div>

      {/* Interception Matrix */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {postureCards.map((c) => (
          <div
            key={c.label}
            className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-3.5"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              {c.label}
            </p>
            <p className={`mt-1 font-mono text-2xl font-bold tabular-nums ${c.accent}`}>
              {c.value.toLocaleString("id-ID")}
            </p>
          </div>
        ))}
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Attack Categories */}
        <section className="lg:col-span-6 rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
          <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
            Kategori Serangan Terdeteksi
          </h3>
          {!data || data.attackTypes.length === 0 ? (
            <p className="text-xs text-[#94a3b8]">
              Belum ada deteksi serangan pada rentang waktu ini.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.attackTypes.map((a) => {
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
                        {a.count.toLocaleString("id-ID")}{" "}
                        <span className="text-[11px] text-[#94a3b8]">
                          (Blokir {a.blocked} · Pantau {a.observe})
                        </span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#13203b]">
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

        {/* Top ASNs & JA4 */}
        <div className="lg:col-span-6 space-y-4">
          <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
              Jaringan ASN / ISP Penyerang Teratas
            </h3>
            {!data || data.asns.length === 0 ? (
              <p className="text-xs text-[#94a3b8]">Belum ada data ASN.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {data.asns.map((asn) => (
                  <li
                    key={`${asn.asn}-${asn.org}`}
                    className="flex items-center justify-between gap-2 rounded border border-[#1a2b4c] bg-[#081020] px-3 py-2"
                  >
                    <span className="truncate text-[#f1f5f9]">
                      <span className="font-mono text-[#38bdf8] mr-2">
                        AS{asn.asn}
                      </span>
                      {asn.org}
                    </span>
                    <span className="font-mono font-semibold text-[#fbbf24]">
                      {asn.count.toLocaleString("id-ID")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4">
            <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
              Sidik Jari TLS JA4 Teratas
            </h3>
            {!data || data.ja4s.length === 0 ? (
              <p className="text-xs text-[#94a3b8]">Belum ada data JA4.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {data.ja4s.map((j) => (
                  <li
                    key={j.fingerprint}
                    className="flex items-center justify-between gap-2 rounded border border-[#1a2b4c] bg-[#081020] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-mono text-[11px] text-[#f1f5f9]">
                        {j.fingerprint}
                      </p>
                      <p className="font-mono text-[10px] text-[#94a3b8]">
                        Contoh IP: {j.sampleIp}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono font-semibold text-[#38bdf8]">
                      {j.count.toLocaleString("id-ID")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
