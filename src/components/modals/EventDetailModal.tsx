"use client";

import React, { useEffect, useRef, useState } from "react";
import type { SafeLineRecord, UnifiedFeedEvent } from "@/lib/types";

interface EventDetailModalProps {
  event: UnifiedFeedEvent | null;
  isAdmin: boolean;
  onRequireLogin: () => void;
  onIpBlocked: (ip: string) => void;
  onClose: () => void;
}

interface SafeLineRecordDetail extends SafeLineRecord {
  timestampIso?: string;
  countryCode?: string;
  countryName?: string;
  ruleLabel?: string;
}

export default function EventDetailModal({
  event,
  isAdmin,
  onRequireLogin,
  onIpBlocked,
  onClose,
}: EventDetailModalProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const [detail, setDetail] = useState<SafeLineRecordDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [appealing, setAppealing] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!event) return;
    setDetail(null);
    setFeedback(null);
    closeBtnRef.current?.focus();

    if (event.source === "safeline" && event.id.startsWith("sl:")) {
      const slId = event.id.slice(3);
      setLoadingDetail(true);
      fetch(`/api/waf/records/${encodeURIComponent(slId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setDetail(d);
        })
        .catch(() => {})
        .finally(() => setLoadingDetail(false));
    }

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [event, onClose]);

  if (!event) return null;

  const formattedTime = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "medium",
    timeZone: "Asia/Jakarta",
  }).format(new Date(event.timestamp));

  const handleBlockIp = async () => {
    if (!isAdmin) {
      onRequireLogin();
      return;
    }
    if (!event.srcip || event.srcip === "-") return;
    setBlocking(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op: "block-ip", ip: event.srcip }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal: ${json?.error || res.status}`);
        return;
      }
      setFeedback(
        `IP ${event.srcip} berhasil ditambahkan ke SafeLine Blocklist (Group #${json.groupId ?? "-"})`
      );
      onIpBlocked(event.srcip);
    } catch {
      setFeedback("Gagal menghubungi API blokir SafeLine");
    } finally {
      setBlocking(false);
    }
  };

  const handleAppeal = async () => {
    if (!isAdmin) {
      onRequireLogin();
      return;
    }
    if (!event.id.startsWith("sl:")) return;
    const slId = event.id.slice(3);
    setAppealing(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/waf/records/${encodeURIComponent(slId)}/appeal`,
        { method: "POST" }
      );
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal melaporkan False Positive: ${json?.error || res.status}`);
        return;
      }
      setFeedback("Record berhasil ditandai sebagai False Positive di SafeLine.");
    } catch {
      setFeedback("Gagal menghubungi API appeal SafeLine");
    } finally {
      setAppealing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl rounded-lg border border-[#243b67] bg-[#0b1426] p-5 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1a2b4c] pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-[#0d2238] border border-[#1e4976] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#38bdf8]">
                {event.source === "safeline" ? "SafeLine WAF" : "Wazuh SIEM"}
              </span>
              <h2
                id="event-modal-title"
                className="text-base font-semibold text-[#f1f5f9]"
              >
                Inspeksi Payload &amp; Log Serangan
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#94a3b8] font-mono">
              {formattedTime} WIB · Aturan {event.ruleId} (Level {event.ruleLevel})
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {event.source === "safeline" && event.id.startsWith("sl:") && (
              <button
                type="button"
                onClick={handleAppeal}
                disabled={appealing}
                className="min-h-[44px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#cbd5e1] hover:bg-[#172c52] disabled:opacity-60"
              >
                {appealing ? "Mengirim..." : "Tandai False Positive"}
              </button>
            )}
            {event.srcip && event.srcip !== "-" && (
              <button
                type="button"
                onClick={handleBlockIp}
                disabled={blocking}
                className="min-h-[44px] rounded-md border border-[#7f1d1d] bg-[#2c1117] px-3 text-xs font-semibold text-[#f87171] hover:bg-[#451a22] disabled:opacity-60"
              >
                {blocking ? "Memblokir..." : `Blokir IP ${event.srcip}`}
              </button>
            )}
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onClose}
              className="min-h-[44px] min-w-[44px] rounded-md border border-[#243b67] bg-[#13203b] px-3 text-xs font-medium text-[#f1f5f9] hover:bg-[#1c2f54]"
            >
              Tutup
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className="mt-3 rounded border border-[#1e4976] bg-[#0d2238] px-3 py-2 text-xs text-[#38bdf8]"
          >
            {feedback}
          </div>
        )}

        <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded bg-[#081020] p-3 border border-[#1a2b4c]">
            <dt className="text-[#94a3b8]">IP Penyerang</dt>
            <dd className="mt-1 font-mono text-sm font-semibold text-[#fbbf24]">
              {event.srcip}
            </dd>
            {(detail?.asn_org || event.asnOrg) && (
              <p className="mt-0.5 text-[11px] text-[#cbd5e1]">
                AS{detail?.asn || "-"} · {detail?.asn_org || event.asnOrg}
              </p>
            )}
          </div>
          <div className="rounded bg-[#081020] p-3 border border-[#1a2b4c]">
            <dt className="text-[#94a3b8]">Lokasi GeoIP</dt>
            <dd className="mt-1 text-sm text-[#f1f5f9]">
              [{event.countryCode}] {event.country}
              {event.city ? `, ${event.city}` : ""}
            </dd>
            {(detail?.ja4_fingerprint || event.ja4) && (
              <p className="mt-0.5 font-mono text-[11px] text-[#94a3b8] truncate">
                JA4: {detail?.ja4_fingerprint || event.ja4}
              </p>
            )}
          </div>
          <div className="rounded bg-[#081020] p-3 border border-[#1a2b4c]">
            <dt className="text-[#94a3b8]">Host / Server Tujuan</dt>
            <dd className="mt-1 font-mono text-sm text-[#38bdf8]">
              {event.host} ({event.agentName})
            </dd>
          </div>
          <div className="rounded bg-[#081020] p-3 border border-[#1a2b4c]">
            <dt className="text-[#94a3b8]">Metode, Status &amp; Aksi</dt>
            <dd className="mt-1 font-mono text-sm text-[#f1f5f9]">
              {detail?.method || event.method} · Status{" "}
              {detail?.status_code || event.statusCode} ·{" "}
              <span className="uppercase text-[#fbbf24]">{event.action}</span>
            </dd>
          </div>
        </dl>

        <div className="mt-3 rounded bg-[#081020] p-3 border border-[#1a2b4c] text-xs">
          <p className="text-[#94a3b8]">Endpoint / Target URL</p>
          <p className="mt-1 break-all font-mono text-[#cbd5e1]">{event.url}</p>
        </div>

        <div className="mt-3 rounded bg-[#081020] p-3 border border-[#1a2b4c] text-xs">
          <p className="text-[#94a3b8]">Deskripsi Deteksi</p>
          <p className="mt-1 text-[#f1f5f9]">{event.ruleDescription}</p>
        </div>

        {loadingDetail && (
          <p className="mt-3 text-xs text-[#94a3b8]">
            Mengambil detail HTTP header &amp; payload dari SafeLine...
          </p>
        )}

        {detail?.payload && (
          <div className="mt-3 rounded bg-[#060b16] p-3 border border-[#7f1d1d] text-xs">
            <p className="text-[#f87171] font-semibold mb-1">
              Payload Terdeteksi ({detail.location || "body/query"})
            </p>
            <pre className="whitespace-pre-wrap break-all font-mono text-[11px] text-[#f1f5f9]">
              {detail.payload}
            </pre>
          </div>
        )}

        {detail?.req_header && (
          <div className="mt-3 rounded bg-[#060b16] p-3 border border-[#1a2b4c] text-xs">
            <p className="text-[#94a3b8] mb-1">HTTP Request Header</p>
            <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[#cbd5e1] max-h-48 overflow-y-auto">
              {detail.req_header}
            </pre>
          </div>
        )}

        {detail?.req_body && (
          <div className="mt-3 rounded bg-[#060b16] p-3 border border-[#1a2b4c] text-xs">
            <p className="text-[#94a3b8] mb-1">HTTP Request Body</p>
            <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[#cbd5e1] max-h-48 overflow-y-auto">
              {detail.req_body}
            </pre>
          </div>
        )}

        {event.fullLog && (
          <div className="mt-3 rounded bg-[#060b16] p-3 border border-[#1a2b4c] text-xs">
            <p className="text-[#94a3b8] mb-1">Log Mentah Wazuh</p>
            <pre className="whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-[#cbd5e1] max-h-48 overflow-y-auto">
              {event.fullLog}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
