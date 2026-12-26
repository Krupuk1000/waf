"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  App as AntdApp,
  Button,
  Card,
  Col,
  Form,
  Input,
  Row,
  Space,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { DownloadOutlined } from "@ant-design/icons";
import { useWaf } from "@/context/WafContext";
import { formatWibDateTime } from "@/lib/formatTime";
import type { AuditEntry } from "@/lib/types";

const { Text } = Typography;

export default function ReportsView() {
  const { message } = AntdApp.useApp();
  const { windowRange, userRole } = useWaf();
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [reportPreview, setReportPreview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [auditRes, setRes, repRes] = await Promise.all([
        fetch("/api/waf/audit", { cache: "no-store" }),
        fetch("/api/waf/settings", { cache: "no-store" }),
        fetch(`/api/waf/reports?window=${windowRange}`, { cache: "no-store" }),
      ]);
      if (auditRes.ok) {
        const a = await auditRes.json();
        setAuditEntries(a.entries || []);
      }
      if (setRes.ok) {
        const s = await setRes.json();
        form.setFieldsValue(s);
      }
      if (repRes.ok) {
        setReportPreview(await repRes.json());
      }
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Gagal memuat data laporan"
      );
    } finally {
      setLoading(false);
    }
  }, [windowRange, form, message]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSave = async (values: any) => {
    if (userRole !== "admin") {
      message.warning("Hanya Admin yang dapat mengubah pengaturan alert.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/waf/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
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
      message.success("Pengaturan alert Telegram/Webhook disimpan.");
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const handleTestAlert = async () => {
    if (userRole !== "admin") {
      message.warning("Hanya Admin yang dapat menguji alert.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/waf/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ testAlert: true }),
      });
      const json = await res.json();
      if (res.ok) message.success("Notifikasi uji berhasil dikirim.");
      else message.error(json?.error || "Gagal mengirim uji alert");
      await loadAll();
    } finally {
      setSaving(false);
    }
  };

  const auditCols: ColumnsType<AuditEntry> = [
    {
      title: "Waktu (WIB)",
      dataIndex: "timestamp",
      width: 185,
      render: (ts: string) => (
        <Text code className="text-xs whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {formatWibDateTime(ts)}
        </Text>
      ),
    },
    {
      title: "Pelaku",
      dataIndex: "actor",
      width: 110,
      render: (a: string) => <Tag color="blue">{a}</Tag>,
    },
    {
      title: "Aksi",
      dataIndex: "action",
      width: 180,
      render: (a: string) => <Tag color="orange">{a}</Tag>,
    },
    {
      title: "Target",
      dataIndex: "target",
      width: 175,
      render: (t: string) => (
        <Text code className="whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {t}
        </Text>
      ),
    },
    { title: "Keterangan", dataIndex: "detail" },
  ];

  return (
    <div className="space-y-4">
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={12}>
          <Card
            size="small"
            title={`Laporan Keamanan Eksekutif (${windowRange})`}
            extra={
              <Space size="small">
                <Button onClick={loadAll} loading={loading}>
                  Muat Ulang
                </Button>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  href={`/api/waf/reports?window=${windowRange}&format=markdown`}
                >
                  Unduh (.md)
                </Button>
              </Space>
            }
          >
            <Text type="secondary" className="block text-xs mb-3">
              Referensi Kepatuhan IKASANDI BSSN 2026 — Proteksi #7 WAF
            </Text>

            {reportPreview && (
              <div className="space-y-3">
                <Row gutter={12}>
                  <Col span={12}>
                    <Statistic
                      title="Total Akses"
                      value={Number(reportPreview.summary?.totalAccess || 0)}
                    />
                  </Col>
                  <Col span={12}>
                    <Statistic
                      title="Deteksi SafeLine"
                      value={Number(reportPreview.summary?.safelineAttacks || 0)}
                      valueStyle={{ color: "#d46b08" }}
                    />
                  </Col>
                </Row>

                <Table
                  size="small"
                  loading={loading}
                  pagination={false}
                  rowKey="ruleId"
                  dataSource={(reportPreview.topAttackTypes || []).slice(0, 5)}
                  columns={[
                    { title: "Kategori", dataIndex: "label" },
                    {
                      title: "Jumlah",
                      dataIndex: "count",
                      align: "right",
                      width: 80,
                    },
                  ]}
                />
              </div>
            )}
          </Card>
        </Col>

        <Col xs={24} lg={12}>
          <Card size="small" title="Notifikasi Alert Telegram & Webhook">
            <Form form={form} layout="vertical" onFinish={handleSave}>
              <Form.Item
                label="Aktifkan Notifikasi Telegram Bot"
                name="telegramEnabled"
                valuePropName="checked"
              >
                <Switch />
              </Form.Item>

              <Row gutter={12}>
                <Col span={12}>
                  <Form.Item label="Token Bot Telegram" name="telegramBotToken">
                    <Input.Password placeholder="123456:ABC..." />
                  </Form.Item>
                </Col>
                <Col span={12}>
                  <Form.Item label="ID Chat Telegram" name="telegramChatId">
                    <Input placeholder="1070134979" />
                  </Form.Item>
                </Col>
              </Row>

              <Form.Item label="URL Webhook (Opsional)" name="webhookUrl">
                <Input placeholder="https://..." />
              </Form.Item>

              <Space>
                <Button type="primary" htmlType="submit" loading={saving}>
                  Simpan Pengaturan
                </Button>
                <Button onClick={handleTestAlert} loading={saving}>
                  Kirim Uji Alert
                </Button>
              </Space>
            </Form>
          </Card>
        </Col>
      </Row>

      <Card size="small" title="Log Audit Aktivitas Admin">
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          columns={auditCols}
          dataSource={auditEntries}
          scroll={{ x: "max-content" }}
          pagination={{ pageSize: 15 }}
        />
      </Card>
    </div>
  );
}
