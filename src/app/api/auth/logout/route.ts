import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest, SESSION_COOKIE_NAME } from "@/lib/auth";
import { appendAuditEntry } from "@/lib/store";

export async function POST(request: NextRequest) {
  const session = getSessionFromRequest(request);
  if (session) {
    await appendAuditEntry({
      actor: session.user,
      action: "AUTH_LOGOUT",
      target: "dashboard",
      detail: "Admin logged out",
      status: "success",
    });
  }
  const res = NextResponse.json({ authenticated: false });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
