#!/usr/bin/env node
/**
 * Cross-platform builder for NeoZyntra School ERP Windows Desktop App (.exe).
 *
 * Steps:
 *  1. Loads ONLY public Supabase keys (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY)
 *     from `.env.local` (or process.env) and runs `next build` with BUILD_TARGET=electron.
 *     Explicitly excludes SUPABASE_SERVICE_ROLE_KEY so it is never inlined or bundled.
 *  2. Stages `.next/standalone`, `.next/static`, and `public` into `electron-dist/standalone`.
 *  3. Recursively strips any `.env*` files from the staged bundle and verifies secret hygiene.
 *  4. Runs `electron-builder --win nsis` (unless `--stage-only` is passed).
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const stageOnly = process.argv.includes("--stage-only");
const rootDir = process.cwd();
const standaloneSrc = path.join(rootDir, ".next", "standalone");
const staticSrc = path.join(rootDir, ".next", "static");
const publicSrc = path.join(rootDir, "public");
const stageDir = path.join(rootDir, "electron-dist", "standalone");

const REQUIRED_PUBLIC_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
];

function parseEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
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
  return out;
}

function stripEnvFilesRecursive(dir) {
  let removed = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      removed += stripEnvFilesRecursive(fullPath);
    } else if (entry.name === ".env" || entry.name.startsWith(".env.")) {
      fs.rmSync(fullPath, { force: true });
      console.log(`  Removed ${path.relative(stageDir, fullPath)} from staged bundle.`);
      removed += 1;
    }
  }
  return removed;
}

function dirContainsSecret(dir, needle) {
  if (!needle || needle.length < 16) return false;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dirContainsSecret(fullPath, needle)) return true;
    } else if (/\.(js|mjs|cjs|json|html|css|txt|map)$/i.test(entry.name)) {
      const text = fs.readFileSync(fullPath, "utf8");
      if (text.includes(needle)) return true;
    }
  }
  return false;
}

function run(command, args, env = process.env) {
  const res = spawnSync(command, args, {
    cwd: rootDir,
    env,
    stdio: "inherit",
    shell: process.platform === "win32",
  });
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

console.log("[electron-build] 1/4 Loading public Supabase env & running Next.js build (BUILD_TARGET=electron)...");
const envLocal = parseEnvFile(path.join(rootDir, ".env.local"));
const envBase = parseEnvFile(path.join(rootDir, ".env"));
const serviceRoleSecretToGuard =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  envLocal.SUPABASE_SERVICE_ROLE_KEY ||
  envBase.SUPABASE_SERVICE_ROLE_KEY ||
  "";

const buildEnv = {
  ...process.env,
  BUILD_TARGET: "electron",
};

// Explicitly load ONLY allowed NEXT_PUBLIC_* keys for build-time inlining.
for (const key of REQUIRED_PUBLIC_KEYS) {
  const value = (process.env[key] || envLocal[key] || envBase[key] || "").trim();
  if (!value) {
    console.error(
      `[electron-build] ERROR: Missing required ${key}. Set it in .env.local or environment before running electron:build:win.`
    );
    process.exit(1);
  }
  buildEnv[key] = value;
}

// Never expose SUPABASE_SERVICE_ROLE_KEY to the Electron build environment.
delete buildEnv.SUPABASE_SERVICE_ROLE_KEY;

console.log(
  `  Public env status: NEXT_PUBLIC_SUPABASE_URL=set, NEXT_PUBLIC_SUPABASE_ANON_KEY=set, SUPABASE_SERVICE_ROLE_KEY=excluded`
);

// Clear stale .next/types first so removed routes never break type validation.
fs.rmSync(path.join(rootDir, ".next", "types"), { recursive: true, force: true });
run("npx", ["next", "build"], buildEnv);

console.log("[electron-build] 2/4 Staging standalone bundle + static + public...");
if (!fs.existsSync(path.join(standaloneSrc, "server.js"))) {
  console.error("[electron-build] ERROR: .next/standalone/server.js not found.");
  process.exit(1);
}
if (!fs.existsSync(staticSrc)) {
  console.error("[electron-build] ERROR: .next/static not found.");
  process.exit(1);
}

fs.rmSync(stageDir, { recursive: true, force: true });
fs.mkdirSync(path.dirname(stageDir), { recursive: true });
fs.cpSync(standaloneSrc, stageDir, { recursive: true, dereference: true });

const stageStaticDest = path.join(stageDir, ".next", "static");
fs.mkdirSync(path.dirname(stageStaticDest), { recursive: true });
fs.cpSync(staticSrc, stageStaticDest, { recursive: true, dereference: true });

const stagePublicDest = path.join(stageDir, "public");
fs.cpSync(publicSrc, stagePublicDest, { recursive: true, dereference: true });

console.log("[electron-build] 3/4 Security hygiene — stripping bundled .env* files & checking secret isolation...");
stripEnvFilesRecursive(stageDir);

if (dirContainsSecret(path.join(stageDir, ".next"), serviceRoleSecretToGuard)) {
  console.error(
    "[electron-build] ERROR: Detected SUPABASE_SERVICE_ROLE_KEY value in staged .next output! Aborting."
  );
  process.exit(1);
}

const missingInlined = REQUIRED_PUBLIC_KEYS.filter(
  (key) => !dirContainsSecret(path.join(stageDir, ".next", "static"), buildEnv[key])
);
if (missingInlined.length > 0) {
  console.warn(
    `[electron-build] WARNING: Missing in .next/static client bundles: ${missingInlined.join(", ")}`
  );
} else {
  console.log(
    "  Verified NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY are inlined in client bundles."
  );
}
console.log("  Verified SUPABASE_SERVICE_ROLE_KEY is absent from staged .next output.");

// Sanity check required assets
for (const rel of ["server.js", ".next/static", "public/sw.js", "public/icons/icon-512.png"]) {
  if (!fs.existsSync(path.join(stageDir, rel))) {
    console.error(`[electron-build] ERROR: Missing required staged asset: ${rel}`);
    process.exit(1);
  }
}

if (stageOnly) {
  console.log("[electron-build] Stage complete (--stage-only). Output:", stageDir);
  process.exit(0);
}

console.log("[electron-build] 4/4 Packaging Windows NSIS installer (.exe) via electron-builder...");
run("npx", ["electron-builder", "--win", "nsis"]);

console.log("[electron-build] Done! Installer saved under ./release/");
console.log(
  "[electron-build] Note: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY were inlined at build time. SUPABASE_SERVICE_ROLE_KEY and .env* files were excluded."
);
