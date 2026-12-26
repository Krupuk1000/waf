"use client";

import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";
import { useThemeMode } from "@/context/ThemeContext";

interface EChartBoxProps {
  option: echarts.EChartsOption;
  height?: number;
  ariaLabel?: string;
}

export default function EChartBox({
  option,
  height = 240,
  ariaLabel,
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const { mode } = useThemeMode();

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const instance = echarts.init(el, mode === "dark" ? "dark" : undefined);
    chartRef.current = instance;

    const ro = new ResizeObserver(() => {
      instance.resize();
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, [mode]);

  useEffect(() => {
    if (!chartRef.current) return;
    chartRef.current.setOption(
      {
        backgroundColor: "transparent",
        ...option,
      },
      { notMerge: true }
    );
  }, [option, mode]);

  return (
    <div
      ref={containerRef}
      style={{ width: "100%", height }}
      role="img"
      aria-label={ariaLabel}
    />
  );
}
