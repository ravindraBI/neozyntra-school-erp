#!/usr/bin/env node
/**
 * NeoZyntra School ERP — Legacy Google Apps Script (.xlsx) -> Supabase Migration CLI
 *
 * SAFETY & PRIVACY RULES:
 *  - Loads .env.local automatically (never prints secret values).
 *  - NEVER prints student/parent/staff personal data (names, phones, IDs, bank nos, addresses).
 *  - Defaults to --dry-run (writes ZERO rows to Supabase).
 *  - --commit executes batched inserts/upserts (300/batch; 500/batch for attendance).
 *  - --wipe-target ONLY works with --commit AND --confirm-wipe=<EXACT_SCHOOL_CODE>.
 *    Strictly deletes ONLY rows belonging to the target school_id.
 *
 * Usage:
 *   node scripts/migrate-legacy-xlsx.mjs --file=tmp-import/school-data.xlsx --school-code=23260510416
 *   node scripts/migrate-legacy-xlsx.mjs --file=tmp-import/school-data.xlsx --school-code=23260510416 --dry-run
 *   node scripts/migrate-legacy-xlsx.mjs --file=tmp-import/school-data.xlsx --school-code=23260510416 --commit
 *   node scripts/migrate-legacy-xlsx.mjs --file=tmp-import/school-data.xlsx --school-code=23260510416 --commit --wipe-target --confirm-wipe=23260510416
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import XLSX from "xlsx";

// ============================================================================
// 1. CLI ARGUMENTS & .env.local LOADER
// ============================================================================

function parseArgs(argv) {
  const opts = {
    file: "tmp-import/school-data.xlsx",
    schoolCode: "",
    commit: false,
    dryRun: true,
    wipeTarget: false,
    confirmWipe: "",
    sessionName: "", // optional override; defaults to current active session in Supabase
  };

  for (const arg of argv.slice(2)) {
    if (arg === "--commit") {
      opts.commit = true;
      opts.dryRun = false;
    } else if (arg === "--dry-run") {
      opts.dryRun = true;
      opts.commit = false;
    } else if (arg === "--wipe-target") {
      opts.wipeTarget = true;
    } else if (arg.startsWith("--file=")) {
      opts.file = arg.slice("--file=".length).trim();
    } else if (arg.startsWith("--school-code=")) {
      opts.schoolCode = arg.slice("--school-code=".length).trim();
    } else if (arg.startsWith("--confirm-wipe=")) {
      opts.confirmWipe = arg.slice("--confirm-wipe=".length).trim();
    } else if (arg.startsWith("--session=")) {
      opts.sessionName = arg.slice("--session=".length).trim();
    } else if (arg === "--help" || arg === "-h") {
      console.log(`Usage:
  node scripts/migrate-legacy-xlsx.mjs --file=<path.xlsx> --school-code=<CODE> [--dry-run | --commit]
  Optional:
    --session=<YYYY-YYYY>      Target academic session name (defaults to school's is_current session)
    --wipe-target              Reset target school's migrated tables before committing
    --confirm-wipe=<CODE>      Must match --school-code exactly when using --wipe-target`);
      process.exit(0);
    } else {
      console.error(`[ERROR] Unknown argument: ${arg}`);
      process.exit(1);
    }
  }

  // Guard against accidental angle-bracket wrapping like --school-code=< 23260510416>
  opts.schoolCode = opts.schoolCode.replace(/^[<\s]+|[>\s]+$/g, "");
  opts.confirmWipe = opts.confirmWipe.replace(/^[<\s]+|[>\s]+$/g, "");

  if (!opts.schoolCode) {
    console.error("[ERROR] --school-code=<TARGET_SCHOOL_CODE> is required.");
    process.exit(1);
  }
  if (opts.wipeTarget && !opts.commit) {
    console.error("[ERROR] --wipe-target can ONLY be used with --commit.");
    process.exit(1);
  }
  if (opts.wipeTarget && opts.confirmWipe !== opts.schoolCode) {
    console.error(
      "[ERROR] --wipe-target requires --confirm-wipe=<EXACT_SCHOOL_CODE> matching --school-code."
    );
    process.exit(1);
  }
  return opts;
}

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, "utf8");
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

function resolveWorkbookPath(requestedPath) {
  const abs = path.resolve(process.cwd(), requestedPath);
  if (fs.existsSync(abs)) return abs;
  const doubleExt = `${abs}.xlsx`;
  if (!requestedPath.endsWith(".xlsx.xlsx") && fs.existsSync(doubleExt)) {
    console.log(
      `[INFO] File not found at "${requestedPath}"; resolved double-extension workbook "${requestedPath}.xlsx".`
    );
    return doubleExt;
  }
  console.error(`[ERROR] Workbook file not found: "${requestedPath}"`);
  process.exit(1);
}

// ============================================================================
// 2. PRIVACY-SAFE ERROR SANITIZER & NORMALIZATION HELPERS
// ============================================================================

/** Strips possible personal values from Postgres/PostgREST error messages. */
function sanitizeError(err) {
  if (!err) return "Unknown error";
  const raw = typeof err === "string" ? err : err.message || String(err);
  return raw
    .replace(/Key\s*\([^)]+\)=\([^)]*\)/gi, "Key([redacted])=([redacted])")
    .replace(/detail:\s*.*$/gim, "detail: [redacted]")
    .replace(/"[^"]{4,}"/g, '"[redacted]"')
    .slice(0, 300);
}

function isTruthyFlag(val) {
  if (val === true || val === 1) return true;
  const s = String(val ?? "").trim().toLowerCase();
  return s === "1" || s === "true" || s === "yes" || s === "y";
}

function isDeletedRow(row) {
  return isTruthyFlag(row?.IsDeleted);
}

function isBlankRow(row) {
  return Object.values(row).every((v) => String(v ?? "").trim() === "");
}

function cleanStr(val, maxLen = 500) {
  if (val === null || val === undefined) return null;
  let s = String(val).replace(/\r\n/g, "\n").trim();
  if (!s) return null;
  if (maxLen > 0 && s.length > maxLen) s = s.slice(0, maxLen).trim();
  return s || null;
}

/**
 * Strips Excel scientific notation (e.g., 1.2345E+11) and trailing .0 on numeric IDs.
 */
function normalizeIdString(val, maxLen = 60) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return null;
    if (Math.abs(val) < 1e20) {
      return BigInt(Math.round(val)).toString().slice(0, maxLen);
    }
    return String(val).trim().slice(0, maxLen);
  }
  let s = String(val).trim();
  if (!s) return null;
  // Scientific notation string like "3.45678E+11"
  if (/^[+-]?\d+(\.\d+)?[eE][+-]?\d+$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n) && Math.abs(n) < 1e20) {
      return BigInt(Math.round(n)).toString().slice(0, maxLen);
    }
  }
  // Trailing decimal .0 / .00
  if (/^\d+\.0+$/.test(s)) {
    s = s.replace(/\.0+$/, "");
  }
  return s.slice(0, maxLen) || null;
}

function normalizeLegacyKey(val) {
  const s = normalizeIdString(val, 80);
  return s ? s.trim() : "";
}

/**
 * Normalizes dates from Excel serial numbers, DD/MM/YYYY, DD-MM-YYYY, YYYY-MM-DD,
 * and ISO timestamps into clean YYYY-MM-DD or null.
 */
function normalizeDate(val) {
  if (val === null || val === undefined || val === "") return null;

  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = String(val.getUTCMonth() + 1).padStart(2, "0");
    const d = String(val.getUTCDate()).padStart(2, "0");
    return y >= 1900 && y <= 2100 ? `${y}-${m}-${d}` : null;
  }

  // Excel serial number (numeric or numeric string)
  const asStr = String(val).trim();
  if (!asStr) return null;

  if (/^\d+(\.\d+)?$/.test(asStr)) {
    const serial = Number(asStr);
    if (serial > 1000 && serial < 100000) {
      // Excel epoch 1899-12-30 UTC (handles Excel 1900 leap year bug)
      const utcMs = Math.round((serial - 25569) * 86400 * 1000);
      const dt = new Date(utcMs);
      if (!Number.isNaN(dt.getTime())) {
        const y = dt.getUTCFullYear();
        const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
        const d = String(dt.getUTCDate()).padStart(2, "0");
        if (y >= 1900 && y <= 2100) return `${y}-${m}-${d}`;
      }
    }
    return null;
  }

  // ISO date or timestamp: YYYY-MM-DD...
  let m = asStr.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    return validateYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // YYYY/MM/DD
  m = asStr.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (m) {
    return validateYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY (Indian default)
  m = asStr.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/);
  if (m) {
    return validateYmd(Number(m[3]), Number(m[2]), Number(m[1]));
  }

  // DD/MM/YY or DD-MM-YY
  m = asStr.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2})$/);
  if (m) {
    const yy = Number(m[3]);
    const yyyy = yy <= 35 ? 2000 + yy : 1900 + yy;
    return validateYmd(yyyy, Number(m[2]), Number(m[1]));
  }

  // Fallback JS Date parse for formats like "14 Aug 2015"
  const parsed = new Date(asStr);
  if (!Number.isNaN(parsed.getTime())) {
    const y = parsed.getUTCFullYear();
    const mo = parsed.getUTCMonth() + 1;
    const d = parsed.getUTCDate();
    return validateYmd(y, mo, d);
  }

  return null;
}

function validateYmd(y, m, d) {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (
    dt.getUTCFullYear() !== y ||
    dt.getUTCMonth() + 1 !== m ||
    dt.getUTCDate() !== d
  ) {
    return null;
  }
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

function normalizeTime(val) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number" && val >= 0 && val < 1) {
    const totalMins = Math.round(val * 24 * 60);
    const h = Math.floor(totalMins / 60) % 24;
    const m = totalMins % 60;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`;
  }
  const s = String(val).trim();
  let match = s.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (match) {
    let h = Number(match[1]);
    const m = Number(match[2]);
    const sec = Number(match[3] || 0);
    const ap = match[4]?.toUpperCase();
    if (ap === "PM" && h < 12) h += 12;
    if (ap === "AM" && h === 12) h = 0;
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59 && sec >= 0 && sec <= 59) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    }
  }
  return null;
}

/**
 * Extracts clean 10-digit Indian phone numbers from a cell.
 * Strips +91, spaces, dashes, decimal .0.
 * If multiple numbers exist in one cell, returns { primary, secondary }.
 */
function normalizePhones(raw) {
  if (raw === null || raw === undefined || raw === "") {
    return { primary: null, secondary: null };
  }
  // Handle single numeric cell with trailing .0 or scientific notation
  let text;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    text = BigInt(Math.round(raw)).toString();
  } else {
    text = String(raw).trim().replace(/\.0+\b/g, "");
  }
  if (!text) return { primary: null, secondary: null };

  // Split common separators first
  const parts = text.split(/[\/,;|\n]+|\s+and\s+|\s+or\s+/i);
  const found = [];

  for (const part of parts) {
    const digits = part.replace(/\D/g, "");
    if (!digits) continue;
    if (digits.length === 10) {
      found.push(digits);
    } else if (digits.length === 11 && digits.startsWith("0")) {
      found.push(digits.slice(1));
    } else if (digits.length === 12 && digits.startsWith("91")) {
      found.push(digits.slice(2));
    } else if (digits.length === 13 && digits.startsWith("091")) {
      found.push(digits.slice(3));
    } else if (digits.length >= 20) {
      // Two numbers concatenated without separator
      const matches = digits.match(/(?:91)?[6-9]\d{9}/g) || [];
      for (const mm of matches) {
        found.push(mm.slice(-10));
      }
    } else if (digits.length > 10) {
      found.push(digits.slice(-10));
    }
  }

  // Deduplicate keeping order
  const unique = [];
  for (const p of found) {
    if (/^\d{10}$/.test(p) && !unique.includes(p)) unique.push(p);
  }
  return {
    primary: unique[0] || null,
    secondary: unique[1] || null,
  };
}

function roundCurrency(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(v * 100) / 100;
}

function toNum(val, fallback = 0) {
  if (val === null || val === undefined || val === "") return fallback;
  const n = Number(String(val).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : fallback;
}

function normalizeSlipNo(val) {
  const s = normalizeIdString(val, 40);
  if (!s) return null;
  const cleaned = s.toUpperCase().replace(/\s+/g, "");
  return cleaned || null;
}

function normalizeGender(val) {
  const s = String(val ?? "").trim().toLowerCase();
  if (!s) return null;
  if (s === "male" || s === "m" || s === "boy") return "Male";
  if (s === "female" || s === "f" || s === "girl" || s === "femlae") return "Female";
  if (s === "other" || s === "transgender") return "Other";
  return null;
}

function normalizeStudentStatus(val) {
  const s = String(val ?? "").trim().toLowerCase();
  if (s === "transferred" || s === "tc_issued" || s === "tc") return "tc_issued";
  if (s === "discontinued" || s === "left" || s === "dropped") return "discontinued";
  if (s === "alumni" || s === "graduated" || s === "passed_out") return "alumni";
  return "active";
}

function normalizeWorkingDays(raw) {
  if (!raw) return null;
  const map = {
    mon: "Mon",
    monday: "Mon",
    tue: "Tue",
    tuesday: "Tue",
    wed: "Wed",
    wednesday: "Wed",
    thu: "Thu",
    thursday: "Thu",
    fri: "Fri",
    friday: "Fri",
    sat: "Sat",
    saturday: "Sat",
    sun: "Sun",
    sunday: "Sun",
  };
  const order = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const picked = new Set();
  for (const token of String(raw).split(/[,\s;/|]+/)) {
    const k = token.trim().toLowerCase();
    if (map[k]) picked.add(map[k]);
  }
  const res = order.filter((d) => picked.has(d));
  return res.length > 0 ? res : null;
}

function normalizeDayOfWeek(val) {
  if (typeof val === "number" && val >= 1 && val <= 6) return Math.round(val);
  const s = String(val ?? "").trim().toLowerCase();
  const map = {
    "1": 1, mon: 1, monday: 1,
    "2": 2, tue: 2, tuesday: 2,
    "3": 3, wed: 3, wednesday: 3,
    "4": 4, thu: 4, thursday: 4,
    "5": 5, fri: 5, friday: 5,
    "6": 6, sat: 6, saturday: 6,
  };
  return map[s] ?? null;
}

function normalizeAttendanceStatus(val) {
  const s = String(val ?? "").trim().toLowerCase();
  if (s === "present" || s === "p") return "present";
  if (s === "absent" || s === "a" || s === "ab") return "absent";
  if (s === "late" || s === "l") return "late";
  if (s === "half_day" || s === "halfday" || s === "hd" || s === "half day") return "half_day";
  if (s === "leave" || s === "lv" || s === "ml" || s === "excused") return "leave";
  return null;
}

function dateToIndianWords(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [yStr, mStr, dStr] = isoDate.split("-");
  const day = Number(dStr);
  const month = Number(mStr);
  const year = Number(yStr);
  const ordinals = [
    "", "FIRST", "SECOND", "THIRD", "FOURTH", "FIFTH", "SIXTH", "SEVENTH", "EIGHTH",
    "NINTH", "TENTH", "ELEVENTH", "TWELFTH", "THIRTEENTH", "FOURTEENTH", "FIFTEENTH",
    "SIXTEENTH", "SEVENTEENTH", "EIGHTEENTH", "NINETEENTH", "TWENTIETH",
    "TWENTY FIRST", "TWENTY SECOND", "TWENTY THIRD", "TWENTY FOURTH", "TWENTY FIFTH",
    "TWENTY SIXTH", "TWENTY SEVENTH", "TWENTY EIGHTH", "TWENTY NINTH", "THIRTIETH",
    "THIRTY FIRST",
  ];
  const months = [
    "", "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
    "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
  ];
  const ones = ["", "ONE", "TWO", "THREE", "FOUR", "FIVE", "SIX", "SEVEN", "EIGHT", "NINE",
    "TEN", "ELEVEN", "TWELVE", "THIRTEEN", "FOURTEEN", "FIFTEEN", "SIXTEEN",
    "SEVENTEEN", "EIGHTEEN", "NINETEEN"];
  const tens = ["", "", "TWENTY", "THIRTY", "FORTY", "FIFTY", "SIXTY", "SEVENTY", "EIGHTY", "NINETY"];
  const numWords = (n) => {
    if (n === 0) return "";
    if (n < 20) return ones[n];
    if (n < 100) return `${tens[Math.floor(n / 10)]}${n % 10 ? " " + ones[n % 10] : ""}`;
    if (n < 1000) return `${ones[Math.floor(n / 100)]} HUNDRED${n % 100 ? " " + numWords(n % 100) : ""}`;
    if (n < 10000) return `${ones[Math.floor(n / 1000)]} THOUSAND${n % 1000 ? " " + numWords(n % 1000) : ""}`;
    return String(n);
  };
  if (!ordinals[day] || !months[month]) return null;
  return `${ordinals[day]} ${months[month]} ${numWords(year)}`.trim();
}

function getGradeRankFromName(name) {
  const lower = String(name || "").toLowerCase().trim();
  if (/pre[\s-]*nur|play/.test(lower)) return 0;
  if (/nurs/.test(lower)) return 1;
  if (/lkg|kg[\s-]*1|jr/.test(lower)) return 2;
  if (/ukg|kg[\s-]*2|sr/.test(lower)) return 3;
  const m = lower.match(/(\d{1,2})/);
  if (m) return 10 + Number(m[1]);
  return 99;
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

// ============================================================================
// 3. SUPABASE BATCH HELPERS
// ============================================================================

async function batchInsert(supabase, table, rows, chunkSize = 300, label = table) {
  if (rows.length === 0) return 0;
  let inserted = 0;
  const chunks = chunkArray(rows, chunkSize);
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const { error } = await supabase.from(table).insert(chunk);
    if (error) {
      throw new Error(
        `[${label}] batch ${i + 1}/${chunks.length} insert failed (${error.code || "ERR"}): ${sanitizeError(error)}`
      );
    }
    inserted += chunk.length;
  }
  return inserted;
}

async function batchUpsert(supabase, table, rows, onConflict, chunkSize = 300, label = table) {
  if (rows.length === 0) return 0;
  let saved = 0;
  const chunks = chunkArray(rows, chunkSize);
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const { error } = await supabase
      .from(table)
      .upsert(chunk, { onConflict });
    if (error) {
      throw new Error(
        `[${label}] batch ${i + 1}/${chunks.length} upsert failed (${error.code || "ERR"}): ${sanitizeError(error)}`
      );
    }
    saved += chunk.length;
  }
  return saved;
}

async function fetchAllBySchool(supabase, table, schoolId, columns, extraEq = null) {
  const pageSize = 1000;
  const out = [];
  for (let from = 0; ; from += pageSize) {
    let q = supabase.from(table).select(columns).eq("school_id", schoolId);
    if (extraEq) {
      for (const [k, v] of Object.entries(extraEq)) {
        q = q.eq(k, v);
      }
    }
    const { data, error } = await q.range(from, from + pageSize - 1);
    if (error) throw new Error(`Failed reading ${table}: ${sanitizeError(error)}`);
    if (!data || data.length === 0) break;
    out.push(...data);
    if (data.length < pageSize) break;
  }
  return out;
}

// Reverse FK dependency order for --wipe-target (ONLY target school_id!)
const WIPE_TABLES_ORDER = [
  "fee_refunds",
  "fee_transaction_items",
  "fee_transactions",
  "student_fee_dues",
  "fee_concessions",
  "fee_structures",
  "fee_heads",
  "exam_marks",
  "exam_schedules",
  "exams",
  "student_attendance",
  "staff_attendance",
  "substitutions",
  "timetable_entries",
  "daily_logbooks",
  "lesson_plans",
  "tc_records",
  "discipline_records",
  "conduct_records",
  "student_activities",
  "ptm_bookings",
  "ptm_slots",
  "parent_ptm_bookings",
  "admission_applications",
  "account_transactions",
  "complaints",
  "helpdesk_tickets",
  "notices",
  "school_calendar",
  "asset_maintenance",
  "assets",
  "stock_transactions",
  "stock_items",
  "teacher_assignments",
  "student_enrollments",
  "students",
  "families",
  "subjects",
  "classes",
  "teachers",
  "school_periods",
];

async function wipeTargetSchool(supabase, schoolId) {
  console.log(`\n[WIPE] Resetting migrated tables for target school_id=${schoolId} ...`);
  for (const tbl of WIPE_TABLES_ORDER) {
    const { error } = await supabase.from(tbl).delete().eq("school_id", schoolId);
    if (error) {
      throw new Error(`[WIPE] Failed on ${tbl}: ${sanitizeError(error)}`);
    }
  }
  console.log(`[WIPE] Complete (${WIPE_TABLES_ORDER.length} school-scoped tables cleared).`);
}

// ============================================================================
// 4. SHEET CLASSIFICATION & TRACKING
// ============================================================================

const EXPLICIT_SKIP_SHEETS = new Map([
  ["Legacy_Family_Fees", "Legacy wide spreadsheet backup (superseded by Family_Fee_Ledger)"],
  ["Legacy_Slip_Register", "Legacy slip register backup (superseded by Fee_Transactions)"],
  ["Logs", "Legacy Apps Script system logs"],
  ["Fee_Payments", "Non-canonical/superseded receipt tab (canonical sheet is Fee_Transactions)"],
  ["Master_Timetable", "Superseded by day-expanded Timetable sheet (6 days × 137 slots)"],
  ["STU", "Unstructured backup copy of Students"],
  ["pare", "Unstructured backup copy of Parents"],
  ["शीट5", "Headerless scratch/export copy of Marks"],
  ["शीट9", "Empty scratch sheet"],
  ["Missing_Parents_Report", "Derived report tab (not source data)"],
  ["Fee_Dues", "Legacy empty dues tab (rebuilt cleanly from Family_Fee_Ledger)"],
]);

// ============================================================================
// 5. MAIN MIGRATION PIPELINE
// ============================================================================

async function main() {
  const opts = parseArgs(process.argv);
  loadEnvLocal();

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) {
    console.error("[ERROR] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in environment / .env.local.");
    process.exit(1);
  }

  const workbookPath = resolveWorkbookPath(opts.file);
  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Lookup target school and active academic session (abort immediately if missing)
  const { data: school, error: schoolErr } = await supabase
    .from("schools")
    .select("id, school_code, subscription_status")
    .eq("school_code", opts.schoolCode)
    .maybeSingle();

  if (schoolErr) {
    console.error(`[ERROR] Failed looking up school_code: ${sanitizeError(schoolErr)}`);
    process.exit(1);
  }
  if (!school) {
    console.error(`[ERROR] Target school_code="${opts.schoolCode}" not found in public.schools. Aborting.`);
    process.exit(1);
  }

  const schoolId = school.id;
  let sessionQuery = supabase
    .from("academic_sessions")
    .select("id, name, start_date, end_date, is_current")
    .eq("school_id", schoolId);
  if (opts.sessionName) {
    sessionQuery = sessionQuery.eq("name", opts.sessionName);
  } else {
    sessionQuery = sessionQuery.order("is_current", { ascending: false }).order("start_date", { ascending: false }).limit(1);
  }
  const { data: sessionRows, error: sessErr } = await sessionQuery;
  if (sessErr || !sessionRows || sessionRows.length === 0) {
    console.error(`[ERROR] No target academic session found for school_code="${opts.schoolCode}". Aborting.`);
    process.exit(1);
  }
  const session = sessionRows[0];
  const sessionId = session.id;
  const targetYear = session.name; // e.g. "2026-2027"

  console.log("=".repeat(88));
  console.log("NEOZYNTRA SCHOOL ERP — LEGACY XLSX MIGRATION REPORT");
  console.log("=".repeat(88));
  console.log(`Mode             : ${opts.commit ? "COMMIT (LIVE WRITE)" : "DRY-RUN (NO DB WRITES)"}`);
  console.log(`Wipe Target      : ${opts.wipeTarget ? "YES (confirmed)" : "NO"}`);
  console.log(`Workbook         : ${path.relative(process.cwd(), workbookPath)}`);
  console.log(`Target School    : code=${school.school_code} | id=${schoolId} | status=${school.subscription_status}`);
  console.log(`Target Session   : ${session.name} | id=${sessionId} (${session.start_date} to ${session.end_date})`);
  console.log(`Privacy Mode     : STRICT (zero PII logged; anonymized counts & row indices only)`);
  console.log("=".repeat(88));

  // Read workbook
  const wb = XLSX.readFile(workbookPath, { cellDates: false });
  const sheetRowsMap = new Map();
  for (const name of wb.SheetNames) {
    const ws = wb.Sheets[name];
    if (!ws || !ws["!ref"]) {
      sheetRowsMap.set(name, []);
    } else {
      const rows = XLSX.utils.sheet_to_json(ws, { defval: "", blankrows: false });
      sheetRowsMap.set(name, rows);
    }
  }
  const getSheet = (name) => sheetRowsMap.get(name) || [];

  // Track report structures
  const sheetStatus = new Map(); // sheetName -> { status: 'MAPPED'|'SKIPPED', target: '', reason: '' }
  const summaryRows = []; // { sheet, target, total, valid, skipped, warnings }
  const warnings = []; // Anonymized warning strings ONLY!
  const addWarn = (msg) => warnings.push(msg);
  const recordSummary = (sheet, target, total, valid, skipped, warnCount, reason = "") => {
    summaryRows.push({ sheet, target, total, valid, skipped, warnings: warnCount });
    sheetStatus.set(sheet, { status: "MAPPED", target, reason });
  };
  const markSkipped = (sheet, reason) => {
    sheetStatus.set(sheet, { status: "SKIPPED", target: "—", reason });
  };

  for (const name of wb.SheetNames) {
    if (EXPLICIT_SKIP_SHEETS.has(name)) {
      markSkipped(name, EXPLICIT_SKIP_SHEETS.get(name));
    }
  }

  // UUID helpers (fresh UUIDs for new entities; deterministic per-run inside Maps)
  const uuid = () => crypto.randomUUID();
  const teacherMap = new Map(); // legacyUserID -> uuid
  const classMap = new Map(); // legacyClassID -> uuid
  const subjectMap = new Map(); // legacySubjectID -> uuid
  const subjectByNameMap = new Map(); // UPPER_NAME -> uuid
  const familyMap = new Map(); // legacyParentID -> uuid
  const familyByPhoneMap = new Map(); // 10-digit phone -> uuid
  const studentMap = new Map(); // legacyStudentID -> uuid
  const examMap = new Map(); // legacyExamID -> uuid
  const periodMap = new Map(); // legacyPeriodID -> uuid
  const teachingPeriodBySeq = new Map(); // 1..N (non-break order) -> uuid
  const feeHeadMap = new Map(); // normalized category key -> uuid

  // Existing DB preload when committing WITHOUT wipe (to avoid clobbering/breaking uniques)
  let existingSettings = null;
  const existingPeriodByNum = new Map();
  const existingTeacherByEmp = new Map();
  const existingClassByKey = new Map();
  const existingSubjectByName = new Map();
  const existingFamilyByCode = new Map();
  const existingStudentByAdm = new Map();
  const existingExamByType = new Map();
  const existingFeeHeadByName = new Map();
  const existingSlipsInDb = new Set();

  if (opts.commit && opts.wipeTarget) {
    await wipeTargetSchool(supabase, schoolId);
  }

  // Always read school_settings non-destructively (read-only)
  {
    const { data: ssRow } = await supabase
      .from("school_settings")
      .select("id, school_id, udise_code, short_name, school_start_time, school_end_time, working_days")
      .eq("school_id", schoolId)
      .maybeSingle();
    existingSettings = ssRow || null;
  }

  if (opts.commit && !opts.wipeTarget) {
    const [pDb, tDb, cDb, sDb, fDb, stDb, eDb, fhDb, txDb] = await Promise.all([
      fetchAllBySchool(supabase, "school_periods", schoolId, "id, period_number, is_break"),
      fetchAllBySchool(supabase, "teachers", schoolId, "id, emp_code"),
      fetchAllBySchool(supabase, "classes", schoolId, "id, name, section"),
      fetchAllBySchool(supabase, "subjects", schoolId, "id, name"),
      fetchAllBySchool(supabase, "families", schoolId, "id, family_code"),
      fetchAllBySchool(supabase, "students", schoolId, "id, admission_no"),
      fetchAllBySchool(supabase, "exams", schoolId, "id, name, exam_type", { academic_session_id: sessionId }),
      fetchAllBySchool(supabase, "fee_heads", schoolId, "id, name"),
      fetchAllBySchool(supabase, "fee_transactions", schoolId, "physical_slip_no, status"),
    ]);
    for (const r of pDb) existingPeriodByNum.set(Number(r.period_number), r.id);
    for (const r of tDb) existingTeacherByEmp.set(String(r.emp_code).trim().toUpperCase(), r.id);
    for (const r of cDb) existingClassByKey.set(`${String(r.name).trim().toLowerCase()}|${String(r.section).trim().toLowerCase()}`, r.id);
    for (const r of sDb) existingSubjectByName.set(String(r.name).trim().toUpperCase(), r.id);
    for (const r of fDb) existingFamilyByCode.set(String(r.family_code).trim().toUpperCase(), r.id);
    for (const r of stDb) existingStudentByAdm.set(String(r.admission_no).trim().toUpperCase(), r.id);
    for (const r of eDb) existingExamByType.set(String(r.exam_type).trim().toLowerCase(), r.id);
    for (const r of fhDb) existingFeeHeadByName.set(String(r.name).trim().toUpperCase(), r.id);
    for (const r of txDb) {
      if (r.status !== "cancelled" && r.physical_slip_no) {
        const norm = normalizeSlipNo(r.physical_slip_no);
        if (norm) existingSlipsInDb.add(norm);
      }
    }
  }

  // --------------------------------------------------------------------------
  // STEP 1: School_Settings & School_Periods
  // --------------------------------------------------------------------------
  const settingsRows = getSheet("School_Settings");
  let settingsPatch = null;
  let settingsSkipped = 0;
  if (settingsRows.length > 0) {
    const sr = settingsRows[0];
    const patch = {};
    const shortName = cleanStr(sr.SchoolShortName, 30);
    const udise = normalizeIdString(sr.UDISECode ?? sr.UdiseCode ?? sr.UDISE, 20);
    const wDays = normalizeWorkingDays(sr.WorkingDays);
    if (shortName && !existingSettings?.short_name) patch.short_name = shortName;
    if (udise && !existingSettings?.udise_code) patch.udise_code = udise;
    if (wDays && (!existingSettings?.working_days || existingSettings.working_days.length === 0)) {
      patch.working_days = wDays;
    }
    if (Object.keys(patch).length > 0) {
      settingsPatch = patch;
    }
    recordSummary("School_Settings", "school_settings", settingsRows.length, settingsPatch ? 1 : 0, settingsSkipped, 0, "Non-destructive fill of empty fields");
  }

  const periodRowsRaw = getSheet("School_Periods");
  const periodInserts = [];
  let pSkipped = 0;
  let pWarn = 0;
  const activePeriodsSorted = [];
  for (let i = 0; i < periodRowsRaw.length; i++) {
    const r = periodRowsRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      pSkipped++;
      continue;
    }
    const legacyId = normalizeLegacyKey(r.ID);
    const pNum = Math.round(toNum(r.PeriodNumber, i + 1));
    const startTime = normalizeTime(r.StartTime);
    const endTime = normalizeTime(r.EndTime);
    if (!startTime || !endTime || endTime <= startTime) {
      pWarn++;
      pSkipped++;
      addWarn(`School_Periods Row #${i + 2}: invalid StartTime/EndTime, skipped.`);
      continue;
    }
    const isBreak = isTruthyFlag(r.IsBreak);
    const label = cleanStr(r.Label, 60) || (isBreak ? "Break" : `Period ${pNum}`);
    const id = existingPeriodByNum.get(pNum) || uuid();
    if (legacyId) periodMap.set(legacyId, id);
    activePeriodsSorted.push({ id, pNum, isBreak, startTime, endTime });
    if (!existingPeriodByNum.has(pNum)) {
      periodInserts.push({
        id,
        school_id: schoolId,
        wing: "All",
        period_number: pNum,
        name: label,
        start_time: startTime,
        end_time: endTime,
        is_break: isBreak,
        is_active: true,
      });
    }
  }
  activePeriodsSorted.sort((a, b) => a.pNum - b.pNum);
  // Map sequential non-break periods 1..N so Timetable.PeriodNumber=5 never hits lunch break!
  let seqIdx = 1;
  for (const ap of activePeriodsSorted) {
    if (!ap.isBreak) {
      teachingPeriodBySeq.set(seqIdx, ap.id);
      seqIdx++;
    }
  }
  // If settings start/end time empty, derive from first/last active period
  if (activePeriodsSorted.length > 0 && settingsPatch === null) settingsPatch = {};
  if (activePeriodsSorted.length > 0) {
    if (!existingSettings?.school_start_time) {
      settingsPatch.school_start_time = activePeriodsSorted[0].startTime;
    }
    if (!existingSettings?.school_end_time) {
      settingsPatch.school_end_time = activePeriodsSorted[activePeriodsSorted.length - 1].endTime;
    }
  }
  if (periodRowsRaw.length > 0) {
    recordSummary("School_Periods", "school_periods", periodRowsRaw.length, activePeriodsSorted.length, pSkipped, pWarn, "Active periods; break-aware teachingPeriodMap");
  }

  // --------------------------------------------------------------------------
  // STEP 2: Users -> teachers (teacher/admin ONLY; NO fake auth accounts)
  // --------------------------------------------------------------------------
  const usersRaw = getSheet("Users");
  const teacherInserts = [];
  const usedEmpCodes = new Set(existingTeacherByEmp.keys());
  let uSkipped = 0;
  let uWarn = 0;
  for (let i = 0; i < usersRaw.length; i++) {
    const r = usersRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      uSkipped++;
      continue;
    }
    const role = String(r.Role ?? "").trim().toLowerCase();
    if (role !== "teacher" && role !== "admin" && role !== "staff") {
      uSkipped++; // exclude parent/student accounts
      continue;
    }
    const legacyId = normalizeLegacyKey(r.ID);
    const fullName = cleanStr(r.FullName, 120);
    if (!fullName) {
      uSkipped++;
      uWarn++;
      addWarn(`Users Row #${i + 2}: missing FullName, skipped.`);
      continue;
    }
    let empCode = cleanStr(r.EmployeeCode, 30)?.toUpperCase() || `EMP-${legacyId || i + 1}`;
    if (!existingTeacherByEmp.has(empCode) && usedEmpCodes.has(empCode)) {
      empCode = `${empCode}-${legacyId || i + 1}`.slice(0, 30);
      uWarn++;
    }
    usedEmpCodes.add(empCode);
    const phones = normalizePhones(r.Mobile);
    if (!phones.primary) {
      uWarn++;
      addWarn(`Users Row #${i + 2}: missing valid 10-digit Mobile; defaulted to 0000000000.`);
    }
    const id = existingTeacherByEmp.get(empCode) || uuid();
    if (legacyId) teacherMap.set(legacyId, id);
    if (!existingTeacherByEmp.has(empCode)) {
      teacherInserts.push({
        id,
        school_id: schoolId,
        user_profile_id: null, // NEVER auto-create fake auth accounts
        emp_code: empCode,
        full_name: fullName,
        email: cleanStr(r.Email, 160),
        phone: phones.primary || "0000000000",
        designation: role === "admin" ? "Admin" : "Teacher",
        specialization: cleanStr(r.Specialization, 120),
        joining_date: normalizeDate(r.JoiningDate),
        is_active: String(r.Status ?? "active").trim().toLowerCase() !== "inactive",
        photo_url: cleanStr(r.ProfilePhoto, 500),
        address: cleanStr(r.Address, 300),
      });
    }
  }
  if (usersRaw.length > 0) {
    recordSummary("Users", "teachers", usersRaw.length, teacherMap.size, uSkipped, uWarn, "Teaching/admin staff only (no fake auth users)");
  }

  // --------------------------------------------------------------------------
  // STEP 3: Classes, Subjects & Teacher_Assignments
  // --------------------------------------------------------------------------
  const classesRaw = getSheet("Classes");
  const classInserts = [];
  const classTeacherLinks = [];
  const usedClassKeys = new Set(existingClassByKey.keys());
  let cSkipped = 0;
  let cWarn = 0;
  for (let i = 0; i < classesRaw.length; i++) {
    const r = classesRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      cSkipped++;
      continue;
    }
    const legacyId = normalizeLegacyKey(r.ID);
    const name = cleanStr(r.ClassName, 60);
    const section = cleanStr(r.Section, 20) || "A";
    if (!name) {
      cSkipped++;
      cWarn++;
      continue;
    }
    const key = `${name.toLowerCase()}|${section.toLowerCase()}`;
    const existingId = existingClassByKey.get(key);
    if (!existingId && usedClassKeys.has(key)) {
      cSkipped++;
      cWarn++;
      addWarn(`Classes Row #${i + 2}: duplicate (ClassName, Section), skipped.`);
      continue;
    }
    usedClassKeys.add(key);
    const id = existingId || uuid();
    if (legacyId) classMap.set(legacyId, id);
    const gradeOrderRaw = toNum(r.GradeLevel, 0);
    const displayOrder = gradeOrderRaw > 0 ? Math.round(gradeOrderRaw) : getGradeRankFromName(name);
    if (!existingId) {
      classInserts.push({
        id,
        school_id: schoolId,
        name,
        section,
        wing: cleanStr(r.CurriculumStage || r.Shift, 60) || "General",
        room_no: cleanStr(r.RoomNumber, 40),
        display_order: displayOrder,
        is_active: r.IsActive === "" ? true : isTruthyFlag(r.IsActive),
      });
    }
    const ctLegacyId = normalizeLegacyKey(r.ClassTeacherID);
    if (ctLegacyId && teacherMap.has(ctLegacyId)) {
      classTeacherLinks.push({ teacherId: teacherMap.get(ctLegacyId), classId: id });
    }
  }
  if (classesRaw.length > 0) {
    recordSummary("Classes", "classes", classesRaw.length, classMap.size, cSkipped, cWarn, "Mapped ClassTeacherID -> teacher_assignments");
  }

  // Subjects: dedupe case-insensitively by SubjectName (live UNIQUE(school_id, name))
  // Also preserve IDs of deleted subjects ONLY if referenced by Marks / Timetable / TA!
  const subjectsRaw = getSheet("Subjects");
  const marksRaw = getSheet("Marks");
  const timetableRaw = getSheet("Timetable");
  const taRaw = getSheet("Teacher_Assignments");

  const referencedSubjectIds = new Set();
  for (const m of marksRaw) {
    const sid = normalizeLegacyKey(m.SubjectID);
    if (sid) referencedSubjectIds.add(sid);
  }
  for (const t of timetableRaw) {
    const sid = normalizeLegacyKey(t.SubjectID);
    if (sid) referencedSubjectIds.add(sid);
  }
  for (const a of taRaw) {
    const sid = normalizeLegacyKey(a.SubjectID);
    if (sid) referencedSubjectIds.add(sid);
  }

  const subjectInserts = [];
  let subSkipped = 0;
  let subWarn = 0;
  let subDeletedKept = 0;
  const ensureSubject = (canonicalName, meta = {}) => {
    const upper = canonicalName.trim().toUpperCase();
    if (existingSubjectByName.has(upper)) {
      const exId = existingSubjectByName.get(upper);
      subjectByNameMap.set(upper, exId);
      return exId;
    }
    if (subjectByNameMap.has(upper)) return subjectByNameMap.get(upper);
    const id = uuid();
    subjectByNameMap.set(upper, id);
    subjectInserts.push({
      id,
      school_id: schoolId,
      name: canonicalName.trim().slice(0, 80),
      code: cleanStr(meta.code, 20),
      has_practical: Boolean(meta.hasPractical),
      is_active: meta.isActive !== false,
      include_in_total: meta.includeInTotal !== false,
      include_in_percentage: meta.includeInPercentage !== false,
      include_in_result: meta.includeInResult !== false,
    });
    return id;
  };

  // Pass 1: active subjects
  for (const r of subjectsRaw) {
    if (isBlankRow(r) || isDeletedRow(r)) continue;
    const legacyId = normalizeLegacyKey(r.ID);
    const name = cleanStr(r.SubjectName, 80);
    if (!name) {
      subSkipped++;
      continue;
    }
    const hasPractical =
      toNum(r.PracticalMaxMarks, 0) > 0 ||
      ["both", "practical"].includes(String(r.SubjectType ?? "").trim().toLowerCase());
    const id = ensureSubject(name, {
      code: r.SubjectCode,
      hasPractical,
      isActive: r.IsActive === "" ? true : isTruthyFlag(r.IsActive),
      includeInTotal: r.IncludeInTotal === "" || r.IncludeInTotal === undefined ? true : isTruthyFlag(r.IncludeInTotal),
      includeInPercentage: r.IncludeInPercentage === "" || r.IncludeInPercentage === undefined ? true : isTruthyFlag(r.IncludeInPercentage),
      includeInResult: r.IncludeInResult === "" || r.IncludeInResult === undefined ? true : isTruthyFlag(r.IncludeInResult),
    });
    if (legacyId) subjectMap.set(legacyId, id);
  }
  // Pass 2: deleted subjects referenced by historical Marks/Timetable/TA
  for (const r of subjectsRaw) {
    if (isBlankRow(r) || !isDeletedRow(r)) continue;
    const legacyId = normalizeLegacyKey(r.ID);
    if (!legacyId || !referencedSubjectIds.has(legacyId)) {
      subSkipped++;
      continue;
    }
    const name = cleanStr(r.SubjectName, 80);
    if (!name) {
      subSkipped++;
      continue;
    }
    const upper = name.toUpperCase();
    const alreadyActive = subjectByNameMap.has(upper) || existingSubjectByName.has(upper);
    const id = ensureSubject(name, {
      code: r.SubjectCode,
      hasPractical: toNum(r.PracticalMaxMarks, 0) > 0,
      isActive: alreadyActive ? true : false,
    });
    subjectMap.set(legacyId, id);
    subDeletedKept++;
  }
  if (subDeletedKept > 0) {
    subWarn += subDeletedKept;
    addWarn(`Subjects: mapped ${subDeletedKept} soft-deleted subject rows referenced by historical Marks/Timetable/TA.`);
  }
  // Auto-create GAMES subject if Timetable has blank SubjectID rows (EntryType='game')
  const needsGamesSubject = timetableRaw.some(
    (t) => !isBlankRow(t) && !isDeletedRow(t) && !normalizeLegacyKey(t.SubjectID)
  );
  let gamesSubjectId = null;
  if (needsGamesSubject) {
    gamesSubjectId = ensureSubject("GAMES", {
      code: "GM",
      hasPractical: false,
      isActive: true,
      includeInTotal: false,
      includeInPercentage: false,
      includeInResult: false,
    });
  }
  if (subjectsRaw.length > 0) {
    recordSummary(
      "Subjects",
      "subjects",
      subjectsRaw.length,
      subjectInserts.length + existingSubjectByName.size,
      subSkipped,
      subWarn,
      `Deduplicated to ${subjectByNameMap.size} unique subjects (${subjectMap.size} legacy IDs mapped)`
    );
  }

  // Teacher_Assignments (dedupe by teacher_id, class_id, subject_id ?? NULL)
  const taInserts = [];
  const taKeySet = new Set();
  let taSkipped = 0;
  let taWarn = 0;
  for (let i = 0; i < taRaw.length; i++) {
    const r = taRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      taSkipped++;
      continue;
    }
    const tId = teacherMap.get(normalizeLegacyKey(r.TeacherID));
    const cId = classMap.get(normalizeLegacyKey(r.ClassID));
    const rawSubKey = normalizeLegacyKey(r.SubjectID);
    const sId = rawSubKey ? subjectMap.get(rawSubKey) || null : null;
    if (!tId || !cId || (rawSubKey && !sId)) {
      taSkipped++;
      taWarn++;
      continue;
    }
    const k = `${tId}|${cId}|${sId || "NULL"}`;
    if (taKeySet.has(k)) {
      taSkipped++;
      continue;
    }
    taKeySet.add(k);
    taInserts.push({
      school_id: schoolId,
      academic_session_id: sessionId,
      teacher_id: tId,
      class_id: cId,
      subject_id: sId,
      is_class_teacher: isTruthyFlag(r.IsClassTeacher),
    });
  }
  // Ensure Classes.ClassTeacherID rows are represented with is_class_teacher = true
  for (const link of classTeacherLinks) {
    const k = `${link.teacherId}|${link.classId}|NULL`;
    const hasCtAlready = taInserts.some(
      (x) => x.teacher_id === link.teacherId && x.class_id === link.classId && x.is_class_teacher
    );
    if (!hasCtAlready && !taKeySet.has(k)) {
      taKeySet.add(k);
      taInserts.push({
        school_id: schoolId,
        academic_session_id: sessionId,
        teacher_id: link.teacherId,
        class_id: link.classId,
        subject_id: null,
        is_class_teacher: true,
      });
    }
  }
  if (taRaw.length > 0) {
    recordSummary("Teacher_Assignments", "teacher_assignments", taRaw.length, taInserts.length, taSkipped, taWarn, "Active session assignments + class teachers");
  }

  // --------------------------------------------------------------------------
  // STEP 4: Parents + Family_Fee_Ledger + Fee_Concessions -> families
  // --------------------------------------------------------------------------
  const parentsRaw = getSheet("Parents");
  const fflRaw = getSheet("Family_Fee_Ledger");
  const fcRaw = getSheet("Fee_Concessions");

  // Index Family_Fee_Ledger for target academic session (e.g., 2026-2027)
  const fflByParent = new Map();
  let fflOtherYears = 0;
  let fflSkipped = 0;
  for (const r of fflRaw) {
    if (isBlankRow(r)) {
      fflSkipped++;
      continue;
    }
    const yr = String(r.AcademicYear ?? "").trim();
    if (yr && yr !== targetYear) {
      fflOtherYears++;
      continue;
    }
    const pid = normalizeLegacyKey(r.ParentID);
    if (!pid) {
      fflSkipped++;
      continue;
    }
    fflByParent.set(pid, r);
  }

  // Index Fee_Concessions for target session by ParentID
  const concessionsByParent = new Map();
  for (const r of fcRaw) {
    if (isBlankRow(r) || isDeletedRow(r)) continue;
    const yr = String(r.AcademicYear ?? "").trim();
    if (yr && yr !== targetYear) continue;
    const status = String(r.Status ?? "approved").trim().toLowerCase();
    if (status === "rejected" || status === "cancelled") continue;
    const pid = normalizeLegacyKey(r.ParentID);
    if (!pid) continue;
    const arr = concessionsByParent.get(pid) || [];
    arr.push(r);
    concessionsByParent.set(pid, arr);
  }

  const familyInserts = [];
  const familyRecordById = new Map(); // uuid -> mutable family object
  const familyLegacyIdByUuid = new Map();
  let pFamSkipped = 0;
  let pFamWarn = 0;
  let pBlankPhone = 0;
  let pDupPhone = 0;
  const seenParentPhones = new Set();

  for (let i = 0; i < parentsRaw.length; i++) {
    const r = parentsRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      pFamSkipped++;
      continue;
    }
    const legacyId = normalizeLegacyKey(r.ID);
    const fullName = cleanStr(r.FullName, 120) || "Parent";
    const ph = normalizePhones(r.Mobile);
    const wa = normalizePhones(r.WhatsAppNumber);
    const ffl = legacyId ? fflByParent.get(legacyId) : null;
    const fflPh = ffl ? normalizePhones(ffl.Mobile) : { primary: null, secondary: null };
    const fflWa = ffl ? normalizePhones(ffl.WhatsAppNumber) : { primary: null, secondary: null };

    const validPrimaryPhone = ph.primary || fflPh.primary || wa.primary || fflWa.primary || null;
    const hasValidPhone = Boolean(validPrimaryPhone);
    if (!hasValidPhone) pBlankPhone++;
    // Never share "0000000000" across missing-phone families; disable portal login safely.
    const primaryPhone = validPrimaryPhone || `MISSING-${legacyId || `AUTO-${i + 1}`}`.slice(0, 40);
    const whatsappNumber = hasValidPhone ? (wa.primary || fflWa.primary || ph.secondary || null) : null;
    const altPhone = hasValidPhone ? (ph.secondary || (wa.primary && wa.primary !== primaryPhone ? wa.primary : null)) : null;

    // Deduplicate only if legacyId is blank and phone already exists
    if (!legacyId && hasValidPhone && familyByPhoneMap.has(primaryPhone)) {
      pFamSkipped++;
      pDupPhone++;
      continue;
    }
    if (hasValidPhone) {
      if (seenParentPhones.has(primaryPhone)) pDupPhone++;
      seenParentPhones.add(primaryPhone);
    }

    const familyCode = `FAM-${legacyId || `AUTO-${i + 1}`}`.slice(0, 40);
    const id = existingFamilyByCode.get(familyCode.toUpperCase()) || uuid();

    const oldFeesArrears = Math.max(0, roundCurrency(toNum(ffl?.OldFeesArrears, 0)));
    const oldArrearsPaidRaw = Math.max(0, roundCurrency(toNum(ffl?.OldFeesCleared, 0)));
    const oldArrearsPaid = Math.min(oldFeesArrears, oldArrearsPaidRaw);
    if (oldArrearsPaidRaw > oldFeesArrears + 0.01) pFamWarn++;

    const concessionAmount = Math.max(0, roundCurrency(toNum(ffl?.TotalConcession, 0)));
    const pConcs = legacyId ? concessionsByParent.get(legacyId) || [] : [];
    const reasonParts = [
      ...new Set(
        pConcs
          .map((c) => cleanStr(c.Reason || c.ConcessionType, 120))
          .filter(Boolean)
      ),
    ];
    const concessionReason =
      reasonParts.length > 0
        ? reasonParts.join("; ").slice(0, 250)
        : concessionAmount > 0
          ? "Legacy fee concession"
          : null;

    const relation = String(r.Relation ?? "").trim().toLowerCase();
    const fatherName = relation === "mother" ? (cleanStr(ffl?.FamilyName, 120) || fullName) : fullName;
    const motherName = relation === "mother" ? fullName : null;
    const incomeVal = toNum(r.AnnualIncome, NaN);
    const annualIncome = Number.isFinite(incomeVal) && incomeVal > 0 ? roundCurrency(incomeVal) : null;

    const famObj = {
      id,
      school_id: schoolId,
      family_code: familyCode,
      father_name: fatherName,
      mother_name: motherName,
      primary_phone: primaryPhone,
      alt_phone: altPhone,
      whatsapp_number: whatsappNumber,
      address: cleanStr(r.Address || ffl?.Address, 300),
      village: cleanStr(r.City, 120),
      email: cleanStr(r.Email, 160),
      father_occupation: cleanStr(r.Occupation, 120),
      annual_income: annualIncome,
      old_fees_arrears: oldFeesArrears,
      old_arrears_paid: oldArrearsPaid,
      concession_amount: concessionAmount,
      concession_reason: concessionReason,
      notes: cleanStr(ffl?.Notes, 300),
      portal_enabled: hasValidPhone,
    };

    if (legacyId) familyMap.set(legacyId, id);
    if (hasValidPhone && !familyByPhoneMap.has(primaryPhone)) {
      familyByPhoneMap.set(primaryPhone, id);
    }
    familyRecordById.set(id, famObj);
    if (legacyId) familyLegacyIdByUuid.set(id, legacyId);
    if (!existingFamilyByCode.has(familyCode.toUpperCase())) {
      familyInserts.push(famObj);
    }
  }

  if (pBlankPhone > 0) {
    pFamWarn += pBlankPhone;
    addWarn(`Parents: ${pBlankPhone} active rows had blank/invalid Mobile (assigned unique MISSING-<LegacyParentID>, portal_enabled=false).`);
  }
  if (pDupPhone > 0) {
    addWarn(`Parents: ${pDupPhone} active rows share a duplicate 10-digit Mobile (kept separate by unique ParentID).`);
  }
  if (parentsRaw.length > 0) {
    recordSummary("Parents", "families", parentsRaw.length, familyRecordById.size, pFamSkipped, pFamWarn, "Merged with Family_Fee_Ledger & Fee_Concessions");
  }

  // --------------------------------------------------------------------------
  // STEP 5: Students + Parent_Students -> students + student_enrollments
  // --------------------------------------------------------------------------
  const psRaw = getSheet("Parent_Students");
  const studentToLegacyParent = new Map();
  let psSkipped = 0;
  for (const r of psRaw) {
    if (isBlankRow(r)) {
      psSkipped++;
      continue;
    }
    const sid = normalizeLegacyKey(r.StudentID);
    const pid = normalizeLegacyKey(r.ParentID);
    if (!sid || !pid) {
      psSkipped++;
      continue;
    }
    if (!studentToLegacyParent.has(sid) || isTruthyFlag(r.IsPrimaryContact)) {
      studentToLegacyParent.set(sid, pid);
    }
  }

  const MAPPED_STUDENT_COLS = new Set([
    "ID", "AdmissionNumber", "FirstName", "MiddleName", "LastName", "Gender",
    "DateOfBirth", "BloodGroup", "AadhaarNumber", "Mobile", "AddressLine",
    "FatherName", "FatherMobile", "MotherName", "MotherMobile", "GuardianMobile",
    "AdmissionDate", "ClassID", "RollNumber", "Category", "Religion",
    "PreviousSchool", "TransportRequired", "TransportRoute", "MedicalNotes",
    "PhotoURL", "LoginPasswordHash", "Status", "IsDeleted", "CreatedAt",
    "UpdatedAt", "Nationality", "HouseName", "ConcessionPercent", "ApaarID",
    "SamagraID", "ScholarNo", "NameAsPerAadhar", "PenNo", "FamilySamagraID",
    "AccountHolderName", "AccountNumber", "IFSCCode", "BankName", "Caste",
    "PrevSchoolContactNo", "__EMPTY", "__EMPTY_1",
  ]);

  const studentsRaw = getSheet("Students");
  const studentInserts = [];
  const enrollmentInserts = [];
  const autoFamiliesCreated = [];
  const activeStudentIds = new Set();
  const deletedStudentIds = new Set();
  const studentDobByUuid = new Map();
  const studentClassByUuid = new Map();
  const studentsByFamilyUuid = new Map(); // family_uuid -> [student_uuid]
  const usedAdmNos = new Set(existingStudentByAdm.keys());

  let stuSkipped = 0;
  let stuWarn = 0;
  let stuBadDob = 0;
  let stuFallbackPhone = 0;
  let stuOrphanAutoFam = 0;
  let stuPhoneMatchedFam = 0;

  for (let i = 0; i < studentsRaw.length; i++) {
    const r = studentsRaw[i];
    if (isBlankRow(r)) {
      stuSkipped++;
      continue;
    }
    const legacyId = normalizeLegacyKey(r.ID);
    if (isDeletedRow(r)) {
      stuSkipped++;
      if (legacyId) deletedStudentIds.add(legacyId);
      continue;
    }

    const fullName = [r.FirstName, r.MiddleName, r.LastName]
      .map((x) => cleanStr(x, 60))
      .filter(Boolean)
      .join(" ")
      .slice(0, 120);
    if (!fullName) {
      stuSkipped++;
      stuWarn++;
      addWarn(`Students Row #${i + 2}: missing name, skipped.`);
      continue;
    }

    let admNo = normalizeIdString(r.AdmissionNumber, 40) || `ADM-${legacyId || i + 1}`;
    if (!existingStudentByAdm.has(admNo.toUpperCase()) && usedAdmNos.has(admNo.toUpperCase())) {
      admNo = `${admNo}-${legacyId || i + 1}`.slice(0, 40);
      stuWarn++;
      addWarn(`Students Row #${i + 2}: duplicate AdmissionNumber adjusted.`);
    }
    usedAdmNos.add(admNo.toUpperCase());

    // Resolve family link: Parent_Students -> phone match -> auto-create orphan family
    const legacyPid = legacyId ? studentToLegacyParent.get(legacyId) : null;
    let familyId = legacyPid ? familyMap.get(legacyPid) || null : null;

    const stuPh = normalizePhones(r.Mobile);
    const fatPh = normalizePhones(r.FatherMobile);
    const motPh = normalizePhones(r.MotherMobile);
    const grdPh = normalizePhones(r.GuardianMobile);
    const bestStudentPhone =
      stuPh.primary || fatPh.primary || motPh.primary || grdPh.primary || null;

    if (!familyId && bestStudentPhone && familyByPhoneMap.has(bestStudentPhone)) {
      familyId = familyByPhoneMap.get(bestStudentPhone);
      stuPhoneMatchedFam++;
    }

    const fatherName = cleanStr(r.FatherName, 120) || (familyId ? familyRecordById.get(familyId)?.father_name : null) || "Guardian";
    const motherName = cleanStr(r.MotherName, 120);

    if (!familyId && (cleanStr(r.FatherName, 120) || bestStudentPhone)) {
      const autoCode = `FAM-STU-${legacyId || i + 1}`.slice(0, 40);
      const autoId = existingFamilyByCode.get(autoCode.toUpperCase()) || uuid();
      const autoHasValidPhone = Boolean(bestStudentPhone);
      const autoFam = {
        id: autoId,
        school_id: schoolId,
        family_code: autoCode,
        father_name: fatherName,
        mother_name: motherName,
        primary_phone: bestStudentPhone || `MISSING-STU-${legacyId || i + 1}`.slice(0, 40),
        alt_phone: motPh.primary || grdPh.primary || null,
        whatsapp_number: bestStudentPhone || null,
        address: cleanStr(r.AddressLine, 300),
        village: cleanStr(r.City, 120),
        old_fees_arrears: 0,
        old_arrears_paid: 0,
        concession_amount: 0,
        concession_reason: null,
        portal_enabled: autoHasValidPhone,
      };
      familyId = autoId;
      familyRecordById.set(autoId, autoFam);
      if (bestStudentPhone && !familyByPhoneMap.has(bestStudentPhone)) {
        familyByPhoneMap.set(bestStudentPhone, autoId);
      }
      if (!existingFamilyByCode.has(autoCode.toUpperCase())) {
        autoFamiliesCreated.push(autoFam);
      }
      stuOrphanAutoFam++;
    }

    // Backfill mother_name onto linked family if empty
    if (familyId && motherName) {
      const fam = familyRecordById.get(familyId);
      if (fam && !fam.mother_name) fam.mother_name = motherName;
    }

    const familyPhone = familyId ? familyRecordById.get(familyId)?.primary_phone : null;
    const validFamilyPhone = familyPhone && !String(familyPhone).startsWith("MISSING-") ? familyPhone : null;
    const phone = bestStudentPhone || validFamilyPhone || `MISSING-STU-${legacyId || i + 1}`.slice(0, 40);
    if (!bestStudentPhone) stuFallbackPhone++;

    const rawDob = String(r.DateOfBirth ?? "").trim();
    const dob = normalizeDate(r.DateOfBirth);
    if (rawDob && !dob) stuBadDob++;

    const admissionDate = normalizeDate(r.AdmissionDate) || session.start_date;
    const status = normalizeStudentStatus(r.Status);
    const gender = normalizeGender(r.Gender);

    // Extra leftover unmapped columns -> extra_details JSONB (NEVER include LoginPasswordHash!)
    const extraDetails = {};
    for (const [k, v] of Object.entries(r)) {
      if (MAPPED_STUDENT_COLS.has(k) || !k || k.startsWith("__EMPTY")) continue;
      const cleaned = cleanStr(v, 300);
      if (cleaned !== null) extraDetails[k] = cleaned;
    }

    const studentUuid = existingStudentByAdm.get(admNo.toUpperCase()) || uuid();
    if (legacyId) {
      studentMap.set(legacyId, studentUuid);
      activeStudentIds.add(legacyId);
    }
    studentDobByUuid.set(studentUuid, dob);

    if (familyId) {
      const list = studentsByFamilyUuid.get(familyId) || [];
      list.push(studentUuid);
      studentsByFamilyUuid.set(familyId, list);
    }

    const studentObj = {
      id: studentUuid,
      school_id: schoolId,
      family_id: familyId,
      admission_no: admNo,
      full_name: fullName,
      gender,
      dob,
      father_name: fatherName,
      mother_name: motherName,
      phone,
      alt_phone: stuPh.secondary || motPh.primary || grdPh.primary || null,
      category: cleanStr(r.Category, 40) || "General",
      aadhaar_no: normalizeIdString(r.AadhaarNumber, 20),
      samagra_id: normalizeIdString(r.SamagraID, 20),
      address: cleanStr(r.AddressLine, 300),
      photo_url: cleanStr(r.PhotoURL, 500),
      admission_date: admissionDate,
      status,
      // Sprint 6A first-class columns
      blood_group: cleanStr(r.BloodGroup, 15),
      scholar_no: normalizeIdString(r.ScholarNo, 40),
      apaar_id: normalizeIdString(r.ApaarID, 30),
      pen_no: normalizeIdString(r.PenNo, 30),
      family_samagra_id: normalizeIdString(r.FamilySamagraID, 20),
      name_as_per_aadhaar: cleanStr(r.NameAsPerAadhar, 120),
      caste: cleanStr(r.Caste, 60),
      religion: cleanStr(r.Religion, 40),
      nationality: cleanStr(r.Nationality, 40) || "Indian",
      house: cleanStr(r.HouseName, 60),
      previous_school: cleanStr(r.PreviousSchool, 160),
      prev_school_contact: normalizePhones(r.PrevSchoolContactNo).primary || normalizeIdString(r.PrevSchoolContactNo, 30),
      bank_account_holder: cleanStr(r.AccountHolderName, 120),
      bank_account_no: normalizeIdString(r.AccountNumber, 40),
      bank_ifsc: cleanStr(r.IFSCCode, 20)?.toUpperCase() || null,
      bank_name: cleanStr(r.BankName, 120),
      concession_percent: Math.min(100, Math.max(0, roundCurrency(toNum(r.ConcessionPercent, 0)))),
      transport_opted: isTruthyFlag(r.TransportRequired),
      transport_route: cleanStr(r.TransportRoute, 120),
      medical_notes: cleanStr(r.MedicalNotes, 300),
      extra_details: extraDetails,
    };

    if (!existingStudentByAdm.has(admNo.toUpperCase())) {
      studentInserts.push(studentObj);
    }

    const classUuid = classMap.get(normalizeLegacyKey(r.ClassID));
    if (classUuid) {
      studentClassByUuid.set(studentUuid, classUuid);
      const enrStatus =
        status === "tc_issued" ? "tc_issued" : status === "discontinued" ? "discontinued" : "active";
      enrollmentInserts.push({
        school_id: schoolId,
        academic_session_id: sessionId,
        student_id: studentUuid,
        class_id: classUuid,
        roll_no: normalizeIdString(r.RollNumber, 20),
        enrollment_status: enrStatus,
      });
    } else {
      stuWarn++;
      addWarn(`Students Row #${i + 2}: unmapped ClassID; enrollment skipped.`);
    }
  }

  if (stuFallbackPhone > 0) {
    addWarn(`Students: ${stuFallbackPhone} rows lacked direct Mobile (filled from parent/family phone or unique MISSING-STU-<id>).`);
  }
  if (stuBadDob > 0) {
    stuWarn += stuBadDob;
    addWarn(`Students: ${stuBadDob} malformed DateOfBirth values set to null.`);
  }
  if (stuPhoneMatchedFam > 0) {
    addWarn(`Students: ${stuPhoneMatchedFam} unlinked students matched to existing families via 10-digit phone fallback.`);
  }
  if (stuOrphanAutoFam > 0) {
    addWarn(`Students: ${stuOrphanAutoFam} orphan students auto-created new family rows (added to families batch).`);
  }
  if (studentsRaw.length > 0) {
    recordSummary("Students", "students + student_enrollments", studentsRaw.length, studentMap.size, stuSkipped, stuWarn, "All Sprint 6A columns + extra_details JSONB");
  }
  if (psRaw.length > 0) {
    recordSummary("Parent_Students", "(linked on students.family_id)", psRaw.length, studentToLegacyParent.size, psSkipped, 0, "Resolved in-memory family foreign keys");
  }

  // --------------------------------------------------------------------------
  // STEP 6: Fee_Structure -> fee_heads + fee_structures; FFL -> student_fee_dues
  // --------------------------------------------------------------------------
  const ensureFeeHead = (catKey, displayName, code, isOptional = false) => {
    const upper = displayName.toUpperCase();
    if (feeHeadMap.has(catKey)) return feeHeadMap.get(catKey);
    if (existingFeeHeadByName.has(upper)) {
      const id = existingFeeHeadByName.get(upper);
      feeHeadMap.set(catKey, id);
      return id;
    }
    const id = uuid();
    feeHeadMap.set(catKey, id);
    feeHeadInserts.push({
      id,
      school_id: schoolId,
      name: displayName,
      code,
      is_optional: isOptional,
      is_active: true,
    });
    return id;
  };
  const feeHeadInserts = [];
  const headAnnual = ensureFeeHead("annual", "Annual Fee", "ANN", false);
  const headAdmission = ensureFeeHead("admission", "Admission Fee", "ADM", false);
  const headTuition = ensureFeeHead("tuition", "Tuition Fee", "TUI", false);
  const headAdjustment = ensureFeeHead("adjustment", "Legacy Fee Adjustment", "LEG", false);

  const fsRaw = getSheet("Fee_Structure");
  const feeStructureInserts = [];
  const fsKeySet = new Set();
  let fsSkipped = 0;
  let fsWarn = 0;
  for (let i = 0; i < fsRaw.length; i++) {
    const r = fsRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      fsSkipped++;
      continue;
    }
    const yr = String(r.AcademicYear ?? "").trim();
    if (yr && yr !== targetYear) {
      fsSkipped++;
      continue;
    }
    const cId = classMap.get(normalizeLegacyKey(r.ClassID));
    if (!cId) {
      fsSkipped++;
      fsWarn++;
      continue;
    }
    const cat = String(r.FeeCategory ?? "annual").trim().toLowerCase();
    let fhId;
    if (cat.includes("admis")) fhId = headAdmission;
    else if (cat.includes("tuit")) fhId = headTuition;
    else if (cat.includes("ann")) fhId = headAnnual;
    else {
      const label = cleanStr(r.FeeCategory, 60) || "Other Fee";
      fhId = ensureFeeHead(cat, label, label.slice(0, 4).toUpperCase(), false);
    }
    const key = `${cId}|${fhId}`;
    if (fsKeySet.has(key)) {
      fsSkipped++;
      fsWarn++;
      continue;
    }
    fsKeySet.add(key);
    const freqRaw = String(r.Frequency ?? "annual").trim().toLowerCase();
    const freq = ["monthly", "quarterly", "half_yearly", "annual", "one_time"].includes(freqRaw) ? freqRaw : "annual";
    const dueDay = Math.min(28, Math.max(1, Math.round(toNum(r.DueDay, 10))));
    feeStructureInserts.push({
      school_id: schoolId,
      academic_session_id: sessionId,
      class_id: cId,
      fee_head_id: fhId,
      amount: Math.max(0, roundCurrency(toNum(r.Amount, 0))),
      frequency: freq,
      due_day: dueDay,
      is_active: r.IsActive === "" ? true : isTruthyFlag(r.IsActive),
    });
  }
  if (fsRaw.length > 0) {
    recordSummary("Fee_Structure", "fee_heads + fee_structures", fsRaw.length, feeStructureInserts.length, fsSkipped, fsWarn, `Active session ${targetYear}`);
  }

  // Student-level Fee_Concessions (2026-27 rows with StudentID; family-level already on families)
  const concessionInserts = [];
  let fcSkipped = 0;
  let fcFamilyOnly = 0;
  for (const r of fcRaw) {
    if (isBlankRow(r) || isDeletedRow(r)) {
      fcSkipped++;
      continue;
    }
    const yr = String(r.AcademicYear ?? "").trim();
    if (yr && yr !== targetYear) {
      fcSkipped++;
      continue;
    }
    const sid = studentMap.get(normalizeLegacyKey(r.StudentID));
    if (!sid) {
      fcFamilyOnly++;
      continue;
    }
    const amt = roundCurrency(toNum(r.Amount, 0));
    if (amt <= 0) {
      fcSkipped++;
      continue;
    }
    concessionInserts.push({
      school_id: schoolId,
      academic_session_id: sessionId,
      student_id: sid,
      fee_head_id: headAnnual,
      concession_type: "fixed",
      value: amt,
      reason: cleanStr(r.Reason || r.ConcessionType, 250) || "Legacy concession",
      is_active: String(r.Status ?? "approved").trim().toLowerCase() !== "rejected",
    });
  }
  if (fcRaw.length > 0) {
    recordSummary(
      "Fee_Concessions",
      "fee_concessions (student-level)",
      fcRaw.length,
      concessionInserts.length,
      fcSkipped,
      0,
      `${fcFamilyOnly} family-level concessions merged onto families.concession_amount`
    );
  }

  // Build student_fee_dues from Family_Fee_Ledger (active session) reconciled to exact totals!
  const duesMap = new Map(); // unique key (student|head|period) -> due row
  const familyPrimaryKidFallback = new Map(); // family_uuid -> student_uuid (from ChildrenJSON)
  const defaultDueDate = session.start_date || "2026-04-10";
  const billingPeriod = `FY ${targetYear}`;
  const finStats = {
    fflRows: 0,
    fflOldArrears: 0,
    fflOldCleared: 0,
    fflCurrentYearly: 0,
    fflConcession: 0,
    fflNetPayable: 0,
    fflTotalPaid: 0,
    fflCashPaid: 0,
    fflOnlinePaid: 0,
    fflCurrentCleared: 0,
    fflDueAmount: 0,
    childlessFamiliesCount: 0,
    childlessCurrentYearlySum: 0,
    childlessOldArrearsSum: 0,
    childlessOldClearedSum: 0,
    childlessCurrClearedSum: 0,
    childlessPaidSum: 0,
    childlessUnpaidCurrentCount: 0,
    childlessUnpaidCurrentSum: 0,
    childlessRolledToArrears: 0,
    duesTotalBase: 0,
    duesTotalConcession: 0,
    duesTotalNet: 0,
    duesTotalPaid: 0,
    duesOverpaidFamilies: 0,
    duesOverpaidExcess: 0,
    erpSimExpected: 0,
    erpSimPaid: 0,
    erpSimPending: 0,
    erpSimConcession: 0,
    txSkippedOtherYearCount: 0,
    txSkippedOtherYearAmt: 0,
    txValidCount: 0,
    txSplitCount: 0,
    txNullStudentCount: 0,
    txNullStudentAmt: 0,
    txTotalCollected: 0,
    txCashCollected: 0,
    txOnlineCollected: 0,
    txOldAllocated: 0,
    txCurrentAllocated: 0,
    txDupSlipCountActive: 0,
    txDupSlipCountAllYears: 0,
    txBlankSlipCount: 0,
    txOrphanParentCount: 0,
    txOrphanParentAmt: 0,
    txNoStudentCount: 0,
    txNoStudentAmt: 0,
  };

  // Track exact simulated family-level ERP totals matching src/lib/fees/family-ledger-server.ts
  const childlessFamilyIds = new Set();
  const simCurrentNetByFam = new Map();
  const simCurrentPaidByFam = new Map();
  const childlessDiag = {
    allZeroSkipped: 0,
    softDeletedInPS: 0,
    inactiveTcInPS: 0,
    softDeletedInJson: 0,
    matchedFatherAddr: 0,
    matchedFatherOnly: 0,
    trulyZeroMatch: 0,
  };

  // Index students for childless diagnostic (strictly anonymized counts only!)
  const normTxt = (v) => String(v ?? "").trim().toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const allStuByLegacyId = new Map();
  const allActiveByFatherAddr = new Set();
  const allActiveByFather = new Set();
  for (const s of studentsRaw) {
    if (isBlankRow(s)) continue;
    const lid = normalizeLegacyKey(s.ID);
    if (lid) allStuByLegacyId.set(lid, s);
    if (!isDeletedRow(s)) {
      const fn = normTxt(s.FatherName);
      const addr = normTxt(s.AddressLine || s.City);
      if (fn) {
        allActiveByFather.add(fn);
        if (addr) allActiveByFatherAddr.add(`${fn}|${addr}`);
      }
    }
  }
  const allPsByParent = new Map();
  for (const r of psRaw) {
    if (isBlankRow(r)) continue;
    const p = normalizeLegacyKey(r.ParentID);
    const s = normalizeLegacyKey(r.StudentID);
    if (!p || !s) continue;
    const arr = allPsByParent.get(p) || [];
    arr.push(s);
    allPsByParent.set(p, arr);
  }

  let fflWarn = 0;
  for (const [legacyPid, ffl] of fflByParent.entries()) {
    finStats.fflRows++;
    const oldArr = Math.max(0, roundCurrency(toNum(ffl.OldFeesArrears, 0)));
    const oldClr = Math.max(0, roundCurrency(toNum(ffl.OldFeesCleared, 0)));
    const currYr = Math.max(0, roundCurrency(toNum(ffl.CurrentYearlyFees, 0)));
    const conc = Math.max(0, roundCurrency(toNum(ffl.TotalConcession, 0)));
    const netPay = Math.max(0, roundCurrency(toNum(ffl.NetPayable, 0)));
    const totPaid = Math.max(0, roundCurrency(toNum(ffl.TotalPaid, 0)));
    const cashP = Math.max(0, roundCurrency(toNum(ffl.CashPaid, 0)));
    const onlP = Math.max(0, roundCurrency(toNum(ffl.OnlinePaid, 0)));
    const currClr = Math.max(0, roundCurrency(toNum(ffl.CurrentFeesCleared, 0)));
    const dueAmt = Math.max(0, roundCurrency(toNum(ffl.DueAmount, 0)));

    finStats.fflOldArrears = roundCurrency(finStats.fflOldArrears + oldArr);
    finStats.fflOldCleared = roundCurrency(finStats.fflOldCleared + oldClr);
    finStats.fflCurrentYearly = roundCurrency(finStats.fflCurrentYearly + currYr);
    finStats.fflConcession = roundCurrency(finStats.fflConcession + conc);
    finStats.fflNetPayable = roundCurrency(finStats.fflNetPayable + netPay);
    finStats.fflTotalPaid = roundCurrency(finStats.fflTotalPaid + totPaid);
    finStats.fflCashPaid = roundCurrency(finStats.fflCashPaid + cashP);
    finStats.fflOnlinePaid = roundCurrency(finStats.fflOnlinePaid + onlP);
    finStats.fflCurrentCleared = roundCurrency(finStats.fflCurrentCleared + currClr);
    finStats.fflDueAmount = roundCurrency(finStats.fflDueAmount + dueAmt);

    const famUuid = familyMap.get(legacyPid);
    const linkedKids = famUuid ? studentsByFamilyUuid.get(famUuid) || [] : [];

    let childrenJson = [];
    try {
      const parsed = JSON.parse(String(ffl.ChildrenJSON || ""));
      if (Array.isArray(parsed)) childrenJson = parsed;
    } catch {
      childrenJson = [];
    }

    const famDues = [];
    for (const c of childrenJson) {
      const stuUuid = studentMap.get(normalizeLegacyKey(c.id));
      if (!stuUuid) continue;
      const ann = Math.max(0, roundCurrency(toNum(c.annualFee, 0)));
      const adm = Math.max(0, roundCurrency(toNum(c.admissionFee, 0)));
      const yrFee = Math.max(0, roundCurrency(toNum(c.yearlyFee, ann + adm)));

      if (ann > 0 || (yrFee > 0 && adm === 0)) {
        famDues.push({
          student_id: stuUuid,
          fee_head_id: headAnnual,
          billing_period: billingPeriod,
          due_date: defaultDueDate,
          base_amount: ann > 0 ? ann : yrFee,
          concession_amount: 0,
          paid_amount: 0,
          status: "unpaid",
          remarks: c.isSmallestChildWaived ? "Migrated (smallest child waiver flag)" : "Migrated from Family_Fee_Ledger",
        });
      }
      if (adm > 0) {
        famDues.push({
          student_id: stuUuid,
          fee_head_id: headAdmission,
          billing_period: billingPeriod,
          due_date: defaultDueDate,
          base_amount: adm,
          concession_amount: 0,
          paid_amount: 0,
          status: "unpaid",
          remarks: "Migrated from Family_Fee_Ledger",
        });
      }
    }

    // Fallback student for family if ChildrenJSON yielded no active student
    const primaryKidUuid = famDues[0]?.student_id || linkedKids[0] || null;
    if (famUuid && primaryKidUuid) {
      familyPrimaryKidFallback.set(famUuid, primaryKidUuid);
    }
    if (!primaryKidUuid) {
      if (currYr > 0 || oldArr > 0 || totPaid > 0) {
        finStats.childlessFamiliesCount++;
        finStats.childlessCurrentYearlySum = roundCurrency(finStats.childlessCurrentYearlySum + currYr);
        finStats.childlessOldArrearsSum = roundCurrency(finStats.childlessOldArrearsSum + oldArr);
        finStats.childlessOldClearedSum = roundCurrency(finStats.childlessOldClearedSum + oldClr);
        finStats.childlessCurrClearedSum = roundCurrency(finStats.childlessCurrClearedSum + currClr);
        finStats.childlessPaidSum = roundCurrency(finStats.childlessPaidSum + totPaid);
        if (currYr - currClr > 0.009) {
          finStats.childlessUnpaidCurrentCount++;
          finStats.childlessUnpaidCurrentSum = roundCurrency(finStats.childlessUnpaidCurrentSum + (currYr - currClr));
        }

        // Anonymized root-cause breakdown for this childless family
        const psIds = allPsByParent.get(legacyPid) || [];
        const hasDelPs = psIds.some((id) => allStuByLegacyId.has(id) && isDeletedRow(allStuByLegacyId.get(id)));
        const hasTcPs = psIds.some((id) => {
          const st = allStuByLegacyId.get(id);
          return st && !isDeletedRow(st) && normalizeStudentStatus(st.Status) !== "active";
        });
        const hasDelJson = childrenJson.some((c) => {
          const st = allStuByLegacyId.get(normalizeLegacyKey(c.id));
          return st && isDeletedRow(st);
        });
        const famObjForDiag = famUuid ? familyRecordById.get(famUuid) : null;
        const fn = normTxt(famObjForDiag?.father_name || ffl.FamilyName);
        const addr = normTxt(famObjForDiag?.address || ffl.Address);
        const hasFA = Boolean(fn && addr && allActiveByFatherAddr.has(`${fn}|${addr}`));
        const hasF = Boolean(fn && allActiveByFather.has(fn));
        if (hasDelPs) childlessDiag.softDeletedInPS++;
        if (hasTcPs) childlessDiag.inactiveTcInPS++;
        if (hasDelJson) childlessDiag.softDeletedInJson++;
        if (hasFA) childlessDiag.matchedFatherAddr++;
        else if (hasF) childlessDiag.matchedFatherOnly++;
        if (!hasDelPs && !hasTcPs && !hasDelJson && !hasFA && !hasF) childlessDiag.trulyZeroMatch++;

        // Roll unlinked 2026-2027 CurrentYearlyFees & CurrentFeesCleared into family's arrears columns
        // so live ERP Family Ledger UI shows exact Total Expected, Total Paid, and Total Pending with ₹0.00 drift!
        if (famUuid && famObjForDiag && (currYr > 0 || currClr > 0)) {
          childlessFamilyIds.add(famUuid);
          famObjForDiag.old_fees_arrears = roundCurrency(famObjForDiag.old_fees_arrears + currYr);
          famObjForDiag.old_arrears_paid = roundCurrency(famObjForDiag.old_arrears_paid + currClr);
          const tag = `[Unlinked ${targetYear} balance rolled into arrears: Cur=₹${currYr}, Paid=₹${currClr}]`;
          famObjForDiag.notes = [famObjForDiag.notes, tag].filter(Boolean).join(" ").slice(0, 300);
          finStats.childlessRolledToArrears++;
        }
        fflWarn++;
      } else {
        childlessDiag.allZeroSkipped++;
      }
      continue;
    }

    // Reconcile sum(famDues.base) to exact FFL CurrentYearlyFees (no negative balances!)
    const childBaseSum = roundCurrency(famDues.reduce((s, d) => s + d.base_amount, 0));
    const delta = roundCurrency(currYr - childBaseSum);
    if (delta > 0.009) {
      famDues.push({
        student_id: primaryKidUuid,
        fee_head_id: famDues.length === 0 ? headAnnual : headAdjustment,
        billing_period: billingPeriod,
        due_date: defaultDueDate,
        base_amount: delta,
        concession_amount: 0,
        paid_amount: 0,
        status: "unpaid",
        remarks: "Reconciled legacy CurrentYearlyFees balance",
      });
    } else if (delta < -0.009) {
      // Spread negative diff as concession_amount (never below 0 net)
      let remConc = Math.abs(delta);
      for (const d of famDues) {
        if (remConc <= 0.004) break;
        const take = Math.min(d.base_amount - d.concession_amount, remConc);
        d.concession_amount = roundCurrency(d.concession_amount + take);
        remConc = roundCurrency(remConc - take);
      }
    }

    // Merge duplicate (student_id, fee_head_id, billing_period) rows within same family
    const mergedFamDues = [];
    const famDueIdx = new Map();
    for (const d of famDues) {
      const k = `${d.student_id}|${d.fee_head_id}|${d.billing_period}`;
      if (famDueIdx.has(k)) {
        const target = mergedFamDues[famDueIdx.get(k)];
        target.base_amount = roundCurrency(target.base_amount + d.base_amount);
        target.concession_amount = roundCurrency(target.concession_amount + d.concession_amount);
      } else {
        famDueIdx.set(k, mergedFamDues.length);
        mergedFamDues.push(d);
      }
    }

    // Allocate CurrentFeesCleared across famDues FIFO (capped at net_amount)
    let remPaid = currClr;
    for (const d of mergedFamDues) {
      const net = Math.max(0, roundCurrency(d.base_amount - d.concession_amount));
      const take = Math.min(net, remPaid);
      d.paid_amount = roundCurrency(take);
      remPaid = roundCurrency(Math.max(0, remPaid - take));
      d.status = net <= 0.005 ? "waived" : d.paid_amount >= net - 0.005 ? "paid" : d.paid_amount > 0 ? "partial" : "unpaid";

      // OMIT net_amount (PostgreSQL generated column!)
      const finalRow = {
        school_id: schoolId,
        academic_session_id: sessionId,
        student_id: d.student_id,
        fee_head_id: d.fee_head_id,
        billing_period: d.billing_period,
        due_date: d.due_date,
        base_amount: d.base_amount,
        concession_amount: d.concession_amount,
        paid_amount: d.paid_amount,
        status: d.status,
        remarks: d.remarks,
      };
      const globalKey = `${d.student_id}|${d.fee_head_id}|${d.billing_period}`;
      duesMap.set(globalKey, finalRow);

      finStats.duesTotalBase = roundCurrency(finStats.duesTotalBase + d.base_amount);
      finStats.duesTotalConcession = roundCurrency(finStats.duesTotalConcession + d.concession_amount);
      finStats.duesTotalNet = roundCurrency(finStats.duesTotalNet + net);
      finStats.duesTotalPaid = roundCurrency(finStats.duesTotalPaid + d.paid_amount);

      if (famUuid) {
        simCurrentNetByFam.set(famUuid, roundCurrency((simCurrentNetByFam.get(famUuid) || 0) + net));
        simCurrentPaidByFam.set(famUuid, roundCurrency((simCurrentPaidByFam.get(famUuid) || 0) + d.paid_amount));
      }
    }
    if (remPaid > 0.009) {
      finStats.duesOverpaidFamilies++;
      finStats.duesOverpaidExcess = roundCurrency(finStats.duesOverpaidExcess + remPaid);
    }
  }
  const dueInserts = Array.from(duesMap.values());

  // Simulate exact live ERP Family Fee Ledger UI formula (src/lib/fees/family-ledger-server.ts lines 408-418)
  for (const fam of familyRecordById.values()) {
    const oldArr = Math.max(0, roundCurrency(Number(fam.old_fees_arrears) || 0));
    const oldPaid = Math.max(0, roundCurrency(Number(fam.old_arrears_paid) || 0));
    const famConc = Math.max(0, roundCurrency(Number(fam.concession_amount) || 0));
    const curDues = simCurrentNetByFam.get(fam.id) || 0;
    const curPaid = simCurrentPaidByFam.get(fam.id) || 0;
    const netPay = Math.max(0, roundCurrency(oldArr + curDues - famConc));
    const totPaid = roundCurrency(oldPaid + curPaid);
    const totPend = Math.max(0, roundCurrency(netPay - totPaid));

    finStats.erpSimExpected = roundCurrency(finStats.erpSimExpected + netPay);
    finStats.erpSimPaid = roundCurrency(finStats.erpSimPaid + totPaid);
    finStats.erpSimPending = roundCurrency(finStats.erpSimPending + totPend);
    finStats.erpSimConcession = roundCurrency(finStats.erpSimConcession + famConc);
  }

  if (finStats.childlessFamiliesCount > 0) {
    addWarn(
      `Family_Fee_Ledger (${targetYear}): ${finStats.childlessFamiliesCount} unlinked families (${childlessDiag.trulyZeroMatch} truly zero match anywhere) had CurrentYearlyFees=₹${finStats.childlessCurrentYearlySum.toLocaleString("en-IN")} / CurrentCleared=₹${finStats.childlessCurrClearedSum.toLocaleString("en-IN")}. Rolled into families.old_fees_arrears & old_arrears_paid so live ERP totals match Excel with ₹0.00 drift.`
    );
  }
  if (fflRaw.length > 0) {
    recordSummary(
      "Family_Fee_Ledger",
      "families + student_fee_dues",
      fflRaw.length,
      dueInserts.length,
      fflOtherYears + fflSkipped,
      fflWarn,
      `${fflOtherYears} non-${targetYear} ledger rows skipped; ${dueInserts.length} due rows built`
    );
  }

  // --------------------------------------------------------------------------
  // STEP 7: Canonical Fee_Transactions -> fee_transactions
  // --------------------------------------------------------------------------
  const ftRaw = getSheet("Fee_Transactions");
  const allYearSlipCounter = new Map();
  for (const r of ftRaw) {
    if (isBlankRow(r) || isDeletedRow(r)) continue;
    const st = String(r.Status ?? "valid").trim().toLowerCase();
    if (st === "cancelled" || st === "canceled" || st === "void") continue;
    const slip = normalizeSlipNo(r.PhysicalSlipNo);
    if (slip) allYearSlipCounter.set(slip, (allYearSlipCounter.get(slip) || 0) + 1);
  }
  finStats.txDupSlipCountAllYears = Array.from(allYearSlipCounter.values())
    .filter((c) => c > 1)
    .reduce((a, c) => a + (c - 1), 0);

  const txInserts = [];
  const usedSlips = new Set(existingSlipsInDb);
  const usedReceiptNos = new Set();
  let ftSkipped = 0;
  let ftWarn = 0;

  for (let i = 0; i < ftRaw.length; i++) {
    const r = ftRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      ftSkipped++;
      continue;
    }
    const yr = String(r.AcademicYear ?? "").trim();
    if (yr && yr !== targetYear) {
      finStats.txSkippedOtherYearCount++;
      finStats.txSkippedOtherYearAmt = roundCurrency(finStats.txSkippedOtherYearAmt + toNum(r.TotalAmount, 0));
      ftSkipped++;
      continue;
    }

    const totalAmt = roundCurrency(toNum(r.TotalAmount, 0));
    if (totalAmt <= 0) {
      ftSkipped++;
      ftWarn++;
      continue;
    }

    const legacyPid = normalizeLegacyKey(r.ParentID);
    const familyId = legacyPid ? familyMap.get(legacyPid) || null : null;
    if (!familyId) {
      finStats.txOrphanParentCount++;
      finStats.txOrphanParentAmt = roundCurrency(finStats.txOrphanParentAmt + totalAmt);
      ftSkipped++;
      ftWarn++;
      continue;
    }

    // public.fee_transactions.student_id is nullable — preserve family-level receipts even without an active student!
    const famKids = studentsByFamilyUuid.get(familyId) || [];
    const primaryStudentId = famKids[0] || familyPrimaryKidFallback.get(familyId) || null;
    if (!primaryStudentId) {
      finStats.txNullStudentCount++;
      finStats.txNullStudentAmt = roundCurrency(finStats.txNullStudentAmt + totalAmt);
    }

    const rawStatus = String(r.Status ?? "valid").trim().toLowerCase();
    const status =
      rawStatus === "cancelled" || rawStatus === "canceled" || rawStatus === "void"
        ? "cancelled"
        : "completed";

    let cashAmt = Math.max(0, roundCurrency(toNum(r.CashAmount, 0)));
    let onlineAmt = Math.max(0, roundCurrency(toNum(r.OnlineAmount, 0)));
    if (cashAmt === 0 && onlineAmt === 0) cashAmt = totalAmt;

    let paymentMode = "cash";
    if (cashAmt > 0 && onlineAmt > 0) {
      paymentMode = "split";
      finStats.txSplitCount++;
    } else if (onlineAmt > 0) {
      const ch = String(r.OnlineChannel ?? "").toLowerCase();
      paymentMode = ch.includes("upi") ? "upi" : ch.includes("bank") ? "bank_transfer" : ch.includes("cheq") ? "cheque" : ch.includes("card") ? "card" : "online";
    }

    let receiptNo = cleanStr(r.ReceiptNo, 60) || `LEG-${targetYear}-${normalizeLegacyKey(r.TxnID) || i + 1}`;
    if (usedReceiptNos.has(receiptNo.toUpperCase())) {
      receiptNo = `${receiptNo}-${i + 1}`.slice(0, 60);
      ftWarn++;
    }
    usedReceiptNos.add(receiptNo.toUpperCase());

    let physicalSlipNo = normalizeSlipNo(r.PhysicalSlipNo);
    let remarks = cleanStr(r.Remarks, 250);
    if (!physicalSlipNo) {
      finStats.txBlankSlipCount++;
    } else if (status !== "cancelled") {
      if (usedSlips.has(physicalSlipNo)) {
        // Prevent idx_fee_tx_unique_slip crash while keeping receipt money totals intact!
        finStats.txDupSlipCountActive++;
        ftWarn++;
        remarks = [remarks, `[Legacy Dup Slip: ${physicalSlipNo}]`].filter(Boolean).join(" ").slice(0, 290);
        physicalSlipNo = null;
      } else {
        usedSlips.add(physicalSlipNo);
      }
    }

    const oldAlloc = Math.max(0, roundCurrency(toNum(r.OldFeesAllocated, 0)));
    const currAlloc = Math.max(0, roundCurrency(toNum(r.CurrentFeesAllocated, 0)));
    const paymentDate = normalizeDate(r.PaymentDate) || session.start_date;

    txInserts.push({
      school_id: schoolId,
      academic_session_id: sessionId,
      student_id: primaryStudentId,
      family_id: familyId,
      receipt_no: receiptNo,
      payment_date: paymentDate,
      total_amount: totalAmt,
      payment_mode: paymentMode,
      cash_amount: cashAmt,
      online_amount: onlineAmt,
      late_fee: 0,
      gst_amount: 0,
      old_arrears_paid: oldAlloc,
      current_fee_paid: currAlloc,
      physical_slip_no: physicalSlipNo,
      installment_label: null,
      reference_no: cleanStr(r.UTR_RefNo, 100),
      remarks,
      status,
      cancelled_reason: status === "cancelled" ? cleanStr(r.CancelReason, 250) : null,
      refunded_amount: 0,
      allocation_breakdown: {
        type: "legacy_import",
        old_arrears_paid: oldAlloc,
        current_fee_paid: currAlloc,
        source_sheet: "Fee_Transactions",
      },
    });

    if (status !== "cancelled") {
      finStats.txValidCount++;
      finStats.txTotalCollected = roundCurrency(finStats.txTotalCollected + totalAmt);
      finStats.txCashCollected = roundCurrency(finStats.txCashCollected + cashAmt);
      finStats.txOnlineCollected = roundCurrency(finStats.txOnlineCollected + onlineAmt);
      finStats.txOldAllocated = roundCurrency(finStats.txOldAllocated + oldAlloc);
      finStats.txCurrentAllocated = roundCurrency(finStats.txCurrentAllocated + currAlloc);
    }
  }
  if (finStats.txSkippedOtherYearCount > 0) {
    addWarn(
      `Fee_Transactions: skipped ${finStats.txSkippedOtherYearCount} non-${targetYear} carryover rows (₹${finStats.txSkippedOtherYearAmt.toLocaleString("en-IN")}) to prevent cross-year duplicate slips.`
    );
  }
  if (finStats.txDupSlipCountActive > 0) {
    addWarn(
      `Fee_Transactions (${targetYear}): detected ${finStats.txDupSlipCountActive} duplicate non-cancelled physical_slip_no entries. On --commit, duplicate slips are nulled out with "[Legacy Dup Slip]" remark to avoid crashing idx_fee_tx_unique_slip while preserving ₹ totals.`
    );
  }
  if (finStats.txOrphanParentCount > 0) {
    addWarn(
      `Fee_Transactions (${targetYear}): ${finStats.txOrphanParentCount} receipt(s) (₹${finStats.txOrphanParentAmt.toLocaleString("en-IN")}) reference a deleted/missing ParentID (skipped).`
    );
  }
  if (finStats.txNullStudentCount > 0) {
    addWarn(
      `Fee_Transactions (${targetYear}): ${finStats.txNullStudentCount} receipt(s) (₹${finStats.txNullStudentAmt.toLocaleString("en-IN")}) imported with family_id populated and student_id=null (unlinked legacy families).`
    );
  }
  if (ftRaw.length > 0) {
    recordSummary("Fee_Transactions", "fee_transactions", ftRaw.length, txInserts.length, ftSkipped, ftWarn, "Canonical receipt sheet");
  }

  // --------------------------------------------------------------------------
  // STEP 8: Timetable -> timetable_entries
  // --------------------------------------------------------------------------
  const ttInserts = [];
  const ttClassSlotSet = new Set();
  const ttTeacherSlotSet = new Set();
  let ttSkipped = 0;
  let ttWarn = 0;
  let ttTeacherClashes = 0;
  let ttGamesMapped = 0;
  for (let i = 0; i < timetableRaw.length; i++) {
    const r = timetableRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      ttSkipped++;
      continue;
    }
    const yr = String(r.AcademicYear ?? "").trim();
    if (yr && yr !== targetYear) {
      ttSkipped++;
      continue;
    }
    const day = normalizeDayOfWeek(r.DayOfWeek);
    const pSeq = Math.round(toNum(r.PeriodNumber, 0));
    const pUuid = teachingPeriodBySeq.get(pSeq) || periodMap.get(String(pSeq)) || null;
    const cUuid = classMap.get(normalizeLegacyKey(r.ClassID));
    const rawSub = normalizeLegacyKey(r.SubjectID);
    let sUuid = rawSub ? subjectMap.get(rawSub) : gamesSubjectId;
    if (!rawSub && sUuid) ttGamesMapped++;
    const tUuid = teacherMap.get(normalizeLegacyKey(r.TeacherID));

    if (!day || !pUuid || !cUuid || !sUuid || !tUuid) {
      ttSkipped++;
      ttWarn++;
      continue;
    }
    const ck = `${day}|${pUuid}|${cUuid}`;
    if (ttClassSlotSet.has(ck)) {
      ttSkipped++;
      ttWarn++;
      continue;
    }
    ttClassSlotSet.add(ck);
    const tk = `${day}|${pUuid}|${tUuid}`;
    if (ttTeacherSlotSet.has(tk)) {
      ttTeacherClashes++;
    }
    ttTeacherSlotSet.add(tk);

    ttInserts.push({
      school_id: schoolId,
      academic_session_id: sessionId,
      day_of_week: day,
      period_id: pUuid,
      class_id: cUuid,
      subject_id: sUuid,
      teacher_id: tUuid,
      room_no: cleanStr(r.RoomNumber, 40),
    });
  }
  if (ttGamesMapped > 0) {
    addWarn(`Timetable: ${ttGamesMapped} blank-SubjectID slots mapped to auto-created "GAMES" subject (excluded from exam totals).`);
  }
  if (ttTeacherClashes > 0) {
    ttWarn += ttTeacherClashes;
    addWarn(`Timetable: ${ttTeacherClashes} legacy teacher time-slot clashes detected (DB allows insert; review in Timetable UI).`);
  }
  if (timetableRaw.length > 0) {
    recordSummary("Timetable", "timetable_entries", timetableRaw.length, ttInserts.length, ttSkipped, ttWarn, "Break-aware PeriodNumber mapping (1..7 -> non-break periods)");
  }

  // --------------------------------------------------------------------------
  // STEP 9: Exams (consolidated by ExamType) + Marks -> exam_schedules + exam_marks
  // --------------------------------------------------------------------------
  const examsRaw = getSheet("Exams");
  const examInserts = [];
  const examLegacyClassMap = new Map(); // legacyExamID -> classUuid
  const examTypeMeta = new Map(); // consolidated examType -> { id, name, startDate, endDate, published, passPct }
  let exSkipped = 0;

  const mapExamType = (raw) => {
    const s = String(raw ?? "").trim().toLowerCase();
    if (s.includes("quarter") || s === "term") return { dbType: "term", label: `Quarterly Examination ${targetYear}` };
    if (s.includes("half")) return { dbType: "half_yearly", label: `Half Yearly Examination ${targetYear}` };
    if (s.includes("pre_annual") || s.includes("pre-annual") || s.includes("pre_board")) return { dbType: "pre_board", label: `Pre-Annual Examination ${targetYear}` };
    if (s.includes("annual")) return { dbType: "annual", label: `Annual Examination ${targetYear}` };
    if (s.includes("unit")) return { dbType: "unit_test", label: `Unit Test ${targetYear}` };
    return { dbType: "other", label: cleanStr(raw, 80) || `Exam ${targetYear}` };
  };

  for (const r of examsRaw) {
    if (isBlankRow(r) || isDeletedRow(r)) {
      exSkipped++;
      continue;
    }
    const yr = String(r.AcademicYear ?? "").trim();
    if (yr && yr !== targetYear) {
      exSkipped++;
      continue;
    }
    const legacyId = normalizeLegacyKey(r.ID);
    const { dbType, label } = mapExamType(r.ExamType || r.ExamName);
    let meta = examTypeMeta.get(dbType);
    const sDate = normalizeDate(r.StartDate);
    const eDate = normalizeDate(r.EndDate);
    const pub = isTruthyFlag(r.IsPublished);
    const passPct = toNum(r.PassingPercentageRequired, 33);
    if (!meta) {
      const id = existingExamByType.get(dbType) || uuid();
      meta = {
        id,
        dbType,
        name: label,
        startDate: sDate,
        endDate: eDate,
        published: pub,
        passPct: passPct > 0 && passPct <= 100 ? passPct : 33,
      };
      examTypeMeta.set(dbType, meta);
    } else {
      if (sDate && (!meta.startDate || sDate < meta.startDate)) meta.startDate = sDate;
      if (eDate && (!meta.endDate || eDate > meta.endDate)) meta.endDate = eDate;
      if (pub) meta.published = true;
    }
    if (legacyId) {
      examMap.set(legacyId, meta.id);
      const clsUuid = classMap.get(normalizeLegacyKey(r.ClassID));
      if (clsUuid) examLegacyClassMap.set(legacyId, clsUuid);
    }
  }
  for (const meta of examTypeMeta.values()) {
    if (!existingExamByType.has(meta.dbType)) {
      examInserts.push({
        id: meta.id,
        school_id: schoolId,
        academic_session_id: sessionId,
        name: meta.name,
        exam_type: meta.dbType,
        start_date: meta.startDate,
        end_date: meta.endDate && meta.startDate && meta.endDate < meta.startDate ? meta.startDate : meta.endDate,
        status: meta.published ? "published" : "marks_entry",
        passing_percentage: meta.passPct,
      });
    }
  }
  if (examsRaw.length > 0) {
    recordSummary("Exams", "exams", examsRaw.length, examTypeMeta.size, exSkipped, 0, `Consolidated ${examMap.size} legacy class-exams into ${examTypeMeta.size} school-wide exams`);
  }

  // Marks -> auto-create exam_schedules + exam_marks (OMIT generated total_marks!)
  const schedMap = new Map(); // exam|class|subject -> { id, ... }
  const marksDedup = new Map(); // exam|class|subject|student -> mark row
  let mkSkipped = 0;
  let mkWarn = 0;
  let mkDeletedStu = 0;
  let mkCollisions = 0;
  let mkAbsent = 0;
  const maxObsTheoryBySched = new Map();
  const maxObsPractBySched = new Map();

  for (let i = 0; i < marksRaw.length; i++) {
    const r = marksRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      mkSkipped++;
      continue;
    }
    const legacyExamId = normalizeLegacyKey(r.ExamID);
    const eUuid = examMap.get(legacyExamId);
    const stuUuid = studentMap.get(normalizeLegacyKey(r.StudentID));
    const subUuid = subjectMap.get(normalizeLegacyKey(r.SubjectID));

    if (!stuUuid) {
      if (deletedStudentIds.has(normalizeLegacyKey(r.StudentID))) mkDeletedStu++;
      mkSkipped++;
      continue;
    }
    const cUuid = examLegacyClassMap.get(legacyExamId) || studentClassByUuid.get(stuUuid);
    if (!eUuid || !subUuid || !cUuid) {
      mkSkipped++;
      mkWarn++;
      continue;
    }

    const schedKey = `${eUuid}|${cUuid}|${subUuid}`;
    if (!schedMap.has(schedKey)) {
      schedMap.set(schedKey, {
        id: uuid(),
        school_id: schoolId,
        academic_session_id: sessionId,
        exam_id: eUuid,
        class_id: cUuid,
        subject_id: subUuid,
        exam_date: null,
        max_theory_marks: 80,
        max_practical_marks: 20,
        passing_marks: 33,
        include_in_total: subUuid !== gamesSubjectId,
        include_in_percentage: subUuid !== gamesSubjectId,
        include_in_result: subUuid !== gamesSubjectId,
      });
    }
    const sched = schedMap.get(schedKey);

    const gradeUpper = String(r.Grade ?? "").trim().toUpperCase();
    const rawTh = String(r.TheoryMarks ?? "").trim();
    const rawPr = String(r.PracticalMarks ?? "").trim();
    const rawTot = String(r.MarksObtained ?? "").trim();
    const isAbsent =
      gradeUpper === "AB" ||
      isTruthyFlag(r.IsAbsent) ||
      (rawTh === "" && rawPr === "" && rawTot === "");

    const theory = isAbsent ? 0 : Math.max(0, roundCurrency(toNum(r.TheoryMarks, toNum(r.MarksObtained, 0))));
    const practical = isAbsent ? 0 : Math.max(0, roundCurrency(toNum(r.PracticalMarks, 0)));

    if (!isAbsent) {
      maxObsTheoryBySched.set(schedKey, Math.max(maxObsTheoryBySched.get(schedKey) || 0, theory));
      maxObsPractBySched.set(schedKey, Math.max(maxObsPractBySched.get(schedKey) || 0, practical));
    }

    // Legacy Remarks column contains shifted 0/1 booleans; only keep genuine text notes
    const rawRem = cleanStr(r.Remarks, 200);
    const remarks = rawRem && !/^[01]$/.test(rawRem) ? rawRem : null;
    const isMod = isTruthyFlag(r.IsModerated);
    const origMarks = String(r.OriginalMarks ?? "").trim() !== "" ? roundCurrency(toNum(r.OriginalMarks, 0)) : null;

    const mKey = `${eUuid}|${cUuid}|${subUuid}|${stuUuid}`;
    if (marksDedup.has(mKey)) {
      mkCollisions++;
      const prev = marksDedup.get(mKey);
      // Prefer non-absent entry or higher combined marks
      const prevScore = prev.is_absent ? -1 : (prev.theory_marks || 0) + (prev.practical_marks || 0);
      const newScore = isAbsent ? -1 : theory + practical;
      if (newScore < prevScore) continue;
    }

    if (isAbsent) mkAbsent++;
    // OMIT total_marks (PostgreSQL generated column!)
    marksDedup.set(mKey, {
      school_id: schoolId,
      academic_session_id: sessionId,
      exam_id: eUuid,
      exam_schedule_id: sched.id,
      class_id: cUuid,
      subject_id: subUuid,
      student_id: stuUuid,
      theory_marks: theory,
      practical_marks: practical,
      is_absent: isAbsent,
      remarks,
      original_marks: origMarks,
      is_moderated: isMod,
    });
  }
  // Adjust schedule max_theory/max_practical to never be smaller than observed scores
  for (const [k, sched] of schedMap.entries()) {
    const mT = maxObsTheoryBySched.get(k) || 0;
    const mP = maxObsPractBySched.get(k) || 0;
    if (mP === 0 && mT > 80) {
      sched.max_theory_marks = 100;
      sched.max_practical_marks = 0;
    } else if (mT > 80) {
      sched.max_theory_marks = Math.ceil(mT / 10) * 10;
      sched.max_practical_marks = Math.max(0, Math.ceil(mP / 10) * 10);
    } else if (mP > 20) {
      sched.max_practical_marks = Math.ceil(mP / 10) * 10;
      sched.max_theory_marks = Math.max(mT, 100 - sched.max_practical_marks);
    } else if (mP === 0) {
      sched.max_theory_marks = 100;
      sched.max_practical_marks = 0;
    }
  }
  const scheduleInserts = Array.from(schedMap.values());
  const markInserts = Array.from(marksDedup.values());
  if (mkDeletedStu > 0) addWarn(`Marks: skipped ${mkDeletedStu} rows belonging to soft-deleted students.`);
  if (mkCollisions > 0) {
    mkWarn += mkCollisions;
    addWarn(`Marks: deduplicated ${mkCollisions} (exam, class, subject, student) collisions.`);
  }
  if (marksRaw.length > 0) {
    recordSummary("Marks", "exam_schedules + exam_marks", marksRaw.length, markInserts.length, mkSkipped, mkWarn, `${scheduleInserts.length} schedules auto-created; ${mkAbsent} absent marks`);
  }

  // --------------------------------------------------------------------------
  // STEP 10: Attendance -> student_attendance (chunk size 500)
  // --------------------------------------------------------------------------
  const attRaw = getSheet("Attendance");
  const attDedup = new Map(); // date|student -> row
  let attExpanded = 0;
  let attSkipped = 0;
  let attWarn = 0;
  let attDups = 0;
  let attMissingStu = 0;
  for (let i = 0; i < attRaw.length; i++) {
    const r = attRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      attSkipped++;
      continue;
    }
    const date = normalizeDate(r.AttendanceDate);
    const cUuid = classMap.get(normalizeLegacyKey(r.ClassID));
    if (!date || !cUuid) {
      attSkipped++;
      attWarn++;
      continue;
    }
    const isLocked = isTruthyFlag(r.IsLocked);
    let statusesObj;
    try {
      statusesObj = JSON.parse(String(r.Statuses || ""));
    } catch {
      attSkipped++;
      attWarn++;
      addWarn(`Attendance Row #${i + 2}: invalid JSON in Statuses.`);
      continue;
    }
    if (!statusesObj || typeof statusesObj !== "object" || Array.isArray(statusesObj)) {
      attSkipped++;
      continue;
    }
    for (const [legacySid, val] of Object.entries(statusesObj)) {
      attExpanded++;
      const stuUuid = studentMap.get(normalizeLegacyKey(legacySid));
      if (!stuUuid) {
        attMissingStu++;
        attSkipped++;
        continue;
      }
      const rawStatus = val && typeof val === "object" ? val.status ?? val.Status : val;
      const status = normalizeAttendanceStatus(rawStatus);
      if (!status) {
        attSkipped++;
        continue;
      }
      const remarks = val && typeof val === "object" ? cleanStr(val.remarks ?? val.Remarks, 200) : null;
      const key = `${date}|${stuUuid}`;
      if (attDedup.has(key)) attDups++;
      attDedup.set(key, {
        school_id: schoolId,
        academic_session_id: sessionId,
        class_id: cUuid,
        student_id: stuUuid,
        attendance_date: date,
        status,
        remarks,
        is_locked: isLocked,
      });
    }
  }
  const attInserts = Array.from(attDedup.values());
  if (attDups > 0) addWarn(`Attendance: deduplicated ${attDups} duplicate (student, date) entries (last-wins).`);
  if (attMissingStu > 0) addWarn(`Attendance: skipped ${attMissingStu} marks referencing soft-deleted/missing students.`);
  if (attRaw.length > 0) {
    recordSummary("Attendance", "student_attendance", attExpanded, attInserts.length, attMissingStu + attDups, attWarn, `Expanded from ${attRaw.length} daily class-sheet rows (batch=500)`);
  }

  // --------------------------------------------------------------------------
  // STEP 11: TC_Records -> tc_records
  // --------------------------------------------------------------------------
  const tcRaw = getSheet("TC_Records");
  const tcInserts = [];
  const usedTcNos = new Set();
  let tcSkipped = 0;
  let tcWarn = 0;
  for (let i = 0; i < tcRaw.length; i++) {
    const r = tcRaw[i];
    if (isBlankRow(r) || isDeletedRow(r)) {
      tcSkipped++;
      continue;
    }
    const stuUuid = studentMap.get(normalizeLegacyKey(r.StudentID));
    if (!stuUuid) {
      tcSkipped++;
      tcWarn++;
      continue;
    }
    let tcNo = cleanStr(r.TCNumber, 40) || `TC-LEG-${normalizeLegacyKey(r.ID) || i + 1}`;
    if (usedTcNos.has(tcNo.toUpperCase())) {
      tcNo = `${tcNo}-${i + 1}`.slice(0, 40);
      tcWarn++;
    }
    usedTcNos.add(tcNo.toUpperCase());

    const leavingDate = normalizeDate(r.LeavingDate);
    const issueDate = leavingDate || normalizeDate(r.CreatedAt) || session.start_date;
    const rawStatus = String(r.Status ?? "issued").trim().toLowerCase();
    const isReinstated = rawStatus === "reinstated";
    const dbStatus = isReinstated ? "cancelled" : rawStatus === "cancelled" ? "cancelled" : "issued";
    const dobIso = normalizeDate(r.DateOfBirth) || studentDobByUuid.get(stuUuid) || null;
    const feeRaw = String(r.FeeDuesStatus ?? "").toLowerCase();
    const feeCleared = !feeRaw.includes("pending") && !feeRaw.includes("due") && !feeRaw.includes("unpaid");

    tcInserts.push({
      school_id: schoolId,
      academic_session_id: sessionId,
      student_id: stuUuid,
      tc_number: tcNo,
      doc_type: "tc",
      issue_date: issueDate,
      last_class_studied: cleanStr(r.ClassLabel, 60),
      date_of_leaving: leavingDate,
      reason_for_leaving: cleanStr(r.ReasonNotes, 200),
      conduct: cleanStr(r.Conduct, 40) || "Good",
      promoted_to: cleanStr(r.PromotionStatus, 60),
      fee_dues_cleared: feeCleared,
      remarks: rawStatus === "discontinued" ? "Migrated from legacy discontinued record" : null,
      status: dbStatus,
      book_no: normalizeIdString(r.BookNo, 30),
      sr_no: normalizeIdString(r.SrNo, 30),
      scholar_no: normalizeIdString(r.ScholarNo, 40),
      last_attendance_date: normalizeDate(r.LastAttendanceDate),
      discontinuation_category: cleanStr(r.DiscontinueCategory, 80),
      dob_in_words: dateToIndianWords(dobIso),
      reinstated_at: isReinstated ? (normalizeDate(r.UpdatedAt) ? `${normalizeDate(r.UpdatedAt)}T00:00:00.000Z` : new Date().toISOString()) : null,
      reinstate_reason: isReinstated ? "Migrated from legacy reinstated TC" : null,
    });
  }
  if (tcRaw.length > 0) {
    recordSummary("TC_Records", "tc_records", tcRaw.length, tcInserts.length, tcSkipped, tcWarn, "Mapped reinstated -> cancelled + reinstated_at");
  }

  // --------------------------------------------------------------------------
  // STEP 12: Remaining Operational Sheets (import every non-empty active sheet)
  // --------------------------------------------------------------------------
  const opsTables = {
    admission_applications: [],
    account_transactions: [],
    discipline_records: [],
    conduct_records: [],
    student_activities: [],
    notices: [],
    school_calendar: [],
    lesson_plans: [],
    daily_logbooks: [],
    helpdesk_tickets: [],
    assets: [],
    asset_maintenance: [],
    stock_items: [],
    stock_transactions: [],
  };

  // Admissions
  {
    const rows = getSheet("Admissions");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Admissions", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      for (let i = 0; i < active.length; i++) {
        const r = active[i];
        const sName = [r.FirstName, r.MiddleName, r.LastName].map((x) => cleanStr(x, 60)).filter(Boolean).join(" ");
        const ph = normalizePhones(r.Mobile).primary || normalizePhones(r.FatherMobile).primary || "0000000000";
        if (!sName) { skipped++; continue; }
        const stRaw = String(r.Status ?? "registered").toLowerCase();
        const stage = ["registered", "admitted", "enrolled", "rejected", "cancelled"].includes(stRaw) ? stRaw : "registered";
        opsTables.admission_applications.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          reg_no: cleanStr(r.RegistrationNumber, 40) || `REG-LEG-${i + 1}`,
          stage,
          student_name: sName.slice(0, 120),
          gender: normalizeGender(r.Gender),
          dob: normalizeDate(r.DateOfBirth),
          applying_class_id: classMap.get(normalizeLegacyKey(r.AppliedForClassID)) || null,
          father_name: cleanStr(r.FatherName, 120),
          mother_name: cleanStr(r.MotherName, 120),
          phone: ph,
          village: cleanStr(r.City, 120),
          previous_school: cleanStr(r.PreviousSchool, 160),
          reg_fee_amount: Math.max(0, roundCurrency(toNum(r.RegistrationFee, 0))),
          reg_receipt_no: cleanStr(r.RegistrationFeeReceiptNo, 40),
          admission_fee_amount: Math.max(0, roundCurrency(toNum(r.AdmissionFee, 0))),
          admission_receipt_no: cleanStr(r.AdmissionFeeReceiptNo, 40),
          payment_mode: cleanStr(r.RegistrationFeeMode, 20)?.toLowerCase() || "cash",
          notes: cleanStr(r.Remarks, 500),
          converted_student_id: studentMap.get(normalizeLegacyKey(r.LinkedStudentID)) || null,
        });
      }
      recordSummary("Admissions", "admission_applications", rows.length, opsTables.admission_applications.length, skipped, 0);
    }
  }

  // Account_Transactions
  {
    const rows = getSheet("Account_Transactions");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Account_Transactions", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      for (const r of active) {
        const amt = roundCurrency(toNum(r.Amount, 0));
        const txnType = String(r.TxnType ?? "").trim().toLowerCase() === "income" ? "income" : "expense";
        const cat = cleanStr(r.Category, 60) || "Other";
        const title = cleanStr(r.Description, 140) || cat;
        if (amt <= 0) { skipped++; continue; }
        opsTables.account_transactions.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          txn_date: normalizeDate(r.TxnDate) || session.start_date,
          txn_type: txnType,
          category: cat,
          title,
          amount: amt,
          payment_mode: cleanStr(r.PaymentMode, 20)?.toLowerCase() || "cash",
          party_name: cleanStr(r.PartyName, 120),
          reference_no: cleanStr(r.ReferenceNo, 80),
          remarks: cleanStr(r.Description, 250),
          status: "completed",
        });
      }
      recordSummary("Account_Transactions", "account_transactions", rows.length, opsTables.account_transactions.length, skipped, 0);
    }
  }

  // Discipline
  {
    const rows = getSheet("Discipline");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Discipline", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      const validCats = new Set(["behavior", "uniform", "bullying", "property_damage", "academic_dishonesty", "attendance", "other"]);
      for (const r of active) {
        const stuUuid = studentMap.get(normalizeLegacyKey(r.StudentID));
        if (!stuUuid) { skipped++; continue; }
        const catRaw = String(r.IncidentType ?? "behavior").trim().toLowerCase();
        const sevRaw = String(r.Severity ?? "minor").trim().toLowerCase();
        const sev = sevRaw === "high" || sevRaw === "critical" || sevRaw === "severe" ? "severe" : sevRaw === "medium" || sevRaw === "moderate" ? "moderate" : "minor";
        const stRaw = String(r.Status ?? "open").trim().toLowerCase();
        opsTables.discipline_records.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          student_id: stuUuid,
          class_id: studentClassByUuid.get(stuUuid) || null,
          incident_date: normalizeDate(r.IncidentDate) || session.start_date,
          category: validCats.has(catRaw) ? catRaw : "other",
          severity: sev,
          title: cleanStr(r.IncidentType, 160) || "Incident",
          description: cleanStr(r.Description, 1000),
          action_taken: cleanStr(r.ActionTaken, 500),
          parent_notified: isTruthyFlag(r.ParentNotified),
          status: stRaw === "resolved" || stRaw === "closed" ? "resolved" : "open",
        });
      }
      recordSummary("Discipline", "discipline_records", rows.length, opsTables.discipline_records.length, skipped, 0);
    }
  }

  // Conduct
  {
    const rows = getSheet("Conduct");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Conduct", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      for (const r of active) {
        const stuUuid = studentMap.get(normalizeLegacyKey(r.StudentID));
        if (!stuUuid) { skipped++; continue; }
        const g = String(r.ConductGrade ?? "good").trim().toLowerCase();
        const rating = g.includes("excell") ? "Excellent" : g.includes("satis") ? "Satisfactory" : g.includes("need") || g.includes("poor") ? "Needs Improvement" : "Good";
        opsTables.conduct_records.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          student_id: stuUuid,
          class_id: studentClassByUuid.get(stuUuid) || null,
          record_date: normalizeDate(r.CreatedAt) || session.start_date,
          term: cleanStr(r.PeriodLabel || r.EvaluationPeriod, 40) || "Term 1",
          rating,
          punctuality: cleanStr(r.PunctualityGrade, 40) || "Regular",
          behavior_note: cleanStr(r.Remarks, 600),
        });
      }
      recordSummary("Conduct", "conduct_records", rows.length, opsTables.conduct_records.length, skipped, 0);
    }
  }

  // Activities
  {
    const rows = getSheet("Activities");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Activities", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      const validCats = new Set(["sports", "cultural", "debate", "science", "arts", "ncc_nss", "club", "other"]);
      for (const r of active) {
        const stuUuid = studentMap.get(normalizeLegacyKey(r.StudentID));
        if (!stuUuid) { skipped++; continue; }
        const catRaw = String(r.ActivityType ?? "sports").trim().toLowerCase();
        opsTables.student_activities.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          student_id: stuUuid,
          class_id: studentClassByUuid.get(stuUuid) || null,
          activity_name: cleanStr(r.ActivityName, 140) || "Activity",
          category: validCats.has(catRaw) ? catRaw : "other",
          activity_date: normalizeDate(r.ActivityDate) || session.start_date,
          level: cleanStr(r.Level, 40) || "School",
          achievement: cleanStr(r.Position, 160),
          remarks: cleanStr(r.Description, 500),
        });
      }
      recordSummary("Activities", "student_activities", rows.length, opsTables.student_activities.length, skipped, 0);
    }
  }

  // Notices
  {
    const rows = getSheet("Notices");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Notices", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      for (const r of active) {
        const title = cleanStr(r.Title, 160);
        const body = cleanStr(r.Description, 2500) || title;
        if (!title) { skipped++; continue; }
        const audRaw = String(r.TargetAudience ?? "all").trim().toLowerCase();
        const classId = classMap.get(normalizeLegacyKey(r.TargetClassID)) || null;
        const audience = audRaw.includes("teach") ? "teachers" : classId ? "class" : "all";
        const prRaw = String(r.Priority ?? "normal").trim().toLowerCase();
        const priority = prRaw === "urgent" ? "urgent" : prRaw === "high" || prRaw === "important" ? "important" : "normal";
        opsTables.notices.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          title,
          body,
          audience,
          class_id: audience === "class" ? classId : null,
          priority,
          is_pinned: false,
          expires_at: normalizeDate(r.ExpiryDate),
        });
      }
      recordSummary("Notices", "notices", rows.length, opsTables.notices.length, skipped, 0);
    }
  }

  // School_Calendar
  {
    const rows = getSheet("School_Calendar");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("School_Calendar", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      const validTypes = new Set(["holiday", "exam", "event", "ptm", "meeting", "vacation"]);
      for (const r of active) {
        const title = cleanStr(r.EventName, 140);
        const start = normalizeDate(r.EventDate);
        const end = normalizeDate(r.EndDate) || start;
        if (!title || !start) { skipped++; continue; }
        const etRaw = String(r.EventType ?? "event").trim().toLowerCase();
        opsTables.school_calendar.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          title,
          event_type: isTruthyFlag(r.IsHoliday) ? "holiday" : validTypes.has(etRaw) ? etRaw : "event",
          start_date: start,
          end_date: end < start ? start : end,
          audience: "all",
          description: cleanStr(r.Description, 600),
        });
      }
      recordSummary("School_Calendar", "school_calendar", rows.length, opsTables.school_calendar.length, skipped, 0);
    }
  }

  // Lesson_Plans
  {
    const rows = getSheet("Lesson_Plans");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Lesson_Plans", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      for (const r of active) {
        const tId = teacherMap.get(normalizeLegacyKey(r.TeacherID));
        const cId = classMap.get(normalizeLegacyKey(r.ClassID));
        const sId = subjectMap.get(normalizeLegacyKey(r.SubjectID));
        const start = normalizeDate(r.StartDate);
        const end = normalizeDate(r.EndDate);
        const title = cleanStr(r.Topic, 160);
        if (!tId || !cId || !sId || !start || !title) { skipped++; continue; }
        const stRaw = String(r.Status ?? "planned").trim().toLowerCase();
        const status = ["planned", "in_progress", "completed"].includes(stRaw) ? stRaw : "planned";
        const ptRaw = String(r.PlanPeriod ?? "weekly").trim().toLowerCase();
        const rvRaw = String(r.ReviewStatus ?? "pending").trim().toLowerCase();
        opsTables.lesson_plans.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          teacher_id: tId,
          class_id: cId,
          subject_id: sId,
          plan_type: ptRaw.includes("day") || ptRaw.includes("daily") ? "daily" : "weekly",
          start_date: start,
          end_date: end && end >= start ? end : null,
          title,
          objectives: cleanStr(r.Objectives, 1000),
          status,
          review_status: ["pending", "approved", "needs_revision"].includes(rvRaw) ? rvRaw : "pending",
        });
      }
      recordSummary("Lesson_Plans", "lesson_plans", rows.length, opsTables.lesson_plans.length, skipped, 0);
    }
  }

  // Teaching_Logbook
  {
    const rows = getSheet("Teaching_Logbook");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Teaching_Logbook", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      for (const r of active) {
        const tId = teacherMap.get(normalizeLegacyKey(r.TeacherID));
        const cId = classMap.get(normalizeLegacyKey(r.ClassID));
        const sId = subjectMap.get(normalizeLegacyKey(r.SubjectID));
        const logDate = normalizeDate(r.LogDate);
        const topic = cleanStr(r.TopicCovered, 300);
        if (!tId || !cId || !sId || !logDate || !topic) { skipped++; continue; }
        const stRaw = String(r.Status ?? "completed").trim().toLowerCase();
        const pNum = Math.round(toNum(r.PeriodNumber, 0));
        opsTables.daily_logbooks.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          teacher_id: tId,
          class_id: cId,
          subject_id: sId,
          log_date: logDate,
          period_no: pNum >= 1 && pNum <= 12 ? pNum : null,
          topic_taught: topic,
          classwork: cleanStr(r.Description, 800),
          homework: cleanStr(r.HomeworkAssigned, 800),
          completion_status: ["completed", "partial", "pending"].includes(stRaw) ? stRaw : "completed",
        });
      }
      recordSummary("Teaching_Logbook", "daily_logbooks", rows.length, opsTables.daily_logbooks.length, skipped, 0);
    }
  }

  // Helpdesk_Tickets
  {
    const rows = getSheet("Helpdesk_Tickets");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Helpdesk_Tickets", "Empty (0 active rows)");
    } else {
      let skipped = rows.length - active.length;
      for (let i = 0; i < active.length; i++) {
        const r = active[i];
        const title = cleanStr(r.Subject, 160);
        const desc = cleanStr(r.Description, 1500) || title;
        if (!title) { skipped++; continue; }
        const prRaw = String(r.Priority ?? "medium").trim().toLowerCase();
        const stRaw = String(r.Status ?? "open").trim().toLowerCase();
        const status = stRaw === "resolved" ? "resolved" : stRaw === "closed" ? "closed" : stRaw === "open" ? "open" : "in_progress";
        opsTables.helpdesk_tickets.push({
          school_id: schoolId,
          academic_session_id: sessionId,
          ticket_no: cleanStr(r.TicketCode, 40) || `TKT-LEG-${i + 1}`,
          title,
          category: cleanStr(r.Category, 40)?.toLowerCase() || "general",
          description: desc,
          priority: ["low", "medium", "high", "urgent"].includes(prRaw) ? prRaw : "medium",
          status,
          requested_by_name: "Legacy Staff",
          resolution_notes: cleanStr(r.AdminResponse, 1000),
          resolved_at: normalizeDate(r.ResolvedAt) ? `${normalizeDate(r.ResolvedAt)}T00:00:00.000Z` : null,
        });
      }
      recordSummary("Helpdesk_Tickets", "helpdesk_tickets", rows.length, opsTables.helpdesk_tickets.length, skipped, 0);
    }
  }

  // Assets, Asset_Maintenance, Stock_Items, Stock_Transactions (supported when non-empty)
  const assetMap = new Map();
  {
    const rows = getSheet("Assets");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) {
      markSkipped("Assets", "Empty (0 active rows)");
    } else {
      for (let i = 0; i < active.length; i++) {
        const r = active[i];
        const name = cleanStr(r.AssetName, 140);
        if (!name) continue;
        const id = uuid();
        const lid = normalizeLegacyKey(r.ID);
        if (lid) assetMap.set(lid, id);
        opsTables.assets.push({
          id,
          school_id: schoolId,
          asset_code: cleanStr(r.AssetTag, 40) || `AST-LEG-${i + 1}`,
          name,
          category: cleanStr(r.Category, 40)?.toLowerCase() || "other",
          location: cleanStr(r.Location, 120),
          quantity: 1,
          purchase_date: normalizeDate(r.PurchaseDate),
          purchase_cost: Math.max(0, roundCurrency(toNum(r.PurchasePrice, 0))),
          vendor_name: cleanStr(r.Vendor, 120),
          condition: cleanStr(r.Condition, 40)?.toLowerCase() || "good",
          notes: cleanStr(r.Notes, 500),
        });
      }
      recordSummary("Assets", "assets", rows.length, opsTables.assets.length, rows.length - opsTables.assets.length, 0);
    }
  }
  {
    const rows = getSheet("Asset_Maintenance");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) markSkipped("Asset_Maintenance", "Empty (0 active rows)");
    else {
      for (const r of active) {
        const aId = assetMap.get(normalizeLegacyKey(r.AssetID));
        if (!aId) continue;
        opsTables.asset_maintenance.push({
          school_id: schoolId,
          asset_id: aId,
          maintenance_date: normalizeDate(r.MaintenanceDate) || session.start_date,
          maintenance_type: cleanStr(r.Type, 40)?.toLowerCase() || "repair",
          vendor_name: cleanStr(r.PerformedBy, 120),
          cost: Math.max(0, roundCurrency(toNum(r.Cost, 0))),
          status: cleanStr(r.Status, 40)?.toLowerCase() || "completed",
          next_due_date: normalizeDate(r.NextDueDate),
          notes: cleanStr(r.Notes || r.Description, 500),
        });
      }
      recordSummary("Asset_Maintenance", "asset_maintenance", rows.length, opsTables.asset_maintenance.length, rows.length - opsTables.asset_maintenance.length, 0);
    }
  }
  const stockMap = new Map();
  {
    const rows = getSheet("Stock_Items");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) markSkipped("Stock_Items", "Empty (0 active rows)");
    else {
      for (let i = 0; i < active.length; i++) {
        const r = active[i];
        const name = cleanStr(r.ItemName, 140);
        if (!name) continue;
        const id = uuid();
        const lid = normalizeLegacyKey(r.ID);
        if (lid) stockMap.set(lid, id);
        opsTables.stock_items.push({
          id,
          school_id: schoolId,
          item_code: cleanStr(r.ItemCode, 40) || `STK-LEG-${i + 1}`,
          name,
          category: cleanStr(r.Category, 40)?.toLowerCase() || "stationery",
          unit: cleanStr(r.Unit, 20) || "pcs",
          current_qty: Math.max(0, roundCurrency(toNum(r.CurrentStock, 0))),
          min_stock_level: Math.max(0, roundCurrency(toNum(r.MinimumStock || r.ReorderLevel, 5))),
          unit_price: Math.max(0, roundCurrency(toNum(r.UnitCost, 0))),
          location: cleanStr(r.Location, 120),
          expiry_date: normalizeDate(r.ExpiryDate),
          is_active: true,
        });
      }
      recordSummary("Stock_Items", "stock_items", rows.length, opsTables.stock_items.length, rows.length - opsTables.stock_items.length, 0);
    }
  }
  {
    const rows = getSheet("Stock_Transactions");
    const active = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r));
    if (active.length === 0) markSkipped("Stock_Transactions", "Empty (0 active rows)");
    else {
      for (const r of active) {
        const iId = stockMap.get(normalizeLegacyKey(r.ItemID));
        const qty = roundCurrency(toNum(r.Quantity, 0));
        if (!iId || qty <= 0) continue;
        const tRaw = String(r.Type ?? "in").trim().toLowerCase();
        opsTables.stock_transactions.push({
          school_id: schoolId,
          item_id: iId,
          txn_type: ["in", "out", "adjustment"].includes(tRaw) ? tRaw : "in",
          quantity: qty,
          txn_date: normalizeDate(r.TransactionDate) || session.start_date,
          party_or_dept: cleanStr(r.IssuedTo, 120),
          reference_no: cleanStr(r.Reference, 80),
          remarks: cleanStr(r.Notes || r.Reason, 300),
        });
      }
      recordSummary("Stock_Transactions", "stock_transactions", rows.length, opsTables.stock_transactions.length, rows.length - opsTables.stock_transactions.length, 0);
    }
  }

  // Mark any remaining unhandled sheets explicitly as SKIPPED
  for (const name of wb.SheetNames) {
    if (!sheetStatus.has(name)) {
      const rows = getSheet(name);
      const activeCount = rows.filter((r) => !isBlankRow(r) && !isDeletedRow(r)).length;
      if (activeCount === 0) {
        markSkipped(name, rows.length === 0 ? "Empty (0 rows)" : `All ${rows.length} rows deleted/blank`);
      } else {
        markSkipped(name, `Deferred / non-core tab (${activeCount} active rows)`);
      }
    }
  }

  // ==========================================================================
  // 6. PRINT DRY-RUN / PREVIEW REPORT (ZERO PII!)
  // ==========================================================================
  const mappedList = wb.SheetNames.filter((n) => sheetStatus.get(n)?.status === "MAPPED");
  const skippedList = wb.SheetNames.filter((n) => sheetStatus.get(n)?.status === "SKIPPED");

  console.log(`\nSHEETS DETECTED: ${wb.SheetNames.length} total (${mappedList.length} MAPPED, ${skippedList.length} SKIPPED)`);
  console.log("\n--- MAPPED SHEETS ---");
  for (const name of mappedList) {
    const info = sheetStatus.get(name);
    console.log(`  [MAPPED]  ${name.padEnd(24)} -> ${info.target}${info.reason ? ` (${info.reason})` : ""}`);
  }
  console.log("\n--- SKIPPED SHEETS ---");
  for (const name of skippedList) {
    const info = sheetStatus.get(name);
    console.log(`  [SKIPPED] ${name.padEnd(24)} : ${info.reason}`);
  }

  console.log("\n--- MIGRATION SUMMARY TABLE ---");
  const pad = (v, n) => String(v).padEnd(n);
  const padL = (v, n) => String(v).padStart(n);
  console.log(
    `${pad("Sheet", 22)} | ${pad("Target Table", 31)} | ${padL("Total", 7)} | ${padL("Valid", 7)} | ${padL("Skipped", 7)} | ${padL("Warn", 5)}`
  );
  console.log("-".repeat(93));
  for (const row of summaryRows) {
    console.log(
      `${pad(row.sheet, 22)} | ${pad(row.target, 31)} | ${padL(row.total, 7)} | ${padL(row.valid, 7)} | ${padL(row.skipped, 7)} | ${padL(row.warnings, 5)}`
    );
  }
  if (autoFamiliesCreated.length > 0) {
    console.log(`  (+ ${autoFamiliesCreated.length} auto-created families for orphan students with parent info)`);
  }

  const fmtInr = (n) => `₹${roundCurrency(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const fflCheck = roundCurrency(finStats.fflOldArrears + finStats.fflCurrentYearly - finStats.fflConcession);
  console.log("\n--- FINANCIAL SANITY CHECK (" + targetYear + ") ---");
  console.log("  [Family_Fee_Ledger]");
  console.log(`    Families in ledger         : ${finStats.fflRows}`);
  console.log(`    Old Arrears Total          : ${fmtInr(finStats.fflOldArrears)}`);
  console.log(`    Old Arrears Cleared        : ${fmtInr(finStats.fflOldCleared)}`);
  console.log(`    Current Yearly Fees        : ${fmtInr(finStats.fflCurrentYearly)}`);
  console.log(`    Total Concessions          : ${fmtInr(finStats.fflConcession)}`);
  console.log(`    Net Payable (Excel)        : ${fmtInr(finStats.fflNetPayable)}`);
  console.log(`    Formula Check (Old+Cur-Con): ${fmtInr(fflCheck)} (delta: ${fmtInr(fflCheck - finStats.fflNetPayable)})`);
  console.log(`    Total Paid (Excel)         : ${fmtInr(finStats.fflTotalPaid)} (Cash: ${fmtInr(finStats.fflCashPaid)} | Online: ${fmtInr(finStats.fflOnlinePaid)})`);
  console.log(`    Due Balance (Excel)        : ${fmtInr(finStats.fflDueAmount)}`);
  console.log("  [Generated student_fee_dues preview]");
  console.log(`    Dues Rows                  : ${dueInserts.length}`);
  console.log(`    Total Base                 : ${fmtInr(finStats.duesTotalBase)}`);
  console.log(`    Legacy Delta Concession    : ${fmtInr(finStats.duesTotalConcession)} (reconciles ChildrenJSON -> CurrentYearlyFees; excludes ₹82,200 family concession)`);
  console.log(`    Total Net (==Cur for kids) : ${fmtInr(finStats.duesTotalNet)}`);
  console.log(`    Total Paid Allocated       : ${fmtInr(finStats.duesTotalPaid)} (overpayment clamp: ${finStats.duesOverpaidFamilies} families, excess=${fmtInr(finStats.duesOverpaidExcess)})`);
  console.log("  [Childless / Unlinked Families Diagnostic (ZERO PII)]");
  console.log(`    Unlinked Non-Zero Families : ${finStats.childlessFamiliesCount} (all-zero skipped: ${childlessDiag.allZeroSkipped})`);
  console.log(`      Soft-deleted in PS       : ${childlessDiag.softDeletedInPS} | TC/inactive in PS: ${childlessDiag.inactiveTcInPS} | Soft-deleted in JSON: ${childlessDiag.softDeletedInJson}`);
  console.log(`      Match active Father+Addr : ${childlessDiag.matchedFatherAddr} | Father only: ${childlessDiag.matchedFatherOnly} | Truly zero match: ${childlessDiag.trulyZeroMatch}`);
  console.log(`    Unlinked Amounts           : Cur=${fmtInr(finStats.childlessCurrentYearlySum)} (unpaid: ${finStats.childlessUnpaidCurrentCount} fams / ${fmtInr(finStats.childlessUnpaidCurrentSum)}) | Old=${fmtInr(finStats.childlessOldArrearsSum)} | OldClr=${fmtInr(finStats.childlessOldClearedSum)} | CurClr=${fmtInr(finStats.childlessCurrClearedSum)} | Paid=${fmtInr(finStats.childlessPaidSum)}`);
  console.log(`    Rolled to families.old_*   : ${finStats.childlessRolledToArrears} families (notes tagged with [Unlinked ${targetYear} balance...])`);
  console.log("  [Simulated Live ERP UI Totals (/api/school/fees/family-ledger) vs Excel]");
  console.log(`    Total Expected (Net Pay.)  : ERP=${fmtInr(finStats.erpSimExpected)} | Excel=${fmtInr(finStats.fflNetPayable)} | Drift=${fmtInr(finStats.erpSimExpected - finStats.fflNetPayable)}`);
  console.log(`    Total Concessions (Once)   : ERP=${fmtInr(finStats.erpSimConcession)} | Excel=${fmtInr(finStats.fflConcession)} | Drift=${fmtInr(finStats.erpSimConcession - finStats.fflConcession)}`);
  console.log(`    Total Paid (Due-capped)    : ERP=${fmtInr(finStats.erpSimPaid)} | Excel=${fmtInr(finStats.fflTotalPaid)} | Overpay Clamp=${fmtInr(finStats.erpSimPaid - finStats.fflTotalPaid)}`);
  console.log(`    Total Pending              : ERP=${fmtInr(finStats.erpSimPending)} | Excel=${fmtInr(finStats.fflDueAmount)} | Drift=${fmtInr(finStats.erpSimPending - finStats.fflDueAmount)}`);
  console.log("  [Fee_Transactions — Canonical Receipts]");
  console.log(`    Valid Receipts (${targetYear}) : ${finStats.txValidCount} (Split Cash+Online: ${finStats.txSplitCount} | student_id=null: ${finStats.txNullStudentCount} / ${fmtInr(finStats.txNullStudentAmt)})`);
  console.log(`    Total Collected            : ${fmtInr(finStats.txTotalCollected)} (Cash: ${fmtInr(finStats.txCashCollected)} | Online: ${fmtInr(finStats.txOnlineCollected)})`);
  console.log(`    Allocated Old vs Current   : Old=${fmtInr(finStats.txOldAllocated)} | Current=${fmtInr(finStats.txCurrentAllocated)}`);
  console.log(`    Duplicate Physical Slips   : ${finStats.txDupSlipCountActive} within ${targetYear} | ${finStats.txDupSlipCountAllYears} across ALL years`);
  console.log(`    Blank Physical Slips       : ${finStats.txBlankSlipCount}`);
  console.log(`    Skipped Non-${targetYear} Rows  : ${finStats.txSkippedOtherYearCount} (${fmtInr(finStats.txSkippedOtherYearAmt)})`);
  console.log(`    Skipped Orphan Parent Tx   : ${finStats.txOrphanParentCount} (${fmtInr(finStats.txOrphanParentAmt)})`);
  console.log(`    Tx vs FFL Paid Delta       : ${fmtInr(finStats.txTotalCollected - finStats.fflTotalPaid)} (₹0.00 = exact match!)`);
  console.log("  [Parent Portal Safety]");
  console.log(`    Blank/Invalid Phone Fams   : ${pBlankPhone} (assigned unique MISSING-<LegacyParentID>, portal_enabled=false; zero shared 0000000000)`);

  if (warnings.length > 0) {
    console.log(`\n--- ANONYMIZED WARNINGS (${warnings.length}) ---`);
    const maxShow = 40;
    for (const w of warnings.slice(0, maxShow)) {
      console.log(`  ! ${w}`);
    }
    if (warnings.length > maxShow) {
      console.log(`  ... and ${warnings.length - maxShow} more warnings.`);
    }
  }

  // Stop here if --dry-run!
  if (!opts.commit) {
    console.log("\n[DRY-RUN COMPLETE] ZERO rows were written to Supabase.");
    console.log("Review totals and warnings above before running with --commit.");
    return;
  }

  // ==========================================================================
  // 7. COMMIT PHASE (STRICT FK DEPENDENCY ORDER, BATCHED 300 / 500)
  // ==========================================================================
  console.log("\n[COMMIT] Writing batches to Supabase ...");

  // 1. school_settings (non-destructive) & school_periods
  if (settingsPatch && Object.keys(settingsPatch).length > 0) {
    if (existingSettings) {
      const { error } = await supabase
        .from("school_settings")
        .update({ ...settingsPatch, updated_at: new Date().toISOString() })
        .eq("id", existingSettings.id)
        .eq("school_id", schoolId);
      if (error) throw new Error(`[school_settings] update failed: ${sanitizeError(error)}`);
    } else {
      const { error } = await supabase
        .from("school_settings")
        .insert({
          school_id: schoolId,
          receipt_prefix: "REC",
          tc_prefix: "TC",
          whatsapp_config: {},
          ui_preferences: {},
          whatsapp_templates: {},
          fee_config: {},
          grading_scale: [],
          hall_ticket_config: {},
          id_card_config: {},
          working_days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
          ...settingsPatch,
        });
      if (error) throw new Error(`[school_settings] insert failed: ${sanitizeError(error)}`);
    }
    console.log(`  OK school_settings patched (${Object.keys(settingsPatch).join(", ")})`);
  }
  console.log(`  OK school_periods inserted: ${await batchInsert(supabase, "school_periods", periodInserts, 300)}`);

  // 2. teachers
  console.log(`  OK teachers inserted: ${await batchInsert(supabase, "teachers", teacherInserts, 300)}`);

  // 3. classes, subjects, teacher_assignments
  console.log(`  OK classes inserted: ${await batchInsert(supabase, "classes", classInserts, 300)}`);
  console.log(`  OK subjects inserted: ${await batchInsert(supabase, "subjects", subjectInserts, 300)}`);
  console.log(`  OK teacher_assignments inserted: ${await batchInsert(supabase, "teacher_assignments", taInserts, 300)}`);

  // 4. families (main + orphan auto-created)
  console.log(`  OK families inserted: ${await batchInsert(supabase, "families", [...familyInserts, ...autoFamiliesCreated], 300)}`);

  // 5. students & student_enrollments
  console.log(`  OK students inserted: ${await batchInsert(supabase, "students", studentInserts, 300)}`);
  console.log(
    `  OK student_enrollments upserted: ${await batchUpsert(supabase, "student_enrollments", enrollmentInserts, "school_id,academic_session_id,student_id", 300)}`
  );

  // 6. fee_heads, fee_structures, fee_concessions, student_fee_dues
  console.log(`  OK fee_heads inserted: ${await batchInsert(supabase, "fee_heads", feeHeadInserts, 300)}`);
  console.log(
    `  OK fee_structures upserted: ${await batchUpsert(supabase, "fee_structures", feeStructureInserts, "school_id,academic_session_id,class_id,fee_head_id", 300)}`
  );
  console.log(`  OK fee_concessions inserted: ${await batchInsert(supabase, "fee_concessions", concessionInserts, 300)}`);
  console.log(
    `  OK student_fee_dues upserted: ${await batchUpsert(supabase, "student_fee_dues", dueInserts, "school_id,academic_session_id,student_id,fee_head_id,billing_period", 300)}`
  );

  // 7. fee_transactions
  console.log(`  OK fee_transactions inserted: ${await batchInsert(supabase, "fee_transactions", txInserts, 300)}`);

  // 8. timetable_entries
  console.log(
    `  OK timetable_entries upserted: ${await batchUpsert(supabase, "timetable_entries", ttInserts, "school_id,academic_session_id,day_of_week,period_id,class_id", 300)}`
  );

  // 9. exams, exam_schedules, exam_marks
  console.log(`  OK exams inserted: ${await batchInsert(supabase, "exams", examInserts, 300)}`);
  console.log(
    `  OK exam_schedules upserted: ${await batchUpsert(supabase, "exam_schedules", scheduleInserts, "school_id,exam_id,class_id,subject_id", 300)}`
  );
  console.log(
    `  OK exam_marks upserted: ${await batchUpsert(supabase, "exam_marks", markInserts, "school_id,exam_schedule_id,student_id", 300)}`
  );

  // 10. student_attendance (batch 500)
  console.log(
    `  OK student_attendance upserted: ${await batchUpsert(supabase, "student_attendance", attInserts, "school_id,academic_session_id,student_id,attendance_date", 500)}`
  );

  // 11. tc_records
  console.log(`  OK tc_records inserted: ${await batchInsert(supabase, "tc_records", tcInserts, 300)}`);

  // 12. Ops tables
  for (const [tbl, rows] of Object.entries(opsTables)) {
    if (rows.length > 0) {
      console.log(`  OK ${tbl} inserted: ${await batchInsert(supabase, tbl, rows, 300)}`);
    }
  }

  console.log("\n[COMMIT COMPLETE] Migration finished cleanly.");
}

main().catch((err) => {
  console.error("\n[MIGRATION FAILED]", sanitizeError(err));
  process.exit(1);
});
