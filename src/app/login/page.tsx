"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Alert, Button, Card, Form, Input, Layout, Typography } from "antd";
import {
  LockOutlined,
  MoonOutlined,
  SafetyCertificateOutlined,
  SunOutlined,
  UserOutlined,
} from "@ant-design/icons";
import { useThemeMode } from "@/context/ThemeContext";

const { Title, Text } = Typography;

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/statistics";
  const { mode, toggleTheme } = useThemeMode();

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFinish = async (values: { username: string; password: string }) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: values.username.trim(),
          password: values.password,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Nama pengguna atau kata sandi salah");
        return;
      }

      const safeNext =
        nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/statistics";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Gagal menghubungi layanan autentikasi");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Layout
      style={{
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 420,
          display: "flex",
          justifyContent: "flex-end",
          marginBottom: 12,
        }}
      >
        <Button
          icon={mode === "dark" ? <SunOutlined /> : <MoonOutlined />}
          onClick={toggleTheme}
          aria-label="Ubah tema tampilan"
        >
          {mode === "dark" ? "Mode Terang" : "Mode Gelap"}
        </Button>
      </div>

      <Card style={{ width: "100%", maxWidth: 420 }}>
        <div className="mb-6">
          <div className="flex items-center gap-2 text-[#1677ff] mb-2">
            <SafetyCertificateOutlined style={{ fontSize: 24 }} />
            <Text strong style={{ color: "#1677ff", fontSize: 12 }}>
              RSMM CYBER DEFENSE
            </Text>
          </div>
          <Title level={4} style={{ margin: 0 }}>
            Masuk ke WAF Command Center
          </Title>
          <Text type="secondary" style={{ fontSize: 13 }}>
            Konsol terpadu SafeLine WAF (10.10.10.52) &amp; Wazuh SIEM
          </Text>
        </div>

        {error && (
          <Alert
            type="error"
            showIcon
            message={error}
            style={{ marginBottom: 16 }}
          />
        )}

        <Form
          layout="vertical"
          initialValues={{ username: "admin" }}
          onFinish={handleFinish}
          requiredMark={false}
        >
          <Form.Item
            label="Nama Pengguna"
            name="username"
            rules={[{ required: true, message: "Nama pengguna wajib diisi" }]}
          >
            <Input
              size="large"
              prefix={<UserOutlined />}
              autoComplete="username"
              autoFocus
            />
          </Form.Item>

          <Form.Item
            label="Kata Sandi"
            name="password"
            rules={[{ required: true, message: "Kata sandi wajib diisi" }]}
          >
            <Input.Password
              size="large"
              prefix={<LockOutlined />}
              autoComplete="current-password"
            />
          </Form.Item>

          <Form.Item style={{ marginBottom: 8 }}>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              loading={submitting}
            >
              Masuk
            </Button>
          </Form.Item>
        </Form>

        <div className="pt-3 border-t border-gray-500/20 text-center">
          <Text type="secondary" style={{ fontSize: 11 }}>
            RSJ dr. H. Marzoeki Mahdi Bogor · Tim SIRS Infrastructure &amp; Security
          </Text>
        </div>
      </Card>
    </Layout>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm">
          Memuat halaman masuk...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
