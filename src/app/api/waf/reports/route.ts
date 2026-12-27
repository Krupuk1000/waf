import { NextRequest, NextResponse } from "next/server";
import { buildWafOverview } from "@/lib/aggregator";
import { getSessionFromRequest } from "@/lib/auth";
import { formatWibDateTime } from "@/lib/formatTime";
import { getSafeLineCerts } from "@/lib/safeline";
import type { TimeWindow } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_WINDOWS = new Set<TimeWindow>(["1h", "24h", "7d", "30d"]);

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const rawWindow = (searchParams.get("window") || "7d") as TimeWindow;
  const window: TimeWindow = ALLOWED_WINDOWS.has(rawWindow) ? rawWindow : "7d";
  const format = searchParams.get("format") === "markdown" ? "markdown" : "json";

  const [overview, certs] = await Promise.all([
    buildWafOverview({
      window,
      siteId: "all",
      agent: "all",
      source: "all",
      forceSync: false,
    }),
    getSafeLineCerts().catch(() => []),
  ]);

  const report = {
    generatedAt: new Date().toISOString(),
    window,
    hospital: "RSJ dr. H. Marzoeki Mahdi Bogor (RSMM)",
    complianceRef: "IKASANDI BSSN 2026 - Proteksi #7 WAF",
    summary: overview.summary,
    topCountries: overview.countries.slice(0, 8),
    topAttackTypes: overview.attackTypes.slice(0, 8),
    topEndpoints: overview.endpoints.slice(0, 8),
    topAsns: overview.asns.slice(0, 8),
    sites: overview.sites.map((s) => ({
      id: s.id,
      comment: s.comment,
      domains: s.server_names,
      mode: s.mode === 0 ? "Protect" : s.mode === 1 ? "Offline" : "Observe",
      requests: s.req_value,
      denied: s.denied_value,
    })),
    certificates: certs.map((c) => ({
      id: c.id,
      domains: c.domains,
      validBefore: c.valid_before,
      expired: c.expired,
    })),
  };

  if (format === "markdown") {
    const md = [
      `# Laporan Keamanan WAF & SIEM RSMM Bogor (${window})`,
      `- **Waktu Generate**: ${formatWibDateTime(report.generatedAt)} WIB`,
      `- **Referensi Kepatuhan**: ${report.complianceRef}`,
      `- **SafeLine Engine**: v${report.summary.safelineVersion} (${report.summary.safelineEdition})`,
      "",
      "## 1. Ringkasan Eksekutif",
      `- Total Permintaan (Access): **${report.summary.totalAccess.toLocaleString("id-ID")}** (PV: ${report.summary.totalPv.toLocaleString("id-ID")})`,
      `- Total Deteksi Serangan SafeLine: **${report.summary.safelineAttacks.toLocaleString("id-ID")}** (Blocked: ${report.summary.safelineBlocked}, Observe: ${report.summary.safelineObserve})`,
      `- Total Anomali Wazuh SIEM: **${report.summary.wazuhAnomali.toLocaleString("id-ID")}** (4xx: ${report.summary.client4xx}, 5xx: ${report.summary.server5xx})`,
      `- Site Aktif: **${report.summary.activeSites}** (${report.summary.protectSites} Protect, ${report.summary.observeSites} Observe)`,
      "",
      "## 2. Kategori Serangan Terbanyak",
      ...report.topAttackTypes.map(
        (a) => `- \`${a.ruleId}\` (${a.label}): **${a.count}** (Block: ${a.blocked}, Observe: ${a.observe})`
      ),
      "",
      "## 3. Negara Sumber Teratas",
      ...report.topCountries.map(
        (c) => `- [${c.countryCode}] ${c.country}: **${c.count}** (${c.percentage}%)`
      ),
      "",
      "## 4. Status Protected Sites",
      ...report.sites.map(
        (s) => `- **Site #${s.id}** (${s.domains.join(", ")}): Mode **${s.mode}** · Req: ${s.requests} · Denied: ${s.denied}`
      ),
      "",
      "## 5. Sertifikat SSL/TLS",
      ...report.certificates.map(
        (c) => `- Cert #${c.id} (${c.domains.join(", ")}): Berlaku s/d \`${c.validBefore}\` (${c.expired ? "EXPIRED" : "Valid"})`
      ),
      "",
    ].join("\n");

    return new NextResponse(md, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="rsmm-waf-report-${window}.md"`,
      },
    });
  }

  return NextResponse.json(report, {
    headers: { "Cache-Control": "no-store" },
  });
}
