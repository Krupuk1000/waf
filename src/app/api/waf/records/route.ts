import { NextRequest, NextResponse } from "next/server";
import {
  formatRuleLabel,
  syncSafeLineRecordsIfNeeded,
  toUnixSeconds,
} from "@/lib/aggregator";
import { getCountryCode, normalizeCountryName } from "@/lib/countryCodes";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const pageSize = Math.min(
    100,
    Math.max(10, Number(searchParams.get("pageSize") || 30))
  );
  const site = searchParams.get("site") || "all";
  const rule = searchParams.get("rule") || "all";
  const action = searchParams.get("action") || "all";
  const query = (searchParams.get("q") || "").trim().toLowerCase();

  const synced = await syncSafeLineRecordsIfNeeded(false);
  const filtered = synced.records.filter((r) => {
    if (site !== "all" && String(r.site_uuid) !== site) return false;
    if (rule !== "all" && (r.rule_id || r.module) !== rule) return false;
    if (action === "deny" && Number(r.action) !== 1) return false;
    if (action === "observe" && Number(r.action) !== 0) return false;
    if (query) {
      const hay = `${r.src_ip} ${r.host} ${r.url_path} ${r.rule_id} ${r.asn_org} ${r.ja4_fingerprint} ${r.country}`.toLowerCase();
      if (!hay.includes(query)) return false;
    }
    return true;
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize).map((r) => ({
    ...r,
    timestampIso: new Date(
      toUnixSeconds(Number(r.created_at || 0)) * 1000
    ).toISOString(),
    countryCode: getCountryCode(r.country),
    countryName: normalizeCountryName(r.country),
    ruleLabel: formatRuleLabel(r.rule_id || r.module),
  }));

  return NextResponse.json(
    {
      total,
      page,
      pageSize,
      lastSyncAt: synced.lastSyncAt,
      items,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
