import { NextRequest, NextResponse } from "next/server";
import {
  formatRuleLabel,
  syncSafeLineRecordsIfNeeded,
  toUnixSeconds,
} from "@/lib/aggregator";
import { getSessionFromRequest } from "@/lib/auth";
import { getCountryCode, normalizeCountryName } from "@/lib/geo/countryCodes";
import { translateSafeLineAsn, translateSafeLineText } from "@/lib/i18n/safelineTranslate";
import { getActiveBlockedIpChecker } from "@/lib/wafBlockStatus";
import { fetchWazuhThreatData } from "@/lib/wazuh";
import type {
  DataSourceFilter,
  GeoArcSource,
  TimeWindow,
  UnifiedFeedEvent,
} from "@/lib/types";

export const dynamic = "force-dynamic";

const WINDOW_SECONDS: Record<TimeWindow, number> = {
  "1h": 3600,
  "24h": 86400,
  "7d": 7 * 86400,
  "30d": 30 * 86400,
};

const ALLOWED_WINDOWS = new Set<TimeWindow>(["1h", "24h", "7d", "30d"]);
const ALLOWED_SOURCES = new Set<DataSourceFilter>(["all", "safeline", "wazuh"]);

export interface GeoCountryRow {
  country: string;
  countryCode: string;
  safelineCount: number;
  wazuhCount: number;
  blockedCount: number;
  count: number;
  percentage: number;
  uniqueIps: number;
}

export interface GeoCityRow {
  key: string;
  city: string;
  country: string;
  countryCode: string;
  lat: number;
  lon: number;
  safelineCount: number;
  wazuhCount: number;
  count: number;
  latestIp: string;
  ipBlocked: boolean;
  source: "safeline" | "wazuh" | "mixed";
}

export interface GeoAsnRow {
  asn: string;
  org: string;
  country: string;
  countryCode: string;
  count: number;
  blockedCount: number;
}

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawWindow = (searchParams.get("window") || "24h") as TimeWindow;
  const window: TimeWindow = ALLOWED_WINDOWS.has(rawWindow) ? rawWindow : "24h";
  const rawSite = searchParams.get("site") || "all";
  const siteId = /^[0-9]+$/.test(rawSite) ? rawSite : "all";
  const rawAgent = searchParams.get("agent") || "all";
  const agent = /^[a-zA-Z0-9._-]+$/.test(rawAgent) ? rawAgent : "all";
  const rawSource = (searchParams.get("source") || "all") as DataSourceFilter;
  const source: DataSourceFilter = ALLOWED_SOURCES.has(rawSource) ? rawSource : "all";
  const countryFilter = (searchParams.get("country") || "all").trim();
  const query = (searchParams.get("q") || "").trim().toLowerCase();
  const forceSync = searchParams.get("sync") === "1";

  const [slSyncRes, wazuhRes, isIpBlocked] = await Promise.all([
    source === "wazuh"
      ? Promise.resolve({ records: [], lastSyncAt: null })
      : syncSafeLineRecordsIfNeeded(forceSync).catch(() => ({
          records: [],
          lastSyncAt: null,
        })),
    source === "safeline"
      ? Promise.resolve(null)
      : fetchWazuhThreatData(window, agent, {
          countryLimit: 50,
          hotspotLimit: 50,
          eventLimit: 100,
        }).catch(() => null),
    getActiveBlockedIpChecker(),
  ]);

  const nowSec = Math.floor(Date.now() / 1000);
  const cutoffSec = nowSec - (WINDOW_SECONDS[window] || 86400);

  const scopedSafeLine = slSyncRes.records.filter((r) => {
    const ts = toUnixSeconds(Number(r.created_at || 0));
    if (ts < cutoffSec) return false;
    if (siteId !== "all" && String(r.site_uuid) !== siteId) return false;
    return true;
  });

  let safelineWithCoords = 0;
  let safelineWithCountry = 0;

  const countryMap = new Map<
    string,
    {
      country: string;
      countryCode: string;
      safelineCount: number;
      wazuhCount: number;
      wazuhUniqueIps: number;
      blockedCount: number;
      ips: Set<string>;
    }
  >();

  const cityMap = new Map<string, GeoCityRow>();
  const asnMap = new Map<string, GeoAsnRow>();
  const ipSet = new Set<string>();
  const geoEvents: UnifiedFeedEvent[] = [];

  for (const r of scopedSafeLine) {
    const countryName = normalizeCountryName(r.country);
    const countryCode = getCountryCode(r.country || countryName);
    const cityName = translateSafeLineText(r.city, "") || countryName;
    const lat = Number(r.lat);
    const lon = Number(r.lng);
    const hasCoords =
      Number.isFinite(lat) && Number.isFinite(lon) && (lat !== 0 || lon !== 0);
    if (countryName !== "Tidak Diketahui") safelineWithCountry += 1;
    if (hasCoords) safelineWithCoords += 1;

    const cleanAsnOrg = translateSafeLineAsn(r.asn, r.asn_org);
    const isBlocked = Number(r.action) === 1;

    if (
      countryFilter !== "all" &&
      countryCode !== countryFilter &&
      countryName.toLowerCase() !== countryFilter.toLowerCase()
    ) {
      continue;
    }

    if (query) {
      const hay = `${r.src_ip} ${countryName} ${countryCode} ${cityName} ${r.asn} ${cleanAsnOrg} ${r.host} ${r.url_path}`.toLowerCase();
      if (!hay.includes(query)) continue;
    }

    if (r.src_ip) ipSet.add(r.src_ip);

    const cKey = countryName;
    const cEntry = countryMap.get(cKey) || {
      country: countryName,
      countryCode,
      safelineCount: 0,
      wazuhCount: 0,
      wazuhUniqueIps: 0,
      blockedCount: 0,
      ips: new Set<string>(),
    };
    cEntry.safelineCount += 1;
    if (isBlocked) cEntry.blockedCount += 1;
    if (r.src_ip) cEntry.ips.add(r.src_ip);
    countryMap.set(cKey, cEntry);

    if (hasCoords) {
      const cityKey = `${countryCode}|${cityName}|${lat.toFixed(1)}|${lon.toFixed(1)}`;
      const existingCity = cityMap.get(cityKey);
      if (existingCity) {
        existingCity.safelineCount += 1;
        existingCity.count += 1;
      } else {
        cityMap.set(cityKey, {
          key: cityKey,
          city: cityName,
          country: countryName,
          countryCode,
          lat,
          lon,
          safelineCount: 1,
          wazuhCount: 0,
          count: 1,
          latestIp: r.src_ip || "-",
          ipBlocked: isIpBlocked(r.src_ip),
          source: "safeline",
        });
      }
    }

    if (r.asn || cleanAsnOrg) {
      const asnKey = `${r.asn || "-"}-${cleanAsnOrg}-${countryCode}`;
      const aEntry = asnMap.get(asnKey) || {
        asn: r.asn || "-",
        org: cleanAsnOrg || "-",
        country: countryName,
        countryCode,
        count: 0,
        blockedCount: 0,
      };
      aEntry.count += 1;
      if (isBlocked) aEntry.blockedCount += 1;
      asnMap.set(asnKey, aEntry);
    }

    const tsSec = toUnixSeconds(Number(r.created_at || nowSec));
    geoEvents.push({
      id: `sl:${r.event_id}`,
      source: "safeline",
      timestamp: new Date(tsSec * 1000).toISOString(),
      srcip: r.src_ip || "-",
      ipBlocked: isIpBlocked(r.src_ip),
      country: countryName,
      countryCode,
      city: cityName === countryName ? "" : cityName,
      lat: hasCoords ? lat : null,
      lon: hasCoords ? lon : null,
      statusCode: isBlocked ? "403" : "OBS",
      method: r.method || "HTTP",
      host: r.host || "-",
      url: `${r.url_path || "/"}${r.query_string ? `?${r.query_string}` : ""}`,
      agentName: `Site #${r.site_uuid}`,
      ruleId: r.rule_id || r.module || "-",
      ruleLevel: Number(r.risk_level || 1) * 3,
      ruleDescription: `${formatRuleLabel(r.rule_id || r.module)} · ${translateSafeLineText(r.reason, "Terdeteksi WAF")}`,
      action: isBlocked ? "deny" : "observe",
      asnOrg: r.asn ? `AS${r.asn} · ${cleanAsnOrg}` : cleanAsnOrg,
      ja4: r.ja4_fingerprint || undefined,
      siteId: r.site_uuid,
    });
  }

  if (wazuhRes && source !== "safeline") {
    for (const wc of wazuhRes.countries) {
      if (
        countryFilter !== "all" &&
        wc.countryCode !== countryFilter &&
        wc.country.toLowerCase() !== countryFilter.toLowerCase()
      ) {
        continue;
      }
      if (query && !`${wc.country} ${wc.countryCode}`.toLowerCase().includes(query)) {
        // Keep country aggregate only if matching query or when events match below
        const hasMatchingEvent = wazuhRes.events.some(
          (ev) =>
            ev.country === wc.country &&
            `${ev.srcip} ${ev.country} ${ev.countryCode} ${ev.city} ${ev.host} ${ev.url}`
              .toLowerCase()
              .includes(query)
        );
        if (!hasMatchingEvent) continue;
      }

      const cEntry = countryMap.get(wc.country) || {
        country: wc.country,
        countryCode: wc.countryCode,
        safelineCount: 0,
        wazuhCount: 0,
        wazuhUniqueIps: 0,
        blockedCount: 0,
        ips: new Set<string>(),
      };
      cEntry.wazuhCount += wc.count;
      cEntry.wazuhUniqueIps += wc.uniqueIps ?? 0;
      countryMap.set(wc.country, cEntry);
    }

    for (const arc of wazuhRes.geoArcs) {
      if (
        countryFilter !== "all" &&
        arc.countryCode !== countryFilter &&
        arc.country.toLowerCase() !== countryFilter.toLowerCase()
      ) {
        continue;
      }
      if (
        query &&
        !`${arc.latestIp} ${arc.country} ${arc.countryCode} ${arc.city} ${arc.latestUrl}`
          .toLowerCase()
          .includes(query)
      ) {
        continue;
      }

      const cityName = arc.city || arc.country;
      const cityKey = `${arc.countryCode}|${cityName}|${arc.lat.toFixed(1)}|${arc.lon.toFixed(1)}`;
      const existingCity = cityMap.get(cityKey);
      if (existingCity) {
        existingCity.wazuhCount += arc.count;
        existingCity.count += arc.count;
        existingCity.source = "mixed";
      } else {
        cityMap.set(cityKey, {
          key: cityKey,
          city: cityName,
          country: arc.country,
          countryCode: arc.countryCode,
          lat: arc.lat,
          lon: arc.lon,
          safelineCount: 0,
          wazuhCount: arc.count,
          count: arc.count,
          latestIp: arc.latestIp,
          ipBlocked: isIpBlocked(arc.latestIp),
          source: "wazuh",
        });
      }
    }

    for (const ev of wazuhRes.events) {
      if (
        countryFilter !== "all" &&
        ev.countryCode !== countryFilter &&
        ev.country.toLowerCase() !== countryFilter.toLowerCase()
      ) {
        continue;
      }
      if (
        query &&
        !`${ev.srcip} ${ev.country} ${ev.countryCode} ${ev.city} ${ev.host} ${ev.url}`
          .toLowerCase()
          .includes(query)
      ) {
        continue;
      }
      if (ev.srcip && ev.srcip !== "-") {
        ipSet.add(ev.srcip);
        const cEntry = countryMap.get(ev.country);
        if (cEntry) cEntry.ips.add(ev.srcip);
      }
      geoEvents.push({
        ...ev,
        ipBlocked: isIpBlocked(ev.srcip),
      });
    }
  }

  const totalCountryEvents =
    Array.from(countryMap.values()).reduce(
      (sum, c) => sum + c.safelineCount + c.wazuhCount,
      0
    ) || 1;

  const countries: GeoCountryRow[] = Array.from(countryMap.values())
    .map((c) => {
      const total = c.safelineCount + c.wazuhCount;
      return {
        country: c.country,
        countryCode: c.countryCode,
        safelineCount: c.safelineCount,
        wazuhCount: c.wazuhCount,
        blockedCount: c.blockedCount,
        count: total,
        percentage: Math.round((total / totalCountryEvents) * 1000) / 10,
        uniqueIps: c.ips.size + c.wazuhUniqueIps,
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 50);

  const cities: GeoCityRow[] = Array.from(cityMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 40);

  const asns: GeoAsnRow[] = Array.from(asnMap.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  const geoArcs: GeoArcSource[] = cities.slice(0, 40).map((c) => ({
    key: `geo-${c.key}`,
    lat: c.lat,
    lon: c.lon,
    country: c.country,
    countryCode: c.countryCode,
    city: c.city,
    count: c.count,
    severity: c.ipBlocked || c.count >= 20 ? "critical" : "warning",
    latestStatus: c.ipBlocked ? "BLOCK" : c.source === "wazuh" ? "SIEM" : "WAF",
    latestIp: c.latestIp,
    latestUrl: "-",
    source: c.source === "wazuh" ? "wazuh" : "safeline",
  }));

  geoEvents.sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
  );

  const safelineTotal = scopedSafeLine.length;
  const safelineCoveragePct =
    safelineTotal > 0 ? Math.round((safelineWithCoords / safelineTotal) * 100) : 0;

  const totalUniqueIps =
    countryFilter === "all" && !query && source !== "safeline" && wazuhRes
      ? ipSet.size + wazuhRes.uniqueIps
      : countries.reduce((max, c) => max + c.uniqueIps, 0) || ipSet.size;

  return NextResponse.json(
    {
      summary: {
        totalGeoEvents: totalCountryEvents === 1 && countries.length === 0 ? 0 : totalCountryEvents,
        uniqueCountries: countries.length,
        uniqueCities: cities.length,
        uniqueIps: totalUniqueIps,
        uniqueAsns: asns.length,
        topCountry: countries[0] || null,
      },
      fetchedAt: new Date().toISOString(),
      health: {
        safelineOnline: source !== "wazuh" && (slSyncRes.records.length > 0 || slSyncRes.lastSyncAt !== null),
        wazuhOnline: Boolean(wazuhRes),
        safelineTotal,
        safelineWithCountry,
        safelineWithCoords,
        safelineCoveragePct,
        wazuhHotspots: wazuhRes?.geoArcs.length ?? 0,
        lastSyncAt: slSyncRes.lastSyncAt,
      },
      targetLabel: process.env.TARGET_SERVER_LABEL || "Bogor · RSMM Gateway",
      targetCoords: {
        lat: Number(process.env.TARGET_LAT || "-6.5971"),
        lon: Number(process.env.TARGET_LON || "106.8060"),
      },
      countries,
      cities,
      asns,
      geoArcs,
      recentGeoEvents: geoEvents.slice(0, 80),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
