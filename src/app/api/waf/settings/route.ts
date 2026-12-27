import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest, isAdminRole } from "@/lib/auth";
import {
  isMaskedPlaceholder,
  maskSecretValue,
  validateWebhookUrl,
} from "@/lib/security";
import {
  appendAuditEntry,
  getAlertSettings,
  saveAlertSettings,
} from "@/lib/store";
import { sendAlertNotification } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }

  const settings = await getAlertSettings();

  return NextResponse.json(
    {
      ...settings,
      telegramBotToken: maskSecretValue(settings.telegramBotToken),
      telegramBotTokenConfigured: Boolean(settings.telegramBotToken),
      authenticated: true,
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
        `• Status: Koneksi notifikasi dari Command Center berhasil.`,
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

    const webhookCheck = validateWebhookUrl(String(body?.webhookUrl ?? ""));
    if (!webhookCheck.ok) {
      return NextResponse.json(
        { error: webhookCheck.error || "URL Webhook tidak valid" },
        { status: 400 }
      );
    }

    const current = await getAlertSettings();
    const rawToken = String(body?.telegramBotToken ?? "").trim();
    const nextToken = isMaskedPlaceholder(rawToken, current.telegramBotToken)
      ? current.telegramBotToken
      : rawToken;

    const updated = await saveAlertSettings({
      telegramEnabled: Boolean(body?.telegramEnabled),
      telegramBotToken: nextToken,
      telegramChatId: String(body?.telegramChatId ?? "").trim(),
      webhookUrl: webhookCheck.url,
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

    return NextResponse.json({
      ok: true,
      settings: {
        ...updated,
        telegramBotToken: maskSecretValue(updated.telegramBotToken),
        telegramBotTokenConfigured: Boolean(updated.telegramBotToken),
      },
    });
  } catch (error) {
    console.error("[waf/settings] Error:", error);
    return NextResponse.json(
      { error: "Gagal menyimpan pengaturan" },
      { status: 400 }
    );
  }
}
