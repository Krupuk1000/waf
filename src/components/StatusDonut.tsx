"use client";

import React from "react";
import type { StatusStat } from "@/lib/types";

interface StatusDonutProps {
  statusCodes: StatusStat[];
  total: number;
}

const SEGMENT_COLORS: Record<string, string> = {
  "403": "#f59e0b",
  "404": "#fbbf24",
  "400": "#38bdf8",
  "401": "#0ea5e9",
  "405": "#94a3b8",
  "500": "#ef4444",
  "502": "#f87171",
  "503": "#dc2626",
  BLK: "#ef4444",
  OBS: "#38bdf8",
};

function getColorForStatus(stat: StatusStat, index: number): string {
  if (SEGMENT_COLORS[stat.code]) return SEGMENT_COLORS[stat.code];
  if (stat.category === "5xx") return "#ef4444";
  if (stat.category === "4xx") return index % 2 === 0 ? "#fbbf24" : "#f59e0b";
  return "#38bdf8";
}

export default function StatusDonut({ statusCodes, total }: StatusDonutProps) {
  const visible = statusCodes.slice(0, 6);
  const sumVisible = visible.reduce((acc, s) => acc + s.count, 0);
  const denom = sumVisible > 0 ? sumVisible : 1;

  const size = 122;
  const strokeWidth = 13;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`Distribusi status untuk ${total.toLocaleString("id-ID")} event`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#162442"
            strokeWidth={strokeWidth}
          />
          {visible.map((item, idx) => {
            const fraction = item.count / denom;
            const dashLength = Math.max(2, fraction * circumference);
            const dashOffset = -cumulativeOffset;
            cumulativeOffset += fraction * circumference;
            const color = getColorForStatus(item, idx);

            return (
              <circle
                key={item.code}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
          <span className="font-mono text-sm font-bold text-[#f1f5f9] leading-tight">
            {total.toLocaleString("id-ID")}
          </span>
          <span className="text-[10px] font-semibold tracking-wider text-[#94a3b8] uppercase">
            EVENTS
          </span>
        </div>
      </div>

      <div className="w-full space-y-2 min-w-0">
        {visible.length === 0 ? (
          <p className="text-xs text-[#94a3b8]">
            Belum ada kode status HTTP pada rentang waktu ini.
          </p>
        ) : (
          visible.map((item, idx) => {
            const color = getColorForStatus(item, idx);
            const pct = Math.min(100, Math.round((item.count / denom) * 100));
            return (
              <div key={item.code} className="flex items-center gap-2 text-xs">
                <span
                  className="font-mono font-semibold w-10 shrink-0 text-left"
                  style={{ color }}
                >
                  {item.code}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#13203b]">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${Math.max(4, pct)}%`,
                      backgroundColor: color,
                    }}
                  />
                </div>
                <span className="font-mono text-[#cbd5e1] w-14 text-right shrink-0">
                  {item.count.toLocaleString("id-ID")}
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
