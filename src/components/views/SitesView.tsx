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

export default function SitesView() {
  const { message } = AntdApp.useApp();
  const { userRole, openLogin, fetchData } = useWaf();
  const [sites, setSites] = useState<SafeLineSite[]>([]);
  const [certs, setCerts] = useState<SafeLineCert[]>([]);
  const [aclsBySite, setAclsBySite] = useState<Record<number, SafeLineACLRule[]>>({});
  const [loading, setLoading] = useState(true);
  const [busySiteId, setBusySiteId] = useState<number | null>(null);
  const [editingSite, setEditingSite] = useState<SafeLineSite | null>(null);
  const [excludePathsInput, setExcludePathsInput] = useState("");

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
      if (res.ok) {
        message.info(
          `Probe Situs #${site.id}: ${JSON.stringify(json.result)}`
        );
      } else {
        message.error(json?.error || "Gagal probe upstream");
      }
    } finally {
      setBusySiteId(null);
    }
  };

  const handleSaveExcludes = async () => {
    if (!editingSite) return;
    setBusySiteId(editingSite.id);
    try {
      const prefixes = excludePathsInput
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
          contentTypes: editingSite.exclude_content_type || [
            "image/png",
            "image/jpeg",
            "image/gif",
            "image/svg+xml",
            "image/x-icon",
          ],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        message.error(json?.error || "Gagal menyimpan pengecualian");
        return;
      }
      message.success(`Pengecualian Situs #${editingSite.id} diperbarui.`);
      setEditingSite(null);
      await loadSites();
    } finally {
      setBusySiteId(null);
    }
  };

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
      render: (domains: string[]) => <Text code>{domains.join(", ")}</Text>,
    },
    {
      title: "Berlaku Hingga",
      dataIndex: "valid_before",
      width: 140,
      render: (v: string) => <Text code>{v.slice(0, 10)}</Text>,
    },
    {
      title: "Status",
      dataIndex: "expired",
      width: 110,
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
        <Text type="secondary" className="text-xs">
          {sites.length} dari 10 slot situs terpakai. Kelola mode proteksi,
          pengecualian path, dan uji koneksi upstream.
        </Text>
      </Card>

      <Row gutter={[16, 16]}>
        {sites.map((site) => {
          const cert = certs.find((c) => c.id === site.cert_id);
          const acls = aclsBySite[site.id] || [];
          const enabledAcls = acls.filter((a) => a.enabled).length;
          const healthEntries = Object.entries(site.health_state || {});
          const modeTag =
            site.mode === 0 ? (
              <Tag color="green">Protect</Tag>
            ) : site.mode === 1 ? (
              <Tag color="red">Offline</Tag>
            ) : (
              <Tag color="orange">Observe</Tag>
            );

          return (
            <Col xs={24} xl={12} key={site.id}>
              <Card
                size="small"
                title={
                  <Space>
                    <Text code>#{site.id}</Text>
                    {modeTag}
                    <span className="truncate">
                      {site.comment || site.server_names[0]}
                    </span>
                  </Space>
                }
                extra={
                  <Space size="small">
                    <Popconfirm
                      title={`Aktifkan mode Protect untuk Situs #${site.id}?`}
                      onConfirm={() => handleModeChange(site.id, 0)}
                      disabled={site.mode === 0}
                    >
                      <Button
                        size="small"
                        type={site.mode === 0 ? "primary" : "default"}
                        disabled={site.mode === 0 || busySiteId === site.id}
                      >
                        Protect
                      </Button>
                    </Popconfirm>
                    <Button
                      size="small"
                      type={site.mode === 2 ? "primary" : "default"}
                      disabled={site.mode === 2 || busySiteId === site.id}
                      onClick={() => handleModeChange(site.id, 2)}
                    >
                      Observe
                    </Button>
                  </Space>
                }
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-1">
                    {site.server_names.map((d) => (
                      <Tag key={d} className="m-0 font-mono-num">
                        {d}
                      </Tag>
                    ))}
                  </div>

                  <Row gutter={[12, 12]}>
                    <Col xs={12} sm={5}>
                      <Statistic
                        title="Permintaan"
                        value={Number(site.req_value || 0)}
                        valueStyle={{ fontSize: 16 }}
                      />
                    </Col>
                    <Col xs={12} sm={5}>
                      <Statistic
                        title="Ditolak"
                        value={Number(site.denied_value || 0)}
                        valueStyle={{ fontSize: 16, color: "#cf1322" }}
                      />
                    </Col>
                    <Col xs={24} sm={8}>
                      <div className="text-xs text-gray-500">Upstream</div>
                      <Text
                        code
                        className="text-xs whitespace-nowrap"
                        style={{ whiteSpace: "nowrap" }}
                      >
                        {site.upstreams[0] || "-"}
                      </Text>
                    </Col>
                    <Col xs={24} sm={6}>
                      <div className="text-xs text-gray-500">SSL / ACL</div>
                      <Text className="text-xs font-mono-num whitespace-nowrap">
                        {cert
                          ? cert.valid_before.slice(0, 10)
                          : "HTTP"}{" "}
                        · {enabledAcls} ACL
                      </Text>
                    </Col>
                  </Row>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-500/15">
                    <Space wrap size="middle">
                      {healthEntries.map(([addr, st]) => (
                        <Badge
                          key={addr}
                          status={st.state === 0 ? "success" : "error"}
                          text={
                            <Text
                              code
                              className="text-[11px] whitespace-nowrap"
                              style={{ whiteSpace: "nowrap" }}
                            >
                              {addr} ({st.state === 0 ? "Sehat" : st.error || "Error"})
                            </Text>
                          }
                        />
                      ))}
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
          scroll={{ x: 560 }}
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
        title={`Edit Pengecualian Path — Situs #${editingSite?.id ?? ""}`}
      >
        <Text type="secondary" className="block text-xs mb-2">
          Pisahkan path dengan baris baru atau koma (misal: /assets/, /health).
        </Text>
        <Input.TextArea
          rows={4}
          value={excludePathsInput}
          onChange={(e) => setExcludePathsInput(e.target.value)}
        />
      </Modal>
    </div>
  );
}
