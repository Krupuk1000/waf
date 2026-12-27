import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import {
  getSafeLineBotRecords,
  getSafeLineSiteAcl,
  getSafeLineSites,
  getSafeLineSiteWaiting,
} from "@/lib/clients/safeline";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }
  try {
    const [sites, globalAcls, logs] = await Promise.all([
      getSafeLineSites(),
      getSafeLineSiteAcl(0).catch(() => []),
      getSafeLineBotRecords(),
    ]);

    const siteConfigs = await Promise.all(
      sites.map(async (s) => {
        const [acls, waiting] = await Promise.all([
          getSafeLineSiteAcl(s.id).catch(() => []),
          getSafeLineSiteWaiting(s.id).catch(() => null),
        ]);
        const useGlobal = acls.length > 0 && acls.every((a) => a.use_global);
        return {
          id: s.id,
          name: s.comment || s.server_names[0] || `Situs #${s.id}`,
          domains: s.server_names,
          mode: s.mode,
          acl_enabled: s.acl_enabled,
          use_global: useGlobal,
          acls,
          waiting,
        };
      })
    );

    return NextResponse.json(
      {
        globalAcls,
        sites: siteConfigs,
        aclLogs: logs.aclLogs,
        waitingLogs: logs.waitingLogs,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal memuat konfigurasi HTTP Flood (Rate Limiting & Waiting Room)",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
