"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  App as AntdApp,
  Badge,
  Button,
  Card,
  Col,
  Input,
  Modal,
  Popconfirm,
  Row,
  Space,
  Statistic,
  Table,
  Tag,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { useWaf } from "@/context/WafContext";
import type { SafeLineACLRule, SafeLineCert, SafeLineSite } from "@/lib/types";

const { Text } = Typography;

const DEFAULT_EXCLUDE_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/svg+xml",
  "image/x-icon",
];

function getCertDaysLeft(validBefore: string): number {
  const ms = new Date(validBefore).getTime() - Date.now();
  return Math.ceil(ms / 86400000);
}

export default function SitesView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin, fetchData } = useWaf();
  const [sites, setSites] = useState<SafeLineSite[]>([]);
  const [certs, setCerts] = useState<SafeLineCert[]>([]);
  const [aclsBySite, setAclsBySite] = useState<Record<number, SafeLineACLRule[]>>({});
  const [probeBySite, setProbeBySite] = useState<
    Record<number, Record<string, string>>
  >({});
  const [loading, setLoading] = useState(true);
  const [busySiteId, setBusySiteId] = useState<number | null>(null);
  const [editingSite, setEditingSite] = useState<SafeLineSite | null>(null);
  const [excludePathsInput, setExcludePathsInput] = useState("");
  const [excludeTypesInput, setExcludeTypesInput] = useState("");

  const loadSites = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/sites", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setSites(json.sites || []);
      setCerts(json.certs || []);
      setAclsBySite(json.aclsBySite || {});
    } catch (err) {
      message.error(
        err instanceof Error ? err.message : "Gagal mengambil data situs"
      );
    } finally {
      setLoading(false);
    }
  }, [message]);

  useEffect(() => {
    loadSites();
  }, [loadSites]);

  const handleModeChange = async (siteId: number, mode: 0 | 1 | 2) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!userRole) {
      openLogin();
      return;
    }
    setBusySiteId(siteId);
    try {
      const res = await fetch("/api/waf/sites/mode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [siteId], mode }),
      });
      const json = await res.json();
      if (!res.ok) {
        message.error(json?.error || `HTTP ${res.status}`);
        return;
      }
      message.success(`Situs #${siteId} diubah ke mode ${json.label}.`);
      await loadSites();
      fetchData(true, false);
    } finally {
      setBusySiteId(null);
    }
  };

  const handleHealthProbe = async (site: SafeLineSite) => {
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!userRole) {
      openLogin();
      return;
    }
    setBusySiteId(site.id);
    try {
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "healthcheck",
          upstreams: site.upstreams,
          hosts: site.server_names,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        message.error(json?.error || "Gagal probe upstream");
        return;
      }

      const result = (json?.result || {}) as Record<string, string>;
      setProbeBySite((prev) => ({ ...prev, [site.id]: result }));
      const entries = Object.entries(result);
      const errors = entries.filter(([, v]) => Boolean(String(v || "").trim()));

      if (entries.length === 0) {
        message.info(`Situs #${site.id}: Tidak ada upstream yang dikonfigurasi.`);
      } else if (errors.length === 0) {
        message.success(
          `Probe Situs #${site.id} berhasil: ${entries.map(([u]) => u).join(", ")} sehat dan dapat dijangkau.`
        );
      } else {
        message.warning(
          `Probe Situs #${site.id}: ${errors
            .map(([u, err]) => `${u} (${err})`)
            .join(", ")}`
        );
      }
    } finally {
      setBusySiteId(null);
    }
  };

  const handleSaveExcludes = async () => {
    if (!editingSite) return;
    if (userRole === "viewer") {
      message.warning("Role Viewer hanya memiliki akses baca.");
      return;
    }
    if (!userRole) {
      openLogin();
      return;
    }
    setBusySiteId(editingSite.id);
    try {
      const prefixes = excludePathsInput
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const contentTypes = excludeTypesInput
        .split(/[\n,]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/waf/sites/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          op: "excludes",
          siteId: editingSite.id,
          prefixes,
          contentTypes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        message.error(json?.error || "Gagal menyimpan pengecualian");
        return;
      }
      message.success(
        `Pengecualian Situs #${editingSite.id} disimpan (${prefixes.length} path, ${contentTypes.length} content-type).`
      );
      setEditingSite(null);
      await loadSites();
    } finally {
      setBusySiteId(null);
    }
  };

  const protectCount = sites.filter((s) => s.mode === 0).length;
  const observeCount = sites.filter((s) => s.mode === 2).length;
  const offlineCount = sites.filter((s) => s.mode === 1).length;
  const unhealthyCount = sites.filter((s) =>
    Object.values(s.health_state || {}).some((st) => st.state !== 0)
  ).length;

  const certCols: ColumnsType<SafeLineCert> = [
    {
      title: "ID",
      dataIndex: "id",
      width: 70,
      render: (id: number) => <Text code>#{id}</Text>,
    },
    {
      title: "Domain",
      dataIndex: "domains",
      render: (domains: string[]) => (
        <Space size={4} wrap>
          {domains.map((d) => (
            <Tag key={d} color="blue" className="m-0 font-mono-num">
              {d}
            </Tag>
          ))}
        </Space>
      ),
    },
    {
      title: "Penerbit",
      dataIndex: "issuer",
      ellipsis: true,
    },
    {
      title: "Berlaku Hingga",
      dataIndex: "valid_before",
      width: 175,
      render: (v: string) => {
        const days = getCertDaysLeft(v);
        return (
          <Space size={6} style={{ whiteSpace: "nowrap" }}>
            <Text code className="whitespace-nowrap">
              {v.slice(0, 10)}
            </Text>
            <Tag color={days <= 0 ? "red" : days <= 30 ? "orange" : "green"} className="m-0">
              {days <= 0 ? "Habis" : `${days} hr`}
            </Tag>
          </Space>
        );
      },
    },
    {
      title: "Status",
      dataIndex: "expired",
      width: 115,
      render: (exp: boolean) =>
        exp ? <Tag color="red">Kedaluwarsa</Tag> : <Tag color="green">Aktif</Tag>,
    },
  ];

  return (
    <div className="space-y-4">
      <Card
        size="small"
        title="Situs Terproteksi SafeLine (10.10.10.52)"
        extra={
          <Button onClick={loadSites} loading={loading}>
            Muat Ulang
          </Button>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Text type="secondary" className="text-xs">
            {sites.length} dari 10 slot situs terpakai. Kelola mode proteksi,
            pengecualian path, dan uji koneksi upstream.
          </Text>
          <Space size={[6, 6]} wrap>
            <Tag color="green" className="m-0">
              Protect: {protectCount}
            </Tag>
            <Tag color="orange" className="m-0">
              Observe: {observeCount}
            </Tag>
            <Tag color={offlineCount > 0 ? "red" : "default"} className="m-0">
              Offline: {offlineCount}
            </Tag>
            <Tag color={unhealthyCount > 0 ? "red" : "cyan"} className="m-0">
              Upstream Bermasalah: {unhealthyCount}
            </Tag>
          </Space>
        </div>
      </Card>

      <Row gutter={[16, 16]}>
        {sites.map((site) => {
          const cert = certs.find((c) => c.id === site.cert_id);
          const acls = aclsBySite[site.id] || [];
          const enabledAcls = acls.filter((a) => a.enabled).length;
          const excludePathCount = (site.exclude_paths || []).length;
          const excludeTypeCount = (site.exclude_content_type || []).length;
          const healthEntries = Object.entries(site.health_state || {});
          const liveProbe = probeBySite[site.id] || {};
          const modeAccent =
            site.mode === 0
              ? "#52c41a"
              : site.mode === 1
              ? "#ff4d4f"
              : "#fa8c16";
          const modeTag =
            site.mode === 0 ? (
              <Tag color="green" className="m-0">
                Protect
              </Tag>
            ) : site.mode === 1 ? (
              <Tag color="red" className="m-0">
                Offline
              </Tag>
            ) : (
              <Tag color="orange" className="m-0">
                Observe
              </Tag>
            );

          return (
            <Col xs={24} xl={12} key={site.id}>
              <Card
                size="small"
                style={{
                  borderLeft: `4px solid ${modeAccent}`,
                  height: "100%",
                }}
                styles={{
                  header: {
                    paddingTop: 10,
                    paddingBottom: 10,
                    alignItems: "flex-start",
                  },
                  title: {
                    whiteSpace: "normal",
                    overflow: "visible",
                    paddingRight: 12,
                  },
                }}
                title={
                  <div className="flex items-start gap-2">
                    <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                      <Text code className="m-0">
                        #{site.id}
                      </Text>
                      {modeTag}
                    </div>
                    <span
                      style={{
                        whiteSpace: "normal",
                        wordBreak: "break-word",
                        lineHeight: 1.35,
                        display: "-webkit-box",
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: "vertical",
                        overflow: "hidden",
                      }}
                      title={site.comment || site.server_names[0]}
                    >
                      {site.comment || site.server_names[0]}
                    </span>
                  </div>
                }
                extra={
                  <Space size={4} className="shrink-0">
                    <Popconfirm
                      title={`Aktifkan mode Protect untuk Situs #${site.id}?`}
                      onConfirm={() => handleModeChange(site.id, 0)}
                      disabled={site.mode === 0}
                    >
                      <Button
                        size="small"
                        type={site.mode === 0 ? "primary" : "default"}
                        style={
                          site.mode === 0
                            ? { backgroundColor: "#389e0d", borderColor: "#389e0d" }
                            : undefined
                        }
                        disabled={site.mode === 0 || busySiteId === site.id}
                      >
                        Protect
                      </Button>
                    </Popconfirm>
                    <Button
                      size="small"
                      type={site.mode === 2 ? "primary" : "default"}
                      style={
                        site.mode === 2
                          ? { backgroundColor: "#d46b08", borderColor: "#d46b08" }
                          : undefined
                      }
                      disabled={site.mode === 2 || busySiteId === site.id}
                      onClick={() => handleModeChange(site.id, 2)}
                    >
                      Observe
                    </Button>
                    <Popconfirm
                      title={`Nonaktifkan sementara (Offline) Situs #${site.id}?`}
                      onConfirm={() => handleModeChange(site.id, 1)}
                      disabled={site.mode === 1}
                    >
                      <Button
                        size="small"
                        danger={site.mode === 1}
                        type={site.mode === 1 ? "primary" : "default"}
                        disabled={site.mode === 1 || busySiteId === site.id}
                      >
                        Offline
                      </Button>
                    </Popconfirm>
                  </Space>
                }
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1.5">
                    {site.server_names.map((d) => (
                      <Tag key={d} color="blue" className="m-0 font-mono-num">
                        {d}
                      </Tag>
                    ))}
                  </div>

                  <Row gutter={[12, 12]}>
                    <Col xs={12} sm={5}>
                      <Statistic
                        title="Permintaan"
                        value={Number(site.req_value || 0)}
                        valueStyle={{ fontSize: 16, color: "#1677ff" }}
                      />
                    </Col>
                    <Col xs={12} sm={5}>
                      <Statistic
                        title="Ditolak"
                        value={Number(site.denied_value || 0)}
                        valueStyle={{
                          fontSize: 16,
                          color:
                            Number(site.denied_value || 0) > 0
                              ? "#cf1322"
                              : undefined,
                        }}
                      />
                    </Col>
                    <Col xs={24} sm={8}>
                      <div className="text-xs text-gray-500">Upstream</div>
                      <Tag color="geekblue" className="mt-1 font-mono-num whitespace-nowrap">
                        {site.upstreams[0] || "-"}
                      </Tag>
                    </Col>
                    <Col xs={24} sm={6}>
                      <div className="text-xs text-gray-500">SSL &amp; Proteksi</div>
                      <Space size={4} wrap className="mt-1">
                        {cert ? (
                          <Tag
                            color={cert.expired ? "red" : "green"}
                            className="m-0 font-mono-num whitespace-nowrap"
                          >
                            SSL {cert.valid_before.slice(0, 10)}
                          </Tag>
                        ) : (
                          <Tag color="default" className="m-0 whitespace-nowrap">
                            HTTP
                          </Tag>
                        )}
                        <Tag
                          color={enabledAcls > 0 ? "purple" : "default"}
                          className="m-0 font-mono-num whitespace-nowrap"
                        >
                          {enabledAcls} ACL
                        </Tag>
                      </Space>
                    </Col>
                  </Row>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-500/15">
                    <Space wrap size="small">
                      {healthEntries.map(([addr, st]) => {
                        const probeVal = liveProbe[addr];
                        const hasProbe = probeVal !== undefined;
                        const isHealthy = hasProbe
                          ? probeVal === ""
                          : st.state === 0;
                        const statusText = hasProbe
                          ? probeVal === ""
                            ? "Probe Sehat"
                            : `Probe Error: ${probeVal}`
                          : st.state === 0
                          ? "Sehat"
                          : st.error || "Error";

                        return (
                          <Tag
                            key={addr}
                            color={isHealthy ? "success" : "error"}
                            className="m-0 font-mono-num whitespace-nowrap"
                          >
                            <Badge
                              status={isHealthy ? "success" : "error"}
                              className="mr-1.5"
                            />
                            {addr} ({statusText})
                          </Tag>
                        );
                      })}
                      {(excludePathCount > 0 || excludeTypeCount > 0) && (
                        <Tag color="cyan" className="m-0 whitespace-nowrap">
                          Pengecualian: {excludePathCount} path · {excludeTypeCount} tipe
                        </Tag>
                      )}
                    </Space>
                    <Space size="small">
                      <Button
                        size="small"
                        onClick={() => handleHealthProbe(site)}
                        loading={busySiteId === site.id}
                      >
                        Cek Upstream
                      </Button>
                      <Button
                        size="small"
                        onClick={() => {
                          setEditingSite(site);
                          setExcludePathsInput(
                            (site.exclude_paths || []).join("\n")
                          );
                          setExcludeTypesInput(
                            (
                              site.exclude_content_type ||
                              DEFAULT_EXCLUDE_CONTENT_TYPES
                            ).join("\n")
                          );
                        }}
                      >
                        Pengecualian
                      </Button>
                    </Space>
                  </div>
                </div>
              </Card>
            </Col>
          );
        })}
      </Row>

      <Card size="small" title="Inventaris Sertifikat SSL/TLS SafeLine">
        <Table
          size="small"
          rowKey="id"
          columns={certCols}
          dataSource={certs}
          pagination={false}
          scroll={{ x: "max-content" }}
        />
      </Card>

      <Modal
        open={Boolean(editingSite)}
        style={{ top: 20 }}
        onCancel={() => setEditingSite(null)}
        onOk={handleSaveExcludes}
        confirmLoading={busySiteId === editingSite?.id}
        okText="Simpan Pengecualian"
        cancelText="Batal"
        title={`Edit Pengecualian WAF — Situs #${editingSite?.id ?? ""}`}
      >
        <div className="space-y-4">
          <div>
            <Text strong className="block text-xs mb-1">
              Path / Prefix URL yang Dikecualikan
            </Text>
            <Text type="secondary" className="block text-xs mb-2">
              Pisahkan path dengan baris baru atau koma (misal: /assets/, /health).
            </Text>
            <Input.TextArea
              rows={4}
              placeholder="/assets/&#10;/health"
              value={excludePathsInput}
              onChange={(e) => setExcludePathsInput(e.target.value)}
            />
          </div>
          <div>
            <Text strong className="block text-xs mb-1">
              Content-Type yang Dikecualikan
            </Text>
            <Text type="secondary" className="block text-xs mb-2">
              Pisahkan tipe MIME dengan baris baru atau koma (misal: image/png).
            </Text>
            <Input.TextArea
              rows={4}
              placeholder="image/png&#10;image/jpeg"
              value={excludeTypesInput}
              onChange={(e) => setExcludeTypesInput(e.target.value)}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
