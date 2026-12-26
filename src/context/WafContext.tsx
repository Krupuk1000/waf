"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type {
  DataSourceFilter,
  TimeWindow,
  UnifiedFeedEvent,
  WafOverviewResponse,
} from "@/lib/types";

interface WafContextValue {
  windowRange: TimeWindow;
  setWindowRange: (w: TimeWindow) => void;
  selectedSite: string;
  setSelectedSite: (s: string) => void;
  selectedAgent: string;
  setSelectedAgent: (a: string) => void;
  sourceFilter: DataSourceFilter;
  setSourceFilter: (s: DataSourceFilter) => void;
  paused: boolean;
  setPaused: React.Dispatch<React.SetStateAction<boolean>>;
  reducedMotion: boolean;
  data: WafOverviewResponse | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  newEventIds: Set<string>;
  fetchData: (isBackground?: boolean, forceSync?: boolean) => Promise<void>;
  adminUser: string | null;
  setAdminUser: (u: string | null) => void;
  openLogin: () => void;
  logout: () => Promise<void>;
  selectedEvent: UnifiedFeedEvent | null;
  setSelectedEvent: (ev: UnifiedFeedEvent | null) => void;
  loginOpen: boolean;
  setLoginOpen: (v: boolean) => void;
}

const WafContext = createContext<WafContextValue | null>(null);

export function WafProvider({ children }: { children: React.ReactNode }) {
  const [windowRange, setWindowRange] = useState<TimeWindow>("24h");
  const [selectedSite, setSelectedSite] = useState<string>("all");
  const [selectedAgent, setSelectedAgent] = useState<string>("all");
  const [sourceFilter, setSourceFilter] = useState<DataSourceFilter>("all");
  const [paused, setPaused] = useState<boolean>(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(false);
  const [data, setData] = useState<WafOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [newEventIds, setNewEventIds] = useState<Set<string>>(new Set());
  const [adminUser, setAdminUser] = useState<string | null>(null);
  const [loginOpen, setLoginOpen] = useState<boolean>(false);
  const [selectedEvent, setSelectedEvent] = useState<UnifiedFeedEvent | null>(
    null
  );

  const prevIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (s?.authenticated) setAdminUser(s.user || "admin");
      })
      .catch(() => {});
  }, []);

  const fetchData = useCallback(
    async (isBackground = false, forceSync = false) => {
      if (isBackground) setRefreshing(true);
      else setLoading(true);

      try {
        const params = new URLSearchParams({
          window: windowRange,
          site: selectedSite,
          agent: selectedAgent,
          source: sourceFilter,
        });
        if (forceSync) params.set("sync", "1");

        const res = await fetch(`/api/waf/overview?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json?.detail || json?.error || `HTTP ${res.status}`);
        }

        const payload = json as WafOverviewResponse;
        const incomingIds = new Set(payload.events.map((e) => e.id));
        if (prevIdsRef.current.size > 0) {
          const fresh = new Set<string>();
          for (const id of incomingIds) {
            if (!prevIdsRef.current.has(id)) fresh.add(id);
          }
          setNewEventIds(fresh);
        }
        prevIdsRef.current = incomingIds;

        setData(payload);
        setError(null);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Gagal mengambil telemetri WAF"
        );
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [windowRange, selectedSite, selectedAgent, sourceFilter]
  );

  useEffect(() => {
    fetchData(false, false);
  }, [fetchData]);

  useEffect(() => {
    if (paused) return;
    const interval = setInterval(() => {
      fetchData(true, false);
    }, 8000);
    return () => clearInterval(interval);
  }, [paused, fetchData]);

  const logout = useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setAdminUser(null);
  }, []);

  const openLogin = useCallback(() => setLoginOpen(true), []);

  return (
    <WafContext.Provider
      value={{
        windowRange,
        setWindowRange,
        selectedSite,
        setSelectedSite,
        selectedAgent,
        setSelectedAgent,
        sourceFilter,
        setSourceFilter,
        paused,
        setPaused,
        reducedMotion,
        data,
        loading,
        refreshing,
        error,
        newEventIds,
        fetchData,
        adminUser,
        setAdminUser,
        openLogin,
        logout,
        selectedEvent,
        setSelectedEvent,
        loginOpen,
        setLoginOpen,
      }}
    >
      {children}
    </WafContext.Provider>
  );
}

export function useWaf() {
  const ctx = useContext(WafContext);
  if (!ctx) throw new Error("useWaf must be used inside WafProvider");
  return ctx;
}
