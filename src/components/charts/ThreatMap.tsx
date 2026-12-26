"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import worldAtlas from "world-atlas/countries-110m.json";
import { getAtlasCountryName } from "@/lib/geo/countryCodes";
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
  glowColor: string;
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
const LOGICAL_HEIGHT = 440;

export default function ThreatMap({
  geoArcs,
  recentEvents,
  targetCoords,
  targetLabel,
  paused,
  reducedMotion,
  loading,
}: ThreatMapProps) {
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
        [14, 14],
        [LOGICAL_WIDTH - 14, LOGICAL_HEIGHT - 12],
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
    return pt ? { x: pt[0], y: pt[1] } : { x: 720, y: 260 };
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
      for (const ev of fresh.slice(0, 8)) {
        if (ev.lat === null || ev.lon === null) continue;
        const pt = projection([ev.lon, ev.lat]);
        if (!pt) continue;
        const tx = targetPoint.x;
        const ty = targetPoint.y;
        const dist = Math.hypot(tx - pt[0], ty - pt[1]);
        const arcLift = Math.min(130, Math.max(26, dist * 0.27));
        const isCritical =
          ev.action === "deny" ||
          /^5\d{2}$/.test(ev.statusCode) ||
          ev.ruleLevel >= 9;
        const color = isCritical
          ? "#ef4444"
          : ev.source === "safeline"
          ? "#38bdf8"
          : "#fbbf24";
        stateRef.current.projectiles.push({
          sourceX: pt[0],
          sourceY: pt[1],
          targetX: tx,
          targetY: ty,
          ctrlX: (pt[0] + tx) / 2,
          ctrlY: Math.min(pt[1], ty) - arcLift,
          progress: 0,
          speed: 0.011 + Math.random() * 0.007,
          color,
          glowColor: isCritical
            ? "rgba(239, 68, 68, 0.55)"
            : ev.source === "safeline"
            ? "rgba(56, 189, 248, 0.55)"
            : "rgba(251, 191, 36, 0.55)",
          size: isCritical ? 3.2 : 2.5,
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

      for (let i = 0; i < Math.min(sources.length, 22); i++) {
        const src = sources[i];
        const dist = Math.hypot(target.x - src.x, target.y - src.y);
        const arcLift = Math.min(130, Math.max(24, dist * 0.27));
        const ctrlX = (src.x + target.x) / 2;
        const ctrlY = Math.min(src.y, target.y) - arcLift;

        ctx.beginPath();
        ctx.moveTo(src.x, src.y);
        ctx.quadraticCurveTo(ctrlX, ctrlY, target.x, target.y);
        ctx.strokeStyle =
          src.severity === "critical"
            ? "rgba(239, 68, 68, 0.22)"
            : src.source === "safeline"
            ? "rgba(56, 189, 248, 0.20)"
            : "rgba(251, 191, 36, 0.17)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      for (const src of sources) {
        const isCrit = src.severity === "critical";
        const baseColor = isCrit
          ? "#ef4444"
          : src.source === "safeline"
          ? "#38bdf8"
          : "#fb923c";
        ctx.beginPath();
        ctx.arc(src.x, src.y, 6.2, 0, Math.PI * 2);
        ctx.fillStyle = isCrit
          ? "rgba(239, 68, 68, 0.2)"
          : src.source === "safeline"
          ? "rgba(56, 189, 248, 0.2)"
          : "rgba(251, 146, 60, 0.2)";
        ctx.fill();

        ctx.beginPath();
        ctx.arc(src.x, src.y, 2.7, 0, Math.PI * 2);
        ctx.fillStyle = baseColor;
        ctx.fill();
      }

      const isAnimating = !st.paused && !st.reducedMotion;
      if (isAnimating && sources.length > 0) {
        if (now - st.lastSpawnMs > 540 && st.projectiles.length < 14) {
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
          const arcLift = Math.min(130, Math.max(24, dist * 0.27));
          const isCrit = chosen.severity === "critical";
          const color = isCrit
            ? "#ef4444"
            : chosen.source === "safeline"
            ? "#38bdf8"
            : "#fbbf24";
          st.projectiles.push({
            sourceX: chosen.x,
            sourceY: chosen.y,
            targetX: target.x,
            targetY: target.y,
            ctrlX: (chosen.x + target.x) / 2,
            ctrlY: Math.min(chosen.y, target.y) - arcLift,
            progress: 0,
            speed: 0.0085 + Math.random() * 0.0065,
            color,
            glowColor: isCrit
              ? "rgba(239, 68, 68, 0.6)"
              : chosen.source === "safeline"
              ? "rgba(56, 189, 248, 0.55)"
              : "rgba(251, 191, 36, 0.55)",
            size: isCrit ? 3.2 : 2.5,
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
              maxRadius: 32,
              alpha: 0.8,
            });
            continue;
          }

          const tailStart = Math.max(0, p.progress - 0.16);
          const steps = 12;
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
          const tailX = evalQuad(p.sourceX, p.ctrlX, p.targetX, tailStart);
          const tailY = evalQuad(p.sourceY, p.ctrlY, p.targetY, tailStart);

          const grad = ctx.createLinearGradient(tailX, tailY, headX, headY);
          grad.addColorStop(0, "rgba(56, 189, 248, 0)");
          grad.addColorStop(1, p.color);
          ctx.strokeStyle = grad;
          ctx.lineWidth = 2.2;
          ctx.lineCap = "round";
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(headX, headY, p.size * 2, 0, Math.PI * 2);
          ctx.fillStyle = p.glowColor;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(headX, headY, p.size * 0.9, 0, Math.PI * 2);
          ctx.fillStyle = "#f8fafc";
          ctx.fill();

          nextProjectiles.push(p);
        }
        st.projectiles = nextProjectiles;

        const nextRipples: ImpactRipple[] = [];
        for (const rp of st.ripples) {
          rp.radius += 0.65;
          rp.alpha *= 0.955;
          if (rp.alpha > 0.04 && rp.radius < rp.maxRadius) {
            ctx.beginPath();
            ctx.arc(rp.x, rp.y, rp.radius, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(239, 68, 68, ${rp.alpha.toFixed(3)})`;
            ctx.lineWidth = 1.5;
            ctx.stroke();
            nextRipples.push(rp);
          }
        }
        st.ripples = nextRipples;

        st.pulsePhase = (st.pulsePhase + 0.03) % (Math.PI * 2);
      }

      const pulseScale = isAnimating
        ? 1 + Math.sin(st.pulsePhase) * 0.16
        : 1;
      ctx.beginPath();
      ctx.arc(target.x, target.y, 16 * pulseScale, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(239, 68, 68, 0.35)";
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(target.x, target.y, 10 * pulseScale, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(239, 68, 68, 0.22)";
      ctx.fill();

      ctx.beginPath();
      ctx.arc(target.x, target.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = "#ef4444";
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

  return (
    <div className="relative w-full overflow-hidden rounded-lg bg-[#081020] border border-[#1a2b4c]">
      <div className="relative w-full aspect-[960/440] min-h-[190px]">
        <svg
          viewBox={`0 0 ${LOGICAL_WIDTH} ${LOGICAL_HEIGHT}`}
          className="absolute inset-0 h-full w-full select-none"
          role="img"
          aria-label={`Peta sebaran sumber serangan menuju ${targetLabel}`}
        >
          <rect width={LOGICAL_WIDTH} height={LOGICAL_HEIGHT} fill="#081020" />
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
                  fill={isHot ? "#214b87" : "#15305a"}
                  stroke="#285594"
                  strokeWidth={0.55}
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
                  aria-label={`${src.country} (${src.source}): ${src.count} event dari ${src.latestIp}`}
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
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setPinnedSource((prev) =>
                        prev?.key === src.key ? null : src
                      );
                    } else if (e.key === "Escape") {
                      setPinnedSource(null);
                      setHoveredSource(null);
                    }
                  }}
                />
                {isSelected && (
                  <circle
                    cx={src.x}
                    cy={src.y}
                    r={9}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={1.6}
                    className="pointer-events-none"
                  />
                )}
              </g>
            );
          })}
        </svg>

        {loading && projectedSources.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#060b16]/75">
            <p className="text-sm text-[#cbd5e1] font-medium">
              Memuat telemetri geolokasi SafeLine WAF &amp; Wazuh SIEM...
            </p>
          </div>
        )}

        {activeTooltip && (
          <div
            className="absolute left-3 top-3 z-10 max-w-[calc(100%-24px)] sm:max-w-[300px] rounded-md border border-[#2a4575] bg-[#0b1426]/95 px-3 py-2 text-xs shadow-lg"
            role="status"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-[#f1f5f9]">
                [{activeTooltip.countryCode}] {activeTooltip.country}
              </span>
              <span className="rounded bg-[#13203b] px-1.5 py-0.5 font-mono text-[10px] uppercase text-[#38bdf8]">
                {activeTooltip.source}
              </span>
              {pinnedSource && (
                <button
                  type="button"
                  onClick={() => setPinnedSource(null)}
                  className="text-[#94a3b8] hover:text-[#f1f5f9] px-1.5 py-0.5 rounded"
                  aria-label="Tutup detail lokasi"
                >
                  ×
                </button>
              )}
            </div>
            {activeTooltip.city && (
              <p className="text-[#cbd5e1] mt-0.5">{activeTooltip.city}</p>
            )}
            <div className="mt-1.5 flex items-center justify-between gap-4 text-[#94a3b8] font-mono">
              <span>{activeTooltip.latestIp}</span>
              <span className="text-[#fbbf24] font-semibold whitespace-nowrap">
                {activeTooltip.count.toLocaleString("id-ID")} event
              </span>
            </div>
            <p className="mt-1 truncate font-mono text-[11px] text-[#38bdf8]">
              {activeTooltip.latestUrl}
            </p>
          </div>
        )}
      </div>

      <div className="sm:absolute sm:bottom-2.5 sm:right-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t sm:border border-[#1a2b4c] bg-[#060b16]/95 px-3 py-2 sm:px-2.5 sm:py-1.5 sm:rounded text-[11px] text-[#cbd5e1]">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#38bdf8]" aria-hidden="true" />
          SafeLine WAF
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#fb923c]" aria-hidden="true" />
          Wazuh SIEM
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#ef4444]" aria-hidden="true" />
          Kritis / Target ({targetLabel})
        </span>
      </div>
    </div>
  );
}
