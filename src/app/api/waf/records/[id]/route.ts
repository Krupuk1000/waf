import { NextRequest, NextResponse } from "next/server";
import { getSafeLineRecordDetail } from "@/lib/safeline";
import { getCachedRecords } from "@/lib/store";
import { formatRuleLabel, toUnixSeconds } from "@/lib/aggregator";
import { getCountryCode, normalizeCountryName } from "@/lib/countryCodes";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return NextResponse.json({ error: "Event ID tidak valid" }, { status: 400 });
  }

  const live = await getSafeLineRecordDetail(id);
  const cached = await getCachedRecords();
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
  });
}
