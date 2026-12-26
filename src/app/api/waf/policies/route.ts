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
  updateSafeLineGlobalSemantics,
  updateSafeLineIPGroup,
  updateSafeLinePolicy,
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

function isValidIpv4OrCidr(ip: string): boolean {
  return /^(\d{1,3}\.){3}\d{1,3}(\/\d{1,2})?$/.test(ip.trim());
}

export async function GET() {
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
      const groupId = Number(body?.groupId);
      const groups = await getSafeLineIPGroups();
      const targetGroup = groups.find((g) => g.id === groupId);
      if (!targetGroup || targetGroup.builtin) {
        return NextResponse.json(
          { error: "IP Group tidak ditemukan atau merupakan group bawaan" },
          { status: 400 }
        );
      }
      const nextIps = (targetGroup.ips || []).filter((item) => item !== ip);
      await updateSafeLineIPGroup(targetGroup.id, targetGroup.comment, nextIps);
      await appendAuditEntry({
        actor: session.user,
        action: "WAF_UNBLOCK_IP",
        target: ip,
        detail: `Removed ${ip} from IP Group #${targetGroup.id}`,
        status: "success",
      });
      return NextResponse.json({ ok: true, ip, groupId: targetGroup.id });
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

    if (op === "delete-ipgroup") {
      const id = Number(body?.id);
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
      await updateSafeLinePolicy({ ...found, is_enabled: enabled });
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
      const field = String(body?.field || "src_ip");
      const operator = String(body?.operator || "eq");
      const value = String(body?.value || "").trim();

      if (!name || !value) {
        return NextResponse.json(
          { error: "Nama policy dan nilai pattern wajib diisi" },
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
