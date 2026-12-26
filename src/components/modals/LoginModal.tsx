"use client";

import React, { useEffect, useRef, useState } from "react";

interface LoginModalProps {
  open: boolean;
  onClose: () => void;
  onSuccess: (user: string) => void;
}

export default function LoginModal({
  open,
  onClose,
  onSuccess,
}: LoginModalProps) {
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setTimeout(() => inputRef.current?.focus(), 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Login gagal");
        return;
      }
      setPassword("");
      onSuccess(json.user || username);
      onClose();
    } catch {
      setError("Gagal menghubungi server autentikasi");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#030712]/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-lg border border-[#243b67] bg-[#0b1426] p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#1a2b4c] pb-3">
          <div>
            <h2
              id="login-modal-title"
              className="text-base font-semibold text-[#f1f5f9]"
            >
              Autentikasi Admin WAF
            </h2>
            <p className="mt-0.5 text-xs text-[#94a3b8]">
              Diperlukan untuk mengubah mode proteksi, memblokir IP, mengekspor
              log, atau mengubah pengaturan alert.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-md border border-[#243b67] bg-[#13203b] px-3 text-xs font-medium text-[#f1f5f9] hover:bg-[#1c2f54]"
          >
            Tutup
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded border border-[#7f1d1d] bg-[#2c1117] px-3 py-2 text-xs text-[#f87171]"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="waf-username"
              className="block text-xs font-medium text-[#cbd5e1] mb-1.5"
            >
              Nama Pengguna
            </label>
            <input
              id="waf-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              className="w-full min-h-[44px] rounded-md border border-[#243b67] bg-[#060b16] px-3 text-sm text-[#f1f5f9]"
            />
          </div>

          <div>
            <label
              htmlFor="waf-password"
              className="block text-xs font-medium text-[#cbd5e1] mb-1.5"
            >
              Kata Sandi
            </label>
            <input
              ref={inputRef}
              id="waf-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="w-full min-h-[44px] rounded-md border border-[#243b67] bg-[#060b16] px-3 text-sm text-[#f1f5f9]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] rounded-md bg-[#38bdf8] px-4 text-sm font-semibold text-[#060b16] hover:bg-[#7dd3fc] disabled:opacity-60"
          >
            {submitting ? "Memverifikasi..." : "Masuk sebagai Admin WAF"}
          </button>
        </form>
      </div>
    </div>
  );
}
