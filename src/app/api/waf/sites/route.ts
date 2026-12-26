import { NextResponse } from "next/server";
import {
  getSafeLineCerts,
  getSafeLineSiteAcl,
  getSafeLineSites,
} from "@/lib/safeline";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [sites, certs] = await Promise.all([
      getSafeLineSites(),
      getSafeLineCerts(),
    ]);

    const aclsBySite: Record<number, unknown[]> = {};
    await Promise.all(
      sites.map(async (s) => {
        try {
          aclsBySite[s.id] = await getSafeLineSiteAcl(s.id);
        } catch {
          aclsBySite[s.id] = [];
        }
      })
    );

    return NextResponse.json(
      { sites, certs, aclsBySite },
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
