import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest, isAdminRole } from "@/lib/auth";
import {
  appendAuditEntry,
  getAlertSettings,
  saveAlertSettings,
} from "@/lib/store";
import { sendAlertNotification } from "@/lib/telegram";

export const dynamic = "force-dynamic";

function maskSecret(val: string): string {
  if (!val) return "";
  if (val.length <= 8) return "********";
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  const settings = await getAlertSettings();

  return NextResponse.json(
    {
      ...settings,
      telegramBotToken: isAdminRole(session?.role)
        ? settings.telegramBotToken
        : maskSecret(settings.telegramBotToken),
      authenticated: Boolean(session),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session || !isAdminRole(session.role)) {
    return NextResponse.json(
      { error: "Hak akses Admin diperlukan untuk menyimpan pengaturan alert" },
      { status: session ? 403 : 401 }
    );
  }

  try {
    const body = await request.json();
    if (body?.testAlert) {
      const result = await sendAlertNotification("Uji Koneksi Alert WAF", [
        `• Penguji: ${session.user}`,
        `• Status: Koneksi notifikasi dari 10.10.114.65:3010 berhasil.`,
      ]);
      await appendAuditEntry({
        actor: session.user,
        action: "ALERT_TEST",
        target: "telegram_webhook",
        detail: result.ok ? "Test notification sent" : result.error || "Failed",
        status: result.ok ? "success" : "error",
      });
      const statusCode = result.ok
        ? 200
        : result.error?.includes("Belum ada kanal notifikasi aktif")
        ? 400
        : 502;
      return NextResponse.json(result, { status: statusCode });
    }

    const updated = await saveAlertSettings({
      telegramEnabled: Boolean(body?.telegramEnabled),
      telegramBotToken: String(body?.telegramBotToken ?? ""),
      telegramChatId: String(body?.telegramChatId ?? ""),
      webhookUrl: String(body?.webhookUrl ?? ""),
      alertOnCriticalAttack: Boolean(body?.alertOnCriticalAttack ?? true),
      alertOnConfigChange: Boolean(body?.alertOnConfigChange ?? true),
      syncIntervalSeconds: Number(body?.syncIntervalSeconds ?? 30),
    });

    await appendAuditEntry({
      actor: session.user,
      action: "SETTINGS_UPDATE",
      target: "alert_settings",
      detail: `Updated alert settings (telegram=${updated.telegramEnabled})`,
      status: "success",
    });

    return NextResponse.json({ ok: true, settings: updated });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal menyimpan pengaturan",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 400 }
    );
  }
}
