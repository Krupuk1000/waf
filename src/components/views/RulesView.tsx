"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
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

const SEMANTIC_MODULE_LABELS: Record<string, string> = {
  m_sqli: "Injeksi SQL (SQLi)",
  m_xss: "Cross-Site Scripting (XSS)",
  m_file_upload: "Unggahan Berkas Berbahaya",
  m_file_include: "File Inclusion (LFI/RFI)",
  m_cmd_injection: "Injeksi Perintah OS",
  m_java: "Injeksi Kode Java",
  m_java_unserialize: "Deserialisasi Java",
  m_php_code_injection: "Injeksi Kode PHP",
  m_php_unserialize: "Deserialisasi PHP",
  m_asp_code_injection: "Injeksi Kode ASP",
  m_ssti: "Template Injection (SSTI)",
  m_csrf: "Pelanggaran CSRF",
  m_ssrf: "SSRF",
  m_http: "Anomali Protokol HTTP",
  m_rule: "Aturan Kustom",
  m_response: "Inspeksi Respons",
  m_scanner: "Pemindai Kerentanan",
};

const SEMANTIC_MODE_OPTIONS = [
  { value: "default", label: "Seimbang (default)" },
  { value: "strict", label: "Ketat (strict)" },
  { value: "dry_run", label: "Pantau (dry_run)" },
  { value: "disable", label: "Nonaktif (disable)" },
];

const OPERATOR_OPTIONS_BY_FIELD: Record<
  string,
  Array<{ value: string; label: string }>
> = {
  src_ip: [
    { value: "eq", label: "IP Sama Persis (eq)" },
    { value: "cidr", label: "Subnet CIDR (cidr)" },
    { value: "not_eq", label: "Kecuali IP (not_eq)" },
  ],
  uri_no_query: [
    { value: "eq", label: "Path Sama Persis (eq)" },
    { value: "prefix", label: "Awalan Path (prefix)" },
    { value: "has", label: "Mengandung (has)" },
    { value: "re", label: "Regex (re)" },
  ],
  uri: [
    { value: "eq", label: "URL Sama Persis (eq)" },
    { value: "prefix", label: "Awalan URL (prefix)" },
    { value: "has", label: "Mengandung (has)" },
    { value: "re", label: "Regex (re)" },
  ],
  host: [
    { value: "eq", label: "Host Sama Persis (eq)" },
    { value: "match", label: "Wildcard (match)" },
    { value: "has", label: "Mengandung (has)" },
  ],
};

function formatPatternText(
  pattern: SafeLinePolicy["pattern"],
  groupMap: Map<number, string>
): string {
  if (!Array.isArray(pattern) || pattern.length === 0) return "-";
  return pattern
    .map((group) =>
      group
        .map((c) => {
          const vals = Array.isArray(c.v) ? c.v : [];
          if (c.k === "src_ip" && (c.op === "in" || c.op === "not_in")) {
            const names = vals.map(
              (id) => groupMap.get(Number(id)) || `Grup #${id}`
            );
            const sym = c.op === "not_in" ? "∉" : "∈";
            return `IP Sumber ${sym} ${names.join(", ")}`;
          }
          return `${c.k} ${c.op} ${vals.join(", ")}`;
        })
        .join(" DAN ")
    )
    .join(" ATAU ");
}

export default function RulesView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin } = useWaf();
  const [policies, setPolicies] = useState<SafeLinePolicy[]>([]);
  const [ipGroups, setIpGroups] = useState<SafeLineIPGroup[]>([]);
  const [semantics, setSemantics] = useState<Record<string, string>>({});
  const [skynet, setSkynet] = useState<{
    enabled: boolean;
    rules: SafeLineSkynetRule[];
  }>({ enabled: false, rules: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [blockIpInput, setBlockIpInput] = useState("");
  const [appendInputs, setAppendInputs] = useState<Record<number, string>>({});
  const [skynetQuery, setSkynetQuery] = useState("");
  const [selectedField, setSelectedField] = useState<string>("src_ip");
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
      setSkynet(json.skynet || { enabled: false, rules: [] });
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
      return false;
    }
    if (!userRole) {
      openLogin();
      return false;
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
        message.error(
          json?.detail
            ? `${json?.error || "Gagal"}: ${json.detail}`
            : json?.error || `HTTP ${res.status}`
        );
        return false;
      }
      message.success(okMessage);
      await loadData();
      return true;
    } finally {
      setBusy(false);
    }
  };

  const groupNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const g of ipGroups) map.set(g.id, `#${g.id} ${g.comment}`);
    return map;
  }, [ipGroups]);

  const filteredSkynetRules = useMemo(() => {
    const q = skynetQuery.trim().toLowerCase();
    if (!q) return skynet.rules;
    return skynet.rules.filter((r) =>
      `${r.id} ${r.name} ${r.attack_type_name}`.toLowerCase().includes(q)
    );
  }, [skynet.rules, skynetQuery]);

  const policyCols: ColumnsType<SafeLinePolicy> = [
    {
      title: "Aksi",
      dataIndex: "action",
      width: 95,
      render: (a: number) =>
        a === 0 ? <Tag color="green">IZINKAN</Tag> : <Tag color="red">BLOKIR</Tag>,
    },
    {
      title: "Nama Aturan & Kondisi",
      dataIndex: "name",
      render: (name: string, p) => (
        <div>
          <Space size={6}>
            <Text strong>{name}</Text>
            {p.builtin && <Tag className="m-0">Bawaan</Tag>}
          </Space>
          <div className="text-[11px] font-mono-num opacity-75 mt-0.5">
            Hit: {p.req_count.toLocaleString("id-ID")} ·{" "}
            {formatPatternText(p.pattern, groupNameMap)}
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
      width: 110,
      render: (m: string) => {
        const lower = (m || "").toLowerCase();
        const color =
          lower === "deny"
            ? "red"
            : lower === "dry_run"
            ? "orange"
            : "default";
        const label =
          lower === "deny"
            ? "BLOKIR"
            : lower === "dry_run"
            ? "PANTAU"
            : "NONAKTIF";
        return <Tag color={color}>{label}</Tag>;
      },
    },
  ];

  const applyBatchSemantics = (mode: string) => {
    const next = { ...semantics };
    for (const key of Object.keys(next)) {
      if (key === "m_scanner" || key === "m_response") continue;
      next[key] = mode;
    }
    return mutate(
      { op: "update-semantics", semantics: next },
      `Seluruh modul semantik utama diubah ke ${mode}.`
    );
  };

  return (
    <Card size="small" title="Manajemen Aturan, Grup IP & Mesin Deteksi">
      <Tabs
        items={[
          {
            key: "ipgroups",
            label: `Grup IP & Blokir Cepat (${ipGroups.length})`,
            children: (
              <Row gutter={[16, 16]}>
                <Col xs={24} lg={10} className="space-y-4">
                  <Card size="small" title="Blokir IP Cepat">
                    <Space.Compact style={{ width: "100%" }}>
                      <Input
                        value={blockIpInput}
                        onChange={(e) => setBlockIpInput(e.target.value)}
                        onPressEnter={async () => {
                          if (!blockIpInput.trim()) return;
                          const ok = await mutate(
                            { op: "block-ip", ip: blockIpInput.trim() },
                            `IP ${blockIpInput.trim()} diblokir.`
                          );
                          if (ok) setBlockIpInput("");
                        }}
                        placeholder="45.148.10.22 atau 45.148.10.0/24"
                      />
                      <Button
                        type="primary"
                        danger
                        loading={busy}
                        onClick={async () => {
                          if (!blockIpInput.trim()) {
                            message.warning("Masukkan alamat IPv4 atau CIDR.");
                            return;
                          }
                          const ok = await mutate(
                            { op: "block-ip", ip: blockIpInput.trim() },
                            `IP ${blockIpInput.trim()} diblokir.`
                          );
                          if (ok) setBlockIpInput("");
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
                        const ok = await mutate(
                          {
                            op: "create-ipgroup",
                            comment: vals.comment,
                            ips: vals.ips || "",
                          },
                          `Grup IP "${vals.comment}" dibuat.`
                        );
                        if (ok) groupForm.resetFields();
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
                        <Input placeholder="Pisahkan dengan koma, misal 1.2.3.4, 5.6.7.0/24" />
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
                          {g.builtin && <Tag className="m-0">Bawaan</Tag>}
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
                          {g.ips.slice(0, 50).map((ip) => (
                            <Tag
                              key={ip}
                              color={g.comment.includes("Blocklist") ? "red" : "blue"}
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
                          {g.ips.length > 50 && (
                            <Text type="secondary" className="text-xs">
                              +{g.ips.length - 50} entri lainnya
                            </Text>
                          )}
                        </div>
                      ) : (
                        <Text type="secondary" className="text-xs">
                          Daftar dikelola internal oleh SafeLine atau belum ada entri.
                        </Text>
                      )}

                      {!g.builtin && (
                        <div className="mt-3 pt-2 border-t border-gray-500/15">
                          <Space.Compact size="small" style={{ width: "100%", maxWidth: 340 }}>
                            <Input
                              value={appendInputs[g.id] || ""}
                              onChange={(e) =>
                                setAppendInputs((prev) => ({
                                  ...prev,
                                  [g.id]: e.target.value,
                                }))
                              }
                              placeholder={`Tambah IP/CIDR ke grup #${g.id}...`}
                            />
                            <Button
                              loading={busy}
                              onClick={async () => {
                                const val = (appendInputs[g.id] || "").trim();
                                if (!val) return;
                                const ok = await mutate(
                                  { op: "append-ipgroup", groupId: g.id, ip: val },
                                  `IP ${val} ditambahkan ke Grup #${g.id}.`
                                );
                                if (ok) {
                                  setAppendInputs((prev) => ({
                                    ...prev,
                                    [g.id]: "",
                                  }));
                                }
                              }}
                            >
                              Tambah
                            </Button>
                          </Space.Compact>
                        </div>
                      )}
                    </Card>
                  ))}
                </Col>
              </Row>
            ),
          },
          {
            key: "policies",
            label: `Aturan Kustom (${policies.length})`,
            children: (
              <div className="space-y-4">
                <Form
                  form={policyForm}
                  layout="inline"
                  className="gap-y-2"
                  initialValues={{
                    field: "src_ip",
                    operator: "eq",
                    action: 1,
                  }}
                  onFinish={async (vals) => {
                    const ok = await mutate(
                      {
                        op: "create-policy",
                        name: vals.name,
                        action: vals.action,
                        field: vals.field,
                        operator: vals.operator || "eq",
                        value: vals.value,
                      },
                      `Aturan "${vals.name}" ditambahkan.`
                    );
                    if (ok) policyForm.resetFields(["name", "value"]);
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
                      onChange={(f) => {
                        setSelectedField(f);
                        const firstOp =
                          OPERATOR_OPTIONS_BY_FIELD[f]?.[0]?.value || "eq";
                        policyForm.setFieldValue("operator", firstOp);
                      }}
                      options={[
                        { value: "src_ip", label: "IP Sumber" },
                        { value: "uri_no_query", label: "URL Path" },
                        { value: "uri", label: "URL + Query" },
                        { value: "host", label: "Host" },
                      ]}
                    />
                  </Form.Item>
                  <Form.Item name="operator">
                    <Select
                      style={{ width: 190 }}
                      options={
                        OPERATOR_OPTIONS_BY_FIELD[selectedField] ||
                        OPERATOR_OPTIONS_BY_FIELD.src_ip
                      }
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
                  scroll={{ x: "max-content" }}
                  pagination={{ pageSize: 10 }}
                />
              </div>
            ),
          },
          {
            key: "semantics",
            label: `Modul Semantik Global (${Object.keys(semantics).length})`,
            children: (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Text type="secondary" className="text-xs">
                    Atur tingkat sensitivitas deteksi mesin semantik SafeLine
                    (default = Seimbang, strict = Ketat, dry_run = Pantau, disable = Nonaktif).
                  </Text>
                  <Space size="small" wrap>
                    <Button size="small" disabled={busy} onClick={() => applyBatchSemantics("default")}>
                      Semua Seimbang
                    </Button>
                    <Button size="small" disabled={busy} onClick={() => applyBatchSemantics("strict")}>
                      Semua Ketat
                    </Button>
                    <Button size="small" disabled={busy} onClick={() => applyBatchSemantics("dry_run")}>
                      Semua Pantau
                    </Button>
                  </Space>
                </div>

                <Row gutter={[12, 12]}>
                  {Object.entries(semantics).map(([mod, mode]) => {
                    const dotColor =
                      mode === "strict"
                        ? "red"
                        : mode === "default"
                        ? "green"
                        : mode === "dry_run"
                        ? "orange"
                        : "default";
                    return (
                      <Col xs={24} sm={12} md={8} lg={6} key={mod}>
                        <Card size="small">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <Text strong className="text-xs truncate">
                                {SEMANTIC_MODULE_LABELS[mod] || mod}
                              </Text>
                              <Tag color={dotColor} className="m-0">
                                {mode}
                              </Tag>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <Text code className="text-[11px] truncate">
                                {mod}
                              </Text>
                              <Select
                                size="small"
                                value={mode}
                                disabled={busy}
                                style={{ width: 155 }}
                                onChange={(val) =>
                                  mutate(
                                    {
                                      op: "update-semantics",
                                      semantics: { ...semantics, [mod]: val },
                                    },
                                    `Modul ${mod} diubah ke ${val}.`
                                  )
                                }
                                options={SEMANTIC_MODE_OPTIONS}
                              />
                            </div>
                          </div>
                        </Card>
                      </Col>
                    );
                  })}
                </Row>
              </div>
            ),
          },
          {
            key: "skynet",
            label: `Aturan Skynet (${skynet.rules.length})`,
            children: (
              <div className="space-y-3">
                <Alert
                  type={skynet.enabled ? "success" : "warning"}
                  showIcon
                  message={
                    skynet.enabled
                      ? "Mesin Aturan Skynet (Virtual Patching CVE) Aktif"
                      : "Mesin Aturan Skynet Saat Ini Nonaktif"
                  }
                  description="Switch global Skynet aktif/nonaktif langsung ke SafeLine WAF. Penyetelan mode per-rule CVE individu hanya tersedia pada lisensi Pro/Business."
                  action={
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
                  }
                />

                <Input.Search
                  allowClear
                  value={skynetQuery}
                  onChange={(e) => setSkynetQuery(e.target.value)}
                  placeholder="Cari ID CVE, nama aturan, atau kategori..."
                  style={{ maxWidth: 360 }}
                />

                <Table
                  size="small"
                  rowKey="id"
                  loading={loading}
                  columns={skynetCols}
                  dataSource={filteredSkynetRules}
                  scroll={{ x: "max-content" }}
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
