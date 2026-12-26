"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useWaf } from "@/context/WafContext";
import { formatWibDateTime } from "@/lib/formatTime";

const { Text } = Typography;

interface BotSiteItem {
  id: number;
  name: string;
  domains: string[];
  challenge_is_enabled: boolean;
  waiting: { is_enabled: boolean; max_concurrent: number } | null;
  chaos: {
    is_enabled: boolean;
    html_encryption?: boolean;
    js_encryption?: boolean;
    img_encryption?: boolean;
  } | null;
}

interface ChallengeLogItem {
  event_id?: string;
  ip?: string;
  site_id?: number;
  site_comment?: string;
  site_title?: string;
  site_server_names?: string[];
  city?: string;
  trigger_count?: number;
  pass_count?: number;
  dur_sec?: number;
  started_at?: number;
}

interface AclLogItem {
  id?: number;
  ip?: string;
  site_id?: number;
  site_comment?: string;
  site_server_names?: string[];
  reason?: string;
  count?: number;
  period?: number;
  denied_count?: number;
  block_min?: number;
  status?: number;
  created_at?: string;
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
  dur_sec?: number;
  started_at?: number;
}

export default function BotDefenseView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin, fetchData } = useWaf();
  const [sites, setSites] = useState<BotSiteItem[]>([]);
  const [challengeLogs, setChallengeLogs] = useState<ChallengeLogItem[]>([]);
  const [waitingLogs, setWaitingLogs] = useState<WaitingLogItem[]>([]);
  const [aclLogs, setAclLogs] = useState<AclLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);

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
      message.error(
        err instanceof Error ? err.message : "Gagal memuat Bot & Challenge"
      );
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const mutateSiteFeature = async (
    op: "challenge" | "chaos",
    siteId: number,
    enabled: boolean,
    label: string
  ) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!userRole) {
      openLogin();
      return;
    }
    const key = `${op}:${siteId}`;
    setBusyKey(key);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, siteId, enabled }),
      });
      const json = await res.json();
      if (!res.ok) {
        message.error(
          json?.detail
            ? `${json?.error || "Gagal"}: ${json.detail}`
            : json?.error || `Gagal mengubah ${label}`
        );
        return;
      }
      message.success(
        `${label} Situs #${siteId} ${enabled ? "diaktifkan" : "dinonaktifkan"}.`
      );
      await loadData();
      fetchData(true, false);
    } finally {
      setBusyKey(null);
    }
  };

  const columns: ColumnsType<BotSiteItem> = [
    {
      title: "Situs",
      dataIndex: "id",
      width: 80,
      render: (id: number) => <Text code>#{id}</Text>,
    },
    {
      title: "Nama & Domain",
      dataIndex: "name",
      render: (name: string, r) => (
        <div>
          <Text strong>{name}</Text>
          <div className="text-[11px] font-mono-num opacity-75">
            {r.domains.join(", ")}
          </div>
        </div>
      ),
    },
    {
      title: "Verifikasi Manusia (Challenge)",
      dataIndex: "challenge_is_enabled",
      width: 225,
      render: (en: boolean, r) => (
        <Space size="small" style={{ whiteSpace: "nowrap" }}>
          <Switch
            checked={en}
            loading={busyKey === `challenge:${r.id}`}
            disabled={busyKey === `challenge:${r.id}`}
            checkedChildren="Aktif"
            unCheckedChildren="Nonaktif"
            onChange={(checked) =>
              mutateSiteFeature("challenge", r.id, checked, "Challenge")
            }
          />
          {en && (
            <Tag color="orange" className="m-0">
              HTTP 468
            </Tag>
          )}
        </Space>
      ),
    },
    {
      title: "Dynamic Chaos (Enkripsi HTML)",
      key: "chaos",
      width: 225,
      render: (_, r) => {
        const en = Boolean(r.chaos?.is_enabled);
        return (
          <Space size="small" style={{ whiteSpace: "nowrap" }}>
            <Switch
              checked={en}
              loading={busyKey === `chaos:${r.id}`}
              disabled={busyKey === `chaos:${r.id}`}
              checkedChildren="Aktif"
              unCheckedChildren="Nonaktif"
              onChange={(checked) =>
                mutateSiteFeature("chaos", r.id, checked, "Dynamic Chaos")
              }
            />
            <Tag color={en ? "green" : "default"} className="m-0">
              {en ? "Terenkripsi" : "Nonaktif"}
            </Tag>
          </Space>
        );
      },
    },
  ];

  const challengeCols: ColumnsType<ChallengeLogItem> = [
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
      title: "IP Pengakses",
      dataIndex: "ip",
      width: 165,
      render: (ip?: string) => (
        <Text strong code className="font-mono-num whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {ip || "-"}
        </Text>
      ),
    },
    {
      title: "Situs",
      key: "site",
      render: (_, r) => (
        <Text className="text-xs">
          {r.site_server_names?.[0] || r.site_comment || r.site_title || `Situs #${r.site_id ?? "-"}`}
        </Text>
      ),
    },
    {
      title: "Dipicu / Lolos",
      key: "counts",
      width: 155,
      render: (_, r) => (
        <Text code className="whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {r.trigger_count ?? 0} pemicu / {r.pass_count ?? 0} lolos
        </Text>
      ),
    },
    {
      title: "Durasi",
      dataIndex: "dur_sec",
      width: 110,
      render: (v?: number) => <Text className="whitespace-nowrap">{v ?? 0} dtk</Text>,
    },
  ];

  const aclCols: ColumnsType<AclLogItem> = [
    {
      title: "Waktu (WIB)",
      dataIndex: "created_at",
      width: 185,
      render: (ts?: string) => (
        <Text code className="text-xs whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {ts ? formatWibDateTime(ts) : "-"}
        </Text>
      ),
    },
    {
      title: "IP Penyerang",
      dataIndex: "ip",
      width: 165,
      render: (ip?: string) => (
        <Text strong code className="font-mono-num whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {ip || "-"}
        </Text>
      ),
    },
    {
      title: "Situs / Alasan",
      key: "site",
      render: (_, r) => (
        <div>
          <Text strong className="text-xs">
            {r.site_server_names?.[0] || r.site_comment || `Situs #${r.site_id ?? "-"}`}
          </Text>
          <div className="text-[11px] opacity-75">{r.reason || "-"}</div>
        </div>
      ),
    },
    {
      title: "Pemicu / Blokir",
      key: "counts",
      width: 165,
      render: (_, r) => (
        <Text code className="whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {r.count ?? 0} req / {r.period ?? 0} dtk ({r.denied_count ?? 0} blokir)
        </Text>
      ),
    },
    {
      title: "Status",
      dataIndex: "status",
      width: 140,
      render: (st?: number, r?: AclLogItem) => (
        <Tag color={st === 1 ? "red" : "default"} className="m-0 whitespace-nowrap">
          {st === 1 ? `Aktif (${r?.block_min ?? 0} mnt)` : "Selesai"}
        </Tag>
      ),
    },
  ];

  const waitingCols: ColumnsType<WaitingLogItem> = [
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
        <Text className="text-xs">
          {r.site_server_names?.[0] || r.site_comment || r.site_title || `Situs #${r.site_id ?? "-"}`}
        </Text>
      ),
    },
    {
      title: "Pengguna Aktif / Antre",
      key: "counts",
      width: 195,
      render: (_, r) => (
        <Text code className="whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {r.max_concurrent ?? 0} aktif · {r.total_waiting ?? 0} antre
        </Text>
      ),
    },
    {
      title: "Durasi",
      dataIndex: "dur_sec",
      width: 110,
      render: (v?: number) => <Text className="whitespace-nowrap">{v ?? 0} dtk</Text>,
    },
  ];

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title="Anti-Bot & Verifikasi Manusia (Challenge / CAPTCHA)"
        extra={
          <Button onClick={loadData} loading={loading}>
            Muat Ulang
          </Button>
        }
      >
        <div className="space-y-3">
          <Alert
            type="info"
            showIcon
            message="Proteksi Bot SafeLine per Situs"
            description="Challenge memaksa pengunjung publik menyelesaikan verifikasi manusia (HTTP 468) sebelum mengakses situs, sedangkan Dynamic Chaos mengenkripsi kode HTML agar sulit di-scrape bot. Trafik internal LAN (#5) dan BPJS (#16) otomatis dikecualikan melalui Allow Policy."
          />
          <Table
            size="small"
            rowKey="id"
            loading={loading}
            columns={columns}
            dataSource={sites}
            pagination={false}
            scroll={{ x: 760 }}
          />
        </div>
      </Card>

      <Card size="small" title="Riwayat Challenge, ACL & Waiting Room">
        <Tabs
          items={[
            {
              key: "challenge",
              label: `Challenge (${challengeLogs.length})`,
              children: (
                <Table<ChallengeLogItem>
                  size="small"
                  rowKey={(r, i) => String(r.event_id ?? i)}
                  dataSource={challengeLogs}
                  columns={challengeCols}
                  scroll={{ x: 700 }}
                  pagination={{ pageSize: 10 }}
                />
              ),
            },
            {
              key: "acl",
              label: `Rate Limit (${aclLogs.length})`,
              children: (
                <Table<AclLogItem>
                  size="small"
                  rowKey={(r, i) => String(r.id ?? i)}
                  dataSource={aclLogs}
                  columns={aclCols}
                  scroll={{ x: 760 }}
                  pagination={{ pageSize: 10 }}
                />
              ),
            },
            {
              key: "waiting",
              label: `Waiting Room (${waitingLogs.length})`,
              children: (
                <Table<WaitingLogItem>
                  size="small"
                  rowKey={(r, i) => String(r.id ?? i)}
                  dataSource={waitingLogs}
                  columns={waitingCols}
                  scroll={{ x: 640 }}
                  pagination={{ pageSize: 10 }}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
