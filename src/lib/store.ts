import crypto from "node:crypto";
import { ensureWafSchema } from "./db/schema";
import { getPgPool, isPostgresConfigured } from "./db/pool";
import type { AlertSettings, AuditEntry, SafeLineRecord } from "./types";

const MAX_CACHE_RECORDS = 15000;

const DEFAULT_SETTINGS: AlertSettings = {
  telegramEnabled: false,
  telegramBotToken: "",
  telegramChatId: "",
  webhookUrl: "",
  alertOnCriticalAttack: true,
  alertOnConfigChange: true,
  blocklistIpGroupId: null,
  blocklistPolicyId: null,
  syncIntervalSeconds: 30,
};

export async function getCachedRecords(): Promise<{
  lastSyncAt: string | null;
  records: SafeLineRecord[];
}> {
  if (!isPostgresConfigured()) {
    return { lastSyncAt: null, records: [] };
  }
  await ensureWafSchema();
  const pool = getPgPool();

  const [rowsRes, syncRes] = await Promise.all([
    pool.query<SafeLineRecord>(
      `SELECT
         event_id, site_uuid, src_ip, socket_ip, protocol, host, url_path, dst_port,
         country, province, city, lng, lat, asn, asn_org, risk_level, action,
         rule_id, policy_name, ja4_fingerprint, created_at::bigint AS created_at,
         method, query_string, status_code, req_header, req_body, rsp_header,
         rsp_body, payload, location, decode_path, website, attack_type, module, reason
       FROM waf_records
       ORDER BY created_at DESC
       LIMIT $1`,
      [MAX_CACHE_RECORDS]
    ),
    pool.query<{ last_sync: string | null }>(
      `SELECT MAX(synced_at)::text AS last_sync FROM waf_records`
    ),
  ]);

  return {
    lastSyncAt: syncRes.rows[0]?.last_sync || null,
    records: rowsRes.rows.map((r) => ({
      ...r,
      created_at: Number(r.created_at || 0),
    })),
  };
}

export async function mergeAndSaveRecords(
  incoming: SafeLineRecord[]
): Promise<{
  lastSyncAt: string | null;
  records: SafeLineRecord[];
  newRecords: SafeLineRecord[];
}> {
  if (!isPostgresConfigured()) {
    return {
      lastSyncAt: new Date().toISOString(),
      records: incoming,
      newRecords: incoming,
    };
  }
  await ensureWafSchema();
  const pool = getPgPool();
  const newRecords: SafeLineRecord[] = [];

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const r of incoming) {
      if (!r.event_id) continue;
      const upsertRes = await client.query<{ inserted: boolean }>(
        `INSERT INTO waf_records (
           event_id, site_uuid, src_ip, socket_ip, protocol, host, url_path, dst_port,
           country, province, city, lng, lat, asn, asn_org, risk_level, action,
           rule_id, policy_name, ja4_fingerprint, created_at, method, query_string,
           status_code, req_header, req_body, rsp_header, rsp_body, payload,
           location, decode_path, website, attack_type, module, reason, synced_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8,
           $9, $10, $11, $12, $13, $14, $15, $16, $17,
           $18, $19, $20, $21, $22, $23,
           $24, $25, $26, $27, $28, $29,
           $30, $31, $32, $33, $34, $35, NOW()
         )
         ON CONFLICT (event_id) DO UPDATE SET
           province = EXCLUDED.province,
           city = EXCLUDED.city,
           asn_org = EXCLUDED.asn_org,
           rule_id = EXCLUDED.rule_id,
           policy_name = EXCLUDED.policy_name,
           reason = EXCLUDED.reason,
           action = EXCLUDED.action,
           method = COALESCE(NULLIF(EXCLUDED.method, ''), waf_records.method),
           status_code = CASE WHEN EXCLUDED.status_code > 0 THEN EXCLUDED.status_code ELSE waf_records.status_code END,
           req_header = COALESCE(NULLIF(EXCLUDED.req_header, ''), waf_records.req_header),
           req_body = COALESCE(NULLIF(EXCLUDED.req_body, ''), waf_records.req_body),
           payload = COALESCE(NULLIF(EXCLUDED.payload, ''), waf_records.payload),
           location = COALESCE(NULLIF(EXCLUDED.location, ''), waf_records.location),
           synced_at = NOW()
         RETURNING (xmax = 0) AS inserted`,
        [
          r.event_id,
          String(r.site_uuid || ""),
          r.src_ip || "",
          r.socket_ip || "",
          Number(r.protocol || 1),
          r.host || "",
          r.url_path || "/",
          Number(r.dst_port || 443),
          r.country || "",
          r.province || "",
          r.city || "",
          String(r.lng || ""),
          String(r.lat || ""),
          String(r.asn || ""),
          r.asn_org || "",
          Number(r.risk_level || 0),
          Number(r.action || 0),
          r.rule_id || "",
          r.policy_name || "",
          r.ja4_fingerprint || "",
          Number(r.created_at || 0),
          r.method || "",
          r.query_string || "",
          Number(r.status_code || 0),
          r.req_header || "",
          r.req_body || "",
          r.rsp_header || "",
          r.rsp_body || "",
          r.payload || "",
          r.location || "",
          r.decode_path || "",
          r.website || "",
          Number(r.attack_type || 0),
          r.module || "",
          r.reason || "",
        ]
      );
      if (upsertRes.rows[0]?.inserted) {
        newRecords.push(r);
      }
    }

    const retentionDays = Math.max(
      7,
      Number(process.env.WAF_RETENTION_DAYS || 90)
    );
    const cutoffEpoch = Math.floor(Date.now() / 1000) - retentionDays * 86400;
    await client.query(`DELETE FROM waf_records WHERE created_at < $1`, [
      cutoffEpoch,
    ]);
    await client.query(
      `DELETE FROM waf_login_attempts WHERE first_failed_at < NOW() - INTERVAL '1 day'`
    );

    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }

  const cached = await getCachedRecords();
  return { ...cached, newRecords };
}

export async function getAuditLog(): Promise<AuditEntry[]> {
  if (!isPostgresConfigured()) return [];
  await ensureWafSchema();
  const pool = getPgPool();
  const { rows } = await pool.query<AuditEntry>(
    `SELECT id::text, timestamp::text, actor, action, target, detail, status
     FROM waf_audit_logs
     ORDER BY timestamp DESC
     LIMIT 300`
  );
  return rows;
}

export async function getAppealedEventIds(): Promise<Set<string>> {
  if (!isPostgresConfigured()) return new Set();
  await ensureWafSchema();
  const pool = getPgPool();
  const { rows } = await pool.query<{ target: string; action: string }>(
    `SELECT DISTINCT ON (target) target, action
     FROM waf_audit_logs
     WHERE action IN ('WAF_APPEAL_FALSE_POSITIVE', 'WAF_UNAPPEAL_FALSE_POSITIVE')
       AND status = 'success'
     ORDER BY target, timestamp DESC`
  );
  return new Set(
    rows
      .filter((r) => r.action === "WAF_APPEAL_FALSE_POSITIVE" && r.target)
      .map((r) => String(r.target))
  );
}

export async function getFalsePositivePolicyId(
  eventId: string
): Promise<number | null> {
  if (!isPostgresConfigured()) return null;
  await ensureWafSchema();
  const pool = getPgPool();
  const { rows } = await pool.query<{ action: string; detail: string }>(
    `SELECT action, detail
     FROM waf_audit_logs
     WHERE target = $1
       AND action IN ('WAF_APPEAL_FALSE_POSITIVE', 'WAF_UNAPPEAL_FALSE_POSITIVE')
       AND status = 'success'
     ORDER BY timestamp DESC
     LIMIT 1`,
    [eventId]
  );
  const top = rows[0];
  if (!top || top.action !== "WAF_APPEAL_FALSE_POSITIVE") return null;
  const match = String(top.detail || "").match(/fpPolicyId:(\d+)/);
  return match ? Number(match[1]) : null;
}

export async function appendAuditEntry(
  entry: Omit<AuditEntry, "id" | "timestamp"> & { ipAddress?: string }
): Promise<AuditEntry> {
  const id = crypto.randomUUID();
  const timestamp = new Date().toISOString();
  if (!isPostgresConfigured()) {
    return { id, timestamp, ...entry };
  }
  await ensureWafSchema();
  const pool = getPgPool();
  await pool.query(
    `INSERT INTO waf_audit_logs (id, timestamp, actor, action, target, detail, status, ip_address)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      id,
      timestamp,
      entry.actor,
      entry.action,
      entry.target,
      entry.detail,
      entry.status,
      entry.ipAddress || null,
    ]
  );
  return {
    id,
    timestamp,
    actor: entry.actor,
    action: entry.action,
    target: entry.target,
    detail: entry.detail,
    status: entry.status,
  };
}

export async function getAlertSettings(): Promise<AlertSettings> {
  if (!isPostgresConfigured()) return DEFAULT_SETTINGS;
  await ensureWafSchema();
  const pool = getPgPool();
  const { rows } = await pool.query<{ value: Partial<AlertSettings> }>(
    `SELECT value FROM waf_settings WHERE key = 'alert_settings'`
  );
  return { ...DEFAULT_SETTINGS, ...(rows[0]?.value || {}) };
}

export async function saveAlertSettings(
  patch: Partial<AlertSettings>
): Promise<AlertSettings> {
  const current = await getAlertSettings();
  const next: AlertSettings = {
    ...current,
    ...patch,
    syncIntervalSeconds: Math.max(
      10,
      Math.min(300, Number(patch.syncIntervalSeconds ?? current.syncIntervalSeconds))
    ),
  };
  if (isPostgresConfigured()) {
    await ensureWafSchema();
    const pool = getPgPool();
    await pool.query(
      `INSERT INTO waf_settings (key, value, updated_at)
       VALUES ('alert_settings', $1::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [JSON.stringify(next)]
    );
  }
  return next;
}
