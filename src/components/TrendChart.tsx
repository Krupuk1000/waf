"use client";

import React, { useState } from "react";
import type { TrendBucket } from "@/lib/types";

interface TrendChartProps {
  trends: TrendBucket[];
}

export default function TrendChart({ trends }: TrendChartProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!trends || trends.length === 0) {
    return (
      <div className="py-10 text-center text-xs text-[#94a3b8]">
        Belum ada data tren trafik pada rentang waktu ini.
      </div>
    );
  }

  const width = 760;
  const height = 190;
  const padLeft = 42;
  const padRight = 14;
  const padTop = 16;
  const padBottom = 26;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxAccess = Math.max(1, ...trends.map((t) => t.access));
  const maxThreat = Math.max(
    1,
    ...trends.map((t) => Math.max(t.attacks, t.wazuh))
  );

  const stepX = trends.length > 1 ? innerW / (trends.length - 1) : innerW;

  const accessPoints = trends.map((t, i) => ({
    x: padLeft + i * stepX,
    y: padTop + innerH - (t.access / maxAccess) * innerH,
  }));

  const attackPoints = trends.map((t, i) => ({
    x: padLeft + i * stepX,
    y: padTop + innerH - (t.attacks / maxThreat) * innerH,
  }));

  const buildPath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const accessLine = buildPath(accessPoints);
  const accessArea = `${accessLine} L${accessPoints[accessPoints.length - 1].x.toFixed(1)},${(padTop + innerH).toFixed(1)} L${accessPoints[0].x.toFixed(1)},${(padTop + innerH).toFixed(1)} Z`;
  const attackLine = buildPath(attackPoints);

  const activeBucket = hoverIdx !== null ? trends[hoverIdx] : null;
  const labelStride = Math.max(1, Math.ceil(trends.length / 6));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#cbd5e1]">
            <span className="h-2 w-4 rounded-sm bg-[#38bdf8]" aria-hidden="true" />
            Trafik Access (Puncak: {maxAccess.toLocaleString("id-ID")})
          </span>
          <span className="inline-flex items-center gap-1.5 text-[#cbd5e1]">
            <span className="h-2 w-4 rounded-sm bg-[#fbbf24]" aria-hidden="true" />
            Deteksi Serangan WAF (Puncak: {maxThreat.toLocaleString("id-ID")})
          </span>
        </div>
        {activeBucket && (
          <div className="font-mono text-[11px] text-[#f1f5f9] bg-[#081020] border border-[#243b67] rounded px-2 py-0.5">
            {activeBucket.label} WIB · Access {activeBucket.access.toLocaleString("id-ID")} · WAF{" "}
            {activeBucket.attacks.toLocaleString("id-ID")} · Wazuh{" "}
            {activeBucket.wazuh.toLocaleString("id-ID")}
          </div>
        )}
      </div>

      <div className="relative w-full overflow-hidden rounded border border-[#1a2b4c] bg-[#081020]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-auto block"
          role="img"
          aria-label="Grafik tren trafik dan deteksi serangan WAF"
        >
          {/* Horizontal guides */}
          {[0, 0.5, 1].map((frac) => {
            const y = padTop + innerH * (1 - frac);
            const val = Math.round(maxAccess * frac);
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#162442"
                  strokeWidth={1}
                />
                <text
                  x={padLeft - 6}
                  y={y + 3}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                >
                  {val >= 1000 ? `${(val / 1000).toFixed(0)}k` : val}
                </text>
              </g>
            );
          })}

          {/* Access area & line */}
          <path d={accessArea} fill="rgba(56, 189, 248, 0.14)" />
          <path
            d={accessLine}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={2}
            strokeLinejoin="round"
          />

          {/* Attack line */}
          <path
            d={attackLine}
            fill="none"
            stroke="#fbbf24"
            strokeWidth={2}
            strokeLinejoin="round"
          />

          {/* X-axis labels and hover columns */}
          {trends.map((t, i) => {
            const x = padLeft + i * stepX;
            const showLabel = i % labelStride === 0 || i === trends.length - 1;
            const colWidth = Math.max(12, stepX);
            return (
              <g key={t.timestamp}>
                {showLabel && (
                  <text
                    x={x}
                    y={height - 8}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="9.5"
                    fontFamily="var(--font-mono)"
                  >
                    {t.label}
                  </text>
                )}
                {hoverIdx === i && (
                  <>
                    <line
                      x1={x}
                      y1={padTop}
                      x2={x}
                      y2={padTop + innerH}
                      stroke="#38bdf8"
                      strokeDasharray="3 3"
                      strokeWidth={1}
                    />
                    <circle
                      cx={accessPoints[i].x}
                      cy={accessPoints[i].y}
                      r={3.5}
                      fill="#38bdf8"
                    />
                    <circle
                      cx={attackPoints[i].x}
                      cy={attackPoints[i].y}
                      r={3.5}
                      fill="#fbbf24"
                    />
                  </>
                )}
                <rect
                  x={x - colWidth / 2}
                  y={padTop}
                  width={colWidth}
                  height={innerH}
                  fill="transparent"
                  onMouseEnter={() => setHoverIdx(i)}
                  onMouseLeave={() => setHoverIdx(null)}
                />
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
