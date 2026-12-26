"use client";

import React, { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, Lock, Shield } from "lucide-react";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/statistics";

  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Nama pengguna atau kata sandi salah");
        return;
      }

      const safeNext =
        nextPath.startsWith("/") && !nextPath.startsWith("//")
          ? nextPath
          : "/statistics";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Gagal menghubungi layanan autentikasi");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060b16] text-[#f1f5f9] flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-xl border border-[#1a2b4c] bg-[#0b1426] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="space-y-2 border-b border-[#1a2b4c] pb-5">
          <div className="flex items-center gap-2.5 text-[#38bdf8]">
            <Shield className="h-6 w-6 shrink-0" aria-hidden="true" />
            <span className="font-mono text-xs font-semibold uppercase tracking-wider">
              RSMM Cyber Defense
            </span>
          </div>
          <h1 className="text-xl font-bold tracking-tight text-[#f1f5f9]">
            Masuk ke WAF Command Center
          </h1>
          <p className="text-xs text-[#94a3b8]">
            Konsol terpadu SafeLine WAF (`10.10.10.52`) &amp; Wazuh SIEM
            dengan penyimpanan sesi PostgreSQL (`waf_command_center`).
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-[#7f1d1d] bg-[#2c1117] px-3.5 py-2.5 text-xs text-[#f87171]"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="login-username"
              className="block text-xs font-semibold text-[#cbd5e1] mb-1.5"
            >
              Nama Pengguna
            </label>
            <input
              id="login-username"
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="username"
              autoFocus
              className="w-full min-h-[44px] rounded-md border border-[#243b67] bg-[#060b16] px-3 text-sm text-[#f1f5f9]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-[#cbd5e1] mb-1.5"
            >
              Kata Sandi
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                className="w-full min-h-[44px] rounded-md border border-[#243b67] bg-[#060b16] pl-3 pr-12 text-sm text-[#f1f5f9]"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={
                  showPassword
                    ? "Sembunyikan kata sandi"
                    : "Tampilkan kata sandi"
                }
                className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded text-[#94a3b8] hover:text-[#f1f5f9]"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-md bg-[#38bdf8] px-4 text-sm font-semibold text-[#060b16] hover:bg-[#7dd3fc] disabled:opacity-60"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>{submitting ? "Memverifikasi Sesi..." : "Masuk"}</span>
          </button>
        </form>

        <div className="rounded-md border border-[#1a2b4c] bg-[#081020] px-3.5 py-2.5 text-[11px] text-[#94a3b8]">
          RSJ dr. H. Marzoeki Mahdi Bogor · Tim SIRS Infrastructure &amp;
          Security
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#060b16] text-[#cbd5e1] flex items-center justify-center text-sm">
          Memuat halaman masuk...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
