"use client";

import React, { useEffect, useState } from "react";

interface ChangePasswordModalProps {
  open: boolean;
  onClose: () => void;
}

export default function ChangePasswordModal({
  open,
  onClose,
}: ChangePasswordModalProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSuccess(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Gagal mengganti kata sandi");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess("Kata sandi berhasil diperbarui.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chpwd-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#243b67] bg-[#0b1426] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#1a2b4c] pb-3">
          <div>
            <h2 id="chpwd-title" className="text-base font-semibold text-[#f1f5f9]">
              Ganti Kata Sandi Akun
            </h2>
            <p className="mt-0.5 text-xs text-[#94a3b8]">
              Minimal 8 karakter, disimpan terenkripsi (`scrypt`) di PostgreSQL.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-md border border-[#243b67] bg-[#13203b] px-3 text-xs font-medium text-[#f1f5f9]"
          >
            Tutup
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3 text-xs">
          {error && (
            <div className="rounded border border-[#7f1d1d] bg-[#2c1117] px-3 py-2 text-[#f87171]">
              {error}
            </div>
          )}
          {success && (
            <div className="rounded border border-[#065f46] bg-[#064e3b]/60 px-3 py-2 text-[#34d399]">
              {success}
            </div>
          )}

          <div>
            <label className="block text-[#cbd5e1] mb-1">Kata Sandi Saat Ini</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full min-h-[40px] rounded border border-[#243b67] bg-[#060b16] px-3 text-sm text-[#f1f5f9]"
            />
          </div>
          <div>
            <label className="block text-[#cbd5e1] mb-1">Kata Sandi Baru</label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full min-h-[40px] rounded border border-[#243b67] bg-[#060b16] px-3 text-sm text-[#f1f5f9]"
            />
          </div>
          <div>
            <label className="block text-[#cbd5e1] mb-1">Konfirmasi Kata Sandi Baru</label>
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full min-h-[40px] rounded border border-[#243b67] bg-[#060b16] px-3 text-sm text-[#f1f5f9]"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[42px] rounded-md bg-[#38bdf8] px-4 text-sm font-semibold text-[#060b16] hover:bg-[#7dd3fc] disabled:opacity-60"
          >
            {saving ? "Menyimpan..." : "Simpan Kata Sandi Baru"}
          </button>
        </form>
      </div>
    </div>
  );
}
