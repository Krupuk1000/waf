"use client";

import React, { useMemo } from "react";
import type { EChartsOption } from "echarts";
import { useThemeMode } from "@/context/ThemeContext";
import EChartBox from "./EChartBox";
import type { StatusStat } from "@/lib/types";

interface StatusDonutProps {
  statusCodes: StatusStat[];
  total: number;
  height?: number;
}

const PALETTE: Record<string, string> = {
  "403": "#fa8c16",
  "404": "#fadb14",
  "400": "#1677ff",
  "401": "#13c2c2",
  "405": "#8c8c8c",
  "500": "#cf1322",
  "502": "#ff4d4f",
  "503": "#a8071a",
  BLK: "#cf1322",
  OBS: "#1677ff",
};

export default function StatusDonut({
  statusCodes,
  total,
  height = 230,
}: StatusDonutProps) {
  const { mode } = useThemeMode();
  const isDark = mode === "dark";

  const option = useMemo<EChartsOption>(() => {
    const visible = statusCodes.slice(0, 6);
    const data = visible.map((item) => ({
      name: `HTTP ${item.code}`,
      value: item.count,
      itemStyle: {
        color:
          PALETTE[item.code] ||
          (item.category === "5xx"
            ? "#cf1322"
            : item.category === "4xx"
            ? "#fa8c16"
            : "#1677ff"),
      },
    }));

    return {
      tooltip: {
        trigger: "item",
        formatter: "{b}: {c} ({d}%)",
      },
      legend: {
        orient: "vertical",
        right: 4,
        top: "middle",
        textStyle: {
          fontSize: 12,
          color: isDark ? "#cbd5e1" : "#334155",
        },
      },
      series: [
        {
          name: "Distribusi Status",
          type: "pie",
          radius: ["52%", "76%"],
          center: ["34%", "50%"],
          avoidLabelOverlap: true,
          label: {
            show: true,
            position: "center",
            formatter: () => `{val|${total.toLocaleString("id-ID")}}\n{lbl|EVENT}`,
            rich: {
              val: {
                fontSize: 15,
                fontWeight: 700,
                color: isDark ? "#f8fafc" : "#0f172a",
                lineHeight: 20,
              },
              lbl: {
                fontSize: 10,
                color: isDark ? "#94a3b8" : "#64748b",
              },
            },
          },
          data: data.length > 0 ? data : [{ name: "Kosong", value: 0 }],
        },
      ],
    };
  }, [statusCodes, total, isDark]);

  return (
    <EChartBox
      option={option}
      height={height}
      ariaLabel={`Distribusi status untuk ${total.toLocaleString("id-ID")} event`}
    />
  );
}
