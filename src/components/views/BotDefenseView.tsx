"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  App as AntdApp,
  Button,
  Card,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useWaf } from "@/context/WafContext";

const { Text } = Typography;

interface BotSiteItem {
  id: number;
  name: string;
  domains: string[];
  challenge_is_enabled: boolean;
  waiting: { is_enabled: boolean; max_concurrent: number } | null;
  chaos: { is_enabled: boolean } | null;
}

export default function BotDefenseView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin } = useWaf();
  const [sites, setSites] = useState<BotSiteItem[]>([]);
  const [challengeLogs, setChallengeLogs] = useState<any[]>([]);
  const [waitingLogs, setWaitingLogs] = useState<any[]>([]);
  const [aclLogs, setAclLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);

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

  const toggleChallenge = async (siteId: number, enabled: boolean) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!userRole) {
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
        message.error(json?.error || "Gagal mengubah Challenge");
        return;
      }
      message.success(
        `Challenge Situs #${siteId} ${enabled ? "diaktifkan" : "dinonaktifkan"}.`
      );
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const columns: ColumnsType<BotSiteItem> = [
    {
      title: "Situs",
      dataIndex: "id",
      width: 85,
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
      width: 210,
      render: (en: boolean, r) => (
        <Switch
          checked={en}
          disabled={busyId === r.id}
          checkedChildren="Aktif"
          unCheckedChildren="Nonaktif"
          onChange={(checked) => toggleChallenge(r.id, checked)}
        />
      ),
    },
    {
      title: "Dynamic Chaos",
      key: "chaos",
      width: 140,
      render: (_, r) =>
        r.chaos?.is_enabled ? (
          <Tag color="green">Aktif</Tag>
        ) : (
          <Tag>Nonaktif</Tag>
        ),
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
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={sites}
          pagination={false}
          scroll={{ x: 640 }}
        />
      </Card>

      <Card size="small" title="Riwayat Challenge, ACL & Waiting Room">
        <Tabs
          items={[
            {
              key: "challenge",
              label: `Challenge (${challengeLogs.length})`,
              children: (
                <Table
                  size="small"
                  rowKey={(_, i) => String(i)}
                  dataSource={challengeLogs}
                  columns={[{ title: "Log", render: (_, r) => <Text code>{JSON.stringify(r)}</Text> }]}
                />
              ),
            },
            {
              key: "acl",
              label: `Rate Limit (${aclLogs.length})`,
              children: (
                <Table
                  size="small"
                  rowKey={(_, i) => String(i)}
                  dataSource={aclLogs}
                  columns={[{ title: "Log", render: (_, r) => <Text code>{JSON.stringify(r)}</Text> }]}
                />
              ),
            },
            {
              key: "waiting",
              label: `Waiting Room (${waitingLogs.length})`,
              children: (
                <Table
                  size="small"
                  rowKey={(_, i) => String(i)}
                  dataSource={waitingLogs}
                  columns={[{ title: "Log", render: (_, r) => <Text code>{JSON.stringify(r)}</Text> }]}
                />
              ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
