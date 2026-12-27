import https from "node:https";
import http from "node:http";
import { getCountryCode, normalizeCountryName } from "./countryCodes";
import type {
  CountryStat,
  EndpointStat,
  GeoArcSource,
  StatusStat,
  TimeWindow,
  UnifiedFeedEvent,
} from "./types";

const WINDOW_RANGE_MAP: Record<TimeWindow, string> = {
  "1h": "now-1h",
  "24h": "now-24h",
  "7d": "now-7d",
  "30d": "now-30d",
};

function postJson(urlStr: string, authHeader: string, body: unknown): Promise<any> {
  return new Promise((resolve, reject) => {
    const url = new URL(urlStr);
    const payload = JSON.stringify(body);
    const isHttps = url.protocol === "https:";
    const transport = isHttps ? https : http;

    const req = transport.request(
      {
        hostname: url.hostname,
        port: url.port || (isHttps ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Authorization: authHeader,
        },
        timeout: 8000,
        ...(isHttps ? { rejectUnauthorized: false } : {}),
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          if (!res.statusCode || res.statusCode >= 400) {
            reject(
              new Error(`Wazuh Indexer HTTP ${res.statusCode}: ${text.slice(0, 240)}`)
            );
            return;
          }
          try {
            resolve(JSON.parse(text));
          } catch (err) {
            reject(new Error(`Invalid JSON from Wazuh Indexer: ${String(err)}`));
          }
        });
      }
    );

    req.on("timeout", () => {
      req.destroy(new Error("Wazuh Indexer timeout (8s)"));
    });
    req.on("error", reject);
    req.write(payload);
    req.end();
  });
}

function classifyStatus(code: string): "4xx" | "5xx" | "other" {
  if (/^4\d{2}$/.test(code)) return "4xx";
  if (/^5\d{2}$/.test(code)) return "5xx";
  return "other";
}

function classifySeverity(
  statusCode: string,
  ruleLevel: number
): "critical" | "warning" | "info" {
  if (/^5\d{2}$/.test(statusCode) || ruleLevel >= 10) return "critical";
  if (/^4\d{2}$/.test(statusCode) || ruleLevel >= 6) return "warning";
  return "info";
}

export interface WazuhQueryResult {
  totalAnomali: number;
  client4xx: number;
  server5xx: number;
  uniqueIps: number;
  countryCount: number;
  countries: CountryStat[];
  statusCodes: StatusStat[];
  endpoints: EndpointStat[];
  agents: { name: string; count: number }[];
  geoArcs: GeoArcSource[];
  events: UnifiedFeedEvent[];
  trendBuckets: Array<{ key: number; doc_count: number }>;
}

export async function fetchWazuhThreatData(
  window: TimeWindow,
  agent: string,
  options?: { countryLimit?: number; hotspotLimit?: number; eventLimit?: number }
): Promise<WazuhQueryResult> {
  const countryLimit = options?.countryLimit ?? 10;
  const hotspotLimit = options?.hotspotLimit ?? 28;
  const eventLimit = options?.eventLimit ?? 60;
  const baseUrl = (
    process.env.WAZUH_INDEXER_URL || "https://wazuh.indexer:9200"
  ).replace(/\/+$/, "");
  const user = process.env.WAZUH_INDEXER_USER || "admin";
  const pass = process.env.WAZUH_INDEXER_PASS || "";
  if (!pass) {
    throw new Error("WAZUH_INDEXER_PASS belum dikonfigurasi");
  }
  const authHeader = `Basic ${Buffer.from(`${user}:${pass}`).toString("base64")}`;

  const gte = WINDOW_RANGE_MAP[window] || "now-24h";
  const calendarInterval = window === "1h" ? "5m" : window === "24h" ? "1h" : "1d";

  const mustFilters: unknown[] = [
    { range: { timestamp: { gte } } },
    { exists: { field: "data.srcip" } },
    {
      bool: {
        minimum_should_match: 1,
        should: [
          {
            terms: {
              "rule.groups": [
                "attack",
                "web_scan",
                "recon",
                "sshd",
                "active_response",
                "invalid_login",
                "system_error",
              ],
            },
          },
          {
            bool: {
              must: [
                { terms: { "rule.groups": ["web", "accesslog", "nginx"] } },
                { regexp: { "data.id": "[45][0-9]{2}" } },
              ],
            },
          },
        ],
      },
    },
  ];

  const mustNotFilters: unknown[] = [
    { terms: { "rule.groups": ["proftpd", "named"] } },
  ];

  const scopedMust = [...mustFilters];
  if (agent && agent !== "all") {
    scopedMust.push({ term: { "agent.name": agent } });
  }

  const [mainRes, agentRes] = await Promise.all([
    postJson(`${baseUrl}/wazuh-alerts-*/_search`, authHeader, {
      size: eventLimit,
      track_total_hits: true,
      sort: [{ timestamp: { order: "desc" } }],
      _source: [
        "timestamp",
        "@timestamp",
        "agent.name",
        "agent.ip",
        "data.srcip",
        "data.id",
        "data.protocol",
        "data.url",
        "rule.id",
        "rule.level",
        "rule.description",
        "rule.groups",
        "GeoLocation.country_name",
        "GeoLocation.city_name",
        "GeoLocation.location",
        "full_log",
      ],
      query: {
        bool: {
          must: scopedMust,
          must_not: mustNotFilters,
        },
      },
      aggs: {
        status_buckets: {
          filters: {
            filters: {
              client_4xx: { regexp: { "data.id": "4[0-9]{2}" } },
              server_5xx: { regexp: { "data.id": "5[0-9]{2}" } },
            },
          },
        },
        unique_ips: { cardinality: { field: "data.srcip" } },
        country_count: { cardinality: { field: "GeoLocation.country_name" } },
        countries: {
          terms: { field: "GeoLocation.country_name", size: countryLimit },
          aggs: {
            unique_ips: { cardinality: { field: "data.srcip" } },
          },
        },
        status_codes: {
          terms: { field: "data.id", size: 12 },
        },
        endpoints: {
          terms: { field: "data.url", size: 8 },
          aggs: {
            top_method: { terms: { field: "data.protocol", size: 1 } },
            top_status: { terms: { field: "data.id", size: 1 } },
          },
        },
        timeline: {
          date_histogram: {
            field: "timestamp",
            fixed_interval: calendarInterval,
            min_doc_count: 0,
          },
        },
        geo_hotspots: {
          terms: { field: "GeoLocation.country_name", size: hotspotLimit },
          aggs: {
            sample_hit: {
              top_hits: {
                size: 1,
                sort: [{ timestamp: { order: "desc" } }],
                _source: [
                  "GeoLocation.city_name",
                  "GeoLocation.location",
                  "data.id",
                  "data.srcip",
                  "data.url",
                  "rule.level",
                ],
              },
            },
          },
        },
      },
    }),
    postJson(`${baseUrl}/wazuh-alerts-*/_search`, authHeader, {
      size: 0,
      query: {
        bool: {
          must: mustFilters,
          must_not: mustNotFilters,
        },
      },
      aggs: {
        agents: {
          terms: { field: "agent.name", size: 20 },
        },
      },
    }),
  ]);

  const totalAnomali: number = mainRes?.hits?.total?.value ?? 0;
  const aggs = mainRes?.aggregations ?? {};
  const client4xx: number =
    aggs?.status_buckets?.buckets?.client_4xx?.doc_count ?? 0;
  const server5xx: number =
    aggs?.status_buckets?.buckets?.server_5xx?.doc_count ?? 0;
  const uniqueIps: number = aggs?.unique_ips?.value ?? 0;
  const countryCount: number = aggs?.country_count?.value ?? 0;

  const countryBuckets: Array<{
    key: string;
    doc_count: number;
    unique_ips?: { value?: number };
  }> = aggs?.countries?.buckets ?? [];
  const totalGeoHits =
    countryBuckets.reduce((acc, b) => acc + b.doc_count, 0) || totalAnomali || 1;

  const countries: CountryStat[] = countryBuckets.map((b) => ({
    country: normalizeCountryName(b.key),
    countryCode: getCountryCode(b.key),
    count: b.doc_count,
    percentage:
      Math.round((b.doc_count / Math.max(totalAnomali, totalGeoHits)) * 1000) /
      10,
    uniqueIps: b.unique_ips?.value ?? 0,
  }));

  const statusBuckets: Array<{ key: string; doc_count: number }> =
    aggs?.status_codes?.buckets ?? [];
  const statusCodes: StatusStat[] = statusBuckets.map((b) => ({
    code: b.key,
    count: b.doc_count,
    category: classifyStatus(b.key),
  }));

  const endpointBuckets: Array<{
    key: string;
    doc_count: number;
    top_method?: { buckets?: Array<{ key: string }> };
    top_status?: { buckets?: Array<{ key: string }> };
  }> = aggs?.endpoints?.buckets ?? [];

  const endpoints: EndpointStat[] = endpointBuckets.map((b) => ({
    url: b.key,
    host: "-",
    count: b.doc_count,
    method: b.top_method?.buckets?.[0]?.key || "GET",
    dominantStatus: b.top_status?.buckets?.[0]?.key || "-",
    source: "wazuh",
  }));

  const agentBuckets: Array<{ key: string; doc_count: number }> =
    agentRes?.aggregations?.agents?.buckets ?? [];
  const agents = agentBuckets.map((b) => ({ name: b.key, count: b.doc_count }));

  const geoBuckets: Array<{
    key: string;
    doc_count: number;
    sample_hit?: { hits?: { hits?: Array<{ _source?: any }> } };
  }> = aggs?.geo_hotspots?.buckets ?? [];

  const geoArcs: GeoArcSource[] = [];
  for (const gb of geoBuckets) {
    const sample = gb.sample_hit?.hits?.hits?.[0]?._source;
    const lat = sample?.GeoLocation?.location?.lat;
    const lon = sample?.GeoLocation?.location?.lon;
    if (typeof lat !== "number" || typeof lon !== "number") continue;
    const statusCode = String(sample?.data?.id || "SEC");
    const ruleLevel = Number(sample?.rule?.level || 0);
    geoArcs.push({
      key: `wz-${gb.key}-${lat.toFixed(2)}-${lon.toFixed(2)}`,
      lat,
      lon,
      country: normalizeCountryName(gb.key),
      countryCode: getCountryCode(gb.key),
      city: sample?.GeoLocation?.city_name || gb.key,
      count: gb.doc_count,
      severity: classifySeverity(statusCode, ruleLevel),
      latestStatus: statusCode,
      latestIp: sample?.data?.srcip || "-",
      latestUrl: sample?.data?.url || "-",
      source: "wazuh",
    });
  }

  const rawHits: Array<{ _id: string; _source?: any }> = mainRes?.hits?.hits ?? [];
  const events: UnifiedFeedEvent[] = rawHits.map((hit) => {
    const s = hit._source || {};
    const rawCountry = s?.GeoLocation?.country_name;
    const country = normalizeCountryName(rawCountry);
    const countryCode = getCountryCode(rawCountry || country);
    const statusCode = s?.data?.id
      ? String(s.data.id)
      : s?.rule?.groups?.includes("sshd")
      ? "SSH"
      : `L${s?.rule?.level ?? 0}`;
    return {
      id: `wz:${hit._id}`,
      source: "wazuh",
      timestamp: s.timestamp || s["@timestamp"] || new Date().toISOString(),
      srcip: s?.data?.srcip || "-",
      country,
      countryCode,
      city: s?.GeoLocation?.city_name || "",
      lat:
        typeof s?.GeoLocation?.location?.lat === "number"
          ? s.GeoLocation.location.lat
          : null,
      lon:
        typeof s?.GeoLocation?.location?.lon === "number"
          ? s.GeoLocation.location.lon
          : null,
      statusCode,
      method:
        s?.data?.protocol || (s?.rule?.groups?.includes("sshd") ? "SSH" : "LOG"),
      host: s?.agent?.name || "-",
      url: s?.data?.url || s?.rule?.description || "-",
      agentName: s?.agent?.name || "-",
      ruleId: String(s?.rule?.id || "-"),
      ruleLevel: Number(s?.rule?.level || 0),
      ruleDescription: s?.rule?.description || "-",
      action: "siem",
      fullLog: s?.full_log || "",
    };
  });

  const trendBuckets: Array<{ key: number; doc_count: number }> =
    aggs?.timeline?.buckets ?? [];

  return {
    totalAnomali,
    client4xx,
    server5xx,
    uniqueIps,
    countryCount,
    countries,
    statusCodes,
    endpoints,
    agents,
    geoArcs,
    events,
    trendBuckets,
  };
}
