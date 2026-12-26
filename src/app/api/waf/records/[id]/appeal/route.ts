import { NextRequest, NextResponse } from "next/server";
import { canOperateWaf, getSessionFromRequest } from "@/lib/auth";
import {
  appealSafeLineRecord,
  createSafeLinePolicy,
  deleteSafeLinePolicy,
  getSafeLinePolicies,
  getSafeLineRecordDetail,
} from "@/lib/clients/safeline";
import {
  appendAuditEntry,
  getCachedRecords,
  getFalsePositivePolicyId,
} from "@/lib/store";

function fpPolicyName(id: string): string {
  return `RSMM FP Allow [${id.slice(0, 8)}]`;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session || !canOperateWaf(session.role)) {
    return NextResponse.json(
      { error: "Hak akses operator/admin diperlukan untuk menandai False Positive" },
      { status: session ? 403 : 401 }
    );
  }

  const { id } = await context.params;
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return NextResponse.json({ error: "Event ID tidak valid" }, { status: 400 });
  }

  try {
    let scope = "ip_endpoint";
    try {
      const body = await request.json();
      if (body?.scope === "endpoint") scope = "endpoint";
    } catch {
      // Optional JSON body
    }

    const [liveDetail, cached, existingPolicies] = await Promise.all([
      getSafeLineRecordDetail(id),
      getCachedRecords(),
      getSafeLinePolicies().catch(() => []),
    ]);
    const record =
      liveDetail || cached.records.find((r) => r.event_id === id) || null;

    // 1. Send official appeal feedback to SafeLine CE
    await appealSafeLineRecord(id).catch(() => {});

    // 2. Create real SafeLine Allow (action=0) policy so WAF actually permits this request
    const name = fpPolicyName(id);
    let policyId: number | null =
      existingPolicies.find((p) => p.name === name)?.id ?? null;

    if (!policyId && record) {
      const conditions: Array<{ k: string; op: string; v: string[]; sub_k?: string }> = [];
      if (scope === "ip_endpoint" && record.src_ip && record.src_ip !== "-") {
        conditions.push({ k: "src_ip", op: "eq", v: [record.src_ip], sub_k: "" });
      }
      if (record.host && record.host !== "-") {
        conditions.push({ k: "host", op: "eq", v: [record.host], sub_k: "" });
      }
      if (record.url_path) {
        conditions.push({ k: "uri_no_query", op: "eq", v: [record.url_path], sub_k: "" });
      }
      if (conditions.length > 0) {
        policyId = await createSafeLinePolicy({
          name,
          action: 0,
          pattern: [conditions],
          is_enabled: true,
        });
        if (!policyId) {
          const refreshed = await getSafeLinePolicies().catch(() => []);
          policyId = refreshed.find((p) => p.name === name)?.id ?? null;
        }
      }
    }

    await appendAuditEntry({
      actor: session.user,
      action: "WAF_APPEAL_FALSE_POSITIVE",
      target: id,
      detail: `fpPolicyId:${policyId ?? "none"} | scope=${scope} | ${record?.src_ip || "-"} ${record?.host || ""}${record?.url_path || ""}`,
      status: "success",
    });
    return NextResponse.json({
      ok: true,
      id,
      policyId,
      scope,
      falsePositive: true,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal mengirim laporan false positive ke SafeLine",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(request);
  if (!session || !canOperateWaf(session.role)) {
    return NextResponse.json(
      {
        error:
          "Hak akses operator/admin diperlukan untuk membatalkan status False Positive",
      },
      { status: session ? 403 : 401 }
    );
  }

  const { id } = await context.params;
  if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
    return NextResponse.json({ error: "Event ID tidak valid" }, { status: 400 });
  }

  try {
    const [storedPolicyId, policies] = await Promise.all([
      getFalsePositivePolicyId(id),
      getSafeLinePolicies().catch(() => []),
    ]);

    const policyIdsToRemove = new Set<number>();
    if (storedPolicyId && policies.some((p) => p.id === storedPolicyId)) {
      policyIdsToRemove.add(storedPolicyId);
    }
    const namedPolicy = policies.find((p) => p.name === fpPolicyName(id));
    if (namedPolicy) policyIdsToRemove.add(namedPolicy.id);

    const deletedPolicyIds: number[] = [];
    for (const pid of policyIdsToRemove) {
      await deleteSafeLinePolicy(pid);
      deletedPolicyIds.push(pid);
    }

    await appendAuditEntry({
      actor: session.user,
      action: "WAF_UNAPPEAL_FALSE_POSITIVE",
      target: id,
      detail: `Reverted false positive flag for record ${id}${deletedPolicyIds.length > 0 ? ` & deleted SafeLine Allow policy ${deletedPolicyIds.map((p) => `#${p}`).join(", ")}` : ""}`,
      status: "success",
    });

    return NextResponse.json({
      ok: true,
      id,
      deletedPolicyIds,
      falsePositive: false,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal menghapus rule False Positive di SafeLine",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
