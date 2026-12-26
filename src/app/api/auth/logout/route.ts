import { NextRequest, NextResponse } from "next/server";
import {
  getSessionFromRequest,
  revokeSessionToken,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { appendAuditEntry } from "@/lib/store";

export async function POST(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const session = await getSessionFromRequest(request);
  if (session) {
    await appendAuditEntry({
      actor: session.user,
      action: "AUTH_LOGOUT",
      target: "dashboard",
      detail: "User logged out and session revoked",
      status: "success",
    });
  }
  await revokeSessionToken(token);
  const res = NextResponse.json({ authenticated: false });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
