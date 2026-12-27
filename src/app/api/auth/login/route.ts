import { NextRequest, NextResponse } from "next/server";
import {
  authenticateAndCreateSession,
  checkLoginRateLimit,
  clearLoginFailures,
  recordLoginFailure,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getClientIp, isSecureRequest } from "@/lib/security";
import { appendAuditEntry } from "@/lib/store";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const username = String(body?.username || "").trim();
    const password = String(body?.password || "");
    const ipAddress = getClientIp(request);
    const userAgent = (request.headers.get("user-agent") || "").slice(0, 300);

    if (!username || !password) {
      return NextResponse.json(
        { error: "Nama pengguna dan kata sandi wajib diisi" },
        { status: 400 }
      );
    }

    const rate = await checkLoginRateLimit(username, ipAddress);
    if (!rate.allowed) {
      await appendAuditEntry({
        actor: username || "unknown",
        action: "AUTH_LOGIN_RATE_LIMITED",
        target: "dashboard",
        detail: `Login temporarily locked (${rate.retryAfterSeconds}s remaining)`,
        status: "error",
        ipAddress,
      });
      return NextResponse.json(
        {
          error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${Math.ceil(
            rate.retryAfterSeconds / 60
          )} menit.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const result = await authenticateAndCreateSession({
      username,
      password,
      ipAddress,
      userAgent,
    });

    if (!result) {
      await recordLoginFailure(username, ipAddress);
      await appendAuditEntry({
        actor: username || "unknown",
        action: "AUTH_LOGIN_FAILED",
        target: "dashboard",
        detail: "Invalid credentials or inactive account",
        status: "error",
        ipAddress,
      });
      return NextResponse.json(
        { error: "Nama pengguna atau kata sandi salah, atau akun nonaktif" },
        { status: 401 }
      );
    }

    await clearLoginFailures(username, ipAddress);
    await appendAuditEntry({
      actor: result.session.user,
      action: "AUTH_LOGIN",
      target: "dashboard",
      detail: `Login successful (role=${result.session.role})`,
      status: "success",
      ipAddress,
    });

    const res = NextResponse.json({
      authenticated: true,
      user: result.session.user,
      displayName: result.session.displayName,
      role: result.session.role,
    });
    res.cookies.set(SESSION_COOKIE_NAME, result.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isSecureRequest(request),
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return res;
  } catch (err) {
    console.error("[auth/login] Unexpected error:", err);
    return NextResponse.json(
      { error: "Gagal memproses autentikasi" },
      { status: 500 }
    );
  }
}
