import { NextRequest, NextResponse } from "next/server";
import { syncSafeLineRecordsIfNeeded, toUnixSeconds } from "@/lib/aggregator";
import { getSessionFromRequest } from "@/lib/auth";
import { appendAuditEntry, getAppealedEventIds } from "@/lib/store";
import { getActiveBlockedIpChecker } from "@/lib/wafBlockStatus";

export const dynamic = "force-dynamic";

const WINDOW_SECONDS: Record<string, number> = {
  "1h": 3600,
  "24h": 86400,
  "7d": 7 * 86400,
  "30d": 30 * 86400,
};

function csvEscape(val: unknown): string {
  const str = String(val ?? "");
  if (str.includes(",") || str.includes('"') || str.includes("\n")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json(
      { error: "Login diperlukan untuk mengekspor log serangan" },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(request.url);
  const format = searchParams.get("format") === "json" ? "json" : "csv";
  const window = searchParams.get("window") || "24h";
  const site = searchParams.get("site") || "all";

  const cutoff = Math.floor(Date.now() / 1000) - (WINDOW_SECONDS[window] || 86400);
  const [synced, isIpBlocked, appealedIds] = await Promise.all([
    syncSafeLineRecordsIfNeeded(false),
    getActiveBlockedIpChecker(),
    getAppealedEventIds().catch(() => new Set<string>()),
  ]);

  const rows = synced.records
    .filter((r) => {
      const ts = toUnixSeconds(Number(r.created_at || 0));
      if (ts < cutoff) return false;
      if (site !== "all" && String(r.site_uuid) !== site) return false;
      return true;
    })
    .map((r) => ({
      ...r,
      ip_blocked: isIpBlocked(r.src_ip),
      false_positive: appealedIds.has(r.event_id),
    }));

  await appendAuditEntry({
    actor: session.user,
    action: "EXPORT_ATTACK_LOGS",
    target: `site:${site}`,
    detail: `Exported ${rows.length} records (${format.toUpperCase()}, window=${window})`,
    status: "success",
  });

  if (format === "json") {
    return new NextResponse(JSON.stringify(rows, null, 2), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="rsmm-waf-logs-${window}.json"`,
      },
    });
  }

  const header = [
    "event_id",
    "timestamp_utc",
    "site_uuid",
    "src_ip",
    "country",
    "city",
    "asn",
    "asn_org",
    "host",
    "url_path",
    "dst_port",
    "rule_id",
    "risk_level",
    "action",
    "ip_blocked",
    "false_positive",
    "ja4_fingerprint",
  ].join(",");

  const lines = rows.map((r) =>
    [
      csvEscape(r.event_id),
      csvEscape(
        new Date(toUnixSeconds(Number(r.created_at || 0)) * 1000).toISOString()
      ),
      csvEscape(r.site_uuid),
      csvEscape(r.src_ip),
      csvEscape(r.country),
      csvEscape(r.city),
      csvEscape(r.asn),
      csvEscape(r.asn_org),
      csvEscape(r.host),
      csvEscape(r.url_path),
      csvEscape(r.dst_port),
      csvEscape(r.rule_id || r.module),
      csvEscape(r.risk_level),
      csvEscape(Number(r.action) === 1 ? "BLOCK" : "OBSERVE"),
      csvEscape(r.ip_blocked ? "true" : "false"),
      csvEscape(r.false_positive ? "true" : "false"),
      csvEscape(r.ja4_fingerprint),
    ].join(",")
  );

  return new NextResponse([header, ...lines].join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rsmm-waf-logs-${window}.csv"`,
    },
  });
}
