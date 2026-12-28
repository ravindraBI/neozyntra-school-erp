"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useSchoolContext } from "@/components/dashboard/SchoolContextProvider";
import { hydrateLocalCache } from "@/lib/offline/hydrate";
import { APP_PAGES_CACHE_NAME } from "@/lib/offline/logout";

const SHELL_WARM_ROUTES = ["/dashboard", "/dashboard/students", "/dashboard/fees"];

/**
 * Invisible background hydrator mounted inside the School dashboard shell.
 * Strictly skips Super Admin routes/role; caches Classes/Students/Fees in Dexie
 * and warms the real app shell HTML routes into `nz-app-pages` when online
 * so offline navigation stays inside the dashboard (never an offline blocker page).
 */
export function OfflineCacheHydrator() {
  const { school, profile, activeSessionId } = useSchoolContext();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname.startsWith("/super-admin")) return;
    if (profile.role !== "school_admin") return;
    if (!school?.id) return;

    const warmAppShellPages = async () => {
      if (
        typeof window === "undefined" ||
        typeof caches === "undefined" ||
        !navigator.onLine ||
        process.env.NODE_ENV !== "production"
      ) {
        return;
      }
      try {
        const cache = await caches.open(APP_PAGES_CACHE_NAME);
        for (const route of SHELL_WARM_ROUTES) {
          if (!navigator.onLine) break;
          const res = await fetch(route, { credentials: "same-origin" }).catch(
            () => null
          );
          if (res && res.status === 200 && !res.redirected) {
            await cache.put(route, res.clone()).catch(() => {});
          }
        }
      } catch {
        // Ignore cache warm errors
      }
    };

    const timer = window.setTimeout(() => {
      void hydrateLocalCache({
        schoolId: school.id,
        academicSessionId: activeSessionId,
        role: profile.role,
      }).catch(() => {});
      void warmAppShellPages();
    }, 1200);

    const handleOnline = () => {
      void hydrateLocalCache({
        schoolId: school.id,
        academicSessionId: activeSessionId,
        role: profile.role,
        force: true,
      }).catch(() => {});
      void warmAppShellPages();
    };

    window.addEventListener("online", handleOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", handleOnline);
    };
  }, [school?.id, profile.role, activeSessionId, pathname]);

  return null;
}
