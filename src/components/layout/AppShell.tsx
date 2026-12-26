"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Alert,
  Badge,
  Button,
  Drawer,
  Dropdown,
  Layout,
  Menu,
  Segmented,
  Select,
  Space,
  Tag,
  Typography,
} from "antd";
import type { MenuProps } from "antd";
import {
  AuditOutlined,
  BarChartOutlined,
  CloudServerOutlined,
  ControlOutlined,
  FileTextOutlined,
  GlobalOutlined,
  KeyOutlined,
  LogoutOutlined,
  MenuOutlined,
  MoonOutlined,
  PauseCircleOutlined,
  PlayCircleOutlined,
  RobotOutlined,
  SafetyCertificateOutlined,
  SecurityScanOutlined,
  SunOutlined,
  SyncOutlined,
  TeamOutlined,
  ThunderboltOutlined,
} from "@ant-design/icons";
import { useWaf } from "@/context/WafContext";
import { useThemeMode } from "@/context/ThemeContext";
import EventDetailModal from "@/components/modals/EventDetailModal";
import ChangePasswordModal from "@/components/modals/ChangePasswordModal";
import type { DataSourceFilter, TimeWindow } from "@/lib/types";

const { Sider, Header, Content } = Layout;
const { Text } = Typography;

function formatWibClock(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(new Date(iso));
  } catch {
    return "--:--:--";
  }
}

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { mode, toggleTheme } = useThemeMode();
  const {
    windowRange,
    setWindowRange,
    selectedSite,
    setSelectedSite,
    sourceFilter,
    setSourceFilter,
    paused,
    setPaused,
    data,
    refreshing,
    error,
    fetchData,
    adminUser,
    userRole,
    openLogin,
    logout,
    selectedEvent,
    setSelectedEvent,
  } = useWaf();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);
  const [clockText, setClockText] = useState("--:--:--");

  useEffect(() => {
    const tick = () => setClockText(formatWibClock(new Date().toISOString()));
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, []);

  const selectedKey = pathname === "/" ? "/statistics" : pathname;

  const menuItems: MenuProps["items"] = [
    {
      key: "/statistics",
      icon: <BarChartOutlined />,
      label: <Link href="/statistics">Statistik &amp; Peta</Link>,
    },
    {
      key: "/statistics/security",
      icon: <SecurityScanOutlined />,
      label: <Link href="/statistics/security">Postur Keamanan</Link>,
    },
    {
      key: "/events",
      icon: <AuditOutlined />,
      label: <Link href="/events">Log Serangan</Link>,
    },
    {
      key: "/sites",
      icon: <CloudServerOutlined />,
      label: <Link href="/sites">Situs &amp; SSL</Link>,
    },
    {
      key: "/rules",
      icon: <ControlOutlined />,
      label: <Link href="/rules">Rule &amp; Grup IP</Link>,
    },
    {
      key: "http-flood-group",
      icon: <ThunderboltOutlined />,
      label: "HTTP Flood",
      children: [
        {
          key: "/http-flood/limits",
          label: <Link href="/http-flood/limits">Rate Limiting</Link>,
        },
        {
          key: "/http-flood/waiting-room",
          label: <Link href="/http-flood/waiting-room">Waiting Room</Link>,
        },
      ],
    },
    {
      key: "/bot-defense",
      icon: <RobotOutlined />,
      label: <Link href="/bot-defense">Bot &amp; Challenge</Link>,
    },
    {
      key: "/reports",
      icon: <FileTextOutlined />,
      label: <Link href="/reports">Laporan &amp; Audit</Link>,
    },
    ...(userRole === "admin"
      ? [
          {
            key: "/users",
            icon: <TeamOutlined />,
            label: <Link href="/users">Pengguna &amp; Sesi</Link>,
          },
        ]
      : []),
  ];

  const userMenu: MenuProps["items"] = [
    {
      key: "change-pwd",
      icon: <KeyOutlined />,
      label: "Ganti Kata Sandi",
      onClick: () => setPwdOpen(true),
    },
    { type: "divider" },
    {
      key: "logout",
      icon: <LogoutOutlined />,
      danger: true,
      label: "Keluar",
      onClick: logout,
    },
  ];

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between">
      <div>
        <div
          className="flex items-center gap-2.5 px-4 py-4 border-b border-white/10 cursor-pointer"
          onClick={() => router.push("/statistics")}
        >
          <SafetyCertificateOutlined
            style={{ fontSize: 22, color: "#1677ff" }}
          />
          {!collapsed && (
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">
                RSMM WAF Console
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                SafeLine + Wazuh SIEM
              </div>
            </div>
          )}
        </div>

        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          defaultOpenKeys={["http-flood-group"]}
          items={menuItems}
          onClick={() => setMobileOpen(false)}
          style={{ borderRight: 0, marginTop: 8 }}
        />
      </div>

      {!collapsed && (
        <div className="m-3 rounded-md border border-white/10 bg-white/5 p-3 text-[11px] text-slate-300 space-y-1.5">
          <div className="flex items-center justify-between">
            <span>SafeLine WAF</span>
            <Tag
              color={data?.summary.safelineOnline ? "green" : "red"}
              className="m-0"
            >
              {data?.summary.safelineOnline
                ? `v${data.summary.safelineVersion}`
                : "Offline"}
            </Tag>
          </div>
          <div className="flex items-center justify-between">
            <span>Wazuh SIEM</span>
            <Tag
              color={data?.summary.wazuhOnline ? "green" : "red"}
              className="m-0"
            >
              {data?.summary.wazuhOnline ? "Online" : "Offline"}
            </Tag>
          </div>
          <div className="flex items-center justify-between">
            <span>Database</span>
            <span className="font-mono-num text-slate-200">
              waf_command_center
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Histori Tersimpan</span>
            <span className="font-mono-num font-semibold text-white">
              {(data?.summary.syncedRecordsCount ?? 0).toLocaleString("id-ID")}
            </span>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <Layout style={{ minHeight: "100vh" }}>
      <Sider
        breakpoint="lg"
        collapsedWidth={72}
        collapsible
        collapsed={collapsed}
        onCollapse={setCollapsed}
        width={240}
        className="hidden lg:block"
      >
        {sidebarContent}
      </Sider>

      <Drawer
        placement="left"
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        width={256}
        styles={{
          body: { padding: 0, backgroundColor: "#0f172a" },
          header: { display: "none" },
        }}
      >
        {sidebarContent}
      </Drawer>

      <Layout>
        <Header
          style={{
            height: "auto",
            lineHeight: "normal",
            padding: "12px 20px",
            borderBottom:
              mode === "dark" ? "1px solid #2a2f38" : "1px solid #e5e7eb",
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Space size="middle" wrap>
              <Button
                className="lg:hidden"
                icon={<MenuOutlined />}
                onClick={() => setMobileOpen(true)}
                aria-label="Buka menu navigasi"
              />
              <Space size="small">
                <Badge
                  status={paused ? "warning" : "processing"}
                  text={
                    <Text strong className="text-xs">
                      {paused ? "JEDA" : "LIVE"}
                    </Text>
                  }
                />
                <Text type="secondary" className="font-mono-num text-xs">
                  {clockText} WIB
                </Text>
                <Text type="secondary" className="hidden sm:inline text-xs">
                  · {data?.summary.activeSites ?? "-"} Situs (
                  {data?.summary.protectSites ?? 0} Protect /{" "}
                  {data?.summary.observeSites ?? 0} Observe)
                </Text>
              </Space>
            </Space>

            <Space size="small" wrap>
              <Segmented
                size="middle"
                value={windowRange}
                onChange={(val) => setWindowRange(val as TimeWindow)}
                options={[
                  { label: "1 Jam", value: "1h" },
                  { label: "24 Jam", value: "24h" },
                  { label: "7 Hari", value: "7d" },
                  { label: "30 Hari", value: "30d" },
                ]}
              />

              <Select
                value={selectedSite}
                onChange={(val) => setSelectedSite(val)}
                style={{ minWidth: 180, maxWidth: 220 }}
                options={[
                  { value: "all", label: "Semua Situs SafeLine" },
                  ...(data?.sites || []).map((s) => ({
                    value: String(s.id),
                    label: `#${s.id} ${s.server_names[0] || s.comment}`,
                  })),
                ]}
              />

              <Select
                value={sourceFilter}
                onChange={(val) => setSourceFilter(val as DataSourceFilter)}
                style={{ width: 155 }}
                options={[
                  { value: "all", label: "SafeLine + Wazuh" },
                  { value: "safeline", label: "SafeLine Saja" },
                  { value: "wazuh", label: "Wazuh Saja" },
                ]}
              />

              <Button
                icon={paused ? <PlayCircleOutlined /> : <PauseCircleOutlined />}
                onClick={() => setPaused((p) => !p)}
              >
                {paused ? "Aktifkan" : "Jeda"}
              </Button>

              <Button
                type="primary"
                ghost
                icon={<SyncOutlined spin={refreshing} />}
                loading={refreshing}
                onClick={() => fetchData(true, true)}
              >
                Sinkron
              </Button>

              <Button
                icon={mode === "dark" ? <SunOutlined /> : <MoonOutlined />}
                onClick={toggleTheme}
                aria-label="Ubah tema tampilan"
              >
                {mode === "dark" ? "Mode Terang" : "Mode Gelap"}
              </Button>

              <Dropdown menu={{ items: userMenu }} trigger={["click"]}>
                <Button icon={<GlobalOutlined />}>
                  {adminUser} ({userRole})
                </Button>
              </Dropdown>
            </Space>
          </div>
        </Header>

        <Content style={{ padding: "16px 20px", maxWidth: 1640, width: "100%", margin: "0 auto" }}>
          {error && (
            <Alert
              type="error"
              showIcon
              message="Gangguan Telemetri"
              description={error}
              action={
                <Button size="small" onClick={() => fetchData(false, true)}>
                  Coba Lagi
                </Button>
              }
              style={{ marginBottom: 16 }}
            />
          )}

          {children}
        </Content>
      </Layout>

      <EventDetailModal
        event={selectedEvent}
        isAdmin={userRole === "admin" || userRole === "operator"}
        onRequireLogin={openLogin}
        onIpBlocked={() => fetchData(true, false)}
        onClose={() => setSelectedEvent(null)}
      />

      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </Layout>
  );
}
