"use client";

import React, { useEffect, useState } from "react";
import { Alert, Button, Descriptions, Modal, Space, Tag, Typography } from "antd";
import { formatWibDateTime } from "@/lib/formatTime";
import type { SafeLineRecord, UnifiedFeedEvent } from "@/lib/types";

const { Text } = Typography;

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
  ipBlocked?: boolean;
  falsePositive?: boolean;
}

export default function EventDetailModal({
  event,
  isAdmin,
  onRequireLogin,
  onIpBlocked,
  onClose,
}: EventDetailModalProps) {
  const [detail, setDetail] = useState<SafeLineRecordDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [appealing, setAppealing] = useState(false);
  const [blockedOverride, setBlockedOverride] = useState<boolean | null>(null);
  const [appealedOverride, setAppealedOverride] = useState<boolean | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!event) return;
    setDetail(null);
    setFeedback(null);
    setBlockedOverride(null);
    setAppealedOverride(null);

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
  }, [event]);

  if (!event) return null;

  const isIpBlocked =
    blockedOverride !== null
      ? blockedOverride
      : Boolean(detail?.ipBlocked ?? event.ipBlocked);
  const isFalsePositive =
    appealedOverride !== null
      ? appealedOverride
      : Boolean(detail?.falsePositive ?? event.falsePositive);

  const formattedTime = formatWibDateTime(event.timestamp);

  const handleBlockToggle = async () => {
    if (!isAdmin) {
      onRequireLogin();
      return;
    }
    if (!event.srcip || event.srcip === "-") return;
    const unblocking = isIpBlocked;
    setBlocking(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: unblocking ? "unblock-ip" : "block-ip",
          ip: event.srcip,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json?.detail
            ? `${json?.error || "Gagal"}: ${json.detail}`
            : json?.error || `HTTP ${res.status}`,
        });
        return;
      }
      setBlockedOverride(!unblocking);
      setFeedback({
        type: "success",
        text: unblocking
          ? `IP ${event.srcip} dihapus dari SafeLine Blocklist (Group #${json.groupId ?? "-"})`
          : `IP ${event.srcip} ditambahkan ke SafeLine Blocklist (Group #${json.groupId ?? "-"})`,
      });
      onIpBlocked(event.srcip);
      window.dispatchEvent(new CustomEvent("rsmm-waf-mutated"));
    } finally {
      setBlocking(false);
    }
  };

  const handleAppealToggle = async () => {
    if (!isAdmin) {
      onRequireLogin();
      return;
    }
    if (!event.id.startsWith("sl:")) return;
    const slId = event.id.slice(3);
    const revert = isFalsePositive;
    setAppealing(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/waf/records/${encodeURIComponent(slId)}/appeal`,
        { method: revert ? "DELETE" : "POST" }
      );
      const json = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json?.detail
            ? `${json?.error || "Gagal"}: ${json.detail}`
            : json?.error || `HTTP ${res.status}`,
        });
        return;
      }
      setAppealedOverride(!revert);
      setFeedback({
        type: "success",
        text: revert
          ? `Status False Positive dibatalkan${Array.isArray(json?.deletedPolicyIds) && json.deletedPolicyIds.length > 0 ? ` & Policy Allow #${json.deletedPolicyIds.join(", #")} dihapus dari SafeLine WAF.` : "."}`
          : `Record ditandai False Positive${json?.policyId ? ` & Policy Allow #${json.policyId} (IP + Endpoint) dibuat di SafeLine WAF.` : " di SafeLine WAF."}`,
      });
      window.dispatchEvent(new CustomEvent("rsmm-waf-mutated"));
    } finally {
      setAppealing(false);
    }
  };

  return (
    <Modal
      open={Boolean(event)}
      onCancel={onClose}
      width={780}
      style={{ top: 20 }}
      title={
        <Space wrap>
          <Tag color={event.source === "safeline" ? "blue" : "orange"}>
            {event.source === "safeline" ? "SafeLine WAF" : "Wazuh SIEM"}
          </Tag>
          <span>Inspeksi Payload &amp; Log Serangan</span>
          {isIpBlocked && (
            <Tag color="red" className="m-0">
              IP Terblokir
            </Tag>
          )}
          {isFalsePositive && (
            <Tag color="gold" className="m-0">
              False Positive
            </Tag>
          )}
        </Space>
      }
      footer={
        <Space wrap>
          {event.source === "safeline" && event.id.startsWith("sl:") && (
            <Button
              onClick={handleAppealToggle}
              loading={appealing}
              danger={isFalsePositive}
            >
              {isFalsePositive
                ? "Batalkan False Positive"
                : "Tandai False Positive"}
            </Button>
          )}
          {event.srcip && event.srcip !== "-" && (
            <Button
              danger={!isIpBlocked}
              type={isIpBlocked ? "default" : "primary"}
              onClick={handleBlockToggle}
              loading={blocking}
            >
              {isIpBlocked
                ? `Unblokir IP ${event.srcip}`
                : `Blokir IP ${event.srcip}`}
            </Button>
          )}
          <Button onClick={onClose}>Tutup</Button>
        </Space>
      }
    >
      <div className="space-y-4">
        {feedback && (
          <Alert type={feedback.type} showIcon message={feedback.text} />
        )}

        <Descriptions bordered size="small" column={{ xs: 1, sm: 2 }}>
          <Descriptions.Item label="Waktu (WIB)">
            <Text code>{formattedTime}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="Aturan / Level">
            <Text code>
              {event.ruleId} (Level {event.ruleLevel})
            </Text>
          </Descriptions.Item>
          <Descriptions.Item label="IP Penyerang">
            <Space size={6}>
              <Text
                strong
                code
                className="font-mono-num whitespace-nowrap"
                style={{ whiteSpace: "nowrap" }}
              >
                {event.srcip}
              </Text>
              {isIpBlocked && (
                <Tag color="red" className="m-0 whitespace-nowrap">
                  Terblokir
                </Tag>
              )}
            </Space>
          </Descriptions.Item>
          <Descriptions.Item label="ASN / ISP">
            {detail?.asn ? `AS${detail.asn} · ` : ""}
            {detail?.asn_org || event.asnOrg || "-"}
          </Descriptions.Item>
          <Descriptions.Item label="Lokasi GeoIP">
            [{event.countryCode}] {event.country}
            {event.city ? `, ${event.city}` : ""}
          </Descriptions.Item>
          <Descriptions.Item label="JA4 Fingerprint">
            <Text code>{detail?.ja4_fingerprint || event.ja4 || "-"}</Text>
          </Descriptions.Item>
          <Descriptions.Item label="Host Tujuan">
            {event.host} ({event.agentName})
          </Descriptions.Item>
          <Descriptions.Item label="Metode &amp; Status">
            <Text code>
              {detail?.method || event.method} · {detail?.status_code || event.statusCode} ·{" "}
              {event.action.toUpperCase()}
            </Text>
          </Descriptions.Item>
          <Descriptions.Item label="Endpoint Target" span={2}>
            <Text code style={{ wordBreak: "break-all" }}>
              {event.url}
            </Text>
          </Descriptions.Item>
          <Descriptions.Item label="Deskripsi Deteksi" span={2}>
            {event.ruleDescription}
          </Descriptions.Item>
        </Descriptions>

        {loadingDetail && (
          <Text type="secondary" className="text-xs">
            Mengambil detail HTTP header &amp; payload dari SafeLine...
          </Text>
        )}

        {detail?.payload && (
          <div>
            <Text strong className="block text-xs mb-1 text-red-600">
              Payload Terdeteksi ({detail.location || "body/query"})
            </Text>
            <pre className="p-3 rounded border border-red-300 bg-red-50/40 text-xs font-mono-num overflow-x-auto whitespace-pre-wrap break-all">
              {detail.payload}
            </pre>
          </div>
        )}

        {detail?.req_header && (
          <div>
            <Text strong className="block text-xs mb-1">
              HTTP Request Header
            </Text>
            <pre className="p-3 rounded border border-gray-200/60 text-xs font-mono-num max-h-48 overflow-auto whitespace-pre-wrap break-all">
              {detail.req_header}
            </pre>
          </div>
        )}

        {detail?.req_body && (
          <div>
            <Text strong className="block text-xs mb-1">
              HTTP Request Body
            </Text>
            <pre className="p-3 rounded border border-gray-200/60 text-xs font-mono-num max-h-48 overflow-auto whitespace-pre-wrap break-all">
              {detail.req_body}
            </pre>
          </div>
        )}

        {event.fullLog && (
          <div>
            <Text strong className="block text-xs mb-1">
              Log Mentah Wazuh
            </Text>
            <pre className="p-3 rounded border border-gray-200/60 text-xs font-mono-num max-h-48 overflow-auto whitespace-pre-wrap break-all">
              {event.fullLog}
            </pre>
          </div>
        )}
      </div>
    </Modal>
  );
}
