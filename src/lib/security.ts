import net from "node:net";
import { NextRequest } from "next/server";

const COMMON_WEAK_PASSWORDS = new Set([
  "admin123",
  "admin1234",
  "password",
  "password123",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "S3m3ru114bgr",
  "SecretPassword",
  "rsmmbogor",
]);

export function getClientIp(request: NextRequest): string {
  const trustProxy = process.env.TRUST_PROXY === "true";
  if (trustProxy) {
    const xff = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (xff && net.isIP(xff)) return xff;
    const realIp = request.headers.get("x-real-ip")?.trim();
    if (realIp && net.isIP(realIp)) return realIp;
  }
  return "lan-direct";
}

export function isSecureRequest(request: NextRequest): boolean {
  if (process.env.WAF_COOKIE_SECURE === "true") return true;
  if (process.env.WAF_COOKIE_SECURE === "false") return false;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto === "https" || request.nextUrl.protocol === "https:";
}

export function validatePasswordStrength(password: string): string | null {
  if (password.length < 10) {
    return "Kata sandi minimal 10 karakter";
  }
  if (password.length > 128) {
    return "Kata sandi maksimal 128 karakter";
  }
  if (COMMON_WEAK_PASSWORDS.has(password)) {
    return "Kata sandi terlalu umum atau menggunakan kredensial bawaan";
  }
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^a-zA-Z0-9]/.test(password);
  const classes = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  if (classes < 3) {
    return "Kata sandi harus mengandung minimal 3 jenis karakter (huruf besar, huruf kecil, angka, atau simbol)";
  }
  return null;
}

function isBlockedPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 127) return true; // loopback / unspecified
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (process.env.ALLOW_INTERNAL_WEBHOOK !== "true") {
    if (a === 10) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function validateWebhookUrl(rawUrl: string): {
  ok: boolean;
  url: string;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: true, url: "" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, url: "", error: "Format URL Webhook tidak valid" };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      url: "",
      error: "URL Webhook wajib menggunakan protokol HTTPS",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      url: "",
      error: "URL Webhook tidak boleh menyertakan kredensial user/password",
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host === "::1" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    !host.includes(".")
  ) {
    return {
      ok: false,
      url: "",
      error: "Hostname Webhook internal/loopback tidak diizinkan",
    };
  }

  const ipType = net.isIP(host);
  if (ipType === 4 && isBlockedPrivateIpv4(host)) {
    return {
      ok: false,
      url: "",
      error: "Alamat IP Webhook privat/loopback tidak diizinkan",
    };
  }
  if (ipType === 6) {
    const normalized = host.toLowerCase();
    if (
      normalized === "::1" ||
      normalized === "::" ||
      normalized.startsWith("fe80:") ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd")
    ) {
      return {
        ok: false,
        url: "",
        error: "Alamat IPv6 Webhook privat/loopback tidak diizinkan",
      };
    }
  }

  return { ok: true, url: parsed.toString() };
}

export function escapeCsvCell(val: unknown): string {
  let str = String(val ?? "");
  // Prevent CSV Formula Injection in Excel / LibreOffice Calc
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (
    str.includes(",") ||
    str.includes('"') ||
    str.includes("\n") ||
    str.includes("\r")
  ) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function maskSecretValue(val: string): string {
  if (!val) return "";
  if (val.length <= 8) return "********";
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

export function isMaskedPlaceholder(input: string, existingSecret: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  if (trimmed === "********") return true;
  if (existingSecret && trimmed === maskSecretValue(existingSecret)) return true;
  return false;
}
