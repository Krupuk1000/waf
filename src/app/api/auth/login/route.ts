import { NextRequest, NextResponse } from "next/server";
import {
  authenticateAndCreateSession,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { appendAuditEntry } from "@/lib/store";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const username = String(body?.username || "").trim();
    const password = String(body?.password || "");
    const ipAddress =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      request.headers.get("x-real-ip") ||
      "lan";
    const userAgent = request.headers.get("user-agent") || "";

    if (!username || !password) {
      return NextResponse.json(
        { error: "Nama pengguna dan kata sandi wajib diisi" },
        { status: 400 }
      );
    }

    const result = await authenticateAndCreateSession({
      username,
      password,
      ipAddress,
      userAgent,
    });

    if (!result) {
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
      secure: false, // LAN HTTP access on 10.10.114.65:3010
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return res;
  } catch (err) {
    return NextResponse.json(
      {
        error: "Gagal memproses autentikasi",
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
