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

const DEV_FALLBACK_SECRET = crypto.randomBytes(32).toString("hex");

function getSecret(): string {
  const secret = (process.env.WAF_SESSION_SECRET || "").trim();
  if (secret && secret !== "rsmm-waf-session-secret-change-me") {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("WAF_SESSION_SECRET wajib dikonfigurasi di environment production");
  }
  return DEV_FALLBACK_SECRET;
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

export async function revokeUserSessions(
  userId: number,
  exceptSessionId?: string
): Promise<void> {
  if (!isPostgresConfigured()) return;
  try {
    await ensureWafSchema();
    const pool = getPgPool();
    if (exceptSessionId) {
      await pool.query(
        `DELETE FROM waf_sessions WHERE user_id = $1 AND id::text <> $2`,
        [userId, exceptSessionId]
      );
    } else {
      await pool.query(`DELETE FROM waf_sessions WHERE user_id = $1`, [userId]);
    }
  } catch {
    // ignore cleanup failures
  }
}

const LOGIN_MAX_ATTEMPTS = 5;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_LOCK_SECONDS = 15 * 60;

function loginAttemptKeys(username: string, ipAddress: string): string[] {
  const keys = [`user:${username.trim().toLowerCase()}`];
  if (ipAddress && ipAddress !== "lan-direct") {
    keys.push(`ip:${ipAddress}`);
  }
  return keys;
}

export async function checkLoginRateLimit(
  username: string,
  ipAddress: string
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  if (!isPostgresConfigured()) return { allowed: true, retryAfterSeconds: 0 };
  await ensureWafSchema();
  const pool = getPgPool();
  const keys = loginAttemptKeys(username, ipAddress);

  const { rows } = await pool.query<{ retry_sec: number }>(
    `SELECT CEIL(EXTRACT(EPOCH FROM (locked_until - NOW())))::int AS retry_sec
     FROM waf_login_attempts
     WHERE attempt_key = ANY($1) AND locked_until IS NOT NULL AND locked_until > NOW()
     ORDER BY locked_until DESC
     LIMIT 1`,
    [keys]
  );

  if (rows[0]?.retry_sec > 0) {
    return { allowed: false, retryAfterSeconds: rows[0].retry_sec };
  }
  return { allowed: true, retryAfterSeconds: 0 };
}

export async function recordLoginFailure(
  username: string,
  ipAddress: string
): Promise<void> {
  if (!isPostgresConfigured()) return;
  await ensureWafSchema();
  const pool = getPgPool();
  const keys = loginAttemptKeys(username, ipAddress);

  for (const key of keys) {
    await pool.query(
      `INSERT INTO waf_login_attempts (attempt_key, fail_count, first_failed_at, locked_until)
       VALUES ($1, 1, NOW(), NULL)
       ON CONFLICT (attempt_key) DO UPDATE SET
         fail_count = CASE
           WHEN waf_login_attempts.first_failed_at < NOW() - ($2 * INTERVAL '1 second')
             THEN 1
           ELSE waf_login_attempts.fail_count + 1
         END,
         first_failed_at = CASE
           WHEN waf_login_attempts.first_failed_at < NOW() - ($2 * INTERVAL '1 second')
             THEN NOW()
           ELSE waf_login_attempts.first_failed_at
         END,
         locked_until = CASE
           WHEN (
             CASE
               WHEN waf_login_attempts.first_failed_at < NOW() - ($2 * INTERVAL '1 second')
                 THEN 1
               ELSE waf_login_attempts.fail_count + 1
             END
           ) >= $3
             THEN NOW() + ($4 * INTERVAL '1 second')
           ELSE NULL
         END`,
      [key, LOGIN_WINDOW_SECONDS, LOGIN_MAX_ATTEMPTS, LOGIN_LOCK_SECONDS]
    );
  }
}

export async function clearLoginFailures(
  username: string,
  ipAddress: string
): Promise<void> {
  if (!isPostgresConfigured()) return;
  await ensureWafSchema();
  const pool = getPgPool();
  const keys = loginAttemptKeys(username, ipAddress);
  await pool.query(
    `DELETE FROM waf_login_attempts WHERE attempt_key = ANY($1)`,
    [keys]
  );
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
