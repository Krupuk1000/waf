import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import {
  getSafeLineCerts,
  getSafeLineSiteAcl,
  getSafeLineSiteExcludes,
  getSafeLineSites,
} from "@/lib/clients/safeline";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }
  try {
    const [sites, certs] = await Promise.all([
      getSafeLineSites(),
      getSafeLineCerts(),
    ]);

    const aclsBySite: Record<number, unknown[]> = {};
    const enrichedSites = await Promise.all(
      sites.map(async (s) => {
        const [acls, excludes] = await Promise.all([
          getSafeLineSiteAcl(s.id).catch(() => []),
          getSafeLineSiteExcludes(s.id).catch(() => ({
            prefixes: Array.isArray(s.exclude_paths) ? s.exclude_paths : [],
            content_types: Array.isArray(s.exclude_content_type)
              ? s.exclude_content_type
              : [],
          })),
        ]);
        aclsBySite[s.id] = acls;
        return {
          ...s,
          exclude_paths: excludes.prefixes,
          exclude_content_type: excludes.content_types,
        };
      })
    );

    return NextResponse.json(
      { sites: enrichedSites, certs, aclsBySite },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal memuat daftar site dari SafeLine WAF",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
