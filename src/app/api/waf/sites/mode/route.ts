import { NextRequest, NextResponse } from "next/server";
import { canOperateWaf, getSessionFromRequest } from "@/lib/auth";
import { setSafeLineSiteMode } from "@/lib/safeline";
import { appendAuditEntry, getAlertSettings } from "@/lib/store";
import { sendAlertNotification } from "@/lib/telegram";

const MODE_LABELS: Record<number, string> = {
  0: "Protect (Defense)",
  1: "Offline (Maintenance)",
  2: "Observe (Dryrun)",
};

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session || !canOperateWaf(session.role)) {
    return NextResponse.json(
      { error: "Hak akses operator/admin diperlukan untuk mengubah mode proteksi situs" },
      { status: session ? 403 : 401 }
    );
  }

  try {
    const body = await request.json();
    const ids = Array.isArray(body?.ids)
      ? body.ids.map(Number).filter((n: number) => Number.isInteger(n) && n > 0)
      : [];
    const mode = Number(body?.mode);

    if (ids.length === 0 || ![0, 1, 2].includes(mode)) {
      return NextResponse.json(
        { error: "Parameter site IDs atau mode (0=Protect, 1=Offline, 2=Observe) tidak valid" },
        { status: 400 }
      );
    }

    await setSafeLineSiteMode(ids, mode as 0 | 1 | 2);
    const label = MODE_LABELS[mode];

    await appendAuditEntry({
      actor: session.user,
      action: "SITE_MODE_CHANGE",
      target: `sites:[${ids.join(",")}]`,
      detail: `Changed protection mode to ${label}`,
      status: "success",
    });

    const settings = await getAlertSettings();
    if (settings.alertOnConfigChange) {
      await sendAlertNotification("Perubahan Mode Proteksi Site", [
        `• Actor: ${session.user}`,
        `• Site IDs: ${ids.join(", ")}`,
        `• Mode Baru: ${label}`,
      ]);
    }

    return NextResponse.json({ ok: true, ids, mode, label });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal mengubah mode site di SafeLine",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
