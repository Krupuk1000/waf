import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextRequest } from "next/server";
import { getPgPool, isPostgresConfigured } from "./db/pool";
import { ensureWafSchema, verifyPasswordHash } from "./db/schema";

export const SESSION_COOKIE_NAME = "rsmm_waf_session";
const SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

export type UserRole = "admin" | "operator" | "viewer";

export interface AuthenticatedSession {
  sessionId: string;
  userId: number;
  user: string;
  displayName: string;
  role: UserRole;
  exp: number;
}

interface CookiePayload {
  sid: string;
  uid: number;
  user: string;
  role: UserRole;
  exp: number;
}

function getSecret(): string {
  return (
    process.env.WAF_SESSION_SECRET ||
    "rsmm-waf-command-center-default-dev-secret-2026"
  );
}

function signCookie(payload: CookiePayload): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

export function verifyCookieSignature(token?: string | null): CookiePayload | null {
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
    ) as CookiePayload;
    if (!payload.exp || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export async function authenticateAndCreateSession(params: {
  username: string;
  password: string;
  ipAddress?: string;
  userAgent?: string;
}): Promise<{ token: string; session: AuthenticatedSession } | null> {
  const { username, password, ipAddress, userAgent } = params;
  if (!isPostgresConfigured()) return null;

  await ensureWafSchema();
  const pool = getPgPool();

  const { rows } = await pool.query<{
    id: number;
    username: string;
    display_name: string;
    password_hash: string;
    role: UserRole;
    is_active: boolean;
  }>(
    `SELECT id, username, display_name, password_hash, role, is_active
     FROM waf_users
     WHERE LOWER(username) = LOWER($1)
     LIMIT 1`,
    [username.trim()]
  );

  const user = rows[0];
  if (!user || !user.is_active) return null;
  if (!verifyPasswordHash(password, user.password_hash)) return null;

  const sessionId = crypto.randomUUID();
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload: CookiePayload = {
    sid: sessionId,
    uid: user.id,
    user: user.username,
    role: user.role,
    exp,
  };
  const token = signCookie(payload);
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");

  await pool.query(
    `INSERT INTO waf_sessions (id, user_id, token_hash, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, $5, to_timestamp($6))`,
    [sessionId, user.id, tokenHash, ipAddress || null, userAgent || null, exp]
  );

  await pool.query(
    `UPDATE waf_users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1`,
    [user.id]
  );

  // Clean up expired sessions opportunistically
  await pool
    .query(`DELETE FROM waf_sessions WHERE expires_at < NOW()`)
    .catch(() => {});

  return {
    token,
    session: {
      sessionId,
      userId: user.id,
      user: user.username,
      displayName: user.display_name,
      role: user.role,
      exp,
    },
  };
}

export async function validateSessionToken(
  token?: string | null
): Promise<AuthenticatedSession | null> {
  const payload = verifyCookieSignature(token);
  if (!payload || !isPostgresConfigured()) return null;

  try {
    await ensureWafSchema();
    const pool = getPgPool();
    const tokenHash = crypto.createHash("sha256").update(token!).digest("hex");

    const { rows } = await pool.query<{
      session_id: string;
      user_id: number;
      username: string;
      display_name: string;
      role: UserRole;
      is_active: boolean;
      exp_epoch: string;
    }>(
      `SELECT s.id::text AS session_id, u.id AS user_id, u.username, u.display_name,
              u.role, u.is_active, EXTRACT(EPOCH FROM s.expires_at)::bigint::text AS exp_epoch
       FROM waf_sessions s
       JOIN waf_users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.token_hash = $2 AND s.expires_at > NOW()
       LIMIT 1`,
      [payload.sid, tokenHash]
    );

    const row = rows[0];
    if (!row || !row.is_active) return null;

    return {
      sessionId: row.session_id,
      userId: row.user_id,
      user: row.username,
      displayName: row.display_name,
      role: row.role,
      exp: Number(row.exp_epoch),
    };
  } catch {
    return null;
  }
}

export async function revokeSessionToken(token?: string | null): Promise<void> {
  if (!token || !isPostgresConfigured()) return;
  try {
    await ensureWafSchema();
    const pool = getPgPool();
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    await pool.query(`DELETE FROM waf_sessions WHERE token_hash = $1`, [tokenHash]);
  } catch {
    // ignore cleanup failures
  }
}

export async function getCurrentSession(): Promise<AuthenticatedSession | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return validateSessionToken(token);
}

export async function getSessionFromRequest(
  req: NextRequest
): Promise<AuthenticatedSession | null> {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  return validateSessionToken(token);
}

export function canOperateWaf(role?: UserRole | null): boolean {
  return role === "admin" || role === "operator";
}

export function isAdminRole(role?: UserRole | null): boolean {
  return role === "admin";
}
