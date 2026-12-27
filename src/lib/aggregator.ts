import { getCountryCode, normalizeCountryName } from "./geo/countryCodes";
import { translateSafeLineAsn, translateSafeLineText } from "./i18n/safelineTranslate";
import {
  getSafeLineAdvanceStats,
  getSafeLineRecordDetail,
  getSafeLineRecordsPage,
  getSafeLineRuleRecordsPage,
  getSafeLineSites,
  getSafeLineSystem,
} from "./clients/safeline";
import { getAlertSettings, getCachedRecords, mergeAndSaveRecords } from "./store";
import { sendAlertNotification } from "./telegram";
import { fetchWazuhThreatData } from "./wazuh";
import type {
  AsnStat,
  AttackTypeStat,
  ClientBreakdownItem,
  CountryStat,
  DataSourceFilter,
  EndpointStat,
  GeoArcSource,
  Ja4Stat,
  SafeLineRecord,
  SafeLineSite,
  SecurityPostureSummary,
  SiteTrafficStat,
  StatusStat,
  TimeWindow,
  TrendBucket,
  UnifiedFeedEvent,
  WafOverviewResponse,
} from "./types";

const WINDOW_SECONDS: Record<TimeWindow, number> = {
  "1h": 3600,
  "24h": 86400,
  "7d": 7 * 86400,
  "30d": 30 * 86400,
};

const RULE_LABELS: Record<string, string> = {
  m_xss: "Cross-Site Scripting (XSS)",
  m_sqli: "Injeksi SQL (SQLi)",
  m_cmd_injection: "Injeksi Perintah OS",
  m_file_include: "File Inclusion (LFI/RFI)",
  m_file_upload: "Unggahan Berkas Berbahaya",
  m_http: "Anomali Protokol HTTP",
  m_ssrf: "Server-Side Request Forgery (SSRF)",
  m_ssti: "Template Injection (SSTI)",
  m_csrf: "Pelanggaran CSRF",
  m_php_code_injection: "Injeksi Kode PHP",
  m_java: "Injeksi Kode Java",
  m_java_unserialize: "Deserialisasi Java",
  m_asp_code_injection: "Injeksi Kode ASP",
  m_scanner: "Pemindai Kerentanan (Scanner)",
  m_rule: "Aturan Kustom / Policy",
  blacklist: "Aturan Blokir / Blacklist",
  whitelist: "Aturan Whitelist",
  acl: "Rate Limit / CC ACL",
};

const EMPTY_POSTURE: SecurityPostureSummary = {
  attack_deny: 0,
  attack_allow: 0,
  black_hit: 0,
  black_deny: 0,
  black_allow: 0,
  white_hit: 0,
  acl_hit: 0,
  waiting_hit: 0,
  challenge_deny: 0,
  challenge_allow: 0,
  auth_deny: 0,
  auth_allow: 0,
  intercept: {
    block: 0,
    rate_limit: 0,
    challenge: 0,
    auth_defense: 0,
    offline: 0,
    blacklist: 0,
  },
  attack_ip: 0,
};

export function formatRuleLabel(ruleId?: string): string {
  if (!ruleId) return "Aturan Tidak Diketahui";
  const cleaned = ruleId.replace(/^\/+/, "");
  return (
    RULE_LABELS[ruleId] ||
    RULE_LABELS[cleaned] ||
    translateSafeLineText(cleaned, "Aturan WAF")
  );
}

export function toUnixSeconds(ts: number): number {
  return ts > 1e12 ? Math.floor(ts / 1000) : Math.floor(ts);
}

function parseUserAgent(reqHeader?: string): { os: string; browser: string } {
  if (!reqHeader) return { os: "Tidak Teridentifikasi", browser: "Tidak Teridentifikasi" };
  const match = reqHeader.match(/User-Agent:\s*([^\r\n]+)/i);
  const ua = (match?.[1] || "").trim();
  if (!ua) return { os: "Tanpa User-Agent", browser: "Lainnya" };

  let os = "Lainnya";
  if (/Windows/i.test(ua)) os = "Windows";
  else if (/iPhone|iPad|iOS/i.test(ua)) os = "iOS";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/Mac OS X|Macintosh/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";
  else if (/bot|spider|crawl|python|curl|go-http/i.test(ua)) os = "Bot / CLI";

  let browser = "Lainnya";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/Chrome|Chromium|CriOS/i.test(ua)) browser = "Chrome";
  else if (/Firefox|FxiOS/i.test(ua)) browser = "Firefox";
  else if (/Safari/i.test(ua) && !/Chrome/i.test(ua)) browser = "Safari";
  else if (/curl/i.test(ua)) browser = "cURL";
  else if (/python|requests|httpx|aiohttp/i.test(ua)) browser = "Python Client";
  else if (/Go-http-client/i.test(ua)) browser = "Go HTTP";
  else if (/bot|spider|crawl/i.test(ua)) browser = "Crawler / Bot";

  return { os, browser };
}

function toBreakdown(map: Map<string, number>): ClientBreakdownItem[] {
  const total = Array.from(map.values()).reduce((a, b) => a + b, 0) || 1;
  return Array.from(map.entries())
    .map(([name, count]) => ({
      name,
      count,
      percentage: Math.round((count / total) * 1000) / 10,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);
}

let lastSyncEpoch = 0;
let lastCriticalAlertEpoch = 0;

function sanitizeRecordList(records: SafeLineRecord[]): SafeLineRecord[] {
  return records.map((r) => {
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
  });
}

export async function syncSafeLineRecordsIfNeeded(force = false): Promise<{
  records: SafeLineRecord[];
  lastSyncAt: string | null;
}> {
  const nowSec = Math.floor(Date.now() / 1000);
  const cached = await getCachedRecords();

  if (!force && nowSec - lastSyncEpoch < 20 && cached.records.length > 0) {
    return {
      lastSyncAt: cached.lastSyncAt,
      records: sanitizeRecordList(cached.records),
    };
  }

  try {
    const pagesToFetch = cached.records.length < 200 ? 5 : 2;
    const fetchedMap = new Map<string, SafeLineRecord>();
    for (let page = 1; page <= pagesToFetch; page++) {
      const res = await getSafeLineRecordsPage(page, 100);
      for (const rec of res.data) {
        if (rec.event_id) fetchedMap.set(rec.event_id, rec);
      }
      if (res.data.length < 100) break;
    }
    const ruleRes = await getSafeLineRuleRecordsPage(1, 50).catch(() => ({
      data: [] as SafeLineRecord[],
      total: 0,
    }));
    for (const rec of ruleRes.data) {
      if (rec.event_id && !fetchedMap.has(rec.event_id)) {
        fetchedMap.set(rec.event_id, rec);
      }
    }
    const fetched = Array.from(fetchedMap.values());
    lastSyncEpoch = nowSec;
    if (fetched.length > 0) {
      const existingById = new Map(
        cached.records.map((r) => [r.event_id, r])
      );
      const needsDetail = fetched
        .filter((r) => {
          const prev = existingById.get(r.event_id);
          return !r.req_header && !(prev && prev.req_header);
        })
        .slice(0, 15);
      if (needsDetail.length > 0) {
        const details = await Promise.allSettled(
          needsDetail.map((r) => getSafeLineRecordDetail(r.event_id))
        );
        const detailMap = new Map<string, SafeLineRecord>();
        details.forEach((res) => {
          if (res.status === "fulfilled" && res.value) {
            detailMap.set(res.value.event_id, res.value);
          }
        });
        for (let i = 0; i < fetched.length; i++) {
          const d = detailMap.get(fetched[i].event_id);
          if (d) fetched[i] = { ...fetched[i], ...d };
        }
      }
      const saved = await mergeAndSaveRecords(fetched);
      if (cached.records.length > 0 && saved.newRecords.length > 0) {
        const criticalNew = saved.newRecords.filter(
          (r) => Number(r.risk_level || 0) >= 3 || Number(r.action) === 1
        );
        if (criticalNew.length > 0 && nowSec - lastCriticalAlertEpoch >= 300) {
          const settings = await getAlertSettings().catch(() => null);
          const hasChannel = Boolean(
            settings &&
              ((settings.telegramEnabled &&
                settings.telegramBotToken.trim() &&
                settings.telegramChatId.trim()) ||
                settings.webhookUrl.trim())
          );
          if (settings?.alertOnCriticalAttack && hasChannel) {
            lastCriticalAlertEpoch = nowSec;
            const sample = criticalNew[0];
            void sendAlertNotification("Deteksi Serangan Kritis Baru", [
              `• Jumlah Baru: ${criticalNew.length} event`,
              `• IP Sumber: \`${sample.src_ip || "-"}\` (${sample.country || "-"})`,
              `• Target: ${sample.host || "-"}${sample.url_path || "/"}`,
              `• Rule: ${formatRuleLabel(sample.rule_id || sample.module)}`,
            ]).catch(() => {});
          }
        }
      }
      return {
        lastSyncAt: saved.lastSyncAt,
        records: sanitizeRecordList(saved.records),
      };
    }
    return {
      lastSyncAt: cached.lastSyncAt,
      records: sanitizeRecordList(cached.records),
    };
  } catch {
    return cached;
  }
}

function formatBucketLabel(unixSec: number, window: TimeWindow): string {
  const d = new Date(unixSec * 1000);
  if (window === "1h" || window === "24h") {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(d);
  }
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Jakarta",
  }).format(d);
}

export async function buildWafOverview(params: {
  window: TimeWindow;
  siteId: string;
  agent: string;
  source: DataSourceFilter;
  forceSync?: boolean;
}): Promise<WafOverviewResponse> {
  const { window, siteId, agent, source, forceSync = false } = params;
  const targetLabel =
    process.env.TARGET_SERVER_LABEL || "Bogor · RSMM Gateway";
  const targetCoords = {
    lat: Number(process.env.TARGET_LAT || "-6.5971"),
    lon: Number(process.env.TARGET_LON || "106.8060"),
  };

  const errors: string[] = [];

  const [slSysRes, slSitesRes, slAdvRes, slSyncRes, wazuhRes] =
    await Promise.allSettled([
      getSafeLineSystem(),
      getSafeLineSites(),
      getSafeLineAdvanceStats(),
      syncSafeLineRecordsIfNeeded(forceSync),
      fetchWazuhThreatData(window, agent),
    ]);

  const safelineOnline =
    slSysRes.status === "fulfilled" || slSitesRes.status === "fulfilled";
  const wazuhOnline = wazuhRes.status === "fulfilled";

  if (slSysRes.status === "rejected") {
    errors.push(`SafeLine System: ${slSysRes.reason?.message || slSysRes.reason}`);
  }
  if (slSitesRes.status === "rejected") {
    errors.push(`SafeLine Sites: ${slSitesRes.reason?.message || slSitesRes.reason}`);
  }
  if (wazuhRes.status === "rejected") {
    errors.push(`Wazuh SIEM: ${wazuhRes.reason?.message || wazuhRes.reason}`);
  }

  const sites: SafeLineSite[] =
    slSitesRes.status === "fulfilled" ? slSitesRes.value : [];
  const slSys =
    slSysRes.status === "fulfilled"
      ? slSysRes.value
      : { version: "-", edition: "Community Edition", oversea: true, time: "" };
  const slAdv = slAdvRes.status === "fulfilled" ? slAdvRes.value : null;
  const synced =
    slSyncRes.status === "fulfilled"
      ? slSyncRes.value
      : { records: [], lastSyncAt: null };
  const wz = wazuhRes.status === "fulfilled" ? wazuhRes.value : null;

  const nowSec = Math.floor(Date.now() / 1000);
  const cutoffSec = nowSec - (WINDOW_SECONDS[window] || 86400);

  const allSafeLineRecords = synced.records;
  const filteredRecords =
    source === "wazuh"
      ? []
      : allSafeLineRecords.filter((r) => {
          const ts = toUnixSeconds(Number(r.created_at || 0));
          if (ts < cutoffSec) return false;
          if (
            siteId &&
            siteId !== "all" &&
            String(r.site_uuid) !== String(siteId)
          ) {
            return false;
          }
          return true;
        });

  let safelineBlocked = 0;
  let safelineObserve = 0;
  const slIpSet = new Set<string>();
  const slCountryMap = new Map<string, { code: string; count: number }>();
  const slAttackMap = new Map<
    string,
    { ruleId: string; count: number; blocked: number; observe: number }
  >();
  const slAsnMap = new Map<string, { asn: string; org: string; count: number }>();
  const slJa4Map = new Map<
    string,
    { fingerprint: string; count: number; sampleIp: string }
  >();
  const slEndpointMap = new Map<
    string,
    { url: string; host: string; count: number; method: string; status: string }
  >();
  const slGeoMap = new Map<string, GeoArcSource>();
  const slSiteAttackCounts = new Map<string, number>();
  const osMap = new Map<string, number>();
  const browserMap = new Map<string, number>();

  for (const r of filteredRecords) {
    const isBlocked = Number(r.action) === 1;
    if (isBlocked) safelineBlocked++;
    else safelineObserve++;

    if (r.src_ip) slIpSet.add(r.src_ip);

    const sKey = String(r.site_uuid || "");
    slSiteAttackCounts.set(sKey, (slSiteAttackCounts.get(sKey) || 0) + 1);

    const countryCode = getCountryCode(r.country);
    const countryName = normalizeCountryName(r.country);
    const cEntry = slCountryMap.get(countryName) || {
      code: countryCode,
      count: 0,
    };
    cEntry.count += 1;
    slCountryMap.set(countryName, cEntry);

    const ruleKey = r.rule_id || r.module || "m_rule";
    const aEntry = slAttackMap.get(ruleKey) || {
      ruleId: ruleKey,
      count: 0,
      blocked: 0,
      observe: 0,
    };
    aEntry.count += 1;
    if (isBlocked) aEntry.blocked += 1;
    else aEntry.observe += 1;
    slAttackMap.set(ruleKey, aEntry);

    const cleanAsnOrg = translateSafeLineAsn(r.asn, r.asn_org);
    const asnKey = `${r.asn || "-"}-${cleanAsnOrg}`;
    const asnEntry = slAsnMap.get(asnKey) || {
      asn: r.asn || "-",
      org: cleanAsnOrg,
      count: 0,
    };
    asnEntry.count += 1;
    slAsnMap.set(asnKey, asnEntry);

    if (r.ja4_fingerprint) {
      const jEntry = slJa4Map.get(r.ja4_fingerprint) || {
        fingerprint: r.ja4_fingerprint,
        count: 0,
        sampleIp: r.src_ip || "-",
      };
      jEntry.count += 1;
      slJa4Map.set(r.ja4_fingerprint, jEntry);
    }

    if (r.req_header) {
      const { os, browser } = parseUserAgent(r.req_header);
      osMap.set(os, (osMap.get(os) || 0) + 1);
      browserMap.set(browser, (browserMap.get(browser) || 0) + 1);
    }

    const epKey = `${r.host || "-"}|${r.url_path || "/"}`;
    const epEntry = slEndpointMap.get(epKey) || {
      url: r.url_path || "/",
      host: r.host || "-",
      count: 0,
      method: r.method || "HTTP",
      status: isBlocked ? "403" : String(r.status_code || "OBS"),
    };
    epEntry.count += 1;
    slEndpointMap.set(epKey, epEntry);

    const lat = Number(r.lat);
    const lon = Number(r.lng);
    if (Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0)) {
      const gKey = `sl-${countryName}-${lat.toFixed(1)}-${lon.toFixed(1)}`;
      const existing = slGeoMap.get(gKey);
      if (existing) {
        existing.count += 1;
      } else {
        slGeoMap.set(gKey, {
          key: gKey,
          lat,
          lon,
          country: countryName,
          countryCode,
          city: translateSafeLineText(r.city, countryName),
          count: 1,
          severity: isBlocked
            ? "critical"
            : Number(r.risk_level || 0) >= 3
            ? "critical"
            : "warning",
          latestStatus: isBlocked ? "BLOCK" : "OBS",
          latestIp: r.src_ip || "-",
          latestUrl: `${r.host || ""}${r.url_path || "/"}`,
          source: "safeline",
        });
      }
    }
  }

  const countryMerged = new Map<string, { code: string; count: number }>();
  if (source !== "wazuh") {
    for (const [k, v] of slCountryMap.entries()) {
      countryMerged.set(k, { ...v });
    }
  }
  if (source !== "safeline" && wz) {
    for (const c of wz.countries) {
      const prev = countryMerged.get(c.country) || {
        code: c.countryCode,
        count: 0,
      };
      prev.count += c.count;
      countryMerged.set(c.country, prev);
    }
  }
  const totalMergedCountryHits = Array.from(countryMerged.values()).reduce(
    (sum, item) => sum + item.count,
    0
  );
  const countries: CountryStat[] = Array.from(countryMerged.entries())
    .map(([country, info]) => ({
      country,
      countryCode: info.code,
      count: info.count,
      percentage:
        totalMergedCountryHits > 0
          ? Math.round((info.count / totalMergedCountryHits) * 1000) / 10
          : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const endpointMerged = new Map<string, EndpointStat>();
  if (source !== "wazuh") {
    for (const ep of slEndpointMap.values()) {
      const key = `${ep.host}|${ep.url}`;
      endpointMerged.set(key, {
        url: ep.url,
        host: ep.host,
        count: ep.count,
        method: ep.method,
        dominantStatus: ep.status,
        source: "safeline",
      });
    }
  }
  if (source !== "safeline" && wz) {
    for (const ep of wz.endpoints) {
      const key = `wz|${ep.url}`;
      endpointMerged.set(key, ep);
    }
  }
  const endpoints = Array.from(endpointMerged.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const attackTypes: AttackTypeStat[] = Array.from(slAttackMap.values())
    .map((a) => ({
      ruleId: a.ruleId,
      label: formatRuleLabel(a.ruleId),
      count: a.count,
      blocked: a.blocked,
      observe: a.observe,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 10);

  const asns: AsnStat[] = Array.from(slAsnMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const ja4s: Ja4Stat[] = Array.from(slJa4Map.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const siteStats: SiteTrafficStat[] = sites
    .map((s) => ({
      id: s.id,
      name: s.comment || s.server_names[0] || `Site #${s.id}`,
      domain: s.server_names[0] || "-",
      mode: s.mode,
      requests: Number(s.req_value || 0),
      denied: Number(s.denied_value || 0),
      attacksInWindow: slSiteAttackCounts.get(String(s.id)) || 0,
    }))
    .sort((a, b) => b.requests - a.requests);

  const statusCodes: StatusStat[] =
    source === "safeline"
      ? [
          { code: "OBS", count: safelineObserve, category: "other" as const },
          { code: "BLK", count: safelineBlocked, category: "4xx" as const },
        ].filter((s) => s.count > 0)
      : wz?.statusCodes || [];

  const geoArcs: GeoArcSource[] = [];
  if (source !== "wazuh") {
    geoArcs.push(
      ...Array.from(slGeoMap.values())
        .sort((a, b) => b.count - a.count)
        .slice(0, 20)
    );
  }
  if (source !== "safeline" && wz) {
    geoArcs.push(...wz.geoArcs.slice(0, 20));
  }

  const slFeedEvents: UnifiedFeedEvent[] = filteredRecords
    .slice(0, 50)
    .map((r) => {
      const tsSec = toUnixSeconds(Number(r.created_at || nowSec));
      const isBlocked = Number(r.action) === 1;
      const lat = Number(r.lat);
      const lon = Number(r.lng);
      return {
        id: `sl:${r.event_id}`,
        source: "safeline",
        timestamp: new Date(tsSec * 1000).toISOString(),
        srcip: r.src_ip || "-",
        country: normalizeCountryName(r.country),
        countryCode: getCountryCode(r.country),
        city: translateSafeLineText(r.city, ""),
        lat: Number.isFinite(lat) ? lat : null,
        lon: Number.isFinite(lon) ? lon : null,
        statusCode: isBlocked ? "403" : "OBS",
        method: r.method || "HTTP",
        host: r.host || "-",
        url: `${r.url_path || "/"}${r.query_string ? `?${r.query_string}` : ""}`,
        agentName: `Site #${r.site_uuid}`,
        ruleId: r.rule_id || r.module || "-",
        ruleLevel: Number(r.risk_level || 1) * 3,
        ruleDescription: `${formatRuleLabel(r.rule_id || r.module)} · ${translateSafeLineText(r.reason, "Terdeteksi WAF")}`,
        action: isBlocked ? "deny" : "observe",
        asnOrg: translateSafeLineAsn(r.asn, r.asn_org),
        ja4: r.ja4_fingerprint || undefined,
        siteId: r.site_uuid,
      };
    });

  const combinedEvents: UnifiedFeedEvent[] = [];
  if (source !== "wazuh") combinedEvents.push(...slFeedEvents);
  if (source !== "safeline" && wz) combinedEvents.push(...wz.events);
  combinedEvents.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  const stepSeconds =
    window === "1h" ? 300 : window === "24h" ? 3600 : 86400;
  const numBuckets =
    window === "1h" ? 12 : window === "24h" ? 24 : window === "7d" ? 7 : 30;
  const alignedEnd = Math.floor(nowSec / stepSeconds) * stepSeconds;
  const bucketMap = new Map<number, TrendBucket>();

  for (let i = numBuckets - 1; i >= 0; i--) {
    const ts = alignedEnd - i * stepSeconds;
    bucketMap.set(ts, {
      timestamp: ts,
      label: formatBucketLabel(ts, window),
      access: 0,
      attacks: 0,
      blocked: 0,
      wazuh: 0,
    });
  }

  if (slAdv?.accessTrend) {
    for (const pt of slAdv.accessTrend) {
      const aligned = Math.floor(toUnixSeconds(pt.time) / stepSeconds) * stepSeconds;
      const b = bucketMap.get(aligned);
      if (b) b.access += Number(pt.count || 0);
    }
  }
  for (const r of filteredRecords) {
    const aligned =
      Math.floor(toUnixSeconds(Number(r.created_at || 0)) / stepSeconds) *
      stepSeconds;
    const b = bucketMap.get(aligned);
    if (b) {
      b.attacks += 1;
      if (Number(r.action) === 1) b.blocked += 1;
    }
  }
  if (source !== "safeline" && wz?.trendBuckets) {
    for (const wb of wz.trendBuckets) {
      const aligned =
        Math.floor(Math.floor(wb.key / 1000) / stepSeconds) * stepSeconds;
      const b = bucketMap.get(aligned);
      if (b) b.wazuh += Number(wb.doc_count || 0);
    }
  }

  const protectSites = sites.filter((s) => s.is_enabled && s.mode === 0).length;
  const observeSites = sites.filter((s) => s.is_enabled && s.mode === 2).length;
  const selectedSiteObj =
    siteId !== "all" ? sites.find((s) => String(s.id) === String(siteId)) : null;

  const totalAccess =
    source === "wazuh"
      ? 0
      : selectedSiteObj
      ? Number(selectedSiteObj.req_value || 0)
      : Number(slAdv?.access.access || 0);

  return {
    summary: {
      totalAccess,
      totalPv: source === "wazuh" ? 0 : Number(slAdv?.access.pv || 0),
      totalSessions: source === "wazuh" ? 0 : Number(slAdv?.access.session || 0),
      uniqueIps:
        source === "safeline"
          ? slIpSet.size
          : source === "wazuh"
          ? wz?.uniqueIps || 0
          : Math.max(slAdv?.access.ip || 0, slIpSet.size + (wz?.uniqueIps || 0)),
      safelineAttacks: filteredRecords.length,
      safelineBlocked,
      safelineObserve,
      wazuhAnomali: source === "safeline" ? 0 : wz?.totalAnomali || 0,
      client4xx:
        source === "safeline"
          ? safelineBlocked
          : wz?.client4xx || slAdv?.errorStatus.error_4xx || 0,
      server5xx:
        source === "safeline"
          ? slAdv?.errorStatus.error_5xx || 0
          : wz?.server5xx || slAdv?.errorStatus.error_5xx || 0,
      countryCount: countryMerged.size,
      activeSites: sites.filter((s) => s.is_enabled).length,
      protectSites,
      observeSites,
      safelineVersion: slSys.version,
      safelineEdition: slSys.edition,
      safelineOnline,
      wazuhOnline,
      syncedRecordsCount: allSafeLineRecords.length,
      lastSyncAt: synced.lastSyncAt,
      window,
      siteId,
      agent,
      source,
      targetLabel,
      targetCoords,
      fetchedAt: new Date().toISOString(),
    },
    posture: source === "wazuh" ? EMPTY_POSTURE : slAdv?.posture || EMPTY_POSTURE,
    trends: Array.from(bucketMap.values()),
    countries,
    statusCodes,
    endpoints,
    siteStats,
    clientOs: toBreakdown(osMap),
    clientBrowsers: toBreakdown(browserMap),
    attackTypes,
    asns,
    ja4s,
    sites,
    agents: wz?.agents || [],
    geoArcs,
    events: combinedEvents.slice(0, 60),
    errors,
  };
}
