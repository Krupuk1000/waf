import { NextResponse } from "next/server";
import { getSafeLineSystem } from "@/lib/safeline";
import { getPgPool, isPostgresConfigured } from "@/lib/db/pool";
import { ensureWafSchema } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  let safelineOk = false;
  let databaseOk = false;

  try {
    await getSafeLineSystem();
    safelineOk = true;
  } catch (err) {
    console.error("[health] SafeLine check failed:", err);
  }

  if (isPostgresConfigured()) {
    try {
      await ensureWafSchema();
      await getPgPool().query("SELECT 1");
      databaseOk = true;
    } catch (err) {
      console.error("[health] Database check failed:", err);
    }
  }

  return NextResponse.json(
    {
      status: safelineOk && databaseOk ? "ok" : "degraded",
      service: "rsmm-waf-command-center",
      safeline: safelineOk ? "ok" : "unreachable",
      database: !isPostgresConfigured()
        ? "not_configured"
        : databaseOk
        ? "ok"
        : "error",
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
