import https from "node:https";
import http from "node:http";
import { translateSafeLineAsn, translateSafeLineText } from "../i18n/safelineTranslate";
import type {
  SafeLineACLRule,
  SafeLineCert,
  SafeLineChaosConfig,
  SafeLineIPGroup,
  SafeLinePolicy,
  SafeLineRecord,
  SafeLineSecurityEvent,
  SafeLineSite,
  SafeLineSkynetRule,
  SafeLineWaitingConfig,
  SecurityPostureSummary,
} from "../types";

function getSafeLineConfig() {
  const baseUrl = (
    process.env.SAFELINE_URL || "https://10.10.10.52:9443"
  ).replace(/\/+$/, "");
  const token = process.env.SAFELINE_API_TOKEN || "";
  return { baseUrl, token };
}

function requestSafeLine<T = any>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  apiPath: string,
  body?: unknown
): Promise<T> {
  const { baseUrl, token } = getSafeLineConfig();
  if (!token) {
    return Promise.reject(new Error("SAFELINE_API_TOKEN belum dikonfigurasi"));
  }

  return new Promise((resolve, reject) => {
    const url = new URL(`${baseUrl}${apiPath.startsWith("/") ? "" : "/"}${apiPath}`);
    const payload = body !== undefined ? JSON.stringify(body) : undefined;
    const isHttps = url.protocol === "https:";
    const transport = isHttps ? https : http;

    const headers: Record<string, string | number> = {
      "X-SLCE-API-TOKEN": token,
      Accept: "application/json",
    };
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      headers["Content-Length"] = Buffer.byteLength(payload);
    }

    const req = transport.request(
      {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method,
        headers,
        timeout: 8000,
        ...(isHttps ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (!res.statusCode || res.statusCode >= 400) {
            reject(
              new Error(`SafeLine HTTP ${res.statusCode}: ${text.slice(0, 240)}`)
            );
            return;
          }
          try {
            const parsed = JSON.parse(text);
            if (parsed && parsed.err) {
              reject(new Error(`SafeLine API error: ${parsed.msg || parsed.err}`));
              return;
            }
            resolve(parsed?.data ?? parsed);
          } catch (err) {
            reject(new Error(`Invalid JSON from SafeLine: ${String(err)}`));
          }
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error(`SafeLine request timeout (${apiPath})`));
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

function sanitizeRecord(r: SafeLineRecord): SafeLineRecord {
  const cleanRuleId = (r.rule_id || "").replace(/^\/+/, "");
  return {
    ...r,
    province: translateSafeLineText(r.province, ""),
    city: translateSafeLineText(r.city, ""),
    asn_org: translateSafeLineAsn(r.asn, r.asn_org),
    reason: translateSafeLineText(r.reason, "Terdeteksi WAF"),
    policy_name: translateSafeLineText(r.policy_name, r.policy_name),
    rule_id: cleanRuleId
      ? translateSafeLineText(cleanRuleId, cleanRuleId)
      : r.rule_id,
  };
}

export async function getSafeLineSystem(): Promise<{
  version: string;
  oversea: boolean;
  time: string;
  edition: string;
}> {
  const [sys, edition] = await Promise.all([
    requestSafeLine<any>("GET", "/api/open/system"),
    requestSafeLine<any>("GET", "/api/open/system/edition").catch(() => null),
  ]);
  const eff = edition?.effective_edition ?? 0;
  const editionLabel =
    eff === 2 ? "Business" : eff === 1 ? "Pro" : "Community Edition";
  return {
    version: sys?.version || "unknown",
    oversea: Boolean(sys?.oversea),
    time: sys?.time || "",
    edition: editionLabel,
  };
}

export async function getSafeLineSites(): Promise<SafeLineSite[]> {
  const res = await requestSafeLine<{ data: SafeLineSite[] }>(
    "GET",
    "/api/open/site"
  );
  return Array.isArray(res?.data) ? res.data : [];
}

export async function setSafeLineSiteMode(
  ids: number[],
  mode: 0 | 1 | 2
): Promise<void> {
  await requestSafeLine("PUT", "/api/open/site/mode", { ids, mode });
}

export async function setSafeLineSiteChallenge(
  siteId: number,
  enabled: boolean,
  opts?: { level?: number; expireHours?: number; replay?: boolean }
): Promise<void> {
  const level = opts?.level ?? 1;
  const expire = Math.max(1, opts?.expireHours ?? 1) * 3600;
  const replay = opts?.replay ?? false;
  await requestSafeLine("PUT", "/api/open/site/challenge", {
    id: siteId,
    enable: enabled,
    level,
    expire,
    replay,
    negate: false,
    pattern: [],
  });
}

export async function getSafeLineSiteExcludes(siteId: number): Promise<{
  prefixes: string[];
  content_types: string[];
}> {
  const res = await requestSafeLine<{
    prefixes?: string[] | null;
    content_types?: string[] | null;
  }>("GET", `/api/open/site/${siteId}/excludes`);
  return {
    prefixes: Array.isArray(res?.prefixes) ? res.prefixes : [],
    content_types: Array.isArray(res?.content_types) ? res.content_types : [],
  };
}

export async function updateSafeLineSiteExcludes(
  siteId: number,
  prefixes: string[],
  contentTypes: string[]
): Promise<void> {
  await requestSafeLine("POST", `/api/open/site/${siteId}/excludes`, {
    prefixes,
    content_types: contentTypes,
  });
}

export async function checkSafeLineHealth(
  upstreams: string[],
  hosts: string[]
): Promise<unknown> {
  return requestSafeLine("POST", "/api/open/site/healthcheck", {
    upstreams,
    hosts,
  });
}

export async function getSafeLineRecordsPage(
  page = 1,
  pageSize = 100
): Promise<{ data: SafeLineRecord[]; total: number }> {
  const res = await requestSafeLine<{ data: SafeLineRecord[]; total: number }>(
    "GET",
    `/api/open/records?page=${page}&page_size=${pageSize}`
  );
  const rows = Array.isArray(res?.data) ? res.data.map(sanitizeRecord) : [];
  return {
    data: rows,
    total: Number(res?.total || 0),
  };
}

export async function getSafeLineRuleRecordsPage(
  page = 1,
  pageSize = 50
): Promise<{ data: SafeLineRecord[]; total: number }> {
  const res = await requestSafeLine<{ data: SafeLineRecord[]; total: number }>(
    "GET",
    `/api/open/records/rule?page=${page}&page_size=${pageSize}`
  );
  const rows = Array.isArray(res?.data) ? res.data.map(sanitizeRecord) : [];
  return {
    data: rows,
    total: Number(res?.total || 0),
  };
}

export async function getSafeLineRecordDetail(
  eventId: string
): Promise<SafeLineRecord | null> {
  try {
    const res = await requestSafeLine<SafeLineRecord>(
      "GET",
      `/api/open/record/${encodeURIComponent(eventId)}`
    );
    return res ? sanitizeRecord(res) : null;
  } catch {
    return null;
  }
}

export async function appealSafeLineRecord(eventId: string): Promise<void> {
  await requestSafeLine(
    "POST",
    `/api/open/record/${encodeURIComponent(eventId)}/appeal`
  );
}

export async function getSafeLineSecurityEvents(
  page = 1,
  pageSize = 30
): Promise<{ nodes: SafeLineSecurityEvent[]; total: number }> {
  const res = await requestSafeLine<{
    nodes: SafeLineSecurityEvent[];
    total: number;
  }>("GET", `/api/open/events?page=${page}&page_size=${pageSize}`);
  const nodes = Array.isArray(res?.nodes)
    ? res.nodes.map((n) => ({
        ...n,
        province: translateSafeLineText(n.province, ""),
        city: translateSafeLineText(n.city, ""),
      }))
    : [];
  return { nodes, total: Number(res?.total || 0) };
}

export async function getSafeLineAdvanceStats(): Promise<{
  access: { access: number; session: number; ip: number; pv: number };
  posture: SecurityPostureSummary;
  errorStatus: { error_4xx: number; error_5xx: number };
  accessTrend: Array<{ time: number; count: number }>;
  interceptTrend: Array<{ time: number; count: number }>;
}> {
  const [access, attack, errorStatus, accessTrend, interceptTrend, postureStats, policies] =
    await Promise.all([
      requestSafeLine<any>("GET", "/api/stat/advance/access"),
      requestSafeLine<any>("GET", "/api/stat/advance/attack"),
      requestSafeLine<any>("GET", "/api/stat/advance/error_status_code"),
      requestSafeLine<any>("GET", "/api/stat/advance/trend/access"),
      requestSafeLine<any>("GET", "/api/stat/advance/trend/intercept"),
      requestSafeLine<any>("GET", "/api/open/security_posture/statistics"),
      getSafeLinePolicies().catch(() => [] as SafeLinePolicy[]),
    ]);

  const policyWhiteHits = policies
    .filter((p) => p.is_enabled && Number(p.action) === 0)
    .reduce((sum, p) => sum + Number(p.req_count || 0), 0);
  const policyBlackHits = policies
    .filter((p) => p.is_enabled && Number(p.action) === 1)
    .reduce((sum, p) => sum + Number(p.req_count || 0), 0);

  return {
    access: {
      access: Number(access?.access || 0),
      session: Number(access?.session || 0),
      ip: Number(access?.ip || 0),
      pv: Number(access?.pv || 0),
    },
    posture: {
      attack_deny: Number(postureStats?.attack_deny || 0),
      attack_allow: Number(postureStats?.attack_allow || 0),
      black_hit: Number(postureStats?.black_hit || 0) || policyBlackHits,
      black_deny: Number(postureStats?.black_deny || 0),
      black_allow: Number(postureStats?.black_allow || 0),
      white_hit: Number(postureStats?.white_hit || 0) || policyWhiteHits,
      acl_hit: Number(postureStats?.acl_hit || 0),
      waiting_hit: Number(postureStats?.waiting_hit || 0),
      challenge_deny: Number(postureStats?.challenge_deny || 0),
      challenge_allow: Number(postureStats?.challenge_allow || 0),
      auth_deny: Number(postureStats?.auth_deny || 0),
      auth_allow: Number(postureStats?.auth_allow || 0),
      intercept: {
        block: Number(attack?.intercept?.block || 0),
        rate_limit: Number(attack?.intercept?.rate_limit || 0),
        challenge: Number(attack?.intercept?.challenge || 0),
        auth_defense: Number(attack?.intercept?.auth_defense || 0),
        offline: Number(attack?.intercept?.offline || 0),
        blacklist: Number(attack?.intercept?.blacklist || 0),
      },
      attack_ip: Number(attack?.attack_ip || 0),
    },
    errorStatus: {
      error_4xx: Number(errorStatus?.error_4xx || 0),
      error_5xx: Number(errorStatus?.error_5xx || 0),
    },
    accessTrend: Array.isArray(accessTrend) ? accessTrend : [],
    interceptTrend: Array.isArray(interceptTrend) ? interceptTrend : [],
  };
}

export async function getSafeLinePolicies(): Promise<SafeLinePolicy[]> {
  const res = await requestSafeLine<{ data: SafeLinePolicy[] }>(
    "GET",
    "/api/open/policy?page=1&page_size=100&action=-1"
  );
  const rows = Array.isArray(res?.data) ? res.data : [];
  return rows.map((p) => ({
    ...p,
    name: translateSafeLineText(p.name, `Policy #${p.id}`),
  }));
}

export async function createSafeLinePolicy(payload: {
  name: string;
  action: number;
  pattern: Array<Array<{ k: string; op: string; v: string[]; sub_k?: string }>>;
  is_enabled?: boolean;
}): Promise<number | null> {
  const res = await requestSafeLine<number | { id?: number }>(
    "POST",
    "/api/open/policy",
    {
      name: payload.name,
      action: payload.action,
      pattern: payload.pattern,
      auth_source_ids: [],
      is_enabled: payload.is_enabled ?? true,
      log: payload.action === 1,
      monitor: false,
      insert_position: "first",
    }
  );
  if (typeof res === "number") return res;
  if (res && typeof res === "object" && typeof res.id === "number") return res.id;
  return null;
}

export async function switchSafeLinePolicy(
  id: number,
  is_enabled: boolean
): Promise<unknown> {
  return requestSafeLine("PUT", "/api/open/policy/switch", {
    id,
    is_enabled,
  });
}

export async function updateSafeLinePolicy(
  policy: SafeLinePolicy
): Promise<unknown> {
  return requestSafeLine("PUT", "/api/open/policy", policy);
}

export async function deleteSafeLinePolicy(id: number): Promise<unknown> {
  return requestSafeLine("DELETE", "/api/open/policy", { id });
}

export async function getSafeLineIPGroups(): Promise<SafeLineIPGroup[]> {
  const res = await requestSafeLine<{ nodes: SafeLineIPGroup[] }>(
    "GET",
    "/api/open/ipgroup"
  );
  const nodes = Array.isArray(res?.nodes) ? res.nodes : [];
  const detailed = await Promise.all(
    nodes.map(async (g) => {
      try {
        const d = await requestSafeLine<{ data: SafeLineIPGroup }>(
          "GET",
          `/api/open/ipgroup/detail?id=${g.id}`
        );
        const merged = d?.data ? { ...g, ...d.data } : g;
        return {
          ...merged,
          comment: translateSafeLineText(merged.comment, `IP Group #${merged.id}`),
        };
      } catch {
        return {
          ...g,
          comment: translateSafeLineText(g.comment, `IP Group #${g.id}`),
        };
      }
    })
  );
  return detailed;
}

export async function createSafeLineIPGroup(
  comment: string,
  ips: string[]
): Promise<{ id?: number }> {
  return requestSafeLine("POST", "/api/open/ipgroup", {
    comment,
    ips,
    reference: "",
  });
}

export async function updateSafeLineIPGroup(
  id: number,
  comment: string,
  ips: string[]
): Promise<unknown> {
  return requestSafeLine("PUT", "/api/open/ipgroup", {
    id,
    comment,
    ips,
    reference: "",
  });
}

export async function deleteSafeLineIPGroup(id: number): Promise<unknown> {
  return requestSafeLine("DELETE", "/api/open/ipgroup", { ids: [id] });
}

export async function appendIPToSafeLineGroup(
  ips: string[],
  groupIds: number[]
): Promise<unknown> {
  return requestSafeLine("POST", "/api/open/ipgroup/append", {
    ips,
    ip_group_ids: groupIds,
  });
}

export async function getSafeLineCerts(): Promise<SafeLineCert[]> {
  const res = await requestSafeLine<{ nodes: SafeLineCert[] }>(
    "GET",
    "/api/open/cert"
  );
  return Array.isArray(res?.nodes) ? res.nodes : [];
}

export async function getSafeLineGlobalSemantics(): Promise<Record<string, string>> {
  const res = await requestSafeLine<{ semantics: Record<string, string> }>(
    "GET",
    "/api/open/global/mode"
  );
  return res?.semantics || {};
}

export async function updateSafeLineGlobalSemantics(
  semantics: Record<string, string>
): Promise<unknown> {
  return requestSafeLine("PUT", "/api/open/global/mode", { semantics });
}

export async function getSafeLineSkynet(): Promise<{
  enabled: boolean;
  rules: SafeLineSkynetRule[];
}> {
  const [sw, rulesRes] = await Promise.all([
    requestSafeLine<boolean | { enable?: boolean }>(
      "GET",
      "/api/open/skynet/rule/switch"
    ).catch(() => false),
    requestSafeLine<{ rules: Record<string, SafeLineSkynetRule> }>(
      "GET",
      "/api/open/skynet/rule"
    ).catch(() => ({ rules: {} })),
  ]);
  const enabled =
    typeof sw === "boolean"
      ? sw
      : typeof sw?.enable === "boolean"
      ? sw.enable
      : false;
  const rulesObj = (rulesRes?.rules || {}) as Record<string, SafeLineSkynetRule>;
  return {
    enabled,
    rules: Object.values(rulesObj).map((r) => ({
      ...r,
      name: translateSafeLineText(r.name, `Rule #${r.id}`),
      attack_type_name: translateSafeLineText(r.attack_type_name, "Serangan Web"),
    })),
  };
}

export async function setSafeLineSkynetSwitch(enable: boolean): Promise<unknown> {
  return requestSafeLine("PUT", "/api/open/skynet/rule/switch", { enable });
}

export async function getSafeLineSiteAcl(
  siteId: number
): Promise<SafeLineACLRule[]> {
  const res = await requestSafeLine<SafeLineACLRule[]>(
    "GET",
    `/api/open/site/${siteId}/acl`
  );
  return Array.isArray(res)
    ? res.map((a) => ({
        ...a,
        name: translateSafeLineText(a.name, `ACL #${a.id}`),
      }))
    : [];
}

export async function createSafeLineSiteAcl(
  siteId: number,
  rule: {
    name: string;
    type: string;
    period: number;
    count: number;
    block_min: number;
    action: string;
    enabled: boolean;
  }
): Promise<unknown> {
  return requestSafeLine("POST", `/api/open/site/${siteId}/acl`, {
    ...rule,
    priority: 1,
    conditions: [],
    custom_status_codes: [],
    use_global: false,
  });
}

export async function updateSafeLineSiteAcl(
  siteId: number,
  aclId: number,
  rule: SafeLineACLRule
): Promise<unknown> {
  return requestSafeLine("PUT", `/api/open/site/${siteId}/acl/${aclId}`, rule);
}

export async function updateSafeLineSiteAclsBulk(
  siteId: number,
  rules: SafeLineACLRule[],
  useGlobal: boolean
): Promise<unknown> {
  const payload = useGlobal
    ? { use_global: true }
    : {
        use_global: false,
        rules: rules.map((r) => ({ ...r, use_global: false })),
      };
  return requestSafeLine("PUT", `/api/open/site/${siteId}/acl`, payload);
}

export async function deleteSafeLineSiteAcl(
  siteId: number,
  aclId: number
): Promise<unknown> {
  return requestSafeLine("DELETE", `/api/open/site/${siteId}/acl/${aclId}`);
}

export async function getSafeLineSiteWaiting(
  siteId: number
): Promise<SafeLineWaitingConfig> {
  return requestSafeLine<SafeLineWaitingConfig>(
    "GET",
    `/api/open/site/${siteId}/waiting`
  );
}

export async function updateSafeLineSiteWaiting(
  siteId: number,
  cfg: Partial<SafeLineWaitingConfig>
): Promise<unknown> {
  return requestSafeLine("POST", `/api/open/site/${siteId}/waiting`, cfg);
}

export async function getSafeLineSiteChaos(
  siteId: number
): Promise<SafeLineChaosConfig> {
  return requestSafeLine<SafeLineChaosConfig>(
    "GET",
    `/api/open/site/${siteId}/chaos`
  );
}

export async function updateSafeLineSiteChaos(
  siteId: number,
  cfg: {
    is_enabled: boolean;
    html_encryption?: boolean;
    html_fast_decryption?: boolean;
    js_encryption?: boolean;
    js_path?: string[];
    img_encryption?: boolean;
    img_watermark?: string;
    img_text?: string;
  }
): Promise<unknown> {
  return requestSafeLine("POST", `/api/open/site/${siteId}/chaos`, {
    is_enabled: cfg.is_enabled,
    html_encryption: cfg.html_encryption ?? cfg.is_enabled,
    html_fast_decryption: cfg.html_fast_decryption ?? false,
    js_encryption: cfg.js_encryption ?? false,
    js_path: cfg.js_path ?? [],
    img_encryption: cfg.img_encryption ?? false,
    img_watermark: cfg.img_watermark ?? "",
    img_text: cfg.img_text ?? "",
  });
}

export async function getSafeLineBotRecords(): Promise<{
  challengeLogs: any[];
  waitingLogs: any[];
  aclLogs: any[];
}> {
  const [ch, wt, acl] = await Promise.all([
    requestSafeLine<any>("GET", "/api/open/records/challenge?page=1&page_size=25").catch(() => ({ data: [] })),
    requestSafeLine<any>("GET", "/api/open/records/waiting?page=1&page_size=25").catch(() => ({ data: [] })),
    requestSafeLine<any>("GET", "/api/open/records/acl?page=1&page_size=25").catch(() => ({ data: [] })),
  ]);
  const sanitizeRecordRow = (row: any, fallbackReason?: string) => {
    const { site_icon: _omitSiteIcon, ...rest } = row || {};
    return {
      ...rest,
      province: translateSafeLineText(row?.province, ""),
      city: translateSafeLineText(row?.city, ""),
      reason: fallbackReason
        ? translateSafeLineText(row?.reason, row?.reason || fallbackReason)
        : translateSafeLineText(row?.reason, row?.reason || ""),
      site_comment: translateSafeLineText(row?.site_comment, row?.site_comment || ""),
      site_title: translateSafeLineText(row?.site_title, row?.site_title || ""),
    };
  };
  return {
    challengeLogs: Array.isArray(ch?.data)
      ? ch.data.map((r: any) => sanitizeRecordRow(r))
      : [],
    waitingLogs: Array.isArray(wt?.data)
      ? wt.data.map((r: any) => sanitizeRecordRow(r))
      : [],
    aclLogs: Array.isArray(acl?.data)
      ? acl.data.map((r: any) => sanitizeRecordRow(r, "Rate Limit"))
      : [],
  };
}

export async function relieveSafeLineAclRecord(id: number): Promise<unknown> {
  return requestSafeLine("PUT", "/api/acl/relieve", { ids: [id] });
}
