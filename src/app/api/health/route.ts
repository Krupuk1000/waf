import { NextResponse } from "next/server";
import { getSafeLineSystem } from "@/lib/safeline";

export const dynamic = "force-dynamic";

export async function GET() {
  let safeline = "unreachable";
  try {
    const sys = await getSafeLineSystem();
    safeline = `ok (${sys.version})`;
  } catch (err) {
    safeline = err instanceof Error ? err.message : "error";
  }

  return NextResponse.json(
    {
      status: "ok",
      service: "rsmm-waf-command-center",
      safeline,
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
