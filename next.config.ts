import type { NextConfig } from "next";
import withPWAInit from "@ducanh2912/next-pwa";

const withPWA = withPWAInit({
  dest: "public",
  disable: process.env.NODE_ENV === "development",
  register: true,
  // Never force reload while a user could have unsaved offline changes in memory.
  reloadOnOnline: false,
  // Do NOT emit a full-screen /offline blocker fallback — serve cached app shell routes instead.
  cacheOnFrontEndNav: false,
  aggressiveFrontEndNavCaching: false,
  cacheStartUrl: false,
  workboxOptions: {
    skipWaiting: true,
    clientsClaim: true,
    cleanupOutdatedCaches: true,
    runtimeCaching: [
      // 1. Super Admin routes & APIs MUST remain strictly online-only.
      {
        urlPattern: ({ url }) =>
          url.pathname === "/super-admin" ||
          url.pathname.startsWith("/super-admin/") ||
          url.pathname.startsWith("/api/super-admin"),
        handler: "NetworkOnly",
      },
      // 2. All API routes bypass Workbox cache (offline reads/writes belong in tenant-scoped Dexie).
      {
        urlPattern: ({ url }) => url.pathname.startsWith("/api/"),
        handler: "NetworkOnly",
      },
      // 3. Supabase auth / REST / storage calls must never be cached by the Service Worker.
      {
        urlPattern: ({ url }) =>
          url.hostname.endsWith(".supabase.co") ||
          url.hostname.endsWith(".supabase.in"),
        handler: "NetworkOnly",
      },
      // 4. Next.js hashed static JS/CSS chunks — immutable & safe to CacheFirst.
      {
        urlPattern: ({ url, sameOrigin }) =>
          sameOrigin && url.pathname.startsWith("/_next/static/"),
        handler: "CacheFirst",
        options: {
          cacheName: "nz-next-static",
          expiration: {
            maxEntries: 256,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      // 5. Fonts (Google Fonts CSS/WOFF2 & local fonts).
      {
        urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
        handler: "CacheFirst",
        options: {
          cacheName: "nz-google-fonts",
          expiration: {
            maxEntries: 32,
            maxAgeSeconds: 365 * 24 * 60 * 60,
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      {
        urlPattern: ({ url, sameOrigin }) =>
          sameOrigin && /\.(?:woff|woff2|ttf|otf|eot)$/i.test(url.pathname),
        handler: "CacheFirst",
        options: {
          cacheName: "nz-local-fonts",
          expiration: {
            maxEntries: 32,
            maxAgeSeconds: 365 * 24 * 60 * 60,
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      // 6. Other same-origin JS/CSS assets.
      {
        urlPattern: ({ url, sameOrigin }) =>
          sameOrigin &&
          !url.pathname.startsWith("/sw.js") &&
          !url.pathname.startsWith("/workbox-") &&
          /\.(?:js|css)$/i.test(url.pathname),
        handler: "StaleWhileRevalidate",
        options: {
          cacheName: "nz-static-assets",
          expiration: {
            maxEntries: 100,
            maxAgeSeconds: 7 * 24 * 60 * 60,
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      // 7. Static icons & images.
      {
        urlPattern: ({ url, sameOrigin }) =>
          sameOrigin &&
          (url.pathname.startsWith("/icons/") ||
            /\.(?:png|jpg|jpeg|svg|gif|webp|ico)$/i.test(url.pathname)),
        handler: "StaleWhileRevalidate",
        options: {
          cacheName: "nz-static-images",
          expiration: {
            maxEntries: 80,
            maxAgeSeconds: 30 * 24 * 60 * 60,
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      // 8. Manifest & TWA verification metadata.
      {
        urlPattern: ({ url, sameOrigin }) =>
          sameOrigin &&
          (url.pathname === "/manifest.webmanifest" ||
            url.pathname === "/manifest.json" ||
            url.pathname === "/.well-known/assetlinks.json"),
        handler: "StaleWhileRevalidate",
        options: {
          cacheName: "nz-app-shell",
          expiration: {
            maxEntries: 16,
            maxAgeSeconds: 7 * 24 * 60 * 60,
          },
          cacheableResponse: { statuses: [0, 200] },
        },
      },
      // 9. App shell & non-Super-Admin navigation requests:
      //    NetworkFirst caches real app pages (`nz-app-pages`, wiped on logout!).
      //    Offline: serves the cached route directly (or falls back to a cached
      //    app shell route like /dashboard, /dashboard/students, /dashboard/fees,
      //    /teacher, /teacher/attendance, or /login) — NEVER a full-screen offline blocker.
      {
        urlPattern: ({ request, url, sameOrigin }) =>
          sameOrigin &&
          request.mode === "navigate" &&
          url.pathname !== "/super-admin" &&
          !url.pathname.startsWith("/super-admin/"),
        handler: "NetworkFirst",
        options: {
          cacheName: "nz-app-pages",
          networkTimeoutSeconds: 4,
          expiration: {
            maxEntries: 32,
            maxAgeSeconds: 7 * 24 * 60 * 60,
          },
          cacheableResponse: { statuses: [200] },
          plugins: [
            {
              handlerDidError: async ({ request }) => {
                const pageCache = await caches.open("nz-app-pages");
                const exact = await pageCache.match(request, {
                  ignoreSearch: true,
                });
                if (exact) return exact;

                const reqPath = new URL(request.url).pathname;
                const candidates = reqPath.startsWith("/teacher")
                  ? ["/teacher/attendance", "/teacher", "/login"]
                  : reqPath.startsWith("/dashboard")
                    ? [
                        "/dashboard/students",
                        "/dashboard/fees",
                        "/dashboard",
                        "/login",
                      ]
                    : ["/dashboard", "/teacher", "/login"];

                for (const fallbackPath of candidates) {
                  const cached = await pageCache.match(fallbackPath, {
                    ignoreSearch: true,
                  });
                  if (cached) return cached;
                }
                return Response.error();
              },
            },
          ],
        },
      },
    ],
  },
});

const nextConfig: NextConfig = {
  // Enable standalone server output ONLY for Electron desktop builds so Vercel stays unaffected.
  ...(process.env.BUILD_TARGET === "electron"
    ? { output: "standalone" as const }
    : {}),
  async headers() {
    return [
      {
        source: "/.well-known/assetlinks.json",
        headers: [
          {
            key: "Content-Type",
            value: "application/json; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=3600",
          },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Content-Type",
            value: "application/javascript; charset=utf-8",
          },
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
          {
            key: "Service-Worker-Allowed",
            value: "/",
          },
        ],
      },
    ];
  },
};

export default withPWA(nextConfig);
