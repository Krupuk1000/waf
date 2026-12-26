"use client";

import React from "react";
import Link from "next/link";
import {
  Alert,
  Button,
  Card,
  Col,
  Empty,
  Row,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import { useWaf } from "@/context/WafContext";
import HorizontalBarChart from "@/components/charts/HorizontalBarChart";

const { Text } = Typography;

export default function SecurityPostureView() {
  const { data, loading, windowRange, sourceFilter, setSourceFilter } = useWaf();
  const p = data?.posture;

  const postureCards = [
    {
      label: "Serangan Diblokir",
      value: (p?.attack_deny ?? 0) + (data?.summary.safelineBlocked ?? 0),
      color: "#cf1322",
    },
    {
      label: "Mode Pantau (Observe)",
      value: (p?.attack_allow ?? 0) + (data?.summary.safelineObserve ?? 0),
      color: "#1677ff",
    },
    { label: "Hit Blacklist", value: p?.black_hit ?? 0, color: "#d46b08" },
    { label: "Hit Whitelist", value: p?.white_hit ?? 0, color: "#389e0d" },
    { label: "Rate Limit (ACL)", value: p?.acl_hit ?? 0, color: "#d46b08" },
    {
      label: "Challenge / CAPTCHA",
      value: (p?.challenge_deny ?? 0) + (p?.challenge_allow ?? 0),
      color: "#1677ff",
    },
    { label: "Waiting Room Hit", value: p?.waiting_hit ?? 0 },
    {
      label: "Auth Defense",
      value: (p?.auth_deny ?? 0) + (p?.auth_allow ?? 0),
    },
  ];

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title={`Postur Keamanan & Analisis Ancaman (${windowRange})`}
        extra={
          <Link href="/rules">
            <Button type="primary" ghost size="small">
              Kelola Rule &amp; Blokir IP →
            </Button>
          </Link>
        }
      >
        <Text type="secondary" className="text-xs">
          Rincian intersepsi pertahanan SafeLine WAF, kategori serangan, jaringan
          ASN penyerang, dan sidik jari TLS JA4.
        </Text>
      </Card>

      {sourceFilter === "wazuh" && (
        <Alert
          type="info"
          showIcon
          message="Filter 'Wazuh Saja' sedang aktif"
          description="Metrik intersepsi WAF, kategori serangan SafeLine, ASN penyerang, dan TLS JA4 hanya berasal dari sensor SafeLine WAF."
          action={
            <Button size="small" onClick={() => setSourceFilter("all")}>
              Tampilkan SafeLine + Wazuh
            </Button>
          }
        />
      )}

      <Row gutter={[16, 16]}>
        {postureCards.map((c) => (
          <Col xs={12} sm={12} md={6} key={c.label}>
            <Card size="small">
              <Statistic
                title={c.label}
                value={c.value}
                loading={loading && !data}
                valueStyle={c.color ? { color: c.color } : undefined}
              />
            </Card>
          </Col>
        ))}
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card size="small" title="Kategori Serangan Terdeteksi">
            {(data?.attackTypes || []).length > 0 ? (
              <HorizontalBarChart
                items={(data?.attackTypes || []).map((a) => ({
                  label: a.label,
                  value: a.count,
                }))}
                color="#cf1322"
                height={320}
                ariaLabel="Grafik kategori serangan terdeteksi"
              />
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="Belum ada kategori serangan SafeLine pada filter saat ini"
              />
            )}
          </Card>
        </Col>

        <Col xs={24} lg={12} className="space-y-4">
          <Card size="small" title="Jaringan ASN / ISP Penyerang Teratas">
            <Table
              size="small"
              pagination={false}
              loading={loading && !data}
              scroll={{ x: "max-content" }}
              rowKey={(r) => `${r.asn}-${r.org}`}
              dataSource={data?.asns || []}
              columns={[
                {
                  title: "ASN",
                  dataIndex: "asn",
                  width: 105,
                  render: (v: string) => (
                    <Tag color="blue" className="whitespace-nowrap">
                      {v && v !== "-" ? `AS${v}` : "-"}
                    </Tag>
                  ),
                },
                { title: "Organisasi / ISP", dataIndex: "org", ellipsis: true },
                {
                  title: "Event",
                  dataIndex: "count",
                  align: "right",
                  width: 85,
                  render: (v: number) => (
                    <span className="font-mono-num whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
                      {v.toLocaleString("id-ID")}
                    </span>
                  ),
                },
              ]}
            />
          </Card>

          <Card size="small" title="Sidik Jari TLS JA4 Teratas">
            <Table
              size="small"
              pagination={false}
              loading={loading && !data}
              scroll={{ x: "max-content" }}
              rowKey="fingerprint"
              dataSource={data?.ja4s || []}
              columns={[
                {
                  title: "JA4 Fingerprint",
                  dataIndex: "fingerprint",
                  ellipsis: true,
                  render: (v: string) => (
                    <Link
                      href={`/events?q=${encodeURIComponent(v)}`}
                      title="Cari log serangan dengan sidik jari JA4 ini"
                    >
                      <Text code>{v}</Text>
                    </Link>
                  ),
                },
                {
                  title: "Contoh IP",
                  dataIndex: "sampleIp",
                  width: 165,
                  render: (v: string) => (
                    <Link
                      href={`/events?q=${encodeURIComponent(v)}`}
                      title={`Cari riwayat serangan IP ${v} di Log Serangan`}
                    >
                      <Text
                        code
                        className="font-mono-num whitespace-nowrap"
                        style={{ whiteSpace: "nowrap" }}
                      >
                        {v}
                      </Text>
                    </Link>
                  ),
                },
                {
                  title: "Hit",
                  dataIndex: "count",
                  align: "right",
                  width: 80,
                  render: (v: number) => (
                    <span className="font-mono-num whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
                      {v.toLocaleString("id-ID")}
                    </span>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>
    </div>
  );
}
