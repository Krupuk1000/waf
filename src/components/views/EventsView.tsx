"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { DownloadOutlined } from "@ant-design/icons";
import { useWaf } from "@/context/WafContext";
import { formatWibDateTime } from "@/lib/formatTime";
import type { SafeLineSecurityEvent } from "@/lib/types";

const { Text } = Typography;

interface LogRecordItem {
  event_id: string;
  site_uuid: string;
  src_ip: string;
  countryCode: string;
  countryName: string;
  city: string;
  asn_org: string;
  host: string;
  url_path: string;
  method: string;
  action: number;
  rule_id: string;
  ruleLabel: string;
  risk_level: number;
  ja4_fingerprint: string;
  timestampIso: string;
  reason: string;
  ipBlocked?: boolean;
  falsePositive?: boolean;
}

interface SecurityEventItem extends SafeLineSecurityEvent {
  countryCode: string;
  countryName: string;
  startIso: string;
  ipBlocked?: boolean;
}

export default function EventsView() {
  const { message } = AntdApp.useApp();
  const { data, adminUser, userRole, openLogin, setSelectedEvent, fetchData } =
    useWaf();
  const sites = data?.sites || [];

  const [mode, setMode] = useState<"records" | "sessions">("records");
  const [items, setItems] = useState<LogRecordItem[]>([]);
  const [sessions, setSessions] = useState<SecurityEventItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [site, setSite] = useState("all");
  const [action, setAction] = useState("all");
  const [query, setQuery] = useState("");
  const [searchText, setSearchText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const qParam = sp.get("q");
    const siteParam = sp.get("site");
    if (qParam) {
      setQuery(qParam);
      setSearchText(qParam);
    }
    if (siteParam) {
      setSite(siteParam);
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (mode === "records") {
        const params = new URLSearchParams({
          page: String(page),
          pageSize: "25",
          site,
          action,
          q: query,
        });
        const res = await fetch(`/api/waf/records?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        setItems(json.items || []);
        setTotal(json.total || 0);
      } else {
        const res = await fetch(`/api/waf/events?page=${page}&pageSize=25`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
        setSessions(json.items || []);
        setTotal(json.total || 0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat log serangan");
    } finally {
      setLoading(false);
    }
  }, [mode, page, site, action, query]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const onMutated = () => {
      loadData();
    };
    window.addEventListener("rsmm-waf-mutated", onMutated);
    return () => window.removeEventListener("rsmm-waf-mutated", onMutated);
  }, [loadData]);

  const handleExport = (format: "csv" | "json") => {
    if (!adminUser) {
      openLogin();
      return;
    }
    window.location.href = `/api/waf/export?format=${format}&window=30d&site=${encodeURIComponent(
      site
    )}`;
  };

  const handleUnappeal = async (eventId: string) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!adminUser) {
      openLogin();
      return;
    }
    const res = await fetch(
      `/api/waf/records/${encodeURIComponent(eventId)}/appeal`,
      { method: "DELETE" }
    );
    const json = await res.json();
    if (!res.ok) {
      message.error(json?.error || `HTTP ${res.status}`);
      return;
    }
    message.success("Status False Positive dibatalkan.");
    await loadData();
  };

  const handleUnblockIp = async (ip: string) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!adminUser) {
      openLogin();
      return;
    }
    const res = await fetch("/api/waf/policies", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "unblock-ip", ip }),
    });
    const json = await res.json();
    if (!res.ok) {
      message.error(json?.error || `HTTP ${res.status}`);
      return;
    }
    message.success(`IP ${ip} berhasil di-unblokir dari daftar blokir SafeLine.`);
    await loadData();
    fetchData(true, false);
  };

  const recordCols: ColumnsType<LogRecordItem> = [
    {
      title: "Waktu (WIB)",
      dataIndex: "timestampIso",
      width: 170,
      render: (iso: string) => (
        <Text code className="text-xs whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {formatWibDateTime(iso, false)}
        </Text>
      ),
    },
    {
      title: "IP Sumber",
      dataIndex: "src_ip",
      width: 245,
      render: (ip: string, r) => (
        <Space size={6} style={{ whiteSpace: "nowrap" }}>
          <Text
            strong
            code
            className="font-mono-num whitespace-nowrap"
            style={{ whiteSpace: "nowrap" }}
          >
            {ip}
          </Text>
          {r.ipBlocked && (
            <Popconfirm
              title={`Hapus blokir IP ${ip} dari SafeLine?`}
              okText="Unblokir"
              cancelText="Batal"
              onConfirm={() => handleUnblockIp(ip)}
            >
              <Tag
                color="red"
                className="m-0 whitespace-nowrap cursor-pointer"
                title="Klik untuk membuka blokir (Unblokir) IP ini"
              >
                Terblokir ×
              </Tag>
            </Popconfirm>
          )}
        </Space>
      ),
    },
    {
      title: "Geo / ASN",
      key: "geo_asn",
      width: 220,
      ellipsis: true,
      render: (_, r) => (
        <Text type="secondary" className="text-xs whitespace-nowrap">
          [{r.countryCode}] {r.countryName} · {r.asn_org || "-"}
        </Text>
      ),
    },
    {
      title: "Aksi",
      dataIndex: "action",
      width: 205,
      render: (act: number, r) => (
        <Space size={6} style={{ whiteSpace: "nowrap" }}>
          {act === 1 ? (
            <Tag color="red" className="m-0">
              BLOKIR
            </Tag>
          ) : (
            <Tag color="blue" className="m-0">
              PANTAU
            </Tag>
          )}
          {r.falsePositive && (
            <Popconfirm
              title="Batalkan status False Positive record ini?"
              okText="Batalkan"
              cancelText="Batal"
              onConfirm={() => handleUnappeal(r.event_id)}
            >
              <Tag
                color="gold"
                className="m-0 whitespace-nowrap cursor-pointer"
                title="Klik untuk membatalkan False Positive"
              >
                False Positive ×
              </Tag>
            </Popconfirm>
          )}
        </Space>
      ),
    },
    {
      title: "Kategori / Aturan",
      dataIndex: "rule_id",
      width: 210,
      render: (rid: string, r) => (
        <div>
          <Text code>{rid || "-"}</Text>
          <div className="text-[11px] opacity-75">{r.ruleLabel}</div>
        </div>
      ),
    },
    {
      title: "Host & Endpoint",
      dataIndex: "url_path",
      ellipsis: true,
      render: (url: string, r) => (
        <Button
          type="link"
          size="small"
          style={{ padding: 0, height: "auto", fontFamily: "var(--font-mono)" }}
          onClick={() =>
            setSelectedEvent({
              id: `sl:${r.event_id}`,
              source: "safeline",
              timestamp: r.timestampIso,
              srcip: r.src_ip,
              country: r.countryName,
              countryCode: r.countryCode,
              city: r.city,
              lat: null,
              lon: null,
              statusCode: Number(r.action) === 1 ? "403" : "OBS",
              method: r.method || "HTTP",
              host: r.host,
              url: r.url_path,
              agentName: `Site #${r.site_uuid}`,
              ruleId: r.rule_id,
              ruleLevel: Number(r.risk_level || 1) * 3,
              ruleDescription: `${r.ruleLabel} · ${r.reason}`,
              action: Number(r.action) === 1 ? "deny" : "observe",
              asnOrg: r.asn_org,
              ja4: r.ja4_fingerprint,
              siteId: r.site_uuid,
              ipBlocked: r.ipBlocked,
              falsePositive: r.falsePositive,
            })
          }
        >
          {r.host}
          {url}
        </Button>
      ),
    },
  ];

  const sessionCols: ColumnsType<SecurityEventItem> = [
    {
      title: "Sesi",
      dataIndex: "id",
      width: 85,
      render: (id: number) => <Text code>#{id}</Text>,
    },
    {
      title: "IP Sumber",
      dataIndex: "ip",
      width: 245,
      render: (ip: string, s) => (
        <Space size={6} style={{ whiteSpace: "nowrap" }}>
          <Text
            strong
            code
            className="font-mono-num whitespace-nowrap"
            style={{ whiteSpace: "nowrap" }}
          >
            {ip}
          </Text>
          {s.ipBlocked && (
            <Popconfirm
              title={`Hapus blokir IP ${ip} dari SafeLine?`}
              okText="Unblokir"
              cancelText="Batal"
              onConfirm={() => handleUnblockIp(ip)}
            >
              <Tag
                color="red"
                className="m-0 whitespace-nowrap cursor-pointer"
                title="Klik untuk membuka blokir (Unblokir) IP ini"
              >
                Terblokir ×
              </Tag>
            </Popconfirm>
          )}
        </Space>
      ),
    },
    {
      title: "Lokasi",
      key: "lokasi",
      width: 190,
      ellipsis: true,
      render: (_, s) => (
        <Text type="secondary" className="text-xs whitespace-nowrap">
          [{s.countryCode}] {s.countryName}
          {s.city ? `, ${s.city}` : ""}
        </Text>
      ),
    },
    {
      title: "Host Tujuan",
      dataIndex: "host",
      render: (h: string, s) => (
        <Text code>
          {h}:{s.dst_port}
        </Text>
      ),
    },
    {
      title: "Hasil",
      key: "counts",
      render: (_, s) => (
        <Space size="small">
          <Tag color="red">{s.deny_count} blokir</Tag>
          <Tag color="blue">{s.pass_count} pantau</Tag>
        </Space>
      ),
    },
    {
      title: "Waktu Mulai (WIB)",
      dataIndex: "startIso",
      width: 185,
      render: (iso: string) => (
        <Text code className="text-xs whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {formatWibDateTime(iso)}
        </Text>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {(data?.summary.observeSites ?? 0) > 0 && (
        <Alert
          type="info"
          showIcon
          message={`${data?.summary.observeSites} situs aktif SafeLine masih dalam mode Observe (Audit)`}
          description="Aturan Blokir IP & False Positive Allow langsung tersinkron ke SafeLine, namun penolakan trafik HTTP 403 hanya berjalan penuh saat mode situs diubah ke Protect."
          action={
            <Link href="/sites">
              <Button size="small" type="primary" ghost>
                Atur Mode Protect →
              </Button>
            </Link>
          }
        />
      )}

      <Card
        size="small"
        title="Log Serangan, Sesi Insiden & Ekspor Data"
        extra={
          <Space>
            <Button
              icon={<DownloadOutlined />}
              onClick={() => handleExport("csv")}
            >
              Ekspor CSV
            </Button>
            <Button
              icon={<DownloadOutlined />}
              onClick={() => handleExport("json")}
            >
              Ekspor JSON
            </Button>
          </Space>
        }
      >
        <Tabs
          activeKey={mode}
          onChange={(k) => {
            setPage(1);
            setMode(k as "records" | "sessions");
          }}
          items={[
            { key: "records", label: "Record Serangan" },
            { key: "sessions", label: "Sesi Insiden" },
          ]}
        />

        {mode === "records" && (
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <Input.Search
              allowClear
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                if (!e.target.value) {
                  setPage(1);
                  setQuery("");
                }
              }}
              placeholder="Cari IP, host, URL, ASN, JA4, atau rule..."
              style={{ maxWidth: 340 }}
              onSearch={(val) => {
                setPage(1);
                setQuery(val);
              }}
            />
            <Select
              value={site}
              style={{ minWidth: 190 }}
              onChange={(v) => {
                setPage(1);
                setSite(v);
              }}
              options={[
                { value: "all", label: "Semua Situs" },
                ...sites.map((s) => ({
                  value: String(s.id),
                  label: `#${s.id} ${s.server_names[0] || s.comment}`,
                })),
              ]}
            />
            <Select
              value={action}
              style={{ width: 160 }}
              onChange={(v) => {
                setPage(1);
                setAction(v);
              }}
              options={[
                { value: "all", label: "Semua Aksi" },
                { value: "deny", label: "Diblokir (Deny)" },
                { value: "observe", label: "Dipantau (Observe)" },
              ]}
            />
          </div>
        )}

        {error && (
          <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />
        )}

        {mode === "records" ? (
          <Table
            size="small"
            rowKey="event_id"
            loading={loading}
            columns={recordCols}
            dataSource={items}
            scroll={{ x: "max-content" }}
            pagination={{
              current: page,
              pageSize: 25,
              total,
              showSizeChanger: false,
              onChange: (p) => setPage(p),
            }}
          />
        ) : (
          <Table
            size="small"
            rowKey="id"
            loading={loading}
            columns={sessionCols}
            dataSource={sessions}
            scroll={{ x: "max-content" }}
            pagination={{
              current: page,
              pageSize: 25,
              total,
              showSizeChanger: false,
              onChange: (p) => setPage(p),
            }}
          />
        )}
      </Card>
    </div>
  );
}
