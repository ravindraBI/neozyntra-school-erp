"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  DEFAULT_UI_PREFERENCES,
  UI_PREFS_STORAGE_KEY,
  normalizeUiPreferences,
  type AccentPreset,
  type ThemeMode,
  type UiDensity,
  type UiPreferences,
} from "@/types/preferences";

interface ThemeContextValue {
  prefs: UiPreferences;
  resolvedTheme: "light" | "dark";
  setTheme: (theme: ThemeMode) => void;
  setAccent: (accent: AccentPreset) => void;
  setDensity: (density: UiDensity) => void;
  applyPreferences: (next: Partial<UiPreferences>) => void;
  toggleLightDark: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveSystemTheme(): "light" | "dark" {
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyDomAttributes(prefs: UiPreferences): "light" | "dark" {
  const resolved =
    prefs.theme === "system" ? resolveSystemTheme() : prefs.theme;
  const root = document.documentElement;
  if (resolved === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
  root.setAttribute("data-accent", prefs.accent);
  root.setAttribute("data-density", prefs.density);
  return resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UiPreferences>(DEFAULT_UI_PREFERENCES);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
      if (saved) {
        const parsed = normalizeUiPreferences(JSON.parse(saved));
        setPrefs(parsed);
        setResolvedTheme(applyDomAttributes(parsed));
        return;
      }
    } catch {
      // ignore storage errors
    }
    setResolvedTheme(applyDomAttributes(DEFAULT_UI_PREFERENCES));
  }, []);

  // Watch OS color scheme when theme is "system"
  useEffect(() => {
    if (prefs.theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => {
      setResolvedTheme(applyDomAttributes(prefs));
    };
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [prefs]);

  const persistAndApply = useCallback((next: UiPreferences) => {
    setPrefs(next);
    setResolvedTheme(applyDomAttributes(next));
    try {
      window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const setTheme = useCallback(
    (theme: ThemeMode) => {
      persistAndApply({ ...prefs, theme });
    },
    [prefs, persistAndApply]
  );

  const setAccent = useCallback(
    (accent: AccentPreset) => {
      persistAndApply({ ...prefs, accent });
    },
    [prefs, persistAndApply]
  );

  const setDensity = useCallback(
    (density: UiDensity) => {
      persistAndApply({ ...prefs, density });
    },
    [prefs, persistAndApply]
  );

  const applyPreferences = useCallback(
    (partial: Partial<UiPreferences>) => {
      persistAndApply(normalizeUiPreferences({ ...prefs, ...partial }));
    },
    [prefs, persistAndApply]
  );

  const toggleLightDark = useCallback(() => {
    const nextTheme: ThemeMode = resolvedTheme === "dark" ? "light" : "dark";
    persistAndApply({ ...prefs, theme: nextTheme });
  }, [prefs, resolvedTheme, persistAndApply]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      prefs,
      resolvedTheme,
      setTheme,
      setAccent,
      setDensity,
      applyPreferences,
      toggleLightDark,
    }),
    [
      prefs,
      resolvedTheme,
      setTheme,
      setAccent,
      setDensity,
      applyPreferences,
      toggleLightDark,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      prefs: DEFAULT_UI_PREFERENCES,
      resolvedTheme: "light",
      setTheme: () => undefined,
      setAccent: () => undefined,
      setDensity: () => undefined,
      applyPreferences: () => undefined,
      toggleLightDark: () => undefined,
    };
  }
  return ctx;
}
