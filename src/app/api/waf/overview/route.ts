import { NextRequest, NextResponse } from "next/server";
import { buildWafOverview } from "@/lib/aggregator";
import { getSessionFromRequest } from "@/lib/auth";
import type { DataSourceFilter, TimeWindow } from "@/lib/types";

export const dynamic = "force-dynamic";

const ALLOWED_WINDOWS = new Set<TimeWindow>(["1h", "24h", "7d", "30d"]);
const ALLOWED_SOURCES = new Set<DataSourceFilter>(["all", "safeline", "wazuh"]);

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const rawWindow = (searchParams.get("window") || "24h") as TimeWindow;
  const window: TimeWindow = ALLOWED_WINDOWS.has(rawWindow) ? rawWindow : "24h";
  const rawSite = searchParams.get("site") || "all";
  const siteId = /^[0-9]+$/.test(rawSite) ? rawSite : "all";
  const rawAgent = searchParams.get("agent") || "all";
  const agent = /^[a-zA-Z0-9._-]+$/.test(rawAgent) ? rawAgent : "all";
  const rawSource = (searchParams.get("source") || "all") as DataSourceFilter;
  const source: DataSourceFilter = ALLOWED_SOURCES.has(rawSource)
    ? rawSource
    : "all";
  const forceSync = searchParams.get("sync") === "1";

  try {
    const data = await buildWafOverview({
      window,
      siteId,
      agent,
      source,
      forceSync,
    });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal mengumpulkan telemetri WAF",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
