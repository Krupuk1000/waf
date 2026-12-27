import { NextRequest, NextResponse } from "next/server";
import { canOperateWaf, getSessionFromRequest } from "@/lib/auth";
import {
  checkSafeLineHealth,
  createSafeLineSiteAcl,
  deleteSafeLineSiteAcl,
  getSafeLineSiteAcl,
  getSafeLineSiteChaos,
  relieveSafeLineAclRecord,
  setSafeLineSiteChallenge,
  updateSafeLineSiteAcl,
  updateSafeLineSiteAclsBulk,
  updateSafeLineSiteChaos,
  updateSafeLineSiteExcludes,
  updateSafeLineSiteWaiting,
} from "@/lib/clients/safeline";
import { appendAuditEntry } from "@/lib/store";

export async function POST(request: NextRequest) {
  const session = await getSessionFromRequest(request);
  if (!session || !canOperateWaf(session.role)) {
    return NextResponse.json(
      { error: "Hak akses operator/admin diperlukan untuk mengubah konfigurasi situs" },
      { status: session ? 403 : 401 }
    );
  }

  try {
    const body = await request.json();
    const op = String(body?.op || "");
    const siteId = Number(body?.siteId ?? -1);

    if (op === "healthcheck") {
      const rawUpstreams = Array.isArray(body?.upstreams) ? body.upstreams : [];
      const rawHosts = Array.isArray(body?.hosts) ? body.hosts : [];
      const upstreams = rawUpstreams
        .slice(0, 20)
        .map((u: unknown) => String(u || "").trim())
        .filter((u: string) => /^(https?:\/\/)?[a-zA-Z0-9._-]+(:\d{1,5})?(\/.*)?$/.test(u));
      const hosts = rawHosts
        .slice(0, 20)
        .map((h: unknown) => String(h || "").trim())
        .filter((h: string) => /^[a-zA-Z0-9.*_-]{1,253}$/.test(h));
      if (upstreams.length === 0) {
        return NextResponse.json(
          { error: "Daftar upstream healthcheck tidak valid" },
          { status: 400 }
        );
      }
      const result = await checkSafeLineHealth(upstreams, hosts);
      return NextResponse.json({ ok: true, result });
    }

    const ALLOWS_GLOBAL_SITE = new Set([
      "acl-toggle",
      "acl-update",
      "acl-create",
      "acl-delete",
    ]);

    if (
      !Number.isInteger(siteId) ||
      siteId < (ALLOWS_GLOBAL_SITE.has(op) ? 0 : 1)
    ) {
      return NextResponse.json({ error: "Site ID tidak valid" }, { status: 400 });
    }

    if (op === "excludes") {
      const prefixes = Array.isArray(body?.prefixes) ? body.prefixes : [];
      const contentTypes = Array.isArray(body?.contentTypes)
        ? body.contentTypes
        : [];
      await updateSafeLineSiteExcludes(siteId, prefixes, contentTypes);
      await appendAuditEntry({
        actor: session.user,
        action: "SITE_EXCLUDES_UPDATE",
        target: `site:${siteId}`,
        detail: `Updated excludes (${prefixes.length} paths, ${contentTypes.length} content-types)`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "challenge") {
      const enabled = Boolean(body?.enabled);
      await setSafeLineSiteChallenge(siteId, enabled);
      await appendAuditEntry({
        actor: session.user,
        action: "SITE_CHALLENGE_TOGGLE",
        target: `site:${siteId}`,
        detail: `${enabled ? "Enabled" : "Disabled"} bot/challenge protection`,
        status: "success",
      });
      return NextResponse.json({ ok: true, enabled });
    }

    if (op === "chaos") {
      const enabled = Boolean(body?.enabled);
      const current = await getSafeLineSiteChaos(siteId).catch(() => null);
      const htmlEncryption =
        body?.html_encryption !== undefined
          ? Boolean(body.html_encryption)
          : enabled
          ? true
          : false;
      await updateSafeLineSiteChaos(siteId, {
        is_enabled: enabled,
        html_encryption: htmlEncryption,
        html_fast_decryption: enabled ? Boolean(current?.html_fast_decryption) : false,
        js_encryption: enabled ? Boolean(current?.js_encryption) : false,
        js_path: [],
        img_encryption: enabled ? Boolean(current?.img_encryption) : false,
      });
      await appendAuditEntry({
        actor: session.user,
        action: "SITE_CHAOS_TOGGLE",
        target: `site:${siteId}`,
        detail: `${enabled ? "Enabled" : "Disabled"} Dynamic Chaos (html_encryption=${htmlEncryption})`,
        status: "success",
      });
      return NextResponse.json({ ok: true, enabled });
    }

    if (op === "waiting") {
      await updateSafeLineSiteWaiting(siteId, {
        is_enabled: Boolean(body?.is_enabled),
        max_concurrent: Math.max(1, Number(body?.max_concurrent || 5)),
        max_waiting: Math.max(0, Number(body?.max_waiting || 0)),
        session_timeout: Math.max(1, Number(body?.session_timeout || 3)),
      });
      await appendAuditEntry({
        actor: session.user,
        action: "SITE_WAITING_ROOM_UPDATE",
        target: `site:${siteId}`,
        detail: `Updated waiting room (enabled=${Boolean(body?.is_enabled)})`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "acl-create") {
      await createSafeLineSiteAcl(siteId, {
        name: String(body?.name || "Rate Limit Kustom").trim(),
        type: String(body?.type || "req"),
        period: Math.max(1, Number(body?.period || 10)),
        count: Math.max(1, Number(body?.count || 100)),
        block_min: Math.max(1, Number(body?.block_min || 30)),
        action: String(body?.action || "block"),
        enabled: true,
      });
      await appendAuditEntry({
        actor: session.user,
        action: "ACL_CREATE",
        target: `site:${siteId}`,
        detail: `Created ACL rate-limit rule "${String(body?.name || "")}"`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "acl-toggle") {
      const aclId = Number(body?.aclId);
      const enabled = Boolean(body?.enabled);
      const list = await getSafeLineSiteAcl(siteId);
      const target = list.find((a) => a.id === aclId);
      if (!target) {
        return NextResponse.json({ error: "Rule ACL tidak ditemukan" }, { status: 404 });
      }
      if (siteId === 0) {
        await updateSafeLineSiteAcl(0, aclId, { ...target, enabled });
      } else {
        const nextList = list.map((a) =>
          a.id === aclId ? { ...a, enabled, use_global: false } : { ...a, use_global: false }
        );
        await updateSafeLineSiteAclsBulk(siteId, nextList, false);
      }
      await appendAuditEntry({
        actor: session.user,
        action: "ACL_TOGGLE",
        target: `site:${siteId}/acl:${aclId}`,
        detail: `${enabled ? "Enabled" : "Disabled"} ACL "${target.name}" (${siteId === 0 ? "Global" : "Per-Site"})`,
        status: "success",
      });
      return NextResponse.json({ ok: true, siteId, aclId, enabled });
    }

    if (op === "acl-update") {
      const aclId = Number(body?.aclId);
      const list = await getSafeLineSiteAcl(siteId);
      const target = list.find((a) => a.id === aclId);
      if (!target) {
        return NextResponse.json({ error: "Rule ACL tidak ditemukan" }, { status: 404 });
      }
      const patched = {
        ...target,
        name: String(body?.name ?? target.name).trim() || target.name,
        period: Math.max(1, Number(body?.period ?? target.period)),
        count: Math.max(1, Number(body?.count ?? target.count)),
        block_min: Math.max(1, Number(body?.block_min ?? target.block_min)),
        action: String(body?.action ?? target.action),
        enabled: body?.enabled !== undefined ? Boolean(body.enabled) : target.enabled,
      };
      if (siteId === 0) {
        await updateSafeLineSiteAcl(0, aclId, patched);
      } else {
        const nextList = list.map((a) =>
          a.id === aclId ? { ...patched, use_global: false } : { ...a, use_global: false }
        );
        await updateSafeLineSiteAclsBulk(siteId, nextList, false);
      }
      await appendAuditEntry({
        actor: session.user,
        action: "ACL_UPDATE",
        target: `site:${siteId}/acl:${aclId}`,
        detail: `Updated ACL "${target.name}" (${patched.count} req / ${patched.period}s)`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "acl-use-global") {
      await updateSafeLineSiteAclsBulk(siteId, [], true);
      await appendAuditEntry({
        actor: session.user,
        action: "ACL_USE_GLOBAL",
        target: `site:${siteId}`,
        detail: `Switched site #${siteId} rate limiting back to Global rules`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "acl-delete") {
      const aclId = Number(body?.aclId);
      await deleteSafeLineSiteAcl(siteId, aclId);
      await appendAuditEntry({
        actor: session.user,
        action: "ACL_DELETE",
        target: `site:${siteId}/acl:${aclId}`,
        detail: `Deleted ACL #${aclId}`,
        status: "success",
      });
      return NextResponse.json({ ok: true });
    }

    if (op === "acl-relieve") {
      const aclLogId = Number(body?.aclLogId);
      if (!Number.isFinite(aclLogId) || aclLogId <= 0) {
        return NextResponse.json({ error: "ID log rate-limit tidak valid" }, { status: 400 });
      }
      await relieveSafeLineAclRecord(aclLogId);
      await appendAuditEntry({
        actor: session.user,
        action: "ACL_RELIEVE",
        target: `acl-record:${aclLogId}`,
        detail: `Relieved rate-limit block #${aclLogId}${body?.ip ? ` (${String(body.ip)})` : ""}`,
        status: "success",
      });
      return NextResponse.json({ ok: true, id: aclLogId });
    }

    return NextResponse.json({ error: "Operasi tidak dikenal" }, { status: 400 });
  } catch (error) {
    return NextResponse.json(
      {
        error: "Gagal memperbarui konfigurasi site SafeLine",
        detail: error instanceof Error ? error.message : String(error),
      },
      { status: 502 }
    );
  }
}
