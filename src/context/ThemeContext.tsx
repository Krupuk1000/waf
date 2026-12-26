"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import "@ant-design/v5-patch-for-react-19";
import { App as AntdApp, ConfigProvider, theme } from "antd";
import idID from "antd/locale/id_ID";

export type ThemeMode = "light" | "dark";

interface ThemeContextValue {
  mode: ThemeMode;
  toggleTheme: () => void;
  setThemeMode: (m: ThemeMode) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  mode: "light",
  toggleTheme: () => {},
  setThemeMode: () => {},
});

const STORAGE_KEY = "rsmm_waf_theme_mode";

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>("light");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved === "dark" || saved === "light") {
        setMode(saved);
      }
    } catch {
      // ignore storage failures
    }
  }, []);

  useEffect(() => {
    document.documentElement.style.colorScheme = mode;
    document.body.style.backgroundColor =
      mode === "dark" ? "#111317" : "#f4f6f9";
  }, [mode]);

  const setThemeMode = (next: ThemeMode) => {
    setMode(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage failures
    }
  };

  const toggleTheme = () => {
    setThemeMode(mode === "light" ? "dark" : "light");
  };

  const isDark = mode === "dark";

  return (
    <ThemeContext.Provider value={{ mode, toggleTheme, setThemeMode }}>
      <ConfigProvider
        locale={idID}
        theme={{
          algorithm: isDark ? theme.darkAlgorithm : theme.defaultAlgorithm,
          token: {
            colorPrimary: "#1677ff",
            borderRadius: 6,
            fontFamily:
              "var(--font-sans), -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
            fontFamilyCode:
              "var(--font-mono), ui-monospace, SFMono-Regular, Menlo, monospace",
            ...(isDark
              ? {
                  colorBgLayout: "#111317",
                  colorBgContainer: "#181b20",
                  colorBorderSecondary: "#2a2f38",
                }
              : {
                  colorBgLayout: "#f4f6f9",
                  colorBgContainer: "#ffffff",
                  colorBorderSecondary: "#e5e7eb",
                }),
          },
          components: {
            Layout: {
              siderBg: isDark ? "#14171c" : "#ffffff",
              triggerBg: isDark ? "#181b20" : "#f8fafc",
              triggerColor: isDark ? "#e2e8f0" : "#0f172a",
              headerBg: isDark ? "#181b20" : "#ffffff",
            },
            Menu: {
              darkItemBg: "#14171c",
              darkSubMenuItemBg: "#0f1116",
              darkItemSelectedBg: "#1677ff",
              darkItemColor: "#cbd5e1",
              darkItemHoverColor: "#ffffff",
              darkItemSelectedColor: "#ffffff",
              itemBg: "#ffffff",
              subMenuItemBg: "#f8fafc",
              itemSelectedBg: "#e6f4ff",
              itemSelectedColor: "#1677ff",
              itemColor: "#334155",
            },
            Card: {
              paddingLG: 18,
            },
          },
        }}
      >
        <AntdApp style={{ minHeight: "100vh" }}>{children}</AntdApp>
      </ConfigProvider>
    </ThemeContext.Provider>
  );
}

export function useThemeMode() {
  return useContext(ThemeContext);
}
