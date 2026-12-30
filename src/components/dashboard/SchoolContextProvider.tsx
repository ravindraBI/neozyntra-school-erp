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
import { useRouter } from "next/navigation";
import { useTheme } from "@/components/theme/ThemeProvider";
import {
  getCachedOfflineAuth,
  saveCachedOfflineAuth,
} from "@/lib/offline/authCache";
import type {
  AcademicSessionRecord,
  SchoolContextPayload,
  SchoolDetails,
  SchoolSettingsRecord,
} from "@/types/school";

interface SchoolContextValue extends SchoolContextPayload {
  activeSession: AcademicSessionRecord | null;
  setActiveSessionId: (sessionId: string) => void;
  updateSchool: (nextSchool: SchoolDetails) => void;
  updateSettings: (nextSettings: SchoolSettingsRecord | null) => void;
  updateSessions: (nextSessions: AcademicSessionRecord[]) => void;
  refreshContext: () => Promise<void>;
}

const SchoolContext = createContext<SchoolContextValue | null>(null);

interface SchoolContextProviderProps {
  initialContext: SchoolContextPayload;
  children: ReactNode;
}

export function SchoolContextProvider({
  initialContext,
  children,
}: SchoolContextProviderProps) {
  const router = useRouter();
  const { hydrateFromSchoolSettings } = useTheme();
  const [school, setSchool] = useState<SchoolDetails>(initialContext.school);
  const [profile, setProfile] = useState(initialContext.profile);
  const [settings, setSettings] = useState<SchoolSettingsRecord | null>(
    initialContext.settings
  );
  const [sessions, setSessions] = useState<AcademicSessionRecord[]>(
    initialContext.sessions
  );
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(
    initialContext.activeSessionId
  );

  // Inherit school_settings.ui_preferences on fresh devices with no local override yet
  useEffect(() => {
    if (initialContext.settings?.ui_preferences) {
      hydrateFromSchoolSettings(initialContext.settings.ui_preferences);
    }
  }, [initialContext.settings?.ui_preferences, hydrateFromSchoolSettings]);

  // When online SSR loaded the real school context, persist minimal non-secret
  // identity for offline Dexie scoping. When SSR rendered offline fallback,
  // hydrate school_id/user_id from localStorage without overwriting it.
  useEffect(() => {
    if (initialContext.isOfflineFallback) {
      const cached = getCachedOfflineAuth();
      if (!cached) return;
      if (cached.role === "teacher") {
        router.replace("/teacher");
        return;
      }
      setSchool((prev) =>
        prev.id ? prev : { ...prev, id: cached.school_id }
      );
      setProfile((prev) =>
        prev.school_id
          ? prev
          : {
              ...prev,
              id: prev.id || cached.user_id,
              school_id: cached.school_id,
              role: cached.role,
            }
      );
      return;
    }

    if (school.id) {
      saveCachedOfflineAuth({
        userId: profile.id,
        schoolId: school.id,
        role: profile.role,
      });
    }
  }, [initialContext.isOfflineFallback, profile.id, profile.role, router, school.id]);

  const setActiveSessionId = useCallback(
    (sessionId: string) => {
      setActiveSessionIdState(sessionId);
      document.cookie = `active_session_id=${encodeURIComponent(
        sessionId
      )}; Path=/; Max-Age=2592000; SameSite=Lax`;
      router.refresh();
    },
    [router]
  );

  const updateSchool = useCallback((nextSchool: SchoolDetails) => {
    setSchool(nextSchool);
  }, []);

  const updateSettings = useCallback(
    (nextSettings: SchoolSettingsRecord | null) => {
      setSettings(nextSettings);
    },
    []
  );

  const updateSessions = useCallback(
    (nextSessions: AcademicSessionRecord[]) => {
      setSessions(nextSessions);
      setActiveSessionIdState((prev) => {
        if (prev && nextSessions.some((s) => s.id === prev)) {
          return prev;
        }
        const current = nextSessions.find((s) => s.is_current);
        return current ? current.id : nextSessions[0]?.id ?? null;
      });
    },
    []
  );

  const refreshContext = useCallback(async () => {
    let response: Response;
    try {
      response = await fetch("/api/school/context", { cache: "no-store" });
    } catch {
      return;
    }
    if (response.status === 401 && navigator.onLine) {
      router.replace("/login");
      return;
    }
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as SchoolContextPayload;
    setSchool(data.school);
    setProfile(data.profile);
    setSettings(data.settings);
    setSessions(data.sessions);
    if (data.activeSessionId) {
      setActiveSessionIdState(data.activeSessionId);
    }
  }, [router]);

  // Automatically re-hydrate real server context when connectivity returns.
  useEffect(() => {
    if (!initialContext.isOfflineFallback) return;
    const handleOnline = () => {
      void refreshContext();
      router.refresh();
    };
    window.addEventListener("online", handleOnline);
    return () => window.removeEventListener("online", handleOnline);
  }, [initialContext.isOfflineFallback, refreshContext, router]);

  const activeSession = useMemo(() => {
    if (sessions.length === 0) return null;
    return (
      sessions.find((s) => s.id === activeSessionId) ??
      sessions.find((s) => s.is_current) ??
      sessions[0]
    );
  }, [sessions, activeSessionId]);

  const value = useMemo<SchoolContextValue>(
    () => ({
      school,
      settings,
      sessions,
      profile,
      subscription: initialContext.subscription,
      isOfflineFallback: initialContext.isOfflineFallback,
      activeSessionId: activeSession?.id ?? activeSessionId,
      activeSession,
      setActiveSessionId,
      updateSchool,
      updateSettings,
      updateSessions,
      refreshContext,
    }),
    [
      school,
      settings,
      sessions,
      profile,
      initialContext.subscription,
      initialContext.isOfflineFallback,
      activeSession,
      activeSessionId,
      setActiveSessionId,
      updateSchool,
      updateSettings,
      updateSessions,
      refreshContext,
    ]
  );

  return (
    <SchoolContext.Provider value={value}>{children}</SchoolContext.Provider>
  );
}

export function useSchoolContext(): SchoolContextValue {
  const ctx = useContext(SchoolContext);
  if (!ctx) {
    throw new Error(
      "useSchoolContext must be used inside a SchoolContextProvider."
    );
  }
  return ctx;
}
