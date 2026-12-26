import { NextResponse } from "next/server";
import { getAuditLog } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const entries = await getAuditLog();
  return NextResponse.json(
    { entries },
    { headers: { "Cache-Control": "no-store" } }
  );
}
