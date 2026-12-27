import { NextRequest, NextResponse } from "next/server";
import {
  getSessionFromRequest,
  isAdminRole,
  revokeUserSessions,
  type UserRole,
} from "@/lib/auth";
import { getPgPool } from "@/lib/db/pool";
import { ensureWafSchema, hashPassword } from "@/lib/db/schema";
import { validatePasswordStrength } from "@/lib/security";
import { appendAuditEntry } from "@/lib/store";

export const dynamic = "force-dynamic";

const ALLOWED_ROLES = new Set<UserRole>(["admin", "operator", "viewer"]);

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session || !isAdminRole(session.role)) {
    return NextResponse.json(
      { error: "Hak akses Admin diperlukan untuk melihat daftar pengguna" },
      { status: session ? 403 : 401 }
    );
  }

  await ensureWafSchema();
  const pool = getPgPool();

  const [usersRes, sessionsRes] = await Promise.all([
    pool.query(
      `SELECT id, username, display_name, role, is_active, last_login_at, created_at
       FROM waf_users
       ORDER BY id ASC`
    ),
    pool.query(
      `SELECT s.id::text, s.user_id, u.username, s.ip_address, s.user_agent,
              s.expires_at, s.created_at
       FROM waf_sessions s
       JOIN waf_users u ON u.id = s.user_id
       WHERE s.expires_at > NOW()
       ORDER BY s.created_at DESC
       LIMIT 50`
    ),
  ]);

  return NextResponse.json(
    {
      users: usersRes.rows,
      sessions: sessionsRes.rows,
      currentSessionId: session.sessionId,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session || !isAdminRole(session.role)) {
    return NextResponse.json(
      { error: "Hak akses Admin diperlukan untuk mengelola pengguna" },
      { status: session ? 403 : 401 }
    );
  }

  await ensureWafSchema();
  const pool = getPgPool();

  try {
    const body = await request.json();
    const op = String(body?.op || "");

    if (op === "create") {
      const username = String(body?.username || "").trim();
      const displayName = String(body?.displayName || "").trim() || username;
      const password = String(body?.password || "");
      const role = (body?.role || "operator") as UserRole;

      if (!/^[a-zA-Z0-9._-]{3,40}$/.test(username)) {
        return NextResponse.json(
          { error: "Nama pengguna harus 3-40 karakter alfanumerik/titik/garis bawah" },
          { status: 400 }
        );
      }
      const pwdError = validatePasswordStrength(password);
      if (pwdError) {
        return NextResponse.json({ error: pwdError }, { status: 400 });
      }
      if (!ALLOWED_ROLES.has(role)) {
        return NextResponse.json({ error: "Role tidak valid" }, { status: 400 });
      }

      await pool.query(
        `INSERT INTO waf_users (username, display_name, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, TRUE)`,
        [username, displayName, hashPassword(password), role]
      );

      await appendAuditEntry({
        actor: session.user,
        action: "USER_CREATE",
        target: `user:${username}`,
        detail: `Created user ${username} with role=${role}`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "toggle-active") {
      const userId = Number(body?.userId);
      const isActive = Boolean(body?.isActive);
      if (userId === session.userId && !isActive) {
        return NextResponse.json(
          { error: "Tidak dapat menonaktifkan akun yang sedang dipakai" },
          { status: 400 }
        );
      }
      await pool.query(
        `UPDATE waf_users SET is_active = $1, updated_at = NOW() WHERE id = $2`,
        [isActive, userId]
      );
      if (!isActive) {
        await pool.query(`DELETE FROM waf_sessions WHERE user_id = $1`, [userId]);
      }
      await appendAuditEntry({
        actor: session.user,
        action: "USER_TOGGLE_ACTIVE",
        target: `user_id:${userId}`,
        detail: `${isActive ? "Activated" : "Disabled"} user #${userId}`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "change-role") {
      const userId = Number(body?.userId);
      const role = body?.role as UserRole;
      if (!ALLOWED_ROLES.has(role)) {
        return NextResponse.json({ error: "Role tidak valid" }, { status: 400 });
      }
      if (userId === session.userId && role !== "admin") {
        return NextResponse.json(
          { error: "Tidak dapat menurunkan role admin milik sendiri" },
          { status: 400 }
        );
      }
      await pool.query(
        `UPDATE waf_users SET role = $1, updated_at = NOW() WHERE id = $2`,
        [role, userId]
      );
      await revokeUserSessions(userId);
      await appendAuditEntry({
        actor: session.user,
        action: "USER_CHANGE_ROLE",
        target: `user_id:${userId}`,
        detail: `Changed role to ${role} & revoked active sessions`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "reset-password") {
      const userId = Number(body?.userId);
      const newPassword = String(body?.newPassword || "");
      const pwdError = validatePasswordStrength(newPassword);
      if (pwdError) {
        return NextResponse.json({ error: pwdError }, { status: 400 });
      }
      await pool.query(
        `UPDATE waf_users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
        [hashPassword(newPassword), userId]
      );
      await revokeUserSessions(userId);
      await appendAuditEntry({
        actor: session.user,
        action: "USER_RESET_PASSWORD",
        target: `user_id:${userId}`,
        detail: `Admin reset password for user #${userId} & revoked active sessions`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "revoke-session") {
      const sessionId = String(body?.sessionId || "");
      await pool.query(`DELETE FROM waf_sessions WHERE id = $1`, [sessionId]);
      await appendAuditEntry({
        actor: session.user,
        action: "SESSION_REVOKE",
        target: `session:${sessionId}`,
        detail: `Revoked active session ${sessionId}`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Operasi tidak dikenal" }, { status: 400 });
  } catch (err: any) {
    if (err?.code === "23505") {
      return NextResponse.json(
        { error: "Nama pengguna sudah terdaftar" },
        { status: 409 }
      );
    }
    console.error("[waf/users] Error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui data pengguna" },
      { status: 500 }
    );
  }
}
