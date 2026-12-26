"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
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
import type { SafeLineACLRule } from "@/lib/types";

const { Text } = Typography;

interface HttpFloodSite {
  id: number;
  name: string;
  domains: string[];
  mode: number;
  acl_enabled: boolean;
  acls: SafeLineACLRule[];
}

export default function RateLimitView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin } = useWaf();
  const [sites, setSites] = useState<HttpFloodSite[]>([]);
  const [aclLogs, setAclLogs] = useState<any[]>([]);
  const [selectedSiteId, setSelectedSiteId] = useState<number>(11);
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
      const list: HttpFloodSite[] = json.sites || [];
      setSites(list);
      setAclLogs(json.aclLogs || []);
      if (list.length > 0 && !list.some((s) => s.id === selectedSiteId)) {
        setSelectedSiteId(list[0].id);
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
      return;
    }
    if (!userRole) {
      openLogin();
      return;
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
        message.error(json?.error || `HTTP ${res.status}`);
        return;
      }
      message.success(okMessage);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  const activeSite =
    sites.find((s) => s.id === selectedSiteId) || sites[0] || null;

  const columns: ColumnsType<SafeLineACLRule> = [
    {
      title: "Nama Aturan",
      dataIndex: "name",
      render: (name: string) => <Text strong>{name}</Text>,
    },
    {
      title: "Tipe",
      dataIndex: "type",
      width: 100,
      render: (t: string) => <Tag>{t}</Tag>,
    },
    {
      title: "Batas & Periode",
      key: "limit",
      render: (_, r) => (
        <Text code>
          {r.count} req / {r.period} dtk
        </Text>
      ),
    },
    {
      title: "Aksi & Durasi",
      key: "action",
      render: (_, r) => (
        <Space size="small">
          <Tag color={r.action === "block" ? "red" : "orange"}>{r.action}</Tag>
          <Text type="secondary" className="text-xs">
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
                siteId: activeSite?.id,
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
                    siteId: activeSite?.id,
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

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title="HTTP Flood — Rate Limiting (Pembatasan Frekuensi Akses)"
        extra={
          <Space>
            <Select
              value={selectedSiteId}
              style={{ minWidth: 220 }}
              onChange={(val) => {
                setSelectedSiteId(val);
                setEditingRule(null);
                form.resetFields();
              }}
              options={sites.map((s) => ({
                value: s.id,
                label: `Situs #${s.id} · ${s.domains[0] || s.name}`,
              }))}
            />
            <Button onClick={loadData} loading={loading}>
              Muat Ulang
            </Button>
          </Space>
        }
      >
        <Row gutter={[12, 12]}>
          {sites.map((s) => {
            const activeCount = s.acls.filter((a) => a.enabled).length;
            const selected = s.id === activeSite?.id;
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
                  style={
                    selected ? { borderColor: "#1677ff", borderWidth: 2 } : undefined
                  }
                >
                  <div className="flex items-center justify-between">
                    <Text code>Situs #{s.id}</Text>
                    <Tag color={activeCount > 0 ? "green" : "default"}>
                      {activeCount}/{s.acls.length} aktif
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

      <Card
        size="small"
        title={
          editingRule
            ? `Edit Aturan Rate Limiting (#${editingRule.id})`
            : `Tambah Aturan Rate Limiting — Situs #${activeSite?.id ?? selectedSiteId}`
        }
        extra={
          editingRule ? (
            <Button
              size="small"
              onClick={() => {
                setEditingRule(null);
                form.resetFields();
              }}
            >
              Batal Edit
            </Button>
          ) : null
        }
      >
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
              await mutate(
                {
                  op: "acl-update",
                  siteId: activeSite?.id ?? selectedSiteId,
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
              setEditingRule(null);
              form.resetFields();
            } else {
              await mutate(
                {
                  op: "acl-create",
                  siteId: activeSite?.id ?? selectedSiteId,
                  name: vals.name,
                  type: vals.type,
                  period: vals.period,
                  count: vals.count,
                  block_min: vals.block_min,
                  action: vals.action,
                },
                `Aturan "${vals.name}" ditambahkan.`
              );
              form.resetFields(["name"]);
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
                    { value: "status", label: "Frekuensi Error" },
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
        title={`Daftar Aturan Rate Limiting — Situs #${activeSite?.id ?? selectedSiteId}`}
      >
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={activeSite?.acls || []}
          pagination={false}
          scroll={{ x: 640 }}
        />
      </Card>

      <Card size="small" title={`Riwayat Pemicuan Rate Limiting (${aclLogs.length})`}>
        <Table
          size="small"
          rowKey={(_, idx) => String(idx)}
          dataSource={aclLogs}
          pagination={{ pageSize: 10 }}
          columns={[
            {
              title: "Detail Log Rate Limit",
              render: (_, r) => <Text code>{JSON.stringify(r)}</Text>,
            },
          ]}
        />
      </Card>
    </div>
  );
}
