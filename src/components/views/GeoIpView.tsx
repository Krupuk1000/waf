"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Alert,
  App as AntdApp,
  Badge,
  Button,
  Card,
  Col,
  Empty,
  Input,
  Row,
  Select,
  Space,
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { EnvironmentOutlined, ReloadOutlined } from "@ant-design/icons";
import ThreatMap from "@/components/charts/ThreatMap";
import HorizontalBarChart from "@/components/charts/HorizontalBarChart";
import { useWaf } from "@/context/WafContext";
import { formatWibClock, formatWibDateTime } from "@/lib/formatTime";
import type { GeoArcSource, UnifiedFeedEvent } from "@/lib/types";

const { Text } = Typography;

interface GeoCountryRow {
  country: string;
  countryCode: string;
  safelineCount: number;
  wazuhCount: number;
  blockedCount: number;
  count: number;
  percentage: number;
  uniqueIps: number;
}

interface GeoCityRow {
  key: string;
  city: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  safelineCount: number;
  wazuhCount: number;
  count: number;
  latestIp: string;
  ipBlocked: boolean;
  source: "safeline" | "wazuh" | "mixed";
}

interface GeoAsnRow {
  asn: string;
  org: string;
  country: string;
  countryCode: string;
  count: number;
  blockedCount: number;
}

interface GeoIpResponse {
  summary: {
    totalGeoEvents: number;
    uniqueCountries: number;
    uniqueCities: number;
    uniqueIps: number;
    uniqueAsns: number;
    topCountry: GeoCountryRow | null;
  };
  health: {
    safelineOnline: boolean;
    wazuhOnline: boolean;
    safelineTotal: number;
    safelineWithCountry: number;
    safelineWithCoords: number;
    safelineCoveragePct: number;
    wazuhHotspots: number;
    lastSyncAt: string | null;
  };
  targetLabel: string;
  targetCoords: { lat: number; lon: number };
  fetchedAt?: string;
  countries: GeoCountryRow[];
  cities: GeoCityRow[];
  asns: GeoAsnRow[];
  geoArcs: GeoArcSource[];
  recentGeoEvents: UnifiedFeedEvent[];
}

export default function GeoIpView() {
  const { message } = AntdApp.useApp();
  const {
    data: overviewData,
    windowRange,
    selectedSite,
    selectedAgent,
    setSelectedAgent,
    sourceFilter,
    paused,
    reducedMotion,
    setSelectedEvent,
  } = useWaf();

  const [geoData, setGeoData] = useState<GeoIpResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [countryFilter, setCountryFilter] = useState<string>("all");
  const [query, setQuery] = useState<string>("");
  const [debouncedQuery, setDebouncedQuery] = useState<string>("");
  const [newEventIds, setNewEventIds] = useState<Set<string>>(new Set());
  const prevEventIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [query]);

  const loadGeoIp = useCallback(
    async (isBackground = false, forceSync = false) => {
      if (isBackground) setRefreshing(true);
      else setLoading(true);
      try {
        const params = new URLSearchParams({
          window: windowRange,
          site: selectedSite,
          agent: selectedAgent,
          source: sourceFilter,
          country: countryFilter,
        });
        if (debouncedQuery) params.set("q", debouncedQuery);
        if (forceSync) params.set("sync", "1");

        const res = await fetch(`/api/waf/geoip?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        const payload = json as GeoIpResponse;

        const incomingIds = new Set(payload.recentGeoEvents.map((e) => e.id));
        if (prevEventIdsRef.current.size > 0) {
          const fresh = new Set<string>();
          for (const id of incomingIds) {
            if (!prevEventIdsRef.current.has(id)) fresh.add(id);
          }
          setNewEventIds(fresh);
        }
        prevEventIdsRef.current = incomingIds;

        setGeoData(payload);
      } catch (err) {
        if (!isBackground) {
          message.error(
            err instanceof Error
              ? err.message
              : "Gagal memuat data monitoring GeoIP"
          );
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [
      windowRange,
      selectedSite,
      selectedAgent,
      sourceFilter,
      countryFilter,
      debouncedQuery,
      message,
    ]
  );

  useEffect(() => {
    loadGeoIp(false, false);
  }, [loadGeoIp]);

  // Keep GeoIP view dynamically synced with WafContext live polling (8s) & Sinkron button
  const overviewFetchedAt = overviewData?.summary.fetchedAt;
  useEffect(() => {
    if (!overviewFetchedAt) return;
    loadGeoIp(true, false);
  }, [overviewFetchedAt, loadGeoIp]);

  useEffect(() => {
    const onMutated = () => loadGeoIp(true, false);
    window.addEventListener("rsmm-waf-mutated", onMutated);
    return () => window.removeEventListener("rsmm-waf-mutated", onMutated);
  }, [loadGeoIp]);

  const countryCols: ColumnsType<GeoCountryRow> = [
    {
      title: "Kode",
      dataIndex: "countryCode",
      width: 80,
      render: (code: string) => <Tag color="blue">{code || "--"}</Tag>,
    },
    {
      title: "Negara",
      dataIndex: "country",
      render: (name: string, r) => (
        <Button
          type="link"
          size="small"
          style={{ padding: 0, height: "auto" }}
          onClick={() => setCountryFilter(r.countryCode)}
        >
          {name}
        </Button>
      ),
    },
    {
      title: "SafeLine",
      dataIndex: "safelineCount",
      align: "right",
      width: 100,
      render: (v: number) => (
        <span className="font-mono-num">{v.toLocaleString("id-ID")}</span>
      ),
    },
    {
      title: "Wazuh SIEM",
      dataIndex: "wazuhCount",
      align: "right",
      width: 110,
      render: (v: number) => (
        <span className="font-mono-num">{v.toLocaleString("id-ID")}</span>
      ),
    },
    {
      title: "Diblokir",
      dataIndex: "blockedCount",
      align: "right",
      width: 95,
      render: (v: number) => (
        <span className="font-mono-num text-red-500">
          {v.toLocaleString("id-ID")}
        </span>
      ),
    },
    {
      title: "IP Unik",
      dataIndex: "uniqueIps",
      align: "right",
      width: 90,
      render: (v: number) => (
        <span className="font-mono-num">{v.toLocaleString("id-ID")}</span>
      ),
    },
    {
      title: "Total",
      dataIndex: "count",
      align: "right",
      width: 100,
      render: (v: number) => (
        <Text strong className="font-mono-num">
          {v.toLocaleString("id-ID")}
        </Text>
      ),
    },
    {
      title: "Porsi",
      dataIndex: "percentage",
      align: "right",
      width: 80,
      render: (v: number) => (
        <span className="font-mono-num">{v.toFixed(1)}%</span>
      ),
    },
  ];

  const cityCols: ColumnsType<GeoCityRow> = [
    {
      title: "Kota / Lokasi",
      dataIndex: "city",
      render: (city: string, r) => (
        <span>
          <Tag color="blue">{r.countryCode}</Tag> {city}
        </span>
      ),
    },
    { title: "Negara", dataIndex: "country", width: 160 },
    {
      title: "Koordinat (Lat, Lon)",
      key: "coords",
      width: 185,
      render: (_, r) => (
        <Text code className="font-mono-num text-xs">
          {r.lat.toFixed(3)}, {r.lon.toFixed(3)}
        </Text>
      ),
    },
    {
      title: "Sumber",
      dataIndex: "source",
      width: 105,
      render: (s: GeoCityRow["source"]) => (
        <Tag color={s === "mixed" ? "purple" : s === "safeline" ? "blue" : "orange"}>
          {s === "mixed" ? "SL + WZ" : s === "safeline" ? "SafeLine" : "Wazuh"}
        </Tag>
      ),
    },
    {
      title: "IP Terbaru",
      dataIndex: "latestIp",
      width: 185,
      render: (ip: string, r) => (
        <Space size={4}>
          <Text code className="font-mono-num text-xs">
            {ip}
          </Text>
          {r.ipBlocked && (
            <Tag color="red" className="m-0">
              Terblokir
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: "Event",
      dataIndex: "count",
      align: "right",
      width: 95,
      render: (v: number) => (
        <Text strong className="font-mono-num">
          {v.toLocaleString("id-ID")}
        </Text>
      ),
    },
  ];

  const asnCols: ColumnsType<GeoAsnRow> = [
    {
      title: "ASN",
      dataIndex: "asn",
      width: 105,
      render: (v: string) => (
        <Tag color="blue">{v && v !== "-" ? `AS${v}` : "-"}</Tag>
      ),
    },
    { title: "Organisasi / ISP", dataIndex: "org", ellipsis: true },
    {
      title: "Negara",
      dataIndex: "country",
      width: 170,
      render: (c: string, r) => (
        <span>
          <Tag>{r.countryCode}</Tag> {c}
        </span>
      ),
    },
    {
      title: "Diblokir",
      dataIndex: "blockedCount",
      align: "right",
      width: 95,
      render: (v: number) => (
        <span className="font-mono-num text-red-500">
          {v.toLocaleString("id-ID")}
        </span>
      ),
    },
    {
      title: "Event",
      dataIndex: "count",
      align: "right",
      width: 95,
      render: (v: number) => (
        <Text strong className="font-mono-num">
          {v.toLocaleString("id-ID")}
        </Text>
      ),
    },
  ];

  const eventCols: ColumnsType<UnifiedFeedEvent> = [
    {
      title: "Waktu (WIB)",
      dataIndex: "timestamp",
      width: 175,
      render: (ts: string, r) => (
        <Space size={4}>
          <Text code className="text-xs whitespace-nowrap">
            {formatWibDateTime(ts)}
          </Text>
          {newEventIds.has(r.id) && (
            <Tag color="green" className="m-0">
              BARU
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: "Sumber",
      dataIndex: "source",
      width: 95,
      render: (s: string) => (
        <Tag color={s === "safeline" ? "blue" : "orange"}>
          {s === "safeline" ? "SafeLine" : "Wazuh"}
        </Tag>
      ),
    },
    {
      title: "Lokasi GeoIP",
      key: "geo",
      width: 220,
      render: (_, r) => (
        <span>
          <Tag color="geekblue">{r.countryCode}</Tag>
          {r.country}
          {r.city ? `, ${r.city}` : ""}
        </span>
      ),
    },
    {
      title: "Koordinat",
      key: "coords",
      width: 145,
      render: (_, r) =>
        typeof r.lat === "number" && typeof r.lon === "number" ? (
          <Text code className="font-mono-num text-xs">
            {r.lat.toFixed(2)}, {r.lon.toFixed(2)}
          </Text>
        ) : (
          "-"
        ),
    },
    {
      title: "IP Sumber",
      dataIndex: "srcip",
      width: 185,
      render: (ip: string, r) => (
        <Space size={4}>
          <Text code className="font-mono-num text-xs">
            {ip}
          </Text>
          {r.ipBlocked && (
            <Tag color="red" className="m-0">
              Terblokir
            </Tag>
          )}
        </Space>
      ),
    },
    { title: "Host / Target", dataIndex: "host", width: 170, ellipsis: true },
    {
      title: "Aksi",
      key: "inspect",
      width: 90,
      render: (_, r) => (
        <Button size="small" onClick={() => setSelectedEvent(r)}>
          Inspeksi
        </Button>
      ),
    },
  ];

  const countries = geoData?.countries || [];
  const health = geoData?.health;

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title={
          <Space>
            <EnvironmentOutlined />
            <span>Monitoring GeoIP &amp; Sebaran Ancaman ({windowRange})</span>
          </Space>
        }
        extra={
          <Space wrap>
            <Badge
              status={paused ? "warning" : "processing"}
              text={
                <Text className="text-xs">
                  {paused ? "Auto-Refresh Dijeda" : "Live Sync (8 dtk)"}
                </Text>
              }
            />
            <Tag color={health?.safelineOnline ? "green" : "red"}>
              SafeLine GeoIP:{" "}
              {health?.safelineOnline
                ? `${health.safelineCoveragePct}% koordinat (${health.safelineWithCoords}/${health.safelineTotal})`
                : "Offline"}
            </Tag>
            <Tag color={health?.wazuhOnline ? "green" : "red"}>
              Wazuh GeoLocation:{" "}
              {health?.wazuhOnline ? `${health.wazuhHotspots} hotspot` : "Offline"}
            </Tag>
            <Button
              size="small"
              icon={<ReloadOutlined spin={refreshing} />}
              loading={loading || refreshing}
              onClick={() => loadGeoIp(true, true)}
            >
              Sinkron GeoIP
            </Button>
          </Space>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Space wrap>
            <Select
              value={countryFilter}
              onChange={setCountryFilter}
              style={{ minWidth: 210 }}
              showSearch
              optionFilterProp="label"
              options={[
                { value: "all", label: "Semua Negara Terdeteksi" },
                ...countries.map((c) => ({
                  value: c.countryCode,
                  label: `[${c.countryCode}] ${c.country} (${c.count.toLocaleString("id-ID")})`,
                })),
              ]}
            />
            <Select
              value={selectedAgent}
              onChange={setSelectedAgent}
              style={{ minWidth: 175 }}
              options={[
                { value: "all", label: "Semua Agen Wazuh" },
                ...(overviewData?.agents || []).map((a) => ({
                  value: a.name,
                  label: `${a.name} (${a.count})`,
                })),
              ]}
            />
            <Input.Search
              allowClear
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onSearch={() => loadGeoIp(true, false)}
              placeholder="Cari IP, kota, ASN, atau host..."
              style={{ width: 240 }}
            />
            {(countryFilter !== "all" || selectedAgent !== "all" || query) && (
              <Button
                onClick={() => {
                  setCountryFilter("all");
                  setSelectedAgent("all");
                  setQuery("");
                  setDebouncedQuery("");
                }}
              >
                Reset Filter
              </Button>
            )}
          </Space>
          <Text type="secondary" className="text-xs font-mono-num">
            Update:{" "}
            {geoData?.fetchedAt ? `${formatWibClock(geoData.fetchedAt)} WIB` : "-"} ·
            Sinkron SafeLine:{" "}
            {health?.lastSyncAt ? formatWibDateTime(health.lastSyncAt) : "-"} WIB
          </Text>
        </div>
      </Card>

      <Row gutter={[16, 16]}>
        <Col xs={12} sm={12} md={6}>
          <Card size="small">
            <Statistic
              title="Negara Sumber Unik"
              value={geoData?.summary.uniqueCountries ?? 0}
              loading={loading && !geoData}
            />
          </Card>
        </Col>
        <Col xs={12} sm={12} md={6}>
          <Card size="small">
            <Statistic
              title="Kota / Hotspot Terdeteksi"
              value={geoData?.summary.uniqueCities ?? 0}
              loading={loading && !geoData}
            />
          </Card>
        </Col>
        <Col xs={12} sm={12} md={6}>
          <Card size="small">
            <Statistic
              title="IP Sumber Geo-Tagged"
              value={geoData?.summary.uniqueIps ?? 0}
              loading={loading && !geoData}
            />
          </Card>
        </Col>
        <Col xs={12} sm={12} md={6}>
          <Card size="small">
            <Statistic
              title="Negara Sumber Teratas"
              value={
                geoData?.summary.topCountry
                  ? `[${geoData.summary.topCountry.countryCode}] ${geoData.summary.topCountry.country}`
                  : "-"
              }
              suffix={
                geoData?.summary.topCountry ? (
                  <Text type="secondary" className="text-xs">
                    ({geoData.summary.topCountry.percentage}%)
                  </Text>
                ) : undefined
              }
              loading={loading && !geoData}
            />
          </Card>
        </Col>
      </Row>

      {countryFilter !== "all" && (
        <Alert
          type="info"
          showIcon
          message={`Filter negara aktif: ${countryFilter}`}
          action={
            <Button size="small" onClick={() => setCountryFilter("all")}>
              Tampilkan Semua Negara
            </Button>
          }
        />
      )}

      <Card size="small" title="Peta Sebaran GeoIP Serangan Real-Time">
        <ThreatMap
          geoArcs={geoData?.geoArcs || []}
          recentEvents={geoData?.recentGeoEvents || []}
          targetCoords={
            geoData?.targetCoords || { lat: -6.5971, lon: 106.806 }
          }
          targetLabel={geoData?.targetLabel || "Bogor · RSMM Gateway"}
          paused={paused}
          reducedMotion={reducedMotion}
          loading={loading && !geoData}
        />
      </Card>

      <Card size="small">
        <Tabs
          items={[
            {
              key: "countries",
              label: `Negara (${countries.length})`,
              children: (
                <Row gutter={[16, 16]}>
                  <Col xs={24} lg={10}>
                    <Card size="small" title="12 Negara Teratas">
                      {countries.length > 0 ? (
                        <HorizontalBarChart
                          items={countries.slice(0, 12).map((c) => ({
                            label: `[${c.countryCode}] ${c.country}`,
                            value: c.count,
                          }))}
                          color="#1677ff"
                          height={360}
                          ariaLabel="Grafik sebaran negara sumber serangan"
                        />
                      ) : (
                        <Empty
                          image={Empty.PRESENTED_IMAGE_SIMPLE}
                          description="Belum ada data negara pada filter ini"
                        />
                      )}
                    </Card>
                  </Col>
                  <Col xs={24} lg={14}>
                    <Table
                      size="small"
                      rowKey={(r) => `${r.countryCode}-${r.country}`}
                      loading={loading && !geoData}
                      columns={countryCols}
                      dataSource={countries}
                      scroll={{ x: "max-content" }}
                      pagination={{ pageSize: 12 }}
                    />
                  </Col>
                </Row>
              ),
            },
            {
              key: "cities",
              label: `Kota & Koordinat (${geoData?.cities.length ?? 0})`,
              children: (
                <Table
                  size="small"
                  rowKey="key"
                  loading={loading && !geoData}
                  columns={cityCols}
                  dataSource={geoData?.cities || []}
                  scroll={{ x: "max-content" }}
                  pagination={{ pageSize: 12 }}
                />
              ),
            },
            {
              key: "asns",
              label: `Jaringan ASN / ISP (${geoData?.asns.length ?? 0})`,
              children: (
                <Table
                  size="small"
                  rowKey={(r) => `${r.asn}-${r.org}-${r.countryCode}`}
                  loading={loading && !geoData}
                  columns={asnCols}
                  dataSource={geoData?.asns || []}
                  scroll={{ x: "max-content" }}
                  pagination={{ pageSize: 12 }}
                />
              ),
            },
            {
              key: "events",
              label: `Event GeoIP Terbaru (${geoData?.recentGeoEvents.length ?? 0})`,
              children: (
                <Table
                  size="small"
                  rowKey="id"
                  loading={loading && !geoData}
                  columns={eventCols}
                  dataSource={geoData?.recentGeoEvents || []}
                  scroll={{ x: "max-content" }}
                  pagination={{ pageSize: 15 }}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
