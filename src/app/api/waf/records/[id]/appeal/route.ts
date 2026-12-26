import { NextRequest, NextResponse } from "next/server";
import { canOperateWaf, getSessionFromRequest } from "@/lib/auth";
import { appealSafeLineRecord } from "@/lib/clients/safeline";
import { appendAuditEntry } from "@/lib/store";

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
    await appealSafeLineRecord(id);
    await appendAuditEntry({
      actor: session.user,
      action: "WAF_APPEAL_FALSE_POSITIVE",
      target: id,
      detail: `Submitted false positive appeal for record ${id}`,
      status: "success",
    });
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    return NextResponse.json({
      error: "Gagal mengirim laporan false positive ke SafeLine",
      detail: error instanceof Error ? error.message : String(error),
    }, { status: 502 });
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

  await appendAuditEntry({
    actor: session.user,
    action: "WAF_UNAPPEAL_FALSE_POSITIVE",
    target: id,
    detail: `Reverted false positive flag for record ${id}`,
    status: "success",
  });

  return NextResponse.json({ ok: true, id, falsePositive: false });
}
