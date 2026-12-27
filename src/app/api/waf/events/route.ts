import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getSafeLineSecurityEvents } from "@/lib/clients/safeline";
import { getCountryCode, normalizeCountryName } from "@/lib/geo/countryCodes";
import { toUnixSeconds } from "@/lib/aggregator";
import { getActiveBlockedIpChecker } from "@/lib/wafBlockStatus";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, Number(searchParams.get("page") || 1));
  const pageSize = Math.min(
    50,
    Math.max(10, Number(searchParams.get("pageSize") || 25))
  );

  try {
    const [res, isIpBlocked] = await Promise.all([
      getSafeLineSecurityEvents(page, pageSize),
      getActiveBlockedIpChecker(),
    ]);
    const items = res.nodes.map((ev) => ({
      ...ev,
      countryCode: getCountryCode(ev.country),
      countryName: normalizeCountryName(ev.country),
      startIso: new Date(toUnixSeconds(ev.start_at) * 1000).toISOString(),
      endIso: new Date(toUnixSeconds(ev.end_at) * 1000).toISOString(),
      ipBlocked: isIpBlocked(ev.ip),
    }));
    return NextResponse.json(
      { total: res.total, page, pageSize, items },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal memuat sesi insiden SafeLine",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
