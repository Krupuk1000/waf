import crypto from "node:crypto";
import { getPgPool, isPostgresConfigured } from "./pool";

let schemaPromise: Promise<void> | null = null;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasswordHash(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexHash, "hex");
    return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export async function ensureWafSchema(): Promise<void> {
  if (!isPostgresConfigured()) return;
  if (!schemaPromise) {
    schemaPromise = runMigrations().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  return schemaPromise;
}

async function runMigrations(): Promise<void> {
  const pool = getPgPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS waf_users (
      id SERIAL PRIMARY KEY,
      username VARCHAR(64) UNIQUE NOT NULL,
      display_name VARCHAR(128) NOT NULL,
      password_hash TEXT NOT NULL,
      role VARCHAR(32) NOT NULL DEFAULT 'operator',
      is_active BOOLEAN NOT NULL DEFAULT TRUE,
      last_login_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS waf_sessions (
      id UUID PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES waf_users(id) ON DELETE CASCADE,
      token_hash VARCHAR(64) UNIQUE NOT NULL,
      ip_address VARCHAR(64),
      user_agent TEXT,
      expires_at TIMESTAMPTZ NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_waf_sessions_expires ON waf_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS waf_records (
      event_id VARCHAR(128) PRIMARY KEY,
      site_uuid VARCHAR(32) NOT NULL,
      src_ip VARCHAR(64) NOT NULL,
      socket_ip VARCHAR(64),
      protocol INTEGER DEFAULT 1,
      host VARCHAR(255),
      url_path TEXT,
      dst_port INTEGER DEFAULT 443,
      country VARCHAR(16),
      province VARCHAR(128),
      city VARCHAR(128),
      lng VARCHAR(32),
      lat VARCHAR(32),
      asn VARCHAR(32),
      asn_org VARCHAR(255),
      risk_level INTEGER DEFAULT 0,
      action INTEGER DEFAULT 0,
      rule_id VARCHAR(128),
      policy_name VARCHAR(255),
      ja4_fingerprint VARCHAR(128),
      created_at BIGINT NOT NULL,
      method VARCHAR(16),
      query_string TEXT,
      status_code INTEGER DEFAULT 0,
      req_header TEXT,
      req_body TEXT,
      rsp_header TEXT,
      rsp_body TEXT,
      payload TEXT,
      location VARCHAR(128),
      decode_path TEXT,
      website TEXT,
      attack_type INTEGER DEFAULT 0,
      module VARCHAR(64),
      reason TEXT,
      synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_waf_records_created_at ON waf_records(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_waf_records_site_created ON waf_records(site_uuid, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_waf_records_src_ip ON waf_records(src_ip);
    CREATE INDEX IF NOT EXISTS idx_waf_records_rule_id ON waf_records(rule_id);

    CREATE TABLE IF NOT EXISTS waf_audit_logs (
      id UUID PRIMARY KEY,
      timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      actor VARCHAR(64) NOT NULL,
      action VARCHAR(64) NOT NULL,
      target VARCHAR(255) NOT NULL,
      detail TEXT NOT NULL,
      status VARCHAR(16) NOT NULL DEFAULT 'success',
      ip_address VARCHAR(64)
    );

    CREATE INDEX IF NOT EXISTS idx_waf_audit_timestamp ON waf_audit_logs(timestamp DESC);

    CREATE TABLE IF NOT EXISTS waf_settings (
      key VARCHAR(64) PRIMARY KEY,
      value JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS waf_login_attempts (
      attempt_key VARCHAR(128) PRIMARY KEY,
      fail_count INTEGER NOT NULL DEFAULT 0,
      first_failed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      locked_until TIMESTAMPTZ
    );
  `);

  // Seed initial admin account if waf_users table is empty
  const { rows } = await pool.query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM waf_users`
  );
  if (Number(rows[0]?.count || 0) === 0) {
    const adminUser = (process.env.WAF_ADMIN_USER || "admin").trim();
    const adminPass = (process.env.WAF_ADMIN_PASS || "").trim();
    if (!adminPass) {
      console.error(
        "[waf] Tabel waf_users kosong dan WAF_ADMIN_PASS belum diset; akun admin awal tidak dibuat otomatis."
      );
      return;
    }
    await pool.query(
      `INSERT INTO waf_users (username, display_name, password_hash, role, is_active)
       VALUES ($1, $2, $3, 'admin', TRUE)
       ON CONFLICT (username) DO NOTHING`,
      [adminUser, "Administrator WAF RSMM", hashPassword(adminPass)]
    );
  }
}
