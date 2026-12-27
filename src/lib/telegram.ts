import http from "node:http";
import https from "node:https";
import { validateWebhookUrl } from "./security";
import { getAlertSettings } from "./store";

export async function sendAlertNotification(
  title: string,
  lines: string[]
): Promise<{ ok: boolean; error?: string }> {
  const settings = await getAlertSettings();
  const message = `🛡️ *RSMM WAF Command Center*\n*${title}*\n${lines.join("\n")}`;

  const errors: string[] = [];
  let attempted = 0;

  if (
    settings.telegramEnabled &&
    settings.telegramBotToken.trim() &&
    settings.telegramChatId.trim()
  ) {
    attempted += 1;
    try {
      await postJson(
        `https://api.telegram.org/bot${settings.telegramBotToken.trim()}/sendMessage`,
        {
          chat_id: settings.telegramChatId.trim(),
          text: message,
          parse_mode: "Markdown",
          disable_web_page_preview: true,
        }
      );
    } catch (err) {
      errors.push(`Telegram: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  if (settings.webhookUrl.trim()) {
    attempted += 1;
    const webhookCheck = validateWebhookUrl(settings.webhookUrl);
    if (!webhookCheck.ok) {
      errors.push(`Webhook: ${webhookCheck.error || "URL Webhook tidak valid"}`);
    } else {
      try {
        await postJson(webhookCheck.url, {
          source: "rsmm-waf-command-center",
          title,
          lines,
          timestamp: new Date().toISOString(),
        });
      } catch (err) {
        errors.push(`Webhook: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  if (attempted === 0) {
    return {
      ok: false,
      error:
        "Belum ada kanal notifikasi aktif. Aktifkan Telegram Bot (Token & Chat ID) atau isi URL Webhook lalu klik Simpan Pengaturan terlebih dahulu.",
    };
  }

  return errors.length > 0 ? { ok: false, error: errors.join("; ") } : { ok: true };
}

function postJson(urlStr: string, body: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const payload = JSON.stringify(body);
    const transport = url.protocol === "http:" ? http : https;
    const req = transport.request(
      {
        hostname: url.hostname,
        port: url.port || (url.protocol === "http:" ? 80 : 443),
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
        },
        timeout: 6000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          if (!res.statusCode || res.statusCode >= 400) {
            reject(
              new Error(
                `HTTP ${res.statusCode}: ${Buffer.concat(chunks)
                  .toString("utf8")
                  .slice(0, 160)}`
              )
            );
            return;
          }
          resolve();
        });
      }
    );
    req.on("timeout", () => req.destroy(new Error("Request timeout")));
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}
