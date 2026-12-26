import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/auth";
import { getPgPool } from "@/lib/db/pool";
import { hashPassword, verifyPasswordHash } from "@/lib/db/schema";
import { appendAuditEntry } from "@/lib/store";

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const currentPassword = String(body?.currentPassword || "");
    const newPassword = String(body?.newPassword || "");

    if (newPassword.length < 8) {
      return NextResponse.json(
        { error: "Kata sandi baru minimal 8 karakter" },
        { status: 400 }
      );
    }

    const pool = getPgPool();
    const { rows } = await pool.query<{ password_hash: string }>(
      `SELECT password_hash FROM waf_users WHERE id = $1`,
      [session.userId]
    );

    if (!rows[0] || !verifyPasswordHash(currentPassword, rows[0].password_hash)) {
      return NextResponse.json(
        { error: "Kata sandi saat ini tidak sesuai" },
        { status: 400 }
      );
    }

    await pool.query(
      `UPDATE waf_users SET password_hash = $1, updated_at = NOW() WHERE id = $2`,
      [hashPassword(newPassword), session.userId]
    );

    await appendAuditEntry({
      actor: session.user,
      action: "USER_CHANGE_PASSWORD",
      target: `user:${session.user}`,
      detail: "User updated own password",
      status: "success",
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Gagal memperbarui kata sandi",
        detail: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
