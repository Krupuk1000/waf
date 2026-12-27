import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import {
  getSafeLineBotRecords,
  getSafeLineSiteChaos,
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
    const [sites, records] = await Promise.all([
      getSafeLineSites(),
      getSafeLineBotRecords(),
    ]);

    const perSite = await Promise.all(
      sites.map(async (s) => {
        const [waiting, chaos] = await Promise.all([
          getSafeLineSiteWaiting(s.id).catch(() => null),
          getSafeLineSiteChaos(s.id).catch(() => null),
        ]);
        return {
          id: s.id,
          name: s.comment || s.server_names[0],
          domains: s.server_names,
          challenge_is_enabled: s.challenge_is_enabled,
          cc_bot: s.cc_bot,
          acl_enabled: s.acl_enabled,
          waiting,
          chaos,
        };
      })
    );

    return NextResponse.json(
      {
        sites: perSite,
        ...records,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal memuat konfigurasi Bot, Challenge & Waiting Room",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
