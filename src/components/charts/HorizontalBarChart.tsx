"use client";

import React, { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { useThemeMode } from "@/context/ThemeContext";
import EChartBox from "./EChartBox";

interface HorizontalBarChartProps {
  items: Array<{ label: string; value: number }>;
  color?: string;
  height?: number;
  ariaLabel?: string;
}

export default function HorizontalBarChart({
  items,
  color = "#1677ff",
  height = 220,
  ariaLabel = "Grafik batang horizontal",
}: HorizontalBarChartProps) {
  const { mode } = useThemeMode();
  const isDark = mode === "dark";

  const option = useMemo<EChartsOption>(() => {
    const reversed = [...items].reverse();
    return {
      tooltip: {
        trigger: "axis",
        axisPointer: { type: "shadow" },
      },
      grid: {
        left: 110,
        right: 28,
        top: 8,
        bottom: 18,
      },
      xAxis: {
        type: "value",
        axisLabel: {
          fontSize: 11,
          color: isDark ? "#94a3b8" : "#64748b",
        },
        splitLine: {
          lineStyle: { color: isDark ? "#262b35" : "#f1f5f9" },
        },
      },
      yAxis: {
        type: "category",
        data: reversed.map((i) => i.label),
        axisLabel: {
          fontSize: 11,
          width: 98,
          overflow: "truncate",
          color: isDark ? "#cbd5e1" : "#334155",
        },
        axisLine: {
          lineStyle: { color: isDark ? "#334155" : "#e2e8f0" },
        },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 14,
          data: reversed.map((i) => i.value),
          itemStyle: {
            color,
            borderRadius: [0, 3, 3, 0],
          },
        },
      ],
    };
  }, [items, color, isDark]);

  return <EChartBox option={option} height={height} ariaLabel={ariaLabel} />;
}
