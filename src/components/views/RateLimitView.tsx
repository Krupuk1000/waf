"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Col,
  Form,
  Input,
  InputNumber,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useWaf } from "@/context/WafContext";
import { formatWibDateTime } from "@/lib/formatTime";
import type { SafeLineACLRule } from "@/lib/types";

const { Text } = Typography;

interface HttpFloodSite {
  id: number;
  name: string;
  domains: string[];
  mode: number;
  acl_enabled: boolean;
  use_global?: boolean;
  acls: SafeLineACLRule[];
}

interface AclLogItem {
  id?: number;
  ip?: string;
  period?: number;
  count?: number;
  denied_count?: number;
  created_at?: string;
  country?: string;
  city?: string;
  reason?: string;
  result?: string;
  site_id?: number;
  site_server_names?: string[];
  site_comment?: string;
  block_min?: number;
  status?: number;
  valid_before?: string;
}

const RULE_TYPE_LABELS: Record<string, { label: string; color: string }> = {
  req: { label: "Frekuensi Akses", color: "blue" },
  attack: { label: "Frekuensi Serangan", color: "red" },
  error: { label: "Frekuensi Error", color: "orange" },
};

export default function RateLimitView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin, fetchData } = useWaf();
  const [globalAcls, setGlobalAcls] = useState<SafeLineACLRule[]>([]);
  const [sites, setSites] = useState<HttpFloodSite[]>([]);
  const [aclLogs, setAclLogs] = useState<AclLogItem[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [editingRule, setEditingRule] = useState<SafeLineACLRule | null>(null);
  const [form] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/http-flood", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setGlobalAcls(json.globalAcls || []);
      const list: HttpFloodSite[] = json.sites || [];
      setSites(list);
      setAclLogs(json.aclLogs || []);
      if (
        selectedSiteId !== 0 &&
        list.length > 0 &&
        !list.some((s) => s.id === selectedSiteId)
      ) {
        setSelectedSiteId(0);
      }
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Gagal memuat Rate Limiting"
      );
    } finally {
      setLoading(false);
    }
  }, [message, selectedSiteId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const mutate = async (payload: Record<string, unknown>, okMessage: string) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return false;
    }
    if (!userRole) {
      openLogin();
      return false;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        message.error(
          json?.detail
            ? `${json?.error || "Gagal"}: ${json.detail}`
            : json?.error || `HTTP ${res.status}`
        );
        return false;
      }
      message.success(okMessage);
      await loadData();
      fetchData(true, false);
      return true;
    } finally {
      setBusy(false);
    }
  };

  const activeSite =
    selectedSiteId === 0
      ? null
      : sites.find((s) => s.id === selectedSiteId) || null;
  const activeRules = selectedSiteId === 0 ? globalAcls : activeSite?.acls || [];
  const activeTitle =
    selectedSiteId === 0
      ? "Global (Semua Situs Mengikuti Global)"
      : `Situs #${activeSite?.id ?? selectedSiteId} · ${activeSite?.domains[0] || activeSite?.name || ""}`;

  const columns: ColumnsType<SafeLineACLRule> = [
    {
      title: "Nama Aturan",
      dataIndex: "name",
      render: (name: string, r) => (
        <Space size={6}>
          <Text strong>{name}</Text>
          {r.built_in && <Tag className="m-0">Bawaan</Tag>}
        </Space>
      ),
    },
    {
      title: "Tipe",
      dataIndex: "type",
      width: 155,
      render: (t: string) => {
        const meta = RULE_TYPE_LABELS[t] || { label: t, color: "default" };
        return <Tag color={meta.color}>{meta.label}</Tag>;
      },
    },
    {
      title: "Batas & Periode",
      key: "limit",
      width: 155,
      render: (_, r) => (
        <Text code className="whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {r.count} req / {r.period} dtk
        </Text>
      ),
    },
    {
      title: "Aksi & Durasi",
      key: "action",
      width: 185,
      render: (_, r) => (
        <Space size="small" style={{ whiteSpace: "nowrap" }}>
          <Tag color={r.action === "block" ? "red" : "orange"} className="m-0">
            {r.action === "block" ? "Blokir" : "Challenge"}
          </Tag>
          <Text type="secondary" className="text-xs whitespace-nowrap">
            {r.block_min} mnt
          </Text>
        </Space>
      ),
    },
    {
      title: "Status",
      dataIndex: "enabled",
      width: 90,
      render: (en: boolean, r) => (
        <Switch
          checked={en}
          disabled={busy}
          onChange={(checked) =>
            mutate(
              {
                op: "acl-toggle",
                siteId: selectedSiteId,
                aclId: r.id,
                enabled: checked,
              },
              `Rate Limit "${r.name}" ${checked ? "diaktifkan" : "dinonaktifkan"}.`
            )
          }
        />
      ),
    },
    {
      title: "Aksi",
      key: "ops",
      width: 140,
      render: (_, r) => (
        <Space size="small">
          <Button
            size="small"
            onClick={() => {
              setEditingRule(r);
              form.setFieldsValue({
                name: r.name,
                type: r.type,
                period: r.period,
                count: r.count,
                block_min: r.block_min,
                action: r.action,
              });
            }}
          >
            Edit
          </Button>
          {!r.built_in && (
            <Popconfirm
              title={`Hapus aturan "${r.name}"?`}
              onConfirm={() =>
                mutate(
                  {
                    op: "acl-delete",
                    siteId: selectedSiteId,
                    aclId: r.id,
                  },
                  `Aturan "${r.name}" dihapus.`
                )
              }
            >
              <Button size="small" danger>
                Hapus
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ];

  const logCols: ColumnsType<AclLogItem> = [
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
      key: "site_reason",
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
      title: "Hasil",
      dataIndex: "result",
      width: 170,
      render: (res?: string, r?: AclLogItem) => {
        const active = r?.status === 1;
        return (
          <Space size={4} style={{ whiteSpace: "nowrap" }}>
            <Tag color={active ? "red" : "default"} className="m-0 whitespace-nowrap">
              {active ? `${res || "Diblokir"} (${r?.block_min ?? 0} mnt)` : "Selesai"}
            </Tag>
          </Space>
        );
      },
    },
    {
      title: "Aksi",
      key: "relieve",
      width: 130,
      render: (_, r) =>
        r.status === 1 && r.id ? (
          <Popconfirm
            title={`Lepas blokir rate limit untuk ${r.ip || "IP ini"}?`}
            onConfirm={() =>
              mutate(
                {
                  op: "acl-relieve",
                  siteId: r.site_id ?? 0,
                  aclLogId: r.id,
                  ip: r.ip,
                },
                `Blokir rate limit untuk ${r.ip || `#${r.id}`} berhasil dilepas.`
              )
            }
          >
            <Button size="small" type="primary" ghost disabled={busy}>
              Lepas Blokir
            </Button>
          </Popconfirm>
        ) : (
          <Text type="secondary" className="text-xs whitespace-nowrap">
            Nonaktif
          </Text>
        ),
    },
  ];

  const globalActiveCount = globalAcls.filter((a) => a.enabled).length;

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title="HTTP Flood — Rate Limiting (Pembatasan Frekuensi Akses)"
        extra={
          <Space wrap>
            <Select
              value={selectedSiteId}
              style={{ minWidth: 250 }}
              onChange={(val) => {
                setSelectedSiteId(val);
                setEditingRule(null);
                form.resetFields();
              }}
              options={[
                {
                  value: 0,
                  label: "Global (#0) · Berlaku ke Situs Default",
                },
                ...sites.map((s) => ({
                  value: s.id,
                  label: `Situs #${s.id} · ${s.domains[0] || s.name}`,
                })),
              ]}
            />
            <Button onClick={loadData} loading={loading}>
              Muat Ulang
            </Button>
          </Space>
        }
      >
        <Row gutter={[12, 12]}>
          <Col xs={24} sm={12} xl={6}>
            <Card
              size="small"
              hoverable
              onClick={() => {
                setSelectedSiteId(0);
                setEditingRule(null);
                form.resetFields();
              }}
              style={{
                borderLeft: `4px solid ${globalActiveCount > 0 ? "#52c41a" : "#d9d9d9"}`,
                ...(selectedSiteId === 0
                  ? { borderColor: "#1677ff", borderWidth: 2 }
                  : {}),
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <Tag color="blue" className="m-0">
                  Global (#0)
                </Tag>
                <Tag color={globalActiveCount > 0 ? "green" : "default"} className="m-0">
                  {globalActiveCount > 0
                    ? `${globalActiveCount}/${globalAcls.length} aktif`
                    : "Nonaktif"}
                </Tag>
              </div>
              <div className="mt-1 font-medium truncate">
                Aturan Default Semua Situs
              </div>
            </Card>
          </Col>

          {sites.map((s) => {
            const selected = s.id === selectedSiteId;
            return (
              <Col xs={24} sm={12} xl={6} key={s.id}>
                <Card
                  size="small"
                  hoverable
                  onClick={() => {
                    setSelectedSiteId(s.id);
                    setEditingRule(null);
                    form.resetFields();
                  }}
                  style={{
                    borderLeft: `4px solid ${s.acl_enabled ? "#52c41a" : "#d9d9d9"}`,
                    ...(selected
                      ? { borderColor: "#1677ff", borderWidth: 2 }
                      : {}),
                  }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <Space size={4}>
                      <Text code>#{s.id}</Text>
                      <Tag
                        color={s.use_global ? "blue" : "purple"}
                        className="m-0"
                      >
                        {s.use_global ? "Global" : "Kustom"}
                      </Tag>
                    </Space>
                    <Tag color={s.acl_enabled ? "green" : "default"} className="m-0">
                      {s.acl_enabled ? "Rate Limit Aktif" : "Nonaktif"}
                    </Tag>
                  </div>
                  <div className="mt-1 font-medium truncate">
                    {s.domains[0] || s.name}
                  </div>
                </Card>
              </Col>
            );
          })}
        </Row>
      </Card>

      {selectedSiteId > 0 && activeSite?.use_global && (
        <Alert
          type="info"
          showIcon
          message={`Situs #${selectedSiteId} saat ini mengikuti aturan Global (#0)`}
          description="Mengaktifkan atau mengedit aturan di situs ini akan otomatis mengalihkannya ke konfigurasi Kustom Per-Situs sehingga langsung berlaku di SafeLine."
        />
      )}

      <Card
        size="small"
        title={
          editingRule
            ? `Edit Aturan Rate Limiting (#${editingRule.id}) — ${activeTitle}`
            : `Tambah Aturan Kustom — ${activeTitle}`
        }
        extra={
          <Space size="small">
            {selectedSiteId > 0 && activeSite && !activeSite.use_global && (
              <Popconfirm
                title={`Kembalikan Situs #${selectedSiteId} ke aturan Global?`}
                onConfirm={() =>
                  mutate(
                    { op: "acl-use-global", siteId: selectedSiteId },
                    `Situs #${selectedSiteId} dikembalikan mengikuti aturan Global.`
                  )
                }
              >
                <Button size="small">Ikuti Global</Button>
              </Popconfirm>
            )}
            {editingRule && (
              <Button
                size="small"
                onClick={() => {
                  setEditingRule(null);
                  form.resetFields();
                }}
              >
                Batal Edit
              </Button>
            )}
          </Space>
        }
      >
        {!editingRule && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="Pengaturan di SafeLine Community Edition"
            description="Mengaktifkan & mengubah batas 3 aturan bawaan (Frekuensi Akses, Serangan, Error) berfungsi penuh di Global maupun per situs. Penambahan aturan baru tambahan membutuhkan lisensi SafeLine Pro/Business."
          />
        )}

        <Form
          form={form}
          layout="vertical"
          initialValues={{
            type: "req",
            period: 10,
            count: 100,
            block_min: 30,
            action: "block",
          }}
          onFinish={async (vals) => {
            if (editingRule) {
              const ok = await mutate(
                {
                  op: "acl-update",
                  siteId: selectedSiteId,
                  aclId: editingRule.id,
                  name: vals.name,
                  period: vals.period,
                  count: vals.count,
                  block_min: vals.block_min,
                  action: vals.action,
                  enabled: editingRule.enabled,
                },
                `Aturan "${vals.name}" diperbarui.`
              );
              if (ok) {
                setEditingRule(null);
                form.resetFields();
              }
            } else {
              const ok = await mutate(
                {
                  op: "acl-create",
                  siteId: selectedSiteId,
                  name: vals.name,
                  type: vals.type,
                  period: vals.period,
                  count: vals.count,
                  block_min: vals.block_min,
                  action: vals.action,
                },
                `Aturan "${vals.name}" ditambahkan.`
              );
              if (ok) form.resetFields(["name"]);
            }
          }}
        >
          <Row gutter={12}>
            <Col xs={24} sm={12} lg={6}>
              <Form.Item
                label="Nama Aturan"
                name="name"
                rules={[{ required: true, message: "Wajib diisi" }]}
              >
                <Input placeholder="Contoh: Batas Flood API" />
              </Form.Item>
            </Col>
            <Col xs={12} sm={6} lg={4}>
              <Form.Item label="Tipe Pemicu" name="type">
                <Select
                  disabled={Boolean(editingRule)}
                  options={[
                    { value: "req", label: "Frekuensi Akses" },
                    { value: "attack", label: "Frekuensi Serangan" },
                    { value: "error", label: "Frekuensi Error" },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={6} lg={3}>
              <Form.Item label="Periode (Dtk)" name="period">
                <InputNumber min={1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12} sm={6} lg={3}>
              <Form.Item label="Maks Request" name="count">
                <InputNumber min={1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12} sm={6} lg={3}>
              <Form.Item label="Aksi" name="action">
                <Select
                  options={[
                    { value: "block", label: "Blokir" },
                    { value: "challenge_v1", label: "Challenge" },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={6} lg={2}>
              <Form.Item label="Durasi (Mnt)" name="block_min">
                <InputNumber min={1} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
            <Col xs={12} sm={6} lg={3} className="flex items-end">
              <Form.Item style={{ width: "100%" }}>
                <Button type="primary" htmlType="submit" block loading={busy}>
                  {editingRule ? "Simpan" : "Tambah"}
                </Button>
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Card>

      <Card
        size="small"
        title={`Daftar Aturan Rate Limiting — ${activeTitle}`}
      >
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={activeRules}
          pagination={false}
          scroll={{ x: "max-content" }}
        />
      </Card>

      <Card size="small" title={`Riwayat Pemicuan Rate Limiting (${aclLogs.length})`}>
        <Table
          size="small"
          rowKey={(r, idx) => String(r.id ?? idx)}
          columns={logCols}
          dataSource={aclLogs}
          scroll={{ x: "max-content" }}
          pagination={{ pageSize: 10 }}
        />
      </Card>
    </div>
  );
}
