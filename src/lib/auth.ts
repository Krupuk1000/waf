import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";

export const SESSION_COOKIE_NAME = "rsmm_waf_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

interface SessionPayload {
  user: string;
  role: "admin";
  exp: number;
}

function getSecret(): string {
  return (
    process.env.WAF_SESSION_SECRET ||
    "rsmm-waf-command-center-default-dev-secret-2026"
  );
}

export function verifyCredentials(username: string, password: string): boolean {
  const expectedUser = process.env.WAF_ADMIN_USER || "admin";
  const expectedPass = process.env.WAF_ADMIN_PASS || "S3m3ru114bgr";

  const uA = Buffer.from(username);
  const uB = Buffer.from(expectedUser);
  const pA = Buffer.from(password);
  const pB = Buffer.from(expectedPass);

  const userOk = uA.length === uB.length && crypto.timingSafeEqual(uA, uB);
  const passOk = pA.length === pB.length && crypto.timingSafeEqual(pA, pB);
  return userOk && passOk;
}

export function createSessionToken(username: string): string {
  const payload: SessionPayload = {
    user: username,
    role: "admin",
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token?: string | null): SessionPayload | null {
  if (!token || !token.includes(".")) return null;
  const [encoded, sig] = token.split(".");
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SessionPayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function getCurrentSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function getSessionFromRequest(req: NextRequest): SessionPayload | null {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}
