"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useWaf } from "@/context/WafContext";

interface UserRow {
  id: number;
  username: string;
  display_name: string;
  role: "admin" | "operator" | "viewer";
  is_active: boolean;
  last_login_at: string | null;
  created_at: string;
}

interface SessionRow {
  id: string;
  user_id: number;
  username: string;
  ip_address: string | null;
  user_agent: string | null;
  expires_at: string;
  created_at: string;
}

export default function UsersView() {
  const { userRole } = useWaf();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "operator" | "viewer">("operator");

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/waf/users", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `HTTP ${res.status}`);
      setUsers(json.users || []);
      setSessions(json.sessions || []);
      setCurrentSessionId(json.currentSessionId || "");
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : "Gagal memuat daftar pengguna"
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (userRole === "admin") loadData();
    else setLoading(false);
  }, [userRole, loadData]);

  const mutate = async (payload: Record<string, unknown>, okMessage: string) => {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/waf/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback(`Gagal: ${json?.error || res.status}`);
        return;
      }
      setFeedback(okMessage);
      await loadData();
    } finally {
      setBusy(false);
    }
  };

  if (userRole !== "admin") {
    return (
      <div className="rounded-lg border border-[#7f1d1d] bg-[#2c1117] p-6 text-xs text-[#f87171]">
        Halaman Manajemen Pengguna &amp; Sesi hanya dapat diakses oleh role{" "}
        <strong>admin</strong>.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#f1f5f9]">
            Manajemen Pengguna &amp; Sesi Aktif (PostgreSQL `waf_command_center`)
          </h2>
          <p className="text-xs text-[#94a3b8] mt-0.5">
            Kelola akun tim SIRS (Admin, Operator, Viewer) serta pantau dan
            cabut sesi login aktif.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="min-h-[38px] rounded-md border border-[#243b67] bg-[#0f1d36] px-3 text-xs font-semibold text-[#38bdf8]"
        >
          Muat Ulang
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className="rounded-lg border border-[#1e4976] bg-[#0d2238] px-4 py-2.5 text-xs text-[#38bdf8]"
        >
          {feedback}
        </div>
      )}

      {/* Create User Form */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
          Tambah Pengguna Baru
        </h3>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await mutate(
              { op: "create", username, displayName, password, role },
              `Pengguna "${username}" berhasil ditambahkan.`
            );
            setUsername("");
            setDisplayName("");
            setPassword("");
          }}
          className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 text-xs"
        >
          <input
            type="text"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="Username (misal: operator1)"
            className="min-h-[40px] rounded border border-[#243b67] bg-[#060b16] px-3 font-mono text-[#f1f5f9]"
          />
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            placeholder="Nama Lengkap"
            className="min-h-[40px] rounded border border-[#243b67] bg-[#060b16] px-3 text-[#f1f5f9]"
          />
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Kata sandi (min 8 kar)"
            className="min-h-[40px] rounded border border-[#243b67] bg-[#060b16] px-3 text-[#f1f5f9]"
          />
          <select
            value={role}
            onChange={(e) =>
              setRole(e.target.value as "admin" | "operator" | "viewer")
            }
            className="min-h-[40px] rounded border border-[#243b67] bg-[#060b16] px-3 text-[#f1f5f9]"
          >
            <option value="admin">Admin (Penuh)</option>
            <option value="operator">Operator (Blokir &amp; Mode)</option>
            <option value="viewer">Viewer (Baca Saja)</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[40px] rounded bg-[#38bdf8] px-4 font-semibold text-[#060b16] hover:bg-[#7dd3fc]"
          >
            Buat Akun
          </button>
        </form>
      </section>

      {/* Users Table */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] border-collapse text-left text-xs">
            <thead className="bg-[#081020] text-[11px] uppercase text-[#94a3b8] border-b border-[#1a2b4c]">
              <tr>
                <th className="px-3 py-2.5">Username</th>
                <th className="px-3 py-2.5">Nama</th>
                <th className="px-3 py-2.5">Role</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Login Terakhir</th>
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#13203b]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-[#94a3b8]">
                    Memuat pengguna dari PostgreSQL...
                  </td>
                </tr>
              ) : (
                users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-3 py-2.5 font-mono font-semibold text-[#38bdf8]">
                      {u.username}
                    </td>
                    <td className="px-3 py-2.5 text-[#f1f5f9]">
                      {u.display_name}
                    </td>
                    <td className="px-3 py-2.5">
                      <select
                        value={u.role}
                        disabled={busy}
                        onChange={(e) =>
                          mutate(
                            {
                              op: "change-role",
                              userId: u.id,
                              role: e.target.value,
                            },
                            `Role "${u.username}" diubah ke ${e.target.value}.`
                          )
                        }
                        className="rounded border border-[#243b67] bg-[#060b16] px-2 py-1 text-xs text-[#f1f5f9]"
                      >
                        <option value="admin">admin</option>
                        <option value="operator">operator</option>
                        <option value="viewer">viewer</option>
                      </select>
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${
                          u.is_active
                            ? "border-[#065f46] bg-[#064e3b]/60 text-[#34d399]"
                            : "border-[#7f1d1d] bg-[#2c1117] text-[#f87171]"
                        }`}
                      >
                        {u.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[#94a3b8]">
                      {u.last_login_at
                        ? new Date(u.last_login_at).toLocaleString("id-ID", {
                            timeZone: "Asia/Jakarta",
                          })
                        : "-"}
                    </td>
                    <td className="px-3 py-2.5 text-right space-x-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          mutate(
                            {
                              op: "toggle-active",
                              userId: u.id,
                              isActive: !u.is_active,
                            },
                            `Status "${u.username}" diperbarui.`
                          )
                        }
                        className="rounded border border-[#243b67] bg-[#0f1d36] px-2.5 py-1 text-[11px] text-[#cbd5e1]"
                      >
                        {u.is_active ? "Nonaktifkan" : "Aktifkan"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Active Sessions */}
      <section className="rounded-lg border border-[#1a2b4c] bg-[#0b1426] p-4 space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#cbd5e1]">
          Sesi Aktif ({sessions.length})
        </h3>
        <div className="overflow-x-auto rounded border border-[#1a2b4c]">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="bg-[#081020] text-[11px] uppercase text-[#94a3b8] border-b border-[#1a2b4c]">
              <tr>
                <th className="px-3 py-2">Pengguna</th>
                <th className="px-3 py-2">IP Klien</th>
                <th className="px-3 py-2">User-Agent</th>
                <th className="px-3 py-2">Kedaluwarsa (WIB)</th>
                <th className="px-3 py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#13203b]">
              {sessions.map((s) => (
                <tr key={s.id}>
                  <td className="px-3 py-2 font-mono text-[#38bdf8]">
                    {s.username}{" "}
                    {s.id === currentSessionId && (
                      <span className="text-[10px] text-[#34d399]">(saat ini)</span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-mono text-[#cbd5e1]">
                    {s.ip_address || "-"}
                  </td>
                  <td className="px-3 py-2 max-w-[260px] truncate text-[#94a3b8]">
                    {s.user_agent || "-"}
                  </td>
                  <td className="px-3 py-2 font-mono text-[#cbd5e1]">
                    {new Date(s.expires_at).toLocaleString("id-ID", {
                      timeZone: "Asia/Jakarta",
                    })}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        mutate(
                          { op: "revoke-session", sessionId: s.id },
                          `Sesi ${s.username} dicabut.`
                        )
                      }
                      className="rounded border border-[#7f1d1d] bg-[#2c1117] px-2.5 py-1 text-[11px] font-semibold text-[#f87171]"
                    >
                      Cabut Sesi
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
