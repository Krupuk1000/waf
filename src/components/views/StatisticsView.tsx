"use client";

import React from "react";
import Link from "next/link";
import {
  Button,
  Card,
  Col,
  Row,
  Select,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useWaf } from "@/context/WafContext";
import ThreatMap from "@/components/charts/ThreatMap";
import TrendChart from "@/components/charts/TrendChart";
import StatusDonut from "@/components/charts/StatusDonut";
import HorizontalBarChart from "@/components/charts/HorizontalBarChart";
import type { UnifiedFeedEvent } from "@/lib/types";

const { Text } = Typography;

function formatWibTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(new Date(iso));
  } catch {
    return "--:--:--";
  }
}

export default function StatisticsView() {
  const {
    data,
    loading,
    paused,
    reducedMotion,
    windowRange,
    sourceFilter,
    selectedAgent,
    setSelectedAgent,
    setSelectedEvent,
  } = useWaf();

  const columns: ColumnsType<UnifiedFeedEvent> = [
    {
      title: "Sumber",
      dataIndex: "source",
      width: 90,
      render: (src: string) => (
        <Tag color={src === "safeline" ? "blue" : "orange"} className="m-0">
          {src === "safeline" ? "WAF" : "SIEM"}
        </Tag>
      ),
    },
    {
      title: "Asal",
      dataIndex: "country",
      width: 150,
      render: (_: string, row) => (
        <span>
          <Text code className="mr-1.5">
            {row.countryCode}
          </Text>
          {row.country}
        </span>
      ),
    },
    {
      title: "IP Sumber",
      dataIndex: "srcip",
      width: 165,
      render: (ip: string) => (
        <Text code className="font-mono-num whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {ip}
        </Text>
      ),
    },
    {
      title: "Status",
      dataIndex: "statusCode",
      width: 95,
      render: (code: string, row) => (
        <Tag
          color={
            row.action === "deny" || /^5\d{2}$/.test(code)
              ? "red"
              : /^4\d{2}$/.test(code)
              ? "orange"
              : "blue"
          }
          className="m-0"
        >
          {code}
        </Tag>
      ),
    },
    {
      title: "Host & Endpoint",
      dataIndex: "url",
      ellipsis: true,
      render: (url: string, row) => (
        <Button
          type="link"
          size="small"
          onClick={() => setSelectedEvent(row)}
          style={{ padding: 0, height: "auto", fontFamily: "var(--font-mono)" }}
        >
          {row.host}
          {url}
        </Button>
      ),
    },
    {
      title: "Waktu (WIB)",
      dataIndex: "timestamp",
      width: 115,
      align: "right",
      render: (ts: string) => (
        <Text
          type="secondary"
          className="font-mono-num text-xs whitespace-nowrap"
          style={{ whiteSpace: "nowrap" }}
        >
          {formatWibTime(ts)}
        </Text>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {/* KPI Row */}
      <Row gutter={[16, 16]}>
        <Col xs={12} sm={12} lg={6} xl={5}>
          <Card size="small">
            <Statistic
              title="Total Akses (WAF)"
              value={data?.summary.totalAccess ?? 0}
              loading={loading && !data}
            />
            <Text type="secondary" className="text-[11px] font-mono-num">
              PV {(data?.summary.totalPv ?? 0).toLocaleString("id-ID")} · UV{" "}
              {(data?.summary.totalSessions ?? 0).toLocaleString("id-ID")}
            </Text>
          </Card>
        </Col>
        <Col xs={12} sm={12} lg={6} xl={5}>
          <Card size="small">
            <Statistic
              title={`Deteksi SafeLine (${windowRange})`}
              value={data?.summary.safelineAttacks ?? 0}
              valueStyle={{ color: "#1677ff" }}
              loading={loading && !data}
            />
            <Text type="secondary" className="text-[11px] font-mono-num">
              Blokir {data?.summary.safelineBlocked ?? 0} · Pantau{" "}
              {data?.summary.safelineObserve ?? 0}
            </Text>
          </Card>
        </Col>
        <Col xs={12} sm={12} lg={6} xl={5}>
          <Card size="small">
            <Statistic
              title="Anomali Wazuh SIEM"
              value={data?.summary.wazuhAnomali ?? 0}
              valueStyle={{ color: "#d46b08" }}
              loading={loading && !data}
            />
            <Text type="secondary" className="text-[11px] font-mono-num">
              4xx {(data?.summary.client4xx ?? 0).toLocaleString("id-ID")} · 5xx{" "}
              {(data?.summary.server5xx ?? 0).toLocaleString("id-ID")}
            </Text>
          </Card>
        </Col>
        <Col xs={12} sm={12} lg={6} xl={5}>
          <Card size="small">
            <Statistic
              title="IP Sumber Unik"
              value={data?.summary.uniqueIps ?? 0}
              loading={loading && !data}
            />
            <Text type="secondary" className="text-[11px] font-mono-num">
              {data?.summary.countryCount ?? 0} negara terdeteksi
            </Text>
          </Card>
        </Col>
        <Col xs={24} sm={24} lg={24} xl={4}>
          <Card size="small" style={{ height: "100%" }}>
            <div className="text-xs text-gray-500 mb-2">Filter Host Wazuh</div>
            <Select
              value={selectedAgent}
              onChange={(v) => setSelectedAgent(v)}
              style={{ width: "100%" }}
              options={[
                { value: "all", label: "Semua Agent Wazuh" },
                ...(data?.agents || []).map((ag) => ({
                  value: ag.name,
                  label: `${ag.name} (${ag.count.toLocaleString("id-ID")})`,
                })),
              ]}
            />
          </Card>
        </Col>
      </Row>

      {/* Main Content */}
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={16} className="space-y-4">
          <Card
            size="small"
            title="Peta Sebaran Serangan (SafeLine WAF + Wazuh SIEM)"
            extra={
              <Link href="/statistics/security">
                Lihat Postur Keamanan →
              </Link>
            }
          >
            <ThreatMap
              geoArcs={data?.geoArcs || []}
              recentEvents={data?.events || []}
              targetCoords={
                data?.summary.targetCoords || { lat: -6.5971, lon: 106.806 }
              }
              targetLabel={
                data?.summary.targetLabel || "Bogor · RSMM Gateway"
              }
              paused={paused}
              reducedMotion={reducedMotion}
              loading={loading}
            />
          </Card>

          <Card
            size="small"
            title={`Tren Lalu Lintas & Deteksi Serangan (${windowRange})`}
          >
            <TrendChart trends={data?.trends || []} height={250} />
          </Card>

          <Row gutter={[16, 16]}>
            <Col xs={24} md={12}>
              <Card size="small" title="Sistem Operasi & Browser Klien (WAF)">
                <Row gutter={[16, 16]}>
                  <Col xs={24} sm={12}>
                    <Text type="secondary" className="block text-xs mb-2">
                      Sistem Operasi
                    </Text>
                    <Table
                      size="small"
                      pagination={false}
                      showHeader={false}
                      scroll={{ x: "max-content" }}
                      rowKey="name"
                      dataSource={data?.clientOs || []}
                      columns={[
                        { dataIndex: "name", ellipsis: true },
                        {
                          dataIndex: "percentage",
                          align: "right",
                          width: 96,
                          render: (v: number) => (
                            <Text
                              code
                              className="font-mono-num whitespace-nowrap"
                              style={{ whiteSpace: "nowrap" }}
                            >
                              {v}%
                            </Text>
                          ),
                        },
                      ]}
                    />
                  </Col>
                  <Col xs={24} sm={12}>
                    <Text type="secondary" className="block text-xs mb-2">
                      Browser / User-Agent
                    </Text>
                    <Table
                      size="small"
                      pagination={false}
                      showHeader={false}
                      scroll={{ x: "max-content" }}
                      rowKey="name"
                      dataSource={data?.clientBrowsers || []}
                      columns={[
                        { dataIndex: "name", ellipsis: true },
                        {
                          dataIndex: "percentage",
                          align: "right",
                          width: 96,
                          render: (v: number) => (
                            <Text
                              code
                              className="font-mono-num whitespace-nowrap"
                              style={{ whiteSpace: "nowrap" }}
                            >
                              {v}%
                            </Text>
                          ),
                        },
                      ]}
                    />
                  </Col>
                </Row>
              </Card>
            </Col>
            <Col xs={24} md={12}>
              <Card
                size="small"
                title="Lalu Lintas per Situs Terproteksi"
                extra={<Link href="/sites">Kelola Situs →</Link>}
              >
                <Table
                  size="small"
                  pagination={false}
                  scroll={{ x: "max-content" }}
                  rowKey="id"
                  dataSource={(data?.siteStats || []).slice(0, 5)}
                  columns={[
                    {
                      title: "Domain",
                      dataIndex: "domain",
                      ellipsis: true,
                      render: (d: string, r) => (
                        <Text code>
                          #{r.id} {d}
                        </Text>
                      ),
                    },
                    {
                      title: "Request",
                      dataIndex: "requests",
                      align: "right",
                      width: 96,
                      render: (v: number) => (
                        <span className="font-mono-num whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
                          {v.toLocaleString("id-ID")}
                        </span>
                      ),
                    },
                    {
                      title: "Deteksi",
                      dataIndex: "attacksInWindow",
                      align: "right",
                      width: 88,
                      render: (v: number) => (
                        <Tag color={v > 0 ? "orange" : "default"} className="m-0 whitespace-nowrap">
                          {v}
                        </Tag>
                      ),
                    },
                  ]}
                />
              </Card>
            </Col>
          </Row>

          <Card
            size="small"
            title="Umpan Keamanan Langsung"
            extra={<Link href="/events">Buka Explorer Lengkap →</Link>}
          >
            <Table
              size="small"
              rowKey="id"
              columns={columns}
              dataSource={data?.events || []}
              loading={loading && !data}
              scroll={{ x: "max-content" }}
              pagination={{ pageSize: 10, showSizeChanger: false }}
            />
          </Card>
        </Col>

        <Col xs={24} xl={8} className="space-y-4">
          <Card size="small" title="Negara Sumber Serangan (Top 6)">
            <HorizontalBarChart
              items={(data?.countries || []).slice(0, 6).map((c) => ({
                label: `[${c.countryCode}] ${c.country}`,
                value: c.count,
              }))}
              color="#1677ff"
              height={220}
              ariaLabel="Grafik negara sumber serangan"
            />
          </Card>

          <Card size="small" title="Distribusi Kode Status & Aksi">
            <StatusDonut
              statusCodes={data?.statusCodes || []}
              total={
                sourceFilter === "safeline"
                  ? data?.summary.safelineAttacks ?? 0
                  : data?.summary.wazuhAnomali ?? 0
              }
              height={220}
            />
          </Card>

          <Card size="small" title="Endpoint Terdampak Teratas">
            <Table
              size="small"
              pagination={false}
              rowKey={(r) => `${r.host}-${r.url}`}
              dataSource={(data?.endpoints || []).slice(0, 7)}
              columns={[
                {
                  title: "Endpoint",
                  dataIndex: "url",
                  ellipsis: true,
                  render: (u: string, r) => (
                    <Text code title={`${r.host}${u}`}>
                      {r.host !== "-" ? r.host : ""}
                      {u}
                    </Text>
                  ),
                },
                {
                  title: "Hit",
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
        </Col>
      </Row>
    </div>
  );
}
