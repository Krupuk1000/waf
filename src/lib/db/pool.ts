import { Pool } from "pg";

declare global {
  // eslint-disable-next-line no-var
  var __wafPgPool: Pool | undefined;
}

export function isPostgresConfigured(): boolean {
  return Boolean(
    process.env.WAF_PG_HOST &&
      process.env.WAF_PG_DATABASE &&
      process.env.WAF_PG_USER &&
      process.env.WAF_PG_PASSWORD
  );
}

export function getPgPool(): Pool {
  if (!global.__wafPgPool) {
    global.__wafPgPool = new Pool({
      host: process.env.WAF_PG_HOST || "10.10.114.65",
      port: Number(process.env.WAF_PG_PORT || 5432),
      database: process.env.WAF_PG_DATABASE || "waf_command_center",
      user: process.env.WAF_PG_USER || "waf_app",
      password: process.env.WAF_PG_PASSWORD || "",
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    });
  }
  return global.__wafPgPool;
}
