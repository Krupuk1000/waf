"use client";

import React, { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { useThemeMode } from "@/context/ThemeContext";
import EChartBox from "./EChartBox";
import type { TrendBucket } from "@/lib/types";

interface TrendChartProps {
  trends: TrendBucket[];
  height?: number;
}

export default function TrendChart({ trends, height = 250 }: TrendChartProps) {
  const { mode } = useThemeMode();
  const isDark = mode === "dark";

  const option = useMemo<EChartsOption>(() => {
    const labels = trends.map((t) => t.label);
    const accessData = trends.map((t) => t.access);
    const attackData = trends.map((t) => t.attacks);
    const wazuhData = trends.map((t) => t.wazuh);

    return {
      tooltip: {
        trigger: "axis",
      },
      legend: {
        type: "scroll",
        top: 2,
        left: "center",
        itemGap: 18,
        textStyle: {
          fontSize: 12,
          color: isDark ? "#cbd5e1" : "#475569",
        },
      },
      grid: {
        left: 16,
        right: 16,
        top: 58,
        bottom: 8,
        containLabel: true,
      },
      xAxis: {
        type: "category",
        data: labels,
        boundaryGap: false,
        axisLabel: {
          fontSize: 11,
          color: isDark ? "#94a3b8" : "#64748b",
        },
        axisLine: {
          lineStyle: { color: isDark ? "#334155" : "#e2e8f0" },
        },
      },
      yAxis: [
        {
          type: "value",
          name: "Akses",
          nameGap: 12,
          nameTextStyle: {
            fontSize: 11,
            align: "left",
            color: isDark ? "#94a3b8" : "#64748b",
          },
          axisLabel: {
            fontSize: 11,
            color: isDark ? "#94a3b8" : "#64748b",
          },
          splitLine: {
            lineStyle: {
              color: isDark ? "#262b35" : "#f1f5f9",
            },
          },
        },
        {
          type: "value",
          name: "Deteksi",
          nameGap: 12,
          nameTextStyle: {
            fontSize: 11,
            align: "right",
            color: isDark ? "#94a3b8" : "#64748b",
          },
          axisLabel: {
            fontSize: 11,
            color: isDark ? "#94a3b8" : "#64748b",
          },
          splitLine: { show: false },
        },
      ],
      series: [
        {
          name: "Trafik Akses",
          type: "line",
          smooth: true,
          yAxisIndex: 0,
          showSymbol: false,
          lineStyle: { width: 2, color: "#1677ff" },
          itemStyle: { color: "#1677ff" },
          areaStyle: { color: "rgba(22, 119, 255, 0.10)" },
          data: accessData,
        },
        {
          name: "Serangan WAF",
          type: "bar",
          yAxisIndex: 1,
          barMaxWidth: 14,
          itemStyle: { color: "#fa8c16", borderRadius: [3, 3, 0, 0] },
          data: attackData,
        },
        {
          name: "Anomali Wazuh",
          type: "line",
          smooth: true,
          yAxisIndex: 1,
          showSymbol: false,
          lineStyle: { width: 1.8, type: "dashed", color: "#cf1322" },
          itemStyle: { color: "#cf1322" },
          data: wazuhData,
        },
      ],
    };
  }, [trends, isDark]);

  return (
    <EChartBox
      option={option}
      height={height}
      ariaLabel="Grafik tren trafik akses, serangan WAF, dan anomali Wazuh"
    />
  );
}
