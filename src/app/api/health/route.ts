import { NextResponse } from "next/server";
import { getSafeLineSystem } from "@/lib/safeline";
import { getPgPool, isPostgresConfigured } from "@/lib/db/pool";
import { ensureWafSchema } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  let safeline = "unreachable";
  let database = "not_configured";

  try {
    const sys = await getSafeLineSystem();
    safeline = `ok (${sys.version})`;
  } catch (err) {
    safeline = err instanceof Error ? err.message : "error";
  }

  if (isPostgresConfigured()) {
    try {
      await ensureWafSchema();
      await getPgPool().query("SELECT 1");
      database = "ok (waf_command_center)";
    } catch (err) {
      database = err instanceof Error ? err.message : "error";
    }
  }

  return NextResponse.json(
    {
      status: "ok",
      service: "rsmm-waf-command-center",
      safeline,
      database,
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
