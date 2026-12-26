export type TimeWindow = "1h" | "24h" | "7d" | "30d";
export type DataSourceFilter = "all" | "safeline" | "wazuh";

export interface CountryStat {
  country: string;
  countryCode: string;
  count: number;
  percentage: number;
}

export interface StatusStat {
  code: string;
  count: number;
  category: "4xx" | "5xx" | "other";
}

export interface EndpointStat {
  url: string;
  host: string;
  count: number;
  method: string;
  dominantStatus: string;
  source: "safeline" | "wazuh" | "mixed";
}

export interface AttackTypeStat {
  ruleId: string;
  label: string;
  count: number;
  blocked: number;
  observe: number;
}

export interface AsnStat {
  asn: string;
  org: string;
  count: number;
}

export interface Ja4Stat {
  fingerprint: string;
  count: number;
  sampleIp: string;
}

export interface TrendBucket {
  timestamp: number;
  label: string;
  access: number;
  attacks: number;
  blocked: number;
  wazuh: number;
}

export interface GeoArcSource {
  key: string;
  lat: number;
  lon: number;
  country: string;
  countryCode: string;
  city: string;
  count: number;
  severity: "critical" | "warning" | "info";
  latestStatus: string;
  latestIp: string;
  latestUrl: string;
  source: "safeline" | "wazuh";
}

export interface UnifiedFeedEvent {
  id: string;
  source: "safeline" | "wazuh";
  timestamp: string;
  srcip: string;
  country: string;
  countryCode: string;
  city: string;
  lat: number | null;
  lon: number | null;
  statusCode: string;
  method: string;
  host: string;
  url: string;
  agentName: string;
  ruleId: string;
  ruleLevel: number;
  ruleDescription: string;
  action: "deny" | "observe" | "allow" | "siem";
  asnOrg?: string;
  ja4?: string;
  siteId?: string;
  fullLog?: string;
}

export interface SafeLineSite {
  id: number;
  comment: string;
  server_names: string[];
  ports: string[];
  upstreams: string[];
  is_enabled: boolean;
  mode: number; // 0 = Protect/Defense, 1 = Offline, 2 = Observe/Dryrun
  cert_id: number;
  req_value: number;
  denied_value: number;
  semantics: boolean;
  acl_enabled: boolean;
  cc_bot: boolean;
  challenge_is_enabled: boolean;
  health_state: Record<string, { state: number; error: string }>;
  updated_at: string;
}

export interface SafeLineRecord {
  event_id: string;
  site_uuid: string;
  src_ip: string;
  socket_ip: string;
  protocol: number;
  host: string;
  url_path: string;
  dst_port: number;
  country: string;
  province: string;
  city: string;
  lng: string;
  lat: string;
  asn: string;
  asn_org: string;
  risk_level: number;
  action: number; // 0 = Dryrun/Observe/Log, 1 = Deny/Block
  rule_id: string;
  policy_name: string;
  ja4_fingerprint: string;
  created_at: number;
  method: string;
  query_string: string;
  status_code: number;
  req_header: string;
  req_body: string;
  rsp_header: string;
  rsp_body: string;
  payload: string;
  location: string;
  decode_path: string;
  website: string;
  attack_type: number;
  module: string;
  reason: string;
}

export interface SafeLinePolicy {
  id: number;
  name: string;
  action: number; // 0 = Allow, 1 = Deny, etc.
  pattern: Array<Array<{ k: string; op: string; v: string[]; sub_k?: string }>>;
  is_enabled: boolean;
  builtin: boolean;
  req_count: number;
  pass_count: number;
  expire: number;
  order: number;
  creator: string;
  created_at: string;
  updated_at: string;
}

export interface SafeLineIPGroup {
  id: number;
  comment: string;
  ips: string[];
  builtin: boolean;
  total: number;
  updated_at: string;
}

export interface SafeLineCert {
  id: number;
  domains: string[];
  issuer: string;
  self_signature: boolean;
  expired: boolean;
  valid_before: string;
  related_sites: string[];
}

export interface SafeLineSkynetRule {
  id: string;
  name: string;
  attack_type: number;
  attack_type_name: string;
  risk_level: number;
  mode: string;
}

export interface SafeLineACLRule {
  id: number;
  site_id: number;
  type: string;
  name: string;
  enabled: boolean;
  period: number;
  count: number;
  block_min: number;
  action: string;
  built_in: boolean;
  use_global: boolean;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
  status: "success" | "error";
}

export interface AlertSettings {
  telegramEnabled: boolean;
  telegramBotToken: string;
  telegramChatId: string;
  webhookUrl: string;
  alertOnCriticalAttack: boolean;
  alertOnConfigChange: boolean;
  blocklistIpGroupId: number | null;
  blocklistPolicyId: number | null;
  syncIntervalSeconds: number;
}

export interface WafOverviewResponse {
  summary: {
    totalAccess: number;
    totalPv: number;
    totalSessions: number;
    uniqueIps: number;
    safelineAttacks: number;
    safelineBlocked: number;
    safelineObserve: number;
    wazuhAnomali: number;
    client4xx: number;
    server5xx: number;
    countryCount: number;
    activeSites: number;
    protectSites: number;
    observeSites: number;
    safelineVersion: string;
    safelineEdition: string;
    safelineOnline: boolean;
    wazuhOnline: boolean;
    syncedRecordsCount: number;
    lastSyncAt: string | null;
    window: TimeWindow;
    siteId: string;
    agent: string;
    source: DataSourceFilter;
    targetLabel: string;
    targetCoords: { lat: number; lon: number };
    fetchedAt: string;
  };
  trends: TrendBucket[];
  countries: CountryStat[];
  statusCodes: StatusStat[];
  endpoints: EndpointStat[];
  attackTypes: AttackTypeStat[];
  asns: AsnStat[];
  ja4s: Ja4Stat[];
  sites: SafeLineSite[];
  agents: { name: string; count: number }[];
  geoArcs: GeoArcSource[];
  events: UnifiedFeedEvent[];
  errors: string[];
}
