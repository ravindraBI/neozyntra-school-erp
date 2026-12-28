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
import { saveCachedOfflineAuth } from "@/lib/offline/authCache";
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
  const [school, setSchool] = useState<SchoolDetails>(initialContext.school);
  const [settings, setSettings] = useState<SchoolSettingsRecord | null>(
    initialContext.settings
  );
  const [sessions, setSessions] = useState<AcademicSessionRecord[]>(
    initialContext.sessions
  );
  const [activeSessionId, setActiveSessionIdState] = useState<string | null>(
    initialContext.activeSessionId
  );

  // Keep minimal non-secret identity cached for offline Dexie scoping (school_admin only).
  useEffect(() => {
    saveCachedOfflineAuth({
      userId: initialContext.profile.id,
      schoolId: school.id,
      role: initialContext.profile.role,
    });
  }, [initialContext.profile.id, initialContext.profile.role, school.id]);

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
    const response = await fetch("/api/school/context", { cache: "no-store" });
    if (!response.ok) {
      return;
    }
    const data = (await response.json()) as SchoolContextPayload;
    setSchool(data.school);
    setSettings(data.settings);
    setSessions(data.sessions);
    if (data.activeSessionId) {
      setActiveSessionIdState(data.activeSessionId);
    }
  }, []);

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
      profile: initialContext.profile,
      subscription: initialContext.subscription,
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
      initialContext.profile,
      initialContext.subscription,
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
