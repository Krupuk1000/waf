"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  App as AntdApp,
  Button,
  Card,
  Col,
  Form,
  Input,
  Popconfirm,
  Row,
  Select,
  Space,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useWaf } from "@/context/WafContext";
import type {
  SafeLineIPGroup,
  SafeLinePolicy,
  SafeLineSkynetRule,
} from "@/lib/types";

const { Text } = Typography;

export default function RulesView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin } = useWaf();
  const [policies, setPolicies] = useState<SafeLinePolicy[]>([]);
  const [ipGroups, setIpGroups] = useState<SafeLineIPGroup[]>([]);
  const [semantics, setSemantics] = useState<Record<string, string>>({});
  const [skynet, setSkynet] = useState<{
    enabled: boolean;
    rules: SafeLineSkynetRule[];
  }>({ enabled: true, rules: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [blockIpInput, setBlockIpInput] = useState("");
  const [groupForm] = Form.useForm();
  const [policyForm] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/policies", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setPolicies(json.policies || []);
      setIpGroups(json.ipGroups || []);
      setSemantics(json.semantics || {});
      setSkynet(json.skynet || { enabled: true, rules: [] });
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Gagal memuat rule & policy"
      );
    } finally {
      setLoading(false);
    }
  }, [message]);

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
      const res = await fetch("/api/waf/policies", {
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

  const policyCols: ColumnsType<SafeLinePolicy> = [
    {
      title: "Aksi",
      dataIndex: "action",
      width: 95,
      render: (a: number) =>
        a === 0 ? <Tag color="green">IZINKAN</Tag> : <Tag color="red">BLOKIR</Tag>,
    },
    {
      title: "Nama Aturan",
      dataIndex: "name",
      render: (name: string, p) => (
        <div>
          <Text strong>{name}</Text>
          <div className="text-[11px] font-mono-num opacity-70">
            Hit: {p.req_count.toLocaleString("id-ID")} · {JSON.stringify(p.pattern)}
          </div>
        </div>
      ),
    },
    {
      title: "Status",
      dataIndex: "is_enabled",
      width: 100,
      render: (en: boolean, p) => (
        <Switch
          checked={en}
          disabled={busy}
          onChange={(checked) =>
            mutate(
              { op: "toggle-policy", id: p.id, enabled: checked },
              `Aturan "${p.name}" ${checked ? "diaktifkan" : "dinonaktifkan"}.`
            )
          }
        />
      ),
    },
    {
      title: "Hapus",
      key: "del",
      width: 90,
      render: (_, p) =>
        !p.builtin ? (
          <Popconfirm
            title={`Hapus aturan "${p.name}"?`}
            onConfirm={() =>
              mutate(
                { op: "delete-policy", id: p.id },
                `Aturan "${p.name}" dihapus.`
              )
            }
          >
            <Button size="small" danger>
              Hapus
            </Button>
          </Popconfirm>
        ) : (
          <Tag>Bawaan</Tag>
        ),
    },
  ];

  const skynetCols: ColumnsType<SafeLineSkynetRule> = [
    {
      title: "ID",
      dataIndex: "id",
      width: 90,
      render: (v: string) => <Text code>{v}</Text>,
    },
    { title: "Nama Aturan", dataIndex: "name" },
    { title: "Kategori", dataIndex: "attack_type_name", width: 170 },
    {
      title: "Mode",
      dataIndex: "mode",
      width: 95,
      render: (m: string) => <Tag color="orange">{m.toUpperCase()}</Tag>,
    },
  ];

  return (
    <Card size="small" title="Manajemen Aturan, Grup IP & Mesin Deteksi">
      <Tabs
        items={[
          {
            key: "ipgroups",
            label: "Grup IP & Blokir Cepat",
            children: (
              <Row gutter={[16, 16]}>
                <Col xs={24} lg={10} className="space-y-4">
                  <Card size="small" title="Blokir IP Cepat">
                    <Space.Compact style={{ width: "100%" }}>
                      <Input
                        value={blockIpInput}
                        onChange={(e) => setBlockIpInput(e.target.value)}
                        placeholder="45.148.10.22 atau 45.148.10.0/24"
                      />
                      <Button
                        type="primary"
                        danger
                        loading={busy}
                        onClick={async () => {
                          if (!blockIpInput.trim()) return;
                          await mutate(
                            { op: "block-ip", ip: blockIpInput.trim() },
                            `IP ${blockIpInput.trim()} diblokir.`
                          );
                          setBlockIpInput("");
                        }}
                      >
                        Blokir IP
                      </Button>
                    </Space.Compact>
                  </Card>

                  <Card size="small" title="Buat Grup IP Baru">
                    <Form
                      form={groupForm}
                      layout="vertical"
                      onFinish={async (vals) => {
                        await mutate(
                          {
                            op: "create-ipgroup",
                            comment: vals.comment,
                            ips: vals.ips || "",
                          },
                          `Grup IP "${vals.comment}" dibuat.`
                        );
                        groupForm.resetFields();
                      }}
                    >
                      <Form.Item
                        label="Nama Grup"
                        name="comment"
                        rules={[{ required: true, message: "Nama wajib diisi" }]}
                      >
                        <Input placeholder="Nama grup IP..." />
                      </Form.Item>
                      <Form.Item label="Daftar IP (Opsional)" name="ips">
                        <Input placeholder="Pisahkan dengan koma" />
                      </Form.Item>
                      <Button type="primary" htmlType="submit" loading={busy}>
                        Buat Grup IP
                      </Button>
                    </Form>
                  </Card>
                </Col>

                <Col xs={24} lg={14} className="space-y-3">
                  {ipGroups.map((g) => (
                    <Card
                      key={g.id}
                      size="small"
                      title={
                        <Space>
                          <Text code>#{g.id}</Text>
                          <span>{g.comment}</span>
                        </Space>
                      }
                      extra={
                        <Space>
                          <Text type="secondary" className="text-xs">
                            {g.ips?.length || g.total || 0} entri
                          </Text>
                          {!g.builtin && (
                            <Popconfirm
                              title={`Hapus Grup IP #${g.id}?`}
                              onConfirm={() =>
                                mutate(
                                  { op: "delete-ipgroup", id: g.id },
                                  `Grup IP #${g.id} dihapus.`
                                )
                              }
                            >
                              <Button size="small" danger>
                                Hapus
                              </Button>
                            </Popconfirm>
                          )}
                        </Space>
                      }
                    >
                      {g.ips && g.ips.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {g.ips.slice(0, 24).map((ip) => (
                            <Tag
                              key={ip}
                              closable={!g.builtin}
                              onClose={(e) => {
                                e.preventDefault();
                                mutate(
                                  { op: "unblock-ip", ip, groupId: g.id },
                                  `IP ${ip} dihapus dari grup #${g.id}.`
                                );
                              }}
                              className="m-0 font-mono-num whitespace-nowrap"
                              style={{ whiteSpace: "nowrap" }}
                            >
                              {ip}
                            </Tag>
                          ))}
                        </div>
                      ) : (
                        <Text type="secondary" className="text-xs">
                          Daftar dikelola internal oleh SafeLine atau belum ada entri.
                        </Text>
                      )}
                    </Card>
                  ))}
                </Col>
              </Row>
            ),
          },
          {
            key: "policies",
            label: "Aturan Kustom (Allow / Deny)",
            children: (
              <div className="space-y-4">
                <Form
                  form={policyForm}
                  layout="inline"
                  initialValues={{ field: "src_ip", action: 1 }}
                  onFinish={async (vals) => {
                    await mutate(
                      {
                        op: "create-policy",
                        name: vals.name,
                        action: vals.action,
                        field: vals.field,
                        operator: "eq",
                        value: vals.value,
                      },
                      `Aturan "${vals.name}" ditambahkan.`
                    );
                    policyForm.resetFields(["name", "value"]);
                  }}
                >
                  <Form.Item
                    name="name"
                    rules={[{ required: true, message: "Isi nama" }]}
                  >
                    <Input placeholder="Nama aturan..." />
                  </Form.Item>
                  <Form.Item name="field">
                    <Select
                      style={{ width: 145 }}
                      options={[
                        { value: "src_ip", label: "IP Sumber" },
                        { value: "uri_no_query", label: "URL Path" },
                        { value: "uri", label: "URL + Query" },
                        { value: "host", label: "Host" },
                      ]}
                    />
                  </Form.Item>
                  <Form.Item
                    name="value"
                    rules={[{ required: true, message: "Isi nilai" }]}
                  >
                    <Input placeholder="Nilai cocok..." />
                  </Form.Item>
                  <Form.Item name="action">
                    <Select
                      style={{ width: 110 }}
                      options={[
                        { value: 1, label: "Blokir" },
                        { value: 0, label: "Izinkan" },
                      ]}
                    />
                  </Form.Item>
                  <Form.Item>
                    <Button type="primary" htmlType="submit" loading={busy}>
                      Tambah Aturan
                    </Button>
                  </Form.Item>
                </Form>

                <Table
                  size="small"
                  rowKey="id"
                  loading={loading}
                  columns={policyCols}
                  dataSource={policies}
                  pagination={{ pageSize: 10 }}
                />
              </div>
            ),
          },
          {
            key: "semantics",
            label: "Modul Semantik Global",
            children: (
              <Row gutter={[12, 12]}>
                {Object.entries(semantics).map(([mod, mode]) => (
                  <Col xs={24} sm={12} md={8} lg={6} key={mod}>
                    <Card size="small">
                      <div className="flex items-center justify-between gap-2">
                        <Text code className="truncate">
                          {mod}
                        </Text>
                        <Select
                          size="small"
                          value={mode}
                          disabled={busy}
                          style={{ width: 105 }}
                          onChange={(val) =>
                            mutate(
                              {
                                op: "update-semantics",
                                semantics: { ...semantics, [mod]: val },
                              },
                              `Modul ${mod} diubah ke ${val}.`
                            )
                          }
                          options={[
                            { value: "default", label: "default" },
                            { value: "strict", label: "strict" },
                            { value: "balance", label: "balance" },
                            { value: "disable", label: "disable" },
                          ]}
                        />
                      </div>
                    </Card>
                  </Col>
                ))}
              </Row>
            ),
          },
          {
            key: "skynet",
            label: `Aturan Skynet (${skynet.rules.length})`,
            children: (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Text type="secondary" className="text-xs">
                    Proteksi virtual patching CVE &amp; rule bawaan SafeLine
                  </Text>
                  <Space>
                    <Text className="text-xs">Status Skynet:</Text>
                    <Switch
                      checked={skynet.enabled}
                      disabled={busy}
                      checkedChildren="Aktif"
                      unCheckedChildren="Nonaktif"
                      onChange={(checked) =>
                        mutate(
                          { op: "toggle-skynet", enable: checked },
                          `Skynet ${checked ? "diaktifkan" : "dinonaktifkan"}.`
                        )
                      }
                    />
                  </Space>
                </div>
                <Table
                  size="small"
                  rowKey="id"
                  columns={skynetCols}
                  dataSource={skynet.rules}
                  pagination={{ pageSize: 15 }}
                />
              </div>
            ),
          },
        ]}
      />
    </Card>
  );
}
