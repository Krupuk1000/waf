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
  Popconfirm,
  Row,
  Select,
  Switch,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useWaf } from "@/context/WafContext";
import { formatWibDateTime } from "@/lib/formatTime";

const { Text } = Typography;

interface UserRow {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "operator" | "viewer";
  is_active: boolean;
  last_login_at: string | null;
}

interface SessionRow {
  id: string;
  user_id: number;
  username: string;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: string;
}

export default function UsersView() {
  const { message } = AntdApp.useApp();
  const { userRole } = useWaf();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/users", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setUsers(json.users || []);
      setSessions(json.sessions || []);
      setCurrentSessionId(json.currentSessionId || "");
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Gagal memuat data pengguna"
      );
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    if (userRole === "admin") loadData();
    else setLoading(false);
  }, [userRole, loadData]);

  const mutate = async (payload: Record<string, unknown>, okMessage: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/waf/users", {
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

  if (userRole !== "admin") {
    return (
      <Alert
        type="error"
        showIcon
        message="Akses Ditolak"
        description="Halaman Manajemen Pengguna & Sesi hanya dapat diakses oleh role admin."
      />
    );
  }

  const userCols: ColumnsType<UserRow> = [
    {
      title: "Username",
      dataIndex: "username",
      render: (u: string) => (
        <Text strong code>
          {u}
        </Text>
      ),
    },
    { title: "Nama Lengkap", dataIndex: "display_name" },
    {
      title: "Role",
      dataIndex: "role",
      width: 140,
      render: (role: string, u) => (
        <Select
          size="small"
          value={role}
          disabled={busy}
          style={{ width: 115 }}
          onChange={(val) =>
            mutate(
              { op: "change-role", userId: u.id, role: val },
              `Role "${u.username}" diubah ke ${val}.`
            )
          }
          options={[
            { value: "admin", label: "admin" },
            { value: "operator", label: "operator" },
            { value: "viewer", label: "viewer" },
          ]}
        />
      ),
    },
    {
      title: "Status",
      dataIndex: "is_active",
      width: 110,
      render: (active: boolean, u) => (
        <Switch
          checked={active}
          disabled={busy}
          checkedChildren="Aktif"
          unCheckedChildren="Off"
          onChange={(checked) =>
            mutate(
              { op: "toggle-active", userId: u.id, isActive: checked },
              `Status "${u.username}" diperbarui.`
            )
          }
        />
      ),
    },
    {
      title: "Login Terakhir (WIB)",
      dataIndex: "last_login_at",
      width: 185,
      render: (ts: string | null) =>
        ts ? (
          <Text code className="text-xs whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
            {formatWibDateTime(ts)}
          </Text>
        ) : (
          "-"
        ),
    },
  ];

  const sessionCols: ColumnsType<SessionRow> = [
    {
      title: "Pengguna",
      dataIndex: "username",
      render: (u: string, s) => (
        <span>
          <Text code>{u}</Text>{" "}
          {s.id === currentSessionId && <Tag color="green">saat ini</Tag>}
        </span>
      ),
    },
    {
      title: "IP Klien",
      dataIndex: "ip_address",
      width: 165,
      render: (ip: string | null) => (
        <Text code className="font-mono-num whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {ip || "-"}
        </Text>
      ),
    },
    { title: "User-Agent", dataIndex: "user_agent", ellipsis: true },
    {
      title: "Kedaluwarsa (WIB)",
      dataIndex: "expires_at",
      width: 185,
      render: (ts: string) => (
        <Text code className="text-xs whitespace-nowrap" style={{ whiteSpace: "nowrap" }}>
          {formatWibDateTime(ts)}
        </Text>
      ),
    },
    {
      title: "Aksi",
      key: "revoke",
      width: 115,
      render: (_, s) => (
        <Popconfirm
          title={`Cabut sesi ${s.username}?`}
          onConfirm={() =>
            mutate(
              { op: "revoke-session", sessionId: s.id },
              `Sesi ${s.username} dicabut.`
            )
          }
        >
          <Button size="small" danger>
            Cabut Sesi
          </Button>
        </Popconfirm>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title="Tambah Pengguna Baru (PostgreSQL waf_command_center)"
        extra={
          <Button onClick={loadData} loading={loading}>
            Muat Ulang
          </Button>
        }
      >
        <Form
          form={form}
          layout="vertical"
          initialValues={{ role: "operator" }}
          onFinish={async (vals) => {
            await mutate(
              { op: "create", ...vals },
              `Pengguna "${vals.username}" ditambahkan.`
            );
            form.resetFields(["username", "displayName", "password"]);
          }}
        >
          <Row gutter={12}>
            <Col xs={24} sm={12} lg={5}>
              <Form.Item
                label="Username"
                name="username"
                rules={[{ required: true, message: "Wajib diisi" }]}
              >
                <Input placeholder="operator1" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12} lg={6}>
              <Form.Item label="Nama Lengkap" name="displayName">
                <Input placeholder="Tim SIRS RSMM" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12} lg={5}>
              <Form.Item
                label="Kata Sandi"
                name="password"
                rules={[
                  { required: true, message: "Wajib diisi" },
                  { min: 10, message: "Minimal 10 karakter (kombinasi huruf besar, kecil, angka/simbol)" },
                ]}
              >
                <Input.Password placeholder="Minimal 10 karakter" />
              </Form.Item>
            </Col>
            <Col xs={12} sm={6} lg={4}>
              <Form.Item label="Role" name="role">
                <Select
                  options={[
                    { value: "admin", label: "Admin (Penuh)" },
                    { value: "operator", label: "Operator" },
                    { value: "viewer", label: "Viewer (Baca)" },
                  ]}
                />
              </Form.Item>
            </Col>
            <Col xs={12} sm={6} lg={4} className="flex items-end">
              <Form.Item style={{ width: "100%" }}>
                <Button type="primary" htmlType="submit" block loading={busy}>
                  Buat Akun
                </Button>
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Card>

      <Card size="small" title="Daftar Pengguna">
        <Table
          size="small"
          rowKey="id"
          loading={loading}
          columns={userCols}
          dataSource={users}
          pagination={false}
          scroll={{ x: "max-content" }}
        />
      </Card>

      <Card size="small" title={`Sesi Login Aktif (${sessions.length})`}>
        <Table
          size="small"
          rowKey="id"
          columns={sessionCols}
          dataSource={sessions}
          pagination={false}
          scroll={{ x: "max-content" }}
        />
      </Card>
    </div>
  );
}
