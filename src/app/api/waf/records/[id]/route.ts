import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getSafeLineRecordDetail } from "@/lib/safeline";
import { getAppealedEventIds, getCachedRecords } from "@/lib/store";
import { formatRuleLabel, toUnixSeconds } from "@/lib/aggregator";
import { getCountryCode, normalizeCountryName } from "@/lib/countryCodes";
import { getActiveBlockedIpChecker } from "@/lib/wafBlockStatus";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }
  const { id } = await context.params;
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return NextResponse.json({ error: "Event ID tidak valid" }, { status: 400 });
  }

  const [live, cached, isIpBlocked, appealedIds] = await Promise.all([
    getSafeLineRecordDetail(id),
    getCachedRecords(),
    getActiveBlockedIpChecker(),
    getAppealedEventIds().catch(() => new Set<string>()),
  ]);
  const fallback = cached.records.find((r) => r.event_id === id) || null;
  const record = live || fallback;

  if (!record) {
    return NextResponse.json(
      { error: "Record tidak ditemukan di SafeLine atau cache lokal" },
      { status: 404 }
    );
  }

  return NextResponse.json({
    ...record,
    timestampIso: new Date(
      toUnixSeconds(Number(record.created_at || 0)) * 1000
    ).toISOString(),
    countryCode: getCountryCode(record.country),
    countryName: normalizeCountryName(record.country),
    ruleLabel: formatRuleLabel(record.rule_id || record.module),
    ipBlocked: isIpBlocked(record.src_ip),
    falsePositive: appealedIds.has(record.event_id),
  });
}
