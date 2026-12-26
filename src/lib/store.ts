import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import type { AlertSettings, AuditEntry, SafeLineRecord } from "./types";

const DATA_DIR =
  process.env.WAF_DATA_DIR || path.join(process.cwd(), "data");
const RECORDS_FILE = path.join(DATA_DIR, "records-cache.json");
const AUDIT_FILE = path.join(DATA_DIR, "audit-log.json");
const SETTINGS_FILE = path.join(DATA_DIR, "settings.json");

const MAX_PERSISTED_RECORDS = 15000;
const MAX_AUDIT_ENTRIES = 500;

interface RecordsCacheFile {
  lastSyncAt: string | null;
  records: SafeLineRecord[];
}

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

async function ensureDir(): Promise<void> {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function readJsonSafe<T>(filePath: string, fallback: T): Promise<T> {
  try {
    const raw = await fs.readFile(filePath, "utf8");
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  await ensureDir();
  const tmpPath = `${filePath}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), "utf8");
  await fs.rename(tmpPath, filePath);
}

let inMemoryRecords: RecordsCacheFile | null = null;

export async function getCachedRecords(): Promise<RecordsCacheFile> {
  if (inMemoryRecords) return inMemoryRecords;
  const loaded = await readJsonSafe<RecordsCacheFile>(RECORDS_FILE, {
    lastSyncAt: null,
    records: [],
  });
  inMemoryRecords = loaded;
  return loaded;
}

export async function mergeAndSaveRecords(
  incoming: SafeLineRecord[]
): Promise<RecordsCacheFile> {
  const existing = await getCachedRecords();
  const map = new Map<string, SafeLineRecord>();

  for (const r of existing.records) {
    if (r.event_id) map.set(r.event_id, r);
  }
  for (const r of incoming) {
    if (!r.event_id) continue;
    const prev = map.get(r.event_id);
    if (prev && !r.req_header && prev.req_header) {
      map.set(r.event_id, { ...prev, ...r, req_header: prev.req_header, req_body: prev.req_body, payload: prev.payload, method: r.method || prev.method, status_code: r.status_code || prev.status_code });
    } else {
      map.set(r.event_id, r);
    }
  }

  const merged = Array.from(map.values())
    .sort((a, b) => Number(b.created_at || 0) - Number(a.created_at || 0))
    .slice(0, MAX_PERSISTED_RECORDS);

  const next: RecordsCacheFile = {
    lastSyncAt: new Date().toISOString(),
    records: merged,
  };
  inMemoryRecords = next;
  await writeJsonAtomic(RECORDS_FILE, next);
  return next;
}

export async function getAuditLog(): Promise<AuditEntry[]> {
  return readJsonSafe<AuditEntry[]>(AUDIT_FILE, []);
}

export async function appendAuditEntry(
  entry: Omit<AuditEntry, "id" | "timestamp">
): Promise<AuditEntry> {
  const list = await getAuditLog();
  const full: AuditEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  const next = [full, ...list].slice(0, MAX_AUDIT_ENTRIES);
  await writeJsonAtomic(AUDIT_FILE, next);
  return full;
}

export async function getAlertSettings(): Promise<AlertSettings> {
  const saved = await readJsonSafe<Partial<AlertSettings>>(SETTINGS_FILE, {});
  return { ...DEFAULT_SETTINGS, ...saved };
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
  await writeJsonAtomic(SETTINGS_FILE, next);
  return next;
}
