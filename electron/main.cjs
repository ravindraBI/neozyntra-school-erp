const { app, BrowserWindow, shell, dialog } = require("electron");
const { spawn, execFile } = require("node:child_process");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const path = require("node:path");

const DEV_URL = "http://localhost:3000";
const PREFERRED_PROD_PORT = 3456;
const SERVER_READY_TIMEOUT_MS = 45000;
const MAX_LOAD_RETRIES = 15;
const LOAD_RETRY_DELAY_MS = 1000;

let mainWindow = null;
let serverProcess = null;
let serverStderrTail = [];
let retryTimer = null;
let isShuttingDown = false;

const isDev = !app.isPackaged && process.env.ELECTRON_PROD_TEST !== "1";

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  try {
    const content = fs.readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (key) out[key] = val;
    }
  } catch {
    // Ignore unreadable env file safely
  }
  return out;
}

function tryListenPort(port, host = "localhost") {
  return new Promise((resolve) => {
    const tester = net.createServer();
    tester.once("error", () => resolve(null));
    tester.once("listening", () => {
      const addr = tester.address();
      const chosenPort = typeof addr === "object" && addr ? addr.port : port;
      tester.close(() => resolve(chosenPort));
    });
    tester.listen(port, host);
  });
}

async function findAvailablePort(preferredPort) {
  const preferred = await tryListenPort(preferredPort, "localhost");
  if (preferred !== null) return preferred;
  const fallback = await tryListenPort(0, "localhost");
  if (fallback !== null) return fallback;
  return preferredPort;
}

function pingServer(url, timeoutMs = 10000) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      res.resume();
      resolve(res.statusCode >= 200 && res.statusCode < 500);
    });
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

async function waitForServer(healthUrl, timeoutMs = SERVER_READY_TIMEOUT_MS) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (isShuttingDown) return false;
    if (serverProcess && serverProcess.exitCode !== null) {
      const detail = serverStderrTail.length
        ? `\n\n${serverStderrTail.join("\n")}`
        : "";
      throw new Error(
        `Embedded Next.js server exited early with code ${serverProcess.exitCode}.${detail}`
      );
    }
    const ok = await pingServer(healthUrl);
    if (ok) return true;
    await new Promise((r) => setTimeout(r, 250));
  }
  return false;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildStatusPageUrl({
  title,
  message,
  url,
  errorCode,
  errorDescription,
  showRetryButton,
}) {
  const safeTitle = escapeHtml(title);
  const safeMessage = escapeHtml(message);
  const safeUrl = escapeHtml(url);
  const safeCode = escapeHtml(errorCode);
  const safeDesc = escapeHtml(errorDescription);
  const retryHref = escapeHtml(url);

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #0B1120;
      color: #E2E8F0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      padding: 24px;
    }
    .card {
      width: 100%;
      max-width: 560px;
      background: #111827;
      border: 1px solid #1E293B;
      border-radius: 12px;
      padding: 28px;
      box-shadow: 0 20px 45px rgba(0, 0, 0, 0.45);
    }
    h1 { margin: 0 0 10px; font-size: 20px; font-weight: 600; color: #F8FAFC; }
    p { margin: 0 0 16px; font-size: 14px; line-height: 1.5; color: #94A3B8; }
    .meta {
      background: #0F172A;
      border: 1px solid #1E293B;
      border-radius: 8px;
      padding: 12px 14px;
      font-family: Consolas, "Courier New", monospace;
      font-size: 12px;
      line-height: 1.6;
      color: #CBD5E1;
      word-break: break-all;
      margin-bottom: 18px;
    }
    .label { color: #64748B; }
    .btn {
      display: inline-block;
      background: #4F46E5;
      color: #FFFFFF;
      text-decoration: none;
      font-size: 14px;
      font-weight: 500;
      padding: 9px 18px;
      border-radius: 8px;
    }
    .btn:hover { background: #4338CA; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${safeTitle}</h1>
    <p>${safeMessage}</p>
    <div class="meta">
      <div><span class="label">URL:</span> ${safeUrl}</div>
      <div><span class="label">Code:</span> ${safeCode}</div>
      <div><span class="label">Error:</span> ${safeDesc}</div>
    </div>
    ${showRetryButton ? `<a class="btn" href="${retryHref}">Retry Now</a>` : ""}
  </div>
</body>
</html>`;

  return `data:text/html;charset=utf-8,${encodeURIComponent(html)}`;
}

function clearRetryTimer() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function resolveStandaloneDir() {
  if (app.isPackaged) {
    return path.join(process.resourcesPath, "standalone");
  }
  return path.join(__dirname, "..", "electron-dist", "standalone");
}

function startEmbeddedServer(port) {
  const standaloneDir = resolveStandaloneDir();
  const serverScript = path.join(standaloneDir, "server.js");
  if (!fs.existsSync(serverScript)) {
    throw new Error(`Bundled Next.js server not found at: ${serverScript}`);
  }

  // Note: NEXT_PUBLIC_* vars are inlined at build time by scripts/build-electron-win.mjs.
  // Optional server-only runtime overrides can be placed in Electron userData (never bundled).
  const userDataEnv = parseEnvFile(
    path.join(app.getPath("userData"), ".env.local")
  );
  const localStandaloneEnv = parseEnvFile(
    path.join(standaloneDir, ".env.local")
  );

  const childEnv = {
    ...localStandaloneEnv,
    ...userDataEnv,
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    NODE_ENV: "production",
    HOSTNAME: "localhost",
    PORT: String(port),
  };

  serverStderrTail = [];
  serverProcess = spawn(process.execPath, [serverScript], {
    cwd: standaloneDir,
    env: childEnv,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  serverProcess.stdout?.on("data", (chunk) => {
    if (process.env.ELECTRON_DEBUG === "1") {
      process.stdout.write(`[next] ${chunk}`);
    }
  });
  serverProcess.stderr?.on("data", (chunk) => {
    const text = String(chunk);
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length) {
      serverStderrTail.push(...lines);
      if (serverStderrTail.length > 15) {
        serverStderrTail = serverStderrTail.slice(-15);
      }
    }
    if (process.env.ELECTRON_DEBUG === "1") {
      process.stderr.write(`[next-err] ${text}`);
    }
  });
  serverProcess.on("exit", () => {
    serverProcess = null;
  });

  return serverProcess;
}

function stopEmbeddedServer() {
  if (!serverProcess) return;
  const proc = serverProcess;
  const pid = proc.pid;
  serverProcess = null;

  if (!pid || proc.exitCode !== null) return;

  if (process.platform === "win32") {
    try {
      execFile(
        "taskkill",
        ["/PID", String(pid), "/T", "/F"],
        { windowsHide: true },
        () => {}
      );
    } catch {
      try {
        proc.kill();
      } catch {
        // Ignore
      }
    }
  } else {
    try {
      proc.kill("SIGTERM");
    } catch {
      // Ignore
    }
  }
}

function createWindow(startUrl) {
  const iconPath = app.isPackaged
    ? path.join(process.resourcesPath, "standalone", "public", "icons", "icon-512.png")
    : path.join(__dirname, "..", "public", "icons", "icon-512.png");

  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: "NeoZyntra School ERP",
    backgroundColor: "#0B1120",
    autoHideMenuBar: true,
    show: false,
    ...(fs.existsSync(iconPath) ? { icon: iconPath } : {}),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Open external links (WhatsApp, payment links, docs) in the system browser.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://localhost:") || url.startsWith("http://127.0.0.1:")) {
      return { action: "allow" };
    }
    shell.openExternal(url).catch(() => {});
    return { action: "deny" };
  });

  let retryCount = 0;

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.webContents.on("will-navigate", (_event, targetUrl) => {
    if (targetUrl.startsWith(startUrl)) {
      retryCount = 0;
      clearRetryTimer();
    }
  });

  mainWindow.webContents.on("did-finish-load", () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const currentUrl = mainWindow.webContents.getURL();
    if (!currentUrl.startsWith("data:")) {
      retryCount = 0;
      clearRetryTimer();
    }
    if (!mainWindow.isVisible()) {
      mainWindow.show();
    }
  });

  mainWindow.webContents.on(
    "did-fail-load",
    (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || isShuttingDown || !mainWindow || mainWindow.isDestroyed()) {
        return;
      }
      // Ignore ERR_ABORTED (-3), which occurs during normal redirects/cancellations.
      if (errorCode === -3) {
        return;
      }
      if (validatedURL && validatedURL.startsWith("data:")) {
        return;
      }

      clearRetryTimer();
      const targetUrl = validatedURL || startUrl;

      if (!mainWindow.isVisible()) {
        mainWindow.show();
      }

      if (retryCount < MAX_LOAD_RETRIES) {
        retryCount += 1;
        const statusUrl = buildStatusPageUrl({
          title: "Starting NeoZyntra School ERP...",
          message: `Connection failed. Retrying in 1 second (attempt ${retryCount} of ${MAX_LOAD_RETRIES}).`,
          url: targetUrl,
          errorCode,
          errorDescription: errorDescription || "Unknown load error",
          showRetryButton: false,
        });
        void mainWindow.loadURL(statusUrl);
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (!isShuttingDown && mainWindow && !mainWindow.isDestroyed()) {
            void mainWindow.loadURL(startUrl);
          }
        }, LOAD_RETRY_DELAY_MS);
        return;
      }

      const errorUrl = buildStatusPageUrl({
        title: "Unable to load NeoZyntra School ERP",
        message: `Stopped after ${MAX_LOAD_RETRIES} attempts. Verify the local server is running and click Retry Now.`,
        url: targetUrl,
        errorCode,
        errorDescription: errorDescription || "Unknown load error",
        showRetryButton: true,
      });
      void mainWindow.loadURL(errorUrl);
    }
  );

  mainWindow.on("closed", () => {
    clearRetryTimer();
    mainWindow = null;
  });

  void mainWindow.loadURL(startUrl);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    try {
      if (isDev) {
        createWindow(DEV_URL);
        return;
      }

      const port = await findAvailablePort(PREFERRED_PROD_PORT);
      startEmbeddedServer(port);

      // Probe static manifest endpoint so startup succeeds instantly even completely offline.
      const ready = await waitForServer(
        `http://localhost:${port}/manifest.webmanifest`
      );
      if (!ready) {
        throw new Error(
          `Timed out waiting for local server on http://localhost:${port}.`
        );
      }

      createWindow(`http://localhost:${port}`);
    } catch (err) {
      stopEmbeddedServer();
      dialog.showErrorBox(
        "NeoZyntra School ERP — Startup Error",
        err instanceof Error ? err.message : String(err)
      );
      app.quit();
    }
  });

  app.on("window-all-closed", () => {
    isShuttingDown = true;
    clearRetryTimer();
    stopEmbeddedServer();
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("before-quit", () => {
    isShuttingDown = true;
    clearRetryTimer();
    stopEmbeddedServer();
  });

  app.on("will-quit", () => {
    isShuttingDown = true;
    clearRetryTimer();
    stopEmbeddedServer();
  });

  process.on("SIGINT", () => {
    isShuttingDown = true;
    stopEmbeddedServer();
    process.exit(0);
  });

  process.on("SIGTERM", () => {
    isShuttingDown = true;
    stopEmbeddedServer();
    process.exit(0);
  });
}
