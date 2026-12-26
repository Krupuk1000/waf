"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  App as AntdApp,
  Button,
  Card,
  Col,
  Form,
  InputNumber,
  Row,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import { useWaf } from "@/context/WafContext";
import type { SafeLineWaitingConfig } from "@/lib/types";

const { Text } = Typography;

interface WaitingSiteItem {
  id: number;
  name: string;
  domains: string[];
  waiting: SafeLineWaitingConfig | null;
}

export default function WaitingRoomView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin } = useWaf();
  const [sites, setSites] = useState<WaitingSiteItem[]>([]);
  const [waitingLogs, setWaitingLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<
    Record<
      number,
      {
        is_enabled: boolean;
        max_concurrent: number;
        max_waiting: number;
        session_timeout: number;
      }
    >
  >({});

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/http-flood", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      const list: WaitingSiteItem[] = json.sites || [];
      setSites(list);
      setWaitingLogs(json.waitingLogs || []);
      const nextDrafts: typeof drafts = {};
      for (const s of list) {
        nextDrafts[s.id] = {
          is_enabled: Boolean(s.waiting?.is_enabled),
          max_concurrent: Number(s.waiting?.max_concurrent || 5),
          max_waiting: Number(s.waiting?.max_waiting || 0),
          session_timeout: Number(s.waiting?.session_timeout || 3),
        };
      }
      setDrafts(nextDrafts);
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

  const saveSiteWaiting = async (siteId: number, overrideEnabled?: boolean) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!userRole) {
      openLogin();
      return;
    }
    const d = drafts[siteId];
    if (!d) return;

    setBusyId(siteId);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "waiting",
          siteId,
          is_enabled:
            overrideEnabled !== undefined ? overrideEnabled : d.is_enabled,
          max_concurrent: d.max_concurrent,
          max_waiting: d.max_waiting,
          session_timeout: d.session_timeout,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        message.error(json?.error || `HTTP ${res.status}`);
        return;
      }
      message.success(`Waiting Room Situs #${siteId} disimpan.`);
      await loadData();
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title="HTTP Flood — Waiting Room (Antrean Virtual Pengunjung)"
        extra={
          <Button onClick={loadData} loading={loading}>
            Muat Ulang
          </Button>
        }
      >
        <Text type="secondary" className="text-xs">
          Mengatur batas pengguna bersamaan, kapasitas antrean, dan timeout sesi
          per situs saat lonjakan trafik tinggi.
        </Text>
      </Card>

      <Row gutter={[16, 16]}>
        {sites.map((s) => {
          const d = drafts[s.id] || {
            is_enabled: false,
            max_concurrent: 5,
            max_waiting: 0,
            session_timeout: 3,
          };
          return (
            <Col xs={24} xl={12} key={s.id}>
              <Card
                size="small"
                title={
                  <span>
                    <Text code className="mr-2">
                      #{s.id}
                    </Text>
                    {s.name}
                  </span>
                }
                extra={
                  <Switch
                    checked={d.is_enabled}
                    disabled={busyId === s.id}
                    checkedChildren="Aktif"
                    unCheckedChildren="Nonaktif"
                    onChange={(checked) => saveSiteWaiting(s.id, checked)}
                  />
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
                      <Form.Item label="Maks Bersamaan" style={{ marginBottom: 8 }}>
                        <InputNumber
                          min={1}
                          style={{ width: "100%" }}
                          value={d.max_concurrent}
                          onChange={(val) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [s.id]: { ...d, max_concurrent: Number(val || 1) },
                            }))
                          }
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Maks Antrean (0=Unl)" style={{ marginBottom: 8 }}>
                        <InputNumber
                          min={0}
                          style={{ width: "100%" }}
                          value={d.max_waiting}
                          onChange={(val) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [s.id]: { ...d, max_waiting: Number(val || 0) },
                            }))
                          }
                        />
                      </Form.Item>
                    </Col>
                    <Col span={8}>
                      <Form.Item label="Timeout (Menit)" style={{ marginBottom: 8 }}>
                        <InputNumber
                          min={1}
                          style={{ width: "100%" }}
                          value={d.session_timeout}
                          onChange={(val) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [s.id]: { ...d, session_timeout: Number(val || 1) },
                            }))
                          }
                        />
                      </Form.Item>
                    </Col>
                  </Row>
                </Form>
                <div className="flex justify-end">
                  <Button
                    type="primary"
                    size="small"
                    loading={busyId === s.id}
                    onClick={() => saveSiteWaiting(s.id)}
                  >
                    Simpan Pengaturan
                  </Button>
                </div>
              </Card>
            </Col>
          );
        })}
      </Row>

      <Card size="small" title={`Log Aktivasi Waiting Room (${waitingLogs.length})`}>
        <Table
          size="small"
          rowKey={(_, idx) => String(idx)}
          dataSource={waitingLogs}
          pagination={{ pageSize: 10 }}
          columns={[
            {
              title: "Detail Log Waiting Room",
              render: (_, r) => <Text code>{JSON.stringify(r)}</Text>,
            },
          ]}
        />
      </Card>
    </div>
  );
}
