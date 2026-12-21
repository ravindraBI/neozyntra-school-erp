// NeoZyntra School ERP — Network-First Service Worker
// NEVER caches /api/** or authenticated HTML responses so live school data stays fresh.

self.addEventListener("install", (event) => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  // Skip cross-origin, API calls, and Next internals
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req).catch(
        () =>
          new Response(
            `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline — NeoZyntra School ERP</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0B1120;color:#F8FAFC;font-family:system-ui,-apple-system,sans-serif;padding:24px;text-align:center}.card{max-width:340px;background:#111827;border:1px solid #1F2937;border-radius:20px;padding:28px}h1{font-size:18px;margin:0 0 8px}p{font-size:13px;color:#94A3B8;margin:0 0 18px}button{background:#4F46E5;color:#fff;border:0;border-radius:12px;padding:10px 18px;font-weight:600;cursor:pointer}</style></head><body><div class="card"><h1>You're Offline</h1><p>Please check your internet connection to sync live school data.</p><button onclick="location.reload()">Try Again</button></div></body></html>`,
            {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            }
          )
      )
    );
  }
});
