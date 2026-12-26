import {
  getSafeLineIPGroups,
  getSafeLinePolicies,
} from "./clients/safeline";
import { getAlertSettings } from "./store";

function ipv4ToInt(ip: string): number | null {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  let num = 0;
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    num = (num << 8) + n;
  }
  return num >>> 0;
}

function ipMatchesEntry(targetIp: string, ruleEntry: string): boolean {
  const trimmed = ruleEntry.trim();
  if (!trimmed) return false;
  if (!trimmed.includes("/")) return targetIp === trimmed;

  const [baseIp, prefixStr] = trimmed.split("/");
  const prefix = Number(prefixStr);
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;

  const targetInt = ipv4ToInt(targetIp);
  const baseInt = ipv4ToInt(baseIp);
  if (targetInt === null || baseInt === null) return false;
  if (prefix === 0) return true;
  const mask = (~0 << (32 - prefix)) >>> 0;
  return (targetInt & mask) === (baseInt & mask);
}

/**
 * Returns a fast lookup predicate for IPs currently blocked by active SafeLine
 * blacklist policies or the Command Center blocklist IP group.
 */
export async function getActiveBlockedIpChecker(): Promise<(ip: string) => boolean> {
  try {
    const [groups, policies, settings] = await Promise.all([
      getSafeLineIPGroups().catch(() => []),
      getSafeLinePolicies().catch(() => []),
      getAlertSettings().catch(() => null),
    ]);

    const exactSet = new Set<string>();
    const cidrList: string[] = [];

    const addEntry = (entry: string) => {
      const clean = entry.trim();
      if (!clean) return;
      if (clean.includes("/")) cidrList.push(clean);
      else exactSet.add(clean);
    };

    const groupById = new Map<number, string[]>();
    for (const g of groups) {
      groupById.set(g.id, Array.isArray(g.ips) ? g.ips : []);
    }

    // Include Command Center managed blocklist group entries if any enabled blocklist policy references it
    // or if the managed group itself holds entries.
    const managedGroup =
      groups.find((g) => g.id === settings?.blocklistIpGroupId) ||
      groups.find((g) => g.comment === "RSMM WAF Command Center Blocklist");
    const blocklistPolicyEnabled = policies.some(
      (p) =>
        p.is_enabled &&
        Number(p.action) === 1 &&
        (p.id === settings?.blocklistPolicyId ||
          p.name === "RSMM Command Center Auto Blocklist")
    );

    if (managedGroup && blocklistPolicyEnabled) {
      for (const ip of managedGroup.ips || []) addEntry(ip);
    }

    // Also inspect all enabled custom deny/blacklist policies referencing src_ip
    for (const pol of policies) {
      if (!pol.is_enabled || Number(pol.action) !== 1 || !Array.isArray(pol.pattern)) {
        continue;
      }
      for (const clauseGroup of pol.pattern) {
        if (!Array.isArray(clauseGroup)) continue;
        for (const cond of clauseGroup) {
          if (cond?.k !== "src_ip" || !Array.isArray(cond.v)) continue;
          if (cond.op === "in") {
            for (const gid of cond.v) {
              const entries = groupById.get(Number(gid));
              if (entries) {
                for (const ip of entries) addEntry(ip);
              }
            }
          } else if (cond.op === "eq") {
            for (const ip of cond.v) addEntry(ip);
          }
        }
      }
    }

    return (ip: string) => {
      const clean = (ip || "").trim();
      if (!clean || clean === "-") return false;
      if (exactSet.has(clean)) return true;
      return cidrList.some((cidr) => ipMatchesEntry(clean, cidr));
    };
  } catch {
    return () => false;
  }
}
