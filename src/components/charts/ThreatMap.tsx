"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { Tag } from "antd";
import { getAtlasCountryName } from "@/lib/geo/countryCodes";
import { useThemeMode } from "@/context/ThemeContext";
import type { GeoArcSource, UnifiedFeedEvent } from "@/lib/types";

interface ThreatMapProps {
  geoArcs: GeoArcSource[];
  recentEvents: UnifiedFeedEvent[];
  targetCoords: { lat: number; lon: number };
  targetLabel: string;
  paused: boolean;
  reducedMotion: boolean;
  loading: boolean;
}

interface ActiveProjectile {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  ctrlX: number;
  ctrlY: number;
  progress: number;
  speed: number;
  color: string;
  size: number;
}

interface ImpactRipple {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

const LOGICAL_WIDTH = 960;
const LOGICAL_HEIGHT = 420;

export default function ThreatMap({
  geoArcs,
  recentEvents,
  targetCoords,
  targetLabel,
  paused,
  reducedMotion,
  loading,
}: ThreatMapProps) {
  const { mode } = useThemeMode();
  const isDark = mode === "dark";
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredSource, setHoveredSource] = useState<GeoArcSource | null>(null);
  const [pinnedSource, setPinnedSource] = useState<GeoArcSource | null>(null);
  const latestEventIdsRef = useRef<Set<string>>(new Set());

  const { countriesGeo, projection, pathGenerator } = useMemo(() => {
    const topo = worldAtlas as unknown as {
      type: "Topology";
      objects: { countries: any };
    };
    const fc = feature(topo as any, topo.objects.countries) as any;
    const filteredFeatures = (fc.features || []).filter(
      (f: any) => f.id !== "010" && f.properties?.name !== "Antarctica"
    );
    const filteredCollection = {
      type: "FeatureCollection",
      features: filteredFeatures,
    };

    const proj = geoNaturalEarth1().fitExtent(
      [
        [12, 12],
        [LOGICAL_WIDTH - 12, LOGICAL_HEIGHT - 12],
      ],
      filteredCollection as any
    );

    const pathGen = geoPath(proj);
    return {
      countriesGeo: filteredFeatures as Array<{
        id: string;
        properties?: { name?: string };
      }>,
      projection: proj,
      pathGenerator: pathGen,
    };
  }, []);

  const targetPoint = useMemo(() => {
    const pt = projection([targetCoords.lon, targetCoords.lat]);
    return pt ? { x: pt[0], y: pt[1] } : { x: 720, y: 250 };
  }, [projection, targetCoords]);

  const projectedSources = useMemo(() => {
    return geoArcs
      .map((src) => {
        const pt = projection([src.lon, src.lat]);
        if (!pt) return null;
        return { ...src, x: pt[0], y: pt[1] };
      })
      .filter((item): item is GeoArcSource & { x: number; y: number } =>
        Boolean(item)
      );
  }, [geoArcs, projection]);

  const activeCountryNames = useMemo(() => {
    const set = new Set<string>();
    for (const s of geoArcs) {
      set.add(s.country.toLowerCase());
      const en = getAtlasCountryName(s.countryCode || s.country);
      if (en) set.add(en.toLowerCase());
    }
    return set;
  }, [geoArcs]);

  const stateRef = useRef({
    sources: projectedSources,
    target: targetPoint,
    paused,
    reducedMotion,
    projectiles: [] as ActiveProjectile[],
    ripples: [] as ImpactRipple[],
    lastSpawnMs: 0,
    pulsePhase: 0,
  });

  useEffect(() => {
    stateRef.current.sources = projectedSources;
    stateRef.current.target = targetPoint;
    stateRef.current.paused = paused;
    stateRef.current.reducedMotion = reducedMotion;
  }, [projectedSources, targetPoint, paused, reducedMotion]);

  useEffect(() => {
    if (paused || reducedMotion || recentEvents.length === 0) return;
    const prevIds = latestEventIdsRef.current;
    const fresh = recentEvents.filter((ev) => !prevIds.has(ev.id));
    if (prevIds.size > 0 && fresh.length > 0) {
      for (const ev of fresh.slice(0, 6)) {
        if (ev.lat === null || ev.lon === null) continue;
        const pt = projection([ev.lon, ev.lat]);
        if (!pt) continue;
        const tx = targetPoint.x;
        const ty = targetPoint.y;
        const dist = Math.hypot(tx - pt[0], ty - pt[1]);
        const arcLift = Math.min(120, Math.max(24, dist * 0.25));
        const isCritical =
          ev.action === "deny" ||
          /^5\d{2}$/.test(ev.statusCode) ||
          ev.ruleLevel >= 9;
        stateRef.current.projectiles.push({
          sourceX: pt[0],
          sourceY: pt[1],
          targetX: tx,
          targetY: ty,
          ctrlX: (pt[0] + tx) / 2,
          ctrlY: Math.min(pt[1], ty) - arcLift,
          progress: 0,
          speed: 0.012 + Math.random() * 0.006,
          color: isCritical
            ? "#cf1322"
            : ev.source === "safeline"
            ? "#1677ff"
            : "#fa8c16",
          size: isCritical ? 3.0 : 2.4,
        });
      }
    }
    latestEventIdsRef.current = new Set(recentEvents.map((e) => e.id));
  }, [recentEvents, paused, reducedMotion, projection, targetPoint]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const resizeCanvas = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = LOGICAL_WIDTH * dpr;
      canvas.height = LOGICAL_HEIGHT * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resizeCanvas();

    const evalQuad = (p0: number, p1: number, p2: number, t: number): number => {
      const inv = 1 - t;
      return inv * inv * p0 + 2 * inv * t * p1 + t * t * p2;
    };

    const drawFrame = (now: number) => {
      const st = stateRef.current;
      ctx.clearRect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT);
      const { sources, target } = st;

      for (let i = 0; i < Math.min(sources.length, 20); i++) {
        const src = sources[i];
        const dist = Math.hypot(target.x - src.x, target.y - src.y);
        const arcLift = Math.min(120, Math.max(22, dist * 0.25));
        const ctrlX = (src.x + target.x) / 2;
        const ctrlY = Math.min(src.y, target.y) - arcLift;

        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.quadraticCurveTo(ctrlX, ctrlY, target.x, target.y);
        ctx.strokeStyle =
          src.severity === "critical"
            ? "rgba(207, 19, 34, 0.24)"
            : src.source === "safeline"
            ? "rgba(22, 119, 255, 0.25)"
            : "rgba(250, 140, 22, 0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      for (const src of sources) {
        const isCrit = src.severity === "critical";
        const baseColor = isCrit
          ? "#cf1322"
          : src.source === "safeline"
          ? "#1677ff"
          : "#fa8c16";
        ctx.beginPath();
        ctx.arc(src.x, src.y, 5.5, 0, Math.PI * 2);
        ctx.fillStyle = isCrit
          ? "rgba(207, 19, 34, 0.16)"
          : src.source === "safeline"
          ? "rgba(22, 119, 255, 0.18)"
          : "rgba(250, 140, 22, 0.18)";
        ctx.fill();

        ctx.beginPath();
        ctx.arc(src.x, src.y, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = baseColor;
        ctx.fill();
      }

      const isAnimating = !st.paused && !st.reducedMotion;
      if (isAnimating && sources.length > 0) {
        if (now - st.lastSpawnMs > 620 && st.projectiles.length < 12) {
          const totalWeight = sources.reduce(
            (sum, s) => sum + Math.sqrt(Math.max(1, s.count)),
            0
          );
          let r = Math.random() * totalWeight;
          let chosen = sources[0];
          for (const s of sources) {
            r -= Math.sqrt(Math.max(1, s.count));
            if (r <= 0) {
              chosen = s;
              break;
            }
          }
          const dist = Math.hypot(target.x - chosen.x, target.y - chosen.y);
          const arcLift = Math.min(120, Math.max(22, dist * 0.25));
          const isCrit = chosen.severity === "critical";
          st.projectiles.push({
            sourceX: chosen.x,
            sourceY: chosen.y,
            targetX: target.x,
            targetY: target.y,
            ctrlX: (chosen.x + target.x) / 2,
            ctrlY: Math.min(chosen.y, target.y) - arcLift,
            progress: 0,
            speed: 0.009 + Math.random() * 0.005,
            color: isCrit
              ? "#cf1322"
              : chosen.source === "safeline"
              ? "#1677ff"
              : "#fa8c16",
            size: isCrit ? 3.0 : 2.4,
          });
          st.lastSpawnMs = now;
        }

        const nextProjectiles: ActiveProjectile[] = [];
        for (const p of st.projectiles) {
          p.progress += p.speed;
          if (p.progress >= 1) {
            st.ripples.push({
              x: p.targetX,
              y: p.targetY,
              radius: 4,
              maxRadius: 26,
              alpha: 0.7,
            });
            continue;
          }

          const tailStart = Math.max(0, p.progress - 0.15);
          const steps = 10;
          ctx.beginPath();
          for (let i = 0; i <= steps; i++) {
            const t = tailStart + ((p.progress - tailStart) * i) / steps;
            const px = evalQuad(p.sourceX, p.ctrlX, p.targetX, t);
            const py = evalQuad(p.sourceY, p.ctrlY, p.targetY, t);
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          const headX = evalQuad(p.sourceX, p.ctrlX, p.targetX, p.progress);
          const headY = evalQuad(p.sourceY, p.ctrlY, p.targetY, p.progress);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = 2;
          ctx.lineCap = "round";
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(headX, headY, p.size, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();

          nextProjectiles.push(p);
        }
        st.projectiles = nextProjectiles;

        const nextRipples: ImpactRipple[] = [];
        for (const rp of st.ripples) {
          rp.radius += 0.55;
          rp.alpha *= 0.95;
          if (rp.alpha > 0.05 && rp.radius < rp.maxRadius) {
            ctx.beginPath();
            ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(207, 19, 34, ${rp.alpha.toFixed(3)})`;
            ctx.lineWidth = 1.4;
            ctx.stroke();
            nextRipples.push(rp);
          }
        }
        st.ripples = nextRipples;

        st.pulsePhase = (st.pulsePhase + 0.03) % (Math.PI * 2);
      }

      const pulseScale = isAnimating
        ? 1 + Math.sin(st.pulsePhase) * 0.14
        : 1;
      ctx.beginPath();
      ctx.arc(target.x, target.y, 13 * pulseScale, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(207, 19, 34, 0.38)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(target.x, target.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#cf1322";
      ctx.fill();

      if (isAnimating) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    if (!paused && !reducedMotion) {
      rafId = requestAnimationFrame(drawFrame);
    } else {
      drawFrame(performance.now());
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [paused, reducedMotion, projectedSources, targetPoint]);

  const activeTooltip = pinnedSource || hoveredSource;

  const mapBg = isDark ? "#14171c" : "#f8fafc";
  const landFill = isDark ? "#262b35" : "#e2e8f0";
  const hotFill = isDark ? "#1e3a8a" : "#bfdbfe";
  const landStroke = isDark ? "#334155" : "#cbd5e1";

  return (
    <div
      className="relative w-full overflow-hidden rounded-md border"
      style={{
        backgroundColor: mapBg,
        borderColor: isDark ? "#2a2f38" : "#e5e7eb",
      }}
    >
      <div className="relative w-full aspect-[960/420] min-h-[190px]">
        <svg
          viewBox={`0 0 ${LOGICAL_WIDTH} ${LOGICAL_HEIGHT}`}
          className="absolute inset-0 h-full w-full select-none"
          role="img"
          aria-label={`Peta sebaran sumber serangan menuju ${targetLabel}`}
        >
          <rect width={LOGICAL_WIDTH} height={LOGICAL_HEIGHT} fill={mapBg} />
          <g>
            {countriesGeo.map((geo, idx) => {
              const name = String(geo.properties?.name || "");
              const isHot =
                activeCountryNames.has(name.toLowerCase()) ||
                (name === "United States of America" &&
                  activeCountryNames.has("united states"));
              return (
                <path
                  key={`${geo.id || idx}`}
                  d={pathGenerator(geo as any) || ""}
                  fill={isHot ? hotFill : landFill}
                  stroke={landStroke}
                  strokeWidth={0.6}
                />
              );
            })}
          </g>
        </svg>

        <canvas
          ref={canvasRef}
          className="pointer-events-none absolute inset-0 h-full w-full"
          aria-hidden="true"
        />

        <svg
          viewBox={`0 0 ${LOGICAL_WIDTH} ${LOGICAL_HEIGHT}`}
          className="absolute inset-0 h-full w-full"
        >
          {projectedSources.map((src) => {
            const isSelected = activeTooltip?.key === src.key;
            return (
              <g key={src.key}>
                <circle
                  cx={src.x}
                  cy={src.y}
                  r={11}
                  fill="transparent"
                  tabIndex={0}
                  role="button"
                  aria-label={`${src.country} (${src.source}): ${src.count} event`}
                  className="cursor-pointer focus:outline-none"
                  onMouseEnter={() => setHoveredSource(src)}
                  onMouseLeave={() => setHoveredSource(null)}
                  onFocus={() => setHoveredSource(src)}
                  onBlur={() => setHoveredSource(null)}
                  onClick={() =>
                    setPinnedSource((prev) =>
                      prev?.key === src.key ? null : src
                    )
                  }
                />
                {isSelected && (
                  <circle
                    cx={src.x}
                    cy={src.y}
                    r={8}
                    fill="none"
                    stroke="#1677ff"
                    strokeWidth={1.6}
                    className="pointer-events-none"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {loading && projectedSources.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/20">
            <span className="text-xs font-medium">
              Memuat data geolokasi...
            </span>
          </div>
        )}

        {activeTooltip && (
          <div
            className="absolute left-3 top-3 z-10 max-w-[290px] rounded-md border px-3 py-2 text-xs shadow-md"
            style={{
              backgroundColor: isDark ? "#181b20" : "#ffffff",
              borderColor: isDark ? "#334155" : "#e2e8f0",
              color: isDark ? "#f8fafc" : "#0f172a",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold">
                [{activeTooltip.countryCode}] {activeTooltip.country}
              </span>
              <Tag color={activeTooltip.source === "safeline" ? "blue" : "orange"} className="m-0">
                {activeTooltip.source.toUpperCase()}
              </Tag>
            </div>
            {activeTooltip.city && (
              <div className="text-[11px] opacity-75 mt-0.5">{activeTooltip.city}</div>
            )}
            <div className="mt-1.5 flex items-center justify-between gap-4 font-mono-num text-[11px]">
              <span style={{ whiteSpace: "nowrap" }}>{activeTooltip.latestIp}</span>
              <span className="font-semibold">
                {activeTooltip.count.toLocaleString("id-ID")} event
              </span>
            </div>
            <div className="mt-1 truncate font-mono-num text-[11px] text-[#1677ff]">
              {activeTooltip.latestUrl}
            </div>
          </div>
        )}
      </div>

      <div
        className="flex flex-wrap items-center justify-between gap-3 border-t px-3 py-2 text-[11px]"
        style={{
          borderColor: isDark ? "#2a2f38" : "#e5e7eb",
          color: isDark ? "#cbd5e1" : "#475569",
        }}
      >
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#1677ff]" /> SafeLine WAF
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#fa8c16]" /> Wazuh SIEM
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#cf1322]" /> Kritis / Target ({targetLabel})
          </span>
        </div>
        <span>Klik atau arahkan kursor ke titik sumber untuk detail</span>
      </div>
    </div>
  );
}
