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
  SIDEBAR_COLLAPSED_STORAGE_KEY,
  UI_PREFS_STORAGE_KEY,
  getAccentMeta,
  getFontCssValue,
  normalizeUiPreferences,
  type AccentPreset,
  type AppFontFamily,
  type CardStyle,
  type ColorVibrancy,
  type SidebarTheme,
  type ThemeMode,
  type UiDensity,
  type UiPreferences,
} from "@/types/preferences";

interface ThemeContextValue {
  prefs: UiPreferences;
  resolvedTheme: "light" | "dark";
  accentHex: string;
  sidebarCollapsed: boolean;
  setTheme: (theme: ThemeMode) => void;
  setAccent: (accent: AccentPreset) => void;
  setVibrancy: (vibrancy: ColorVibrancy) => void;
  setSidebarTheme: (sidebarTheme: SidebarTheme) => void;
  setFontFamily: (fontFamily: AppFontFamily) => void;
  setDensity: (density: UiDensity) => void;
  setCardStyle: (cardStyle: CardStyle) => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
  toggleSidebarCollapsed: () => void;
  applyPreferences: (next: Partial<UiPreferences>) => void;
  hydrateFromSchoolSettings: (raw: unknown) => void;
  resetPreferences: () => void;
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

  const accentMeta = getAccentMeta(prefs.accent);
  const accentBg = resolved === "dark" ? accentMeta.darkSwatch : accentMeta.swatch;
  const accentHover =
    resolved === "dark" ? accentMeta.darkHover : accentMeta.hover;
  const accentFg = resolved === "dark" ? accentMeta.darkFg : accentMeta.fg;
  const accentSoft =
    resolved === "dark" ? accentMeta.softDark : accentMeta.softLight;
  const accentText =
    resolved === "dark" ? accentMeta.textDark : accentMeta.textLight;

  root.setAttribute("data-accent", prefs.accent);
  root.setAttribute("data-vibrancy", prefs.vibrancy);
  root.setAttribute("data-sidebar-theme", prefs.sidebarTheme);
  root.setAttribute("data-font", prefs.fontFamily);
  root.setAttribute("data-density", prefs.density);
  root.setAttribute("data-card-style", prefs.cardStyle);

  root.style.setProperty("--accent", accentBg);
  root.style.setProperty("--accent-hover", accentHover);
  root.style.setProperty("--accent-soft", accentSoft);
  root.style.setProperty("--accent-fg", accentFg);
  root.style.setProperty("--accent-text", accentText);
  root.style.setProperty("--font-app", getFontCssValue(prefs.fontFamily));

  // Keep existing CSS variable aliases synchronized live
  root.style.setProperty("--cta-bg", accentBg);
  root.style.setProperty("--cta-bg-hover", accentHover);
  root.style.setProperty("--cta-fg", accentFg);
  root.style.setProperty("--brand-accent", accentBg);
  root.style.setProperty("--brand-accent-hover", accentHover);
  root.style.setProperty("--brand-accent-soft", accentSoft);

  return resolved;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<UiPreferences>(DEFAULT_UI_PREFERENCES);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">("light");
  const [sidebarCollapsed, setSidebarCollapsedState] = useState(false);

  useEffect(() => {
    try {
      const savedCollapsed = window.localStorage.getItem(
        SIDEBAR_COLLAPSED_STORAGE_KEY
      );
      if (savedCollapsed === "1" || savedCollapsed === "true") {
        setSidebarCollapsedState(true);
      }
    } catch {
      // ignore storage errors
    }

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
    const normalized = normalizeUiPreferences(next);
    setPrefs(normalized);
    setResolvedTheme(applyDomAttributes(normalized));
    try {
      window.localStorage.setItem(
        UI_PREFS_STORAGE_KEY,
        JSON.stringify(normalized)
      );
    } catch {
      // ignore storage errors
    }
  }, []);

  const setTheme = useCallback(
    (theme: ThemeMode) => persistAndApply({ ...prefs, theme }),
    [prefs, persistAndApply]
  );

  const setAccent = useCallback(
    (accent: AccentPreset) => persistAndApply({ ...prefs, accent }),
    [prefs, persistAndApply]
  );

  const setVibrancy = useCallback(
    (vibrancy: ColorVibrancy) => persistAndApply({ ...prefs, vibrancy }),
    [prefs, persistAndApply]
  );

  const setSidebarTheme = useCallback(
    (sidebarTheme: SidebarTheme) => persistAndApply({ ...prefs, sidebarTheme }),
    [prefs, persistAndApply]
  );

  const setFontFamily = useCallback(
    (fontFamily: AppFontFamily) => persistAndApply({ ...prefs, fontFamily }),
    [prefs, persistAndApply]
  );

  const setDensity = useCallback(
    (density: UiDensity) => persistAndApply({ ...prefs, density }),
    [prefs, persistAndApply]
  );

  const setCardStyle = useCallback(
    (cardStyle: CardStyle) => persistAndApply({ ...prefs, cardStyle }),
    [prefs, persistAndApply]
  );

  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    setSidebarCollapsedState(collapsed);
    try {
      window.localStorage.setItem(
        SIDEBAR_COLLAPSED_STORAGE_KEY,
        collapsed ? "1" : "0"
      );
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsedState((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(
          SIDEBAR_COLLAPSED_STORAGE_KEY,
          next ? "1" : "0"
        );
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const applyPreferences = useCallback(
    (partial: Partial<UiPreferences>) => {
      persistAndApply(normalizeUiPreferences({ ...prefs, ...partial }));
    },
    [prefs, persistAndApply]
  );

  // When a school loads on a fresh device (no localStorage override), apply school defaults
  const hydrateFromSchoolSettings = useCallback((raw: unknown) => {
    if (!raw || typeof raw !== "object") return;
    try {
      const existing = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
      if (existing) return;
    } catch {
      // ignore storage errors
    }
    const parsed = normalizeUiPreferences(raw);
    setPrefs(parsed);
    setResolvedTheme(applyDomAttributes(parsed));
    try {
      window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      // ignore storage errors
    }
  }, []);

  const resetPreferences = useCallback(() => {
    persistAndApply({
      ...DEFAULT_UI_PREFERENCES,
      rules: prefs.rules ?? DEFAULT_UI_PREFERENCES.rules,
    });
  }, [prefs.rules, persistAndApply]);

  const toggleLightDark = useCallback(() => {
    const nextTheme: ThemeMode = resolvedTheme === "dark" ? "light" : "dark";
    persistAndApply({ ...prefs, theme: nextTheme });
  }, [prefs, resolvedTheme, persistAndApply]);

  const accentHex = useMemo(() => {
    const meta = getAccentMeta(prefs.accent);
    return resolvedTheme === "dark" ? meta.darkSwatch : meta.swatch;
  }, [prefs.accent, resolvedTheme]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      prefs,
      resolvedTheme,
      accentHex,
      sidebarCollapsed,
      setTheme,
      setAccent,
      setVibrancy,
      setSidebarTheme,
      setFontFamily,
      setDensity,
      setCardStyle,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      applyPreferences,
      hydrateFromSchoolSettings,
      resetPreferences,
      toggleLightDark,
    }),
    [
      prefs,
      resolvedTheme,
      accentHex,
      sidebarCollapsed,
      setTheme,
      setAccent,
      setVibrancy,
      setSidebarTheme,
      setFontFamily,
      setDensity,
      setCardStyle,
      setSidebarCollapsed,
      toggleSidebarCollapsed,
      applyPreferences,
      hydrateFromSchoolSettings,
      resetPreferences,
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
      accentHex: "#4F46E5",
      sidebarCollapsed: false,
      setTheme: () => undefined,
      setAccent: () => undefined,
      setVibrancy: () => undefined,
      setSidebarTheme: () => undefined,
      setFontFamily: () => undefined,
      setDensity: () => undefined,
      setCardStyle: () => undefined,
      setSidebarCollapsed: () => undefined,
      toggleSidebarCollapsed: () => undefined,
      applyPreferences: () => undefined,
      hydrateFromSchoolSettings: () => undefined,
      resetPreferences: () => undefined,
      toggleLightDark: () => undefined,
    };
  }
  return ctx;
}
