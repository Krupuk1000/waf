import https from "node:https";
import http from "node:http";
import type {
  SafeLineACLRule,
  SafeLineCert,
  SafeLineIPGroup,
  SafeLinePolicy,
  SafeLineRecord,
  SafeLineSite,
  SafeLineSkynetRule,
} from "./types";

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

export async function getSafeLineRecordsPage(
  page = 1,
  pageSize = 100
): Promise<{ data: SafeLineRecord[]; total: number }> {
  const res = await requestSafeLine<{ data: SafeLineRecord[]; total: number }>(
    "GET",
    `/api/open/records?page=${page}&page_size=${pageSize}`
  );
  return {
    data: Array.isArray(res?.data) ? res.data : [],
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
    return res || null;
  } catch {
    return null;
  }
}

export async function getSafeLineAdvanceStats(): Promise<{
  access: { access: number; session: number; ip: number; pv: number };
  attack: {
    intercept: {
      block: number;
      rate_limit: number;
      challenge: number;
      auth_defense: number;
      offline: number;
      blacklist: number;
    };
    attack_ip: number;
  };
  errorStatus: { error_4xx: number; error_5xx: number };
  accessTrend: Array<{ time: number; count: number }>;
  interceptTrend: Array<{ time: number; count: number }>;
  postureStats: Record<string, unknown>;
  postureTrends: Array<Record<string, string>>;
}> {
  const [
    access,
    attack,
    errorStatus,
    accessTrend,
    interceptTrend,
    postureStats,
    postureTrends,
  ] = await Promise.all([
    requestSafeLine<any>("GET", "/api/stat/advance/access"),
    requestSafeLine<any>("GET", "/api/stat/advance/attack"),
    requestSafeLine<any>("GET", "/api/stat/advance/error_status_code"),
    requestSafeLine<any>("GET", "/api/stat/advance/trend/access"),
    requestSafeLine<any>("GET", "/api/stat/advance/trend/intercept"),
    requestSafeLine<any>("GET", "/api/open/security_posture/statistics"),
    requestSafeLine<any>("GET", "/api/open/security_posture/trends"),
  ]);

  return {
    access: {
      access: Number(access?.access || 0),
      session: Number(access?.session || 0),
      ip: Number(access?.ip || 0),
      pv: Number(access?.pv || 0),
    },
    attack: {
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
    postureStats: postureStats || {},
    postureTrends: Array.isArray(postureTrends?.item) ? postureTrends.item : [],
  };
}

export async function getSafeLinePolicies(): Promise<SafeLinePolicy[]> {
  const res = await requestSafeLine<{ data: SafeLinePolicy[] }>(
    "GET",
    "/api/open/policy?page=1&page_size=100"
  );
  return Array.isArray(res?.data) ? res.data : [];
}

export async function createSafeLinePolicy(payload: {
  name: string;
  action: number;
  pattern: Array<Array<{ k: string; op: string; v: string[]; sub_k?: string }>>;
  is_enabled?: boolean;
}): Promise<unknown> {
  return requestSafeLine("POST", "/api/open/policy", {
    name: payload.name,
    action: payload.action,
    pattern: payload.pattern,
    is_enabled: payload.is_enabled ?? true,
    log: true,
    monitor: false,
    expire: 0,
    level: 0,
    negate: false,
  });
}

export async function updateSafeLinePolicy(
  policy: SafeLinePolicy
): Promise<unknown> {
  return requestSafeLine("PUT", "/api/open/policy", policy);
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
        return d?.data ? { ...g, ...d.data } : g;
      } catch {
        return g;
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
    requestSafeLine<any>("GET", "/api/open/skynet/rule/switch").catch(() => ({
      enable: true,
    })),
    requestSafeLine<{ rules: Record<string, SafeLineSkynetRule> }>(
      "GET",
      "/api/open/skynet/rule"
    ).catch(() => ({ rules: {} })),
  ]);
  const rulesObj = rulesRes?.rules || {};
  return {
    enabled: Boolean(sw?.enable ?? true),
    rules: Object.values(rulesObj),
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
  return Array.isArray(res) ? res : [];
}
