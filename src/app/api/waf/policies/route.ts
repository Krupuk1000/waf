import { NextRequest, NextResponse } from "next/server";
import { canOperateWaf, getSessionFromRequest } from "@/lib/auth";
import {
  appendIPToSafeLineGroup,
  createSafeLineIPGroup,
  createSafeLinePolicy,
  deleteSafeLineIPGroup,
  deleteSafeLinePolicy,
  getSafeLineGlobalSemantics,
  getSafeLineIPGroups,
  getSafeLinePolicies,
  getSafeLineSiteAcl,
  getSafeLineSites,
  getSafeLineSkynet,
  setSafeLineSkynetSwitch,
  switchSafeLinePolicy,
  updateSafeLineGlobalSemantics,
  updateSafeLineIPGroup,
} from "@/lib/clients/safeline";
import {
  appendAuditEntry,
  getAlertSettings,
  saveAlertSettings,
} from "@/lib/store";
import { sendAlertNotification } from "@/lib/telegram";

export const dynamic = "force-dynamic";

const BLOCKLIST_GROUP_NAME = "RSMM WAF Command Center Blocklist";
const BLOCKLIST_POLICY_NAME = "RSMM Command Center Auto Blocklist";

const ALLOWED_POLICY_OPERATORS: Record<string, Set<string>> = {
  src_ip: new Set(["eq", "cidr", "not_eq"]),
  uri_no_query: new Set(["eq", "prefix", "has", "re"]),
  uri: new Set(["eq", "prefix", "has", "re"]),
  host: new Set(["eq", "match", "has"]),
};

function isValidIpv4OrCidr(ip: string): boolean {
  const clean = ip.trim();
  const match = clean.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?:\/(\d{1,2}))?$/);
  if (!match) return false;
  for (let i = 1; i <= 4; i++) {
    const octet = Number(match[i]);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return false;
  }
  if (match[5] !== undefined) {
    const prefix = Number(match[5]);
    if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) return false;
  }
  return true;
}

export async function GET(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Autentikasi diperlukan" }, { status: 401 });
  }
  try {
    const [policies, ipGroups, semantics, skynet, sites] = await Promise.all([
      getSafeLinePolicies(),
      getSafeLineIPGroups(),
      getSafeLineGlobalSemantics(),
      getSafeLineSkynet(),
      getSafeLineSites(),
    ]);

    const acls = await Promise.all(
      sites.map(async (s) => ({
        siteId: s.id,
        siteName: s.comment || s.server_names[0] || `Site #${s.id}`,
        rules: await getSafeLineSiteAcl(s.id).catch(() => []),
      }))
    );

    return NextResponse.json(
      { policies, ipGroups, semantics, skynet, acls },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal memuat policy & rules dari SafeLine",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session || !canOperateWaf(session.role)) {
    return NextResponse.json(
      { error: "Hak akses operator/admin diperlukan untuk memodifikasi aturan WAF" },
      { status: session ? 403 : 401 }
    );
  }

  try {
    const body = await request.json();
    const op = String(body?.op || "");

    if (op === "block-ip") {
      const ip = String(body?.ip || "").trim();
      if (!isValidIpv4OrCidr(ip)) {
        return NextResponse.json(
          { error: "Format IPv4 / CIDR tidak valid" },
          { status: 400 }
        );
      }

      const [groups, policies, settings] = await Promise.all([
        getSafeLineIPGroups(),
        getSafeLinePolicies(),
        getAlertSettings(),
      ]);

      let targetGroup =
        groups.find((g) => g.id === settings.blocklistIpGroupId) ||
        groups.find((g) => g.comment === BLOCKLIST_GROUP_NAME);

      if (!targetGroup) {
        await createSafeLineIPGroup(BLOCKLIST_GROUP_NAME, [ip]);
        const refreshed = await getSafeLineIPGroups();
        targetGroup = refreshed.find((g) => g.comment === BLOCKLIST_GROUP_NAME);
      } else if (!targetGroup.ips?.includes(ip)) {
        await appendIPToSafeLineGroup([ip], [targetGroup.id]);
      }

      let targetPolicy =
        policies.find((p) => p.id === settings.blocklistPolicyId) ||
        policies.find((p) => p.name === BLOCKLIST_POLICY_NAME);

      if (!targetPolicy && targetGroup) {
        await createSafeLinePolicy({
          name: BLOCKLIST_POLICY_NAME,
          action: 1,
          pattern: [[{ k: "src_ip", op: "in", v: [String(targetGroup.id)], sub_k: "" }]],
          is_enabled: true,
        });
        const refreshedPolicies = await getSafeLinePolicies();
        targetPolicy = refreshedPolicies.find(
          (p) => p.name === BLOCKLIST_POLICY_NAME
        );
      }

      if (targetGroup || targetPolicy) {
        await saveAlertSettings({
          blocklistIpGroupId: targetGroup?.id ?? settings.blocklistIpGroupId,
          blocklistPolicyId: targetPolicy?.id ?? settings.blocklistPolicyId,
        });
      }

      await appendAuditEntry({
        actor: session.user,
        action: "WAF_BLOCK_IP",
        target: ip,
        detail: `Added ${ip} to SafeLine IP Group #${targetGroup?.id ?? "-"}`,
        status: "success",
      });

      if (settings.alertOnConfigChange) {
        await sendAlertNotification("Blokir IP di SafeLine WAF", [
          `• Actor: ${session.user}`,
          `• IP Diblokir: \`${ip}\``,
          `• IP Group ID: ${targetGroup?.id ?? "-"}`,
        ]);
      }

      return NextResponse.json({
        ok: true,
        ip,
        groupId: targetGroup?.id ?? null,
        policyId: targetPolicy?.id ?? null,
      });
    }

    if (op === "unblock-ip") {
      const ip = String(body?.ip || "").trim();
      const rawGroupId = body?.groupId;
      if (!ip) {
        return NextResponse.json(
          { error: "Alamat IP wajib diisi" },
          { status: 400 }
        );
      }

      const [groups, settings] = await Promise.all([
        getSafeLineIPGroups(),
        getAlertSettings(),
      ]);

      const targets = rawGroupId
        ? groups.filter((g) => g.id === Number(rawGroupId) && !g.builtin)
        : groups.filter(
            (g) =>
              !g.builtin &&
              ((g.ips || []).includes(ip) ||
                g.id === settings.blocklistIpGroupId ||
                g.comment === BLOCKLIST_GROUP_NAME)
          );

      if (targets.length === 0) {
        return NextResponse.json(
          { error: "IP Group tidak ditemukan atau merupakan group bawaan" },
          { status: 400 }
        );
      }

      const removedFromGroups: number[] = [];
      for (const targetGroup of targets) {
        if (rawGroupId || (targetGroup.ips || []).includes(ip)) {
          const nextIps = (targetGroup.ips || []).filter((item) => item !== ip);
          await updateSafeLineIPGroup(targetGroup.id, targetGroup.comment, nextIps);
          removedFromGroups.push(targetGroup.id);
        }
      }

      if (removedFromGroups.length === 0) {
        return NextResponse.json(
          { error: `IP ${ip} tidak ditemukan pada daftar blokir kustom` },
          { status: 404 }
        );
      }

      await appendAuditEntry({
        actor: session.user,
        action: "WAF_UNBLOCK_IP",
        target: ip,
        detail: `Removed ${ip} from IP Group ${removedFromGroups.map((id) => `#${id}`).join(", ")}`,
        status: "success",
      });
      return NextResponse.json({
        ok: true,
        ip,
        groupId: removedFromGroups[0],
        removedFromGroups,
      });
    }

    if (op === "create-ipgroup") {
      const comment = String(body?.comment || "").trim();
      const rawIps = String(body?.ips || "");
      const ips = rawIps
        .split(/[\s,]+/)
        .map((s) => s.trim())
        .filter((s) => isValidIpv4OrCidr(s));
      if (!comment) {
        return NextResponse.json(
          { error: "Nama IP Group wajib diisi" },
          { status: 400 }
        );
      }
      await createSafeLineIPGroup(comment, ips);
      await appendAuditEntry({
        actor: session.user,
        action: "IPGROUP_CREATE",
        target: comment,
        detail: `Created IP group "${comment}" with ${ips.length} entries`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "append-ipgroup") {
      const groupId = Number(body?.groupId);
      const ip = String(body?.ip || "").trim();
      if (!isValidIpv4OrCidr(ip)) {
        return NextResponse.json(
          { error: "Format IPv4 / CIDR tidak valid" },
          { status: 400 }
        );
      }
      const groups = await getSafeLineIPGroups();
      const targetGroup = groups.find((g) => g.id === groupId);
      if (!targetGroup || targetGroup.builtin) {
        return NextResponse.json(
          { error: "IP Group tidak ditemukan atau merupakan group bawaan" },
          { status: 400 }
        );
      }
      if (!(targetGroup.ips || []).includes(ip)) {
        await appendIPToSafeLineGroup([ip], [targetGroup.id]);
      }
      await appendAuditEntry({
        actor: session.user,
        action: "IPGROUP_APPEND",
        target: `ipgroup:${targetGroup.id}`,
        detail: `Added ${ip} to IP group "${targetGroup.comment}"`,
        status: "success",
      });
      return NextResponse.json({ ok: true, ip, groupId: targetGroup.id });
    }

    if (op === "delete-ipgroup") {
      const id = Number(body?.id);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ error: "ID IP Group tidak valid" }, { status: 400 });
      }
      const [groups, settings] = await Promise.all([
        getSafeLineIPGroups(),
        getAlertSettings(),
      ]);
      const target = groups.find((g) => g.id === id);
      if (!target || target.builtin) {
        return NextResponse.json(
          { error: "IP Group tidak ditemukan atau merupakan group bawaan" },
          { status: 400 }
        );
      }
      if (
        target.id === settings.blocklistIpGroupId ||
        target.comment === BLOCKLIST_GROUP_NAME
      ) {
        return NextResponse.json(
          { error: "IP Group auto-blocklist sistem tidak dapat dihapus" },
          { status: 400 }
        );
      }
      await deleteSafeLineIPGroup(id);
      await appendAuditEntry({
        actor: session.user,
        action: "IPGROUP_DELETE",
        target: `ipgroup:${id}`,
        detail: `Deleted IP group #${id}`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "toggle-policy") {
      const policyId = Number(body?.id);
      const enabled = Boolean(body?.enabled);
      const policies = await getSafeLinePolicies();
      const found = policies.find((p) => p.id === policyId);
      if (!found) {
        return NextResponse.json({ error: "Policy tidak ditemukan" }, { status: 404 });
      }
      await switchSafeLinePolicy(policyId, enabled);
      await appendAuditEntry({
        actor: session.user,
        action: "WAF_TOGGLE_POLICY",
        target: `policy:${policyId}`,
        detail: `${enabled ? "Enabled" : "Disabled"} policy "${found.name}"`,
        status: "success",
      });
      return NextResponse.json({ ok: true, id: policyId, is_enabled: enabled });
    }

    if (op === "create-policy") {
      const name = String(body?.name || "").trim();
      const action = Number(body?.action) === 0 ? 0 : 1;
      const field = String(body?.field || "src_ip").trim();
      let operator = String(body?.operator || "eq").trim();
      const value = String(body?.value || "").trim();

      if (!name || !value) {
        return NextResponse.json(
          { error: "Nama policy dan nilai pattern wajib diisi" },
          { status: 400 }
        );
      }
      const allowedOps = ALLOWED_POLICY_OPERATORS[field];
      if (!allowedOps) {
        return NextResponse.json(
          { error: "Field policy tidak diizinkan" },
          { status: 400 }
        );
      }
      if (field === "src_ip" && value.includes("/") && operator === "eq") {
        operator = "cidr";
      }
      if (!allowedOps.has(operator)) {
        return NextResponse.json(
          { error: "Operator policy tidak valid untuk field tersebut" },
          { status: 400 }
        );
      }
      if (field === "src_ip" && !isValidIpv4OrCidr(value)) {
        return NextResponse.json(
          { error: "Format IPv4 / CIDR tidak valid" },
          { status: 400 }
        );
      }

      await createSafeLinePolicy({
        name,
        action,
        pattern: [[{ k: field, op: operator, v: [value], sub_k: "" }]],
        is_enabled: true,
      });

      await appendAuditEntry({
        actor: session.user,
        action: "WAF_CREATE_POLICY",
        target: name,
        detail: `Created ${action === 1 ? "DENY" : "ALLOW"} policy (${field} ${operator} ${value})`,
        status: "success",
      });
      return NextResponse.json({ ok: true, name });
    }

    if (op === "delete-policy") {
      const id = Number(body?.id);
      if (!Number.isInteger(id) || id <= 0) {
        return NextResponse.json({ error: "ID Policy tidak valid" }, { status: 400 });
      }
      const [policies, settings] = await Promise.all([
        getSafeLinePolicies(),
        getAlertSettings(),
      ]);
      const target = policies.find((p) => p.id === id);
      if (!target || target.builtin) {
        return NextResponse.json(
          { error: "Policy tidak ditemukan atau merupakan policy bawaan" },
          { status: 400 }
        );
      }
      if (
        target.id === settings.blocklistPolicyId ||
        target.name === BLOCKLIST_POLICY_NAME
      ) {
        return NextResponse.json(
          { error: "Policy auto-blocklist sistem tidak dapat dihapus" },
          { status: 400 }
        );
      }
      await deleteSafeLinePolicy(id);
      await appendAuditEntry({
        actor: session.user,
        action: "WAF_DELETE_POLICY",
        target: `policy:${id}`,
        detail: `Deleted custom policy #${id}`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "toggle-skynet") {
      const enable = Boolean(body?.enable);
      await setSafeLineSkynetSwitch(enable);
      await appendAuditEntry({
        actor: session.user,
        action: "WAF_SKYNET_SWITCH",
        target: "skynet_rules",
        detail: `Set Skynet virtual patching rules to ${enable ? "ENABLED" : "DISABLED"}`,
        status: "success",
      });
      return NextResponse.json({ ok: true, enable });
    }

    if (op === "update-semantics") {
      const semantics = body?.semantics;
      if (!semantics || typeof semantics !== "object") {
        return NextResponse.json(
          { error: "Payload semantics tidak valid" },
          { status: 400 }
        );
      }
      await updateSafeLineGlobalSemantics(semantics);
      await appendAuditEntry({
        actor: session.user,
        action: "WAF_UPDATE_SEMANTICS",
        target: "global_semantics",
        detail: "Updated global semantic engine protection modes",
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Operasi tidak dikenal" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Operasi konfigurasi SafeLine gagal",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
