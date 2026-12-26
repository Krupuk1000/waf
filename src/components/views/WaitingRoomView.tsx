"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Col,
  Form,
  InputNumber,
  Row,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useWaf } from "@/context/WafContext";
import { formatWibDateTime } from "@/lib/formatTime";
import type { SafeLineWaitingConfig } from "@/lib/types";

const { Text } = Typography;

interface WaitingSiteItem {
  id: number;
  name: string;
  domains: string[];
  waiting: SafeLineWaitingConfig | null;
}

interface WaitingLogItem {
  id?: number;
  site_id?: number;
  site_comment?: string;
  site_title?: string;
  site_server_names?: string[];
  max_concurrent?: number;
  total_waiting?: number;
  top_waiting?: number;
  cur_waiting?: number;
  avg_wait_sec?: number;
  bounce_rate?: number;
  dur_sec?: number;
  started_at?: number;
  ended_at?: number;
}

function formatDurationSeconds(sec?: number): string {
  const s = Number.isFinite(sec) && Number(sec) > 0 ? Math.floor(Number(sec)) : 0;
  if (s >= 60) return `${Math.floor(s / 60)} mnt ${s % 60} dtk`;
  return `${s} dtk`;
}

export default function WaitingRoomView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin, fetchData } = useWaf();
  const [sites, setSites] = useState<WaitingSiteItem[]>([]);
  const [waitingLogs, setWaitingLogs] = useState<WaitingLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/http-flood", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setSites(json.sites || []);
      setWaitingLogs(json.waitingLogs || []);
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Gagal memuat data Waiting Room"
      );
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const toggleSiteWaiting = async (site: WaitingSiteItem, nextEnabled: boolean) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!userRole) {
      openLogin();
      return;
    }

    setBusyId(site.id);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "waiting",
          siteId: site.id,
          is_enabled: nextEnabled,
          max_concurrent: Number(site.waiting?.max_concurrent || 5),
          max_waiting: Number(site.waiting?.max_waiting || 0),
          session_timeout: Number(site.waiting?.session_timeout || 3),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        message.error(
          json?.detail
            ? `${json?.error || "Gagal"}: ${json.detail}`
            : json?.error || `HTTP ${res.status}`
        );
        return;
      }
      message.success(
        `Waiting Room Situs #${site.id} ${nextEnabled ? "diaktifkan" : "dinonaktifkan"}.`
      );
      await loadData();
      fetchData(true, false);
    } finally {
      setBusyId(null);
    }
  };

  const logCols: ColumnsType<WaitingLogItem> = [
    {
      title: "Waktu Mulai (WIB)",
      dataIndex: "started_at",
      width: 185,
      render: (ts?: number) => (
        <Text code className="text-xs whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {ts ? formatWibDateTime(new Date(ts * 1000).toISOString()) : "-"}
        </Text>
      ),
    },
    {
      title: "Situs",
      key: "site",
      render: (_, r) => (
        <div>
          <Text strong className="text-xs">
            {r.site_server_names?.[0] || r.site_comment || r.site_title || `Situs #${r.site_id ?? "-"}`}
          </Text>
          {r.site_comment && <div className="text-[11px] opacity-75">{r.site_comment}</div>}
        </div>
      ),
    },
    {
      title: "Pengguna Aktif",
      dataIndex: "max_concurrent",
      width: 130,
      render: (v?: number) => <Text className="font-mono-num">{v ?? 0}</Text>,
    },
    {
      title: "Total / Puncak Antre",
      key: "waiting_counts",
      width: 170,
      render: (_, r) => (
        <Space size={6} style={{ whiteSpace: "nowrap" }}>
          <Text code className="font-mono-num">
            {r.total_waiting ?? 0} total · puncak {r.top_waiting ?? 0}
          </Text>
          {!r.ended_at && (r.cur_waiting ?? 0) > 0 && (
            <Tag color="gold" className="m-0">
              Antre {r.cur_waiting}
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: "Rata-rata Tunggu",
      dataIndex: "avg_wait_sec",
      width: 140,
      render: (v?: number) => <Text className="whitespace-nowrap">{formatDurationSeconds(v)}</Text>,
    },
    {
      title: "Bounce Rate",
      dataIndex: "bounce_rate",
      width: 115,
      render: (v?: number) => (
        <Text className="font-mono-num whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {`${Number(((v ?? 0) * 100).toFixed(2))}%`}
        </Text>
      ),
    },
    {
      title: "Durasi",
      dataIndex: "dur_sec",
      width: 130,
      render: (v?: number) =>
        v === 0 ? (
          <Tag color="orange" className="m-0">
            Sedang Berjalan
          </Tag>
        ) : (
          <Text className="whitespace-nowrap">{formatDurationSeconds(v)}</Text>
        ),
    },
  ];

  const activeCount = sites.filter((s) => Boolean(s.waiting?.is_enabled)).length;

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title={
          <Space size="small">
            <span>HTTP Flood — Waiting Room (Antrean Virtual Pengunjung)</span>
            <Tag color={activeCount > 0 ? "green" : "default"} className="m-0">
              {activeCount}/{sites.length} situs aktif
            </Tag>
          </Space>
        }
        extra={
          <Button onClick={loadData} loading={loading}>
            Muat Ulang
          </Button>
        }
      >
        <div className="space-y-3">
          <Text type="secondary" className="text-xs block">
            Mengalihkan kelebihan pengunjung bersamaan ke halaman antrean virtual
            SafeLine (HTTP 465) saat lonjakan trafik tinggi.
          </Text>
          <Alert
            type="warning"
            showIcon
            message="Batas Konfigurasi di SafeLine Community Edition"
            description="Mengaktifkan/menonaktifkan Waiting Room per situs berfungsi penuh dan langsung menahan antrean (HTTP 465). Namun nilai parameter bawaan di Community Edition terkunci pada Maks Bersamaan = 5, Maks Antrean = Tak Terbatas (0), dan Timeout Sesi = 3 Menit — penyesuaian angka ambang & riwayat statistik aktivasi memerlukan lisensi SafeLine Pro."
          />
        </div>
      </Card>

      <Row gutter={[16, 16]}>
        {sites.map((s) => {
          const isEnabled = Boolean(s.waiting?.is_enabled);
          const maxConcurrent = Number(s.waiting?.max_concurrent || 5);
          const maxWaiting = Number(s.waiting?.max_waiting || 0);
          const sessionTimeout = Number(s.waiting?.session_timeout || 3);

          return (
            <Col xs={24} xl={12} key={s.id}>
              <Card
                size="small"
                style={{
                  borderLeft: `4px solid ${isEnabled ? "#52c41a" : "#d9d9d9"}`,
                }}
                title={
                  <Space size={6} wrap>
                    <Text code>#{s.id}</Text>
                    <span>{s.name}</span>
                  </Space>
                }
                extra={
                  <Space size="small">
                    <Tag color={isEnabled ? "green" : "default"} className="m-0">
                      {isEnabled ? "Aktif (HTTP 465)" : "Nonaktif"}
                    </Tag>
                    <Switch
                      checked={isEnabled}
                      loading={busyId === s.id}
                      disabled={busyId === s.id}
                      checkedChildren="Aktif"
                      unCheckedChildren="Nonaktif"
                      onChange={(checked) => toggleSiteWaiting(s, checked)}
                    />
                  </Space>
                }
              >
                <div className="flex flex-wrap gap-1 mb-3">
                  {s.domains.map((dom) => (
                    <Tag key={dom} className="m-0 font-mono-num">
                      {dom}
                    </Tag>
                  ))}
                </div>
                <Form layout="vertical">
                  <Row gutter={12}>
                    <Col span={8}>
                      <Form.Item label="Maks Bersamaan (CE)" style={{ marginBottom: 4 }}>
                        <InputNumber
                          disabled
                          style={{ width: "100%" }}
                          value={maxConcurrent}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Maks Antrean (0=Unl)" style={{ marginBottom: 4 }}>
                        <InputNumber
                          disabled
                          style={{ width: "100%" }}
                          value={maxWaiting}
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Timeout Sesi (CE)" style={{ marginBottom: 4 }}>
                        <InputNumber
                          disabled
                          style={{ width: "100%" }}
                          value={sessionTimeout}
                          addonAfter="mnt"
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                </Form>
              </Card>
            </Col>
          );
        })}
      </Row>

      <Card size="small" title={`Log Aktivasi Waiting Room (${waitingLogs.length})`}>
        <Table<WaitingLogItem>
          size="small"
          rowKey={(r, idx) => String(r.id ?? idx)}
          dataSource={waitingLogs}
          columns={logCols}
          loading={loading}
          scroll={{ x: 820 }}
          pagination={{ pageSize: 10 }}
          locale={{
            emptyText:
              "Belum ada rekaman statistik aktivasi Waiting Room (pengumpulan riwayat log Waiting Room tersedia pada lisensi SafeLine Pro).",
          }}
        />
      </Card>
    </div>
  );
}
