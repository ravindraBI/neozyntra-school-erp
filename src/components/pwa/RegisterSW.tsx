"use client";

import { useEffect } from "react";

export function RegisterSW() {
  useEffect(() => {
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      process.env.NODE_ENV !== "production"
    ) {
      return;
    }

    let isRefreshing = false;
    let currentReg: ServiceWorkerRegistration | null = null;

    const handleControllerChange = () => {
      if (isRefreshing) return;
      // Never reload while offline or on online-only Super Admin routes.
      if (!navigator.onLine) return;
      if (window.location.pathname.startsWith("/super-admin")) return;
      isRefreshing = true;
      window.location.reload();
    };

    const checkForUpdate = () => {
      if (
        document.visibilityState === "visible" &&
        navigator.onLine &&
        currentReg
      ) {
        currentReg.update().catch(() => {
          // Ignore offline update check errors silently
        });
      }
    };

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      handleControllerChange
    );

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        currentReg = registration;
        if (navigator.onLine) {
          registration.update().catch(() => {});
        }
      })
      .catch(() => {
        // Silent fallback — PWA registration must never break app UX
      });

    document.addEventListener("visibilitychange", checkForUpdate);

    return () => {
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        handleControllerChange
      );
      document.removeEventListener("visibilitychange", checkForUpdate);
    };
  }, []);

  return null;
}
