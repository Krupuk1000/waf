import { NextRequest, NextResponse } from "next/server";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  verifyCredentials,
} from "@/lib/auth";
import { appendAuditEntry } from "@/lib/store";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const username = String(body?.username || "").trim();
    const password = String(body?.password || "");

    if (!verifyCredentials(username, password)) {
      await appendAuditEntry({
        actor: username || "unknown",
        action: "AUTH_LOGIN_FAILED",
        target: "dashboard",
        detail: "Invalid username or password",
        status: "error",
      });
      return NextResponse.json(
        { error: "Username atau password salah" },
        { status: 401 }
      );
    }

    const token = createSessionToken(username);
    await appendAuditEntry({
      actor: username,
      action: "AUTH_LOGIN",
      target: "dashboard",
      detail: "Admin login successful",
      status: "success",
    });

    const res = NextResponse.json({
      authenticated: true,
      user: username,
      role: "admin",
    });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: false, // LAN HTTP access on 10.10.114.65:3010
      path: "/",
      maxAge: 12 * 60 * 60,
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Payload login tidak valid" }, { status: 400 });
  }
}
