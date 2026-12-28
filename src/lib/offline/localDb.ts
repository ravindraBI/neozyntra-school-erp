import Dexie, { type Table } from "dexie";
import { roundCurrency } from "@/lib/fees/calc";
import {
  DEFAULT_FEE_POLICY_CONFIG,
  type FamilyLedgerItem,
  type FamilyLedgerKpis,
  type FamilyLedgerResponse,
  type FeePolicyConfig,
  type StudentLedgerResponse,
} from "@/types/fees";
import {
  isMissingFieldValue,
  type StudentDirectoryItem,
  type StudentIdFilter,
  type StudentIdFilterCounts,
  type StudentsListResponse,
} from "@/types/students";

/**
 * Multi-Tenant Offline Database (Dexie / IndexedDB) for NeoZyntra School ERP.
 *
 * STRICT SECURITY INVARIANTS:
 *  1. Every table stores `school_id` and leads every compound index with `school_id`.
 *     All read/write helpers reject empty/missing or mismatched `school_id`.
 *  2. Super Admin routes and role are ALWAYS online-only.
 *     Offline cache/queue is ONLY permitted for:
 *       - School Admin: Fees & Students modules (+ Classes lookup metadata)
 *       - Teacher: Attendance module (+ Classes lookup metadata)
 *  3. On logout, clear all cached tables (`classes`, `students`, `fees`, `attendance`)
 *     and already-synced queue items while preserving unsynced `syncQueue` items.
 */

export type OfflineRole =
  | "super_admin"
  | "school_admin"
  | "teacher"
  | "accountant"
  | "staff"
  | string;

export type OfflineModule = "classes" | "fees" | "students" | "attendance";
export type SyncAction = "create" | "update" | "delete" | "upsert";
export type SyncStatus = "pending" | "syncing" | "synced" | "failed";

export interface OfflineClassRecord {
  id: string;
  school_id: string;
  name: string;
  section: string;
  wing: string | null;
  room_no: string | null;
  display_order: number;
  is_active: boolean;
  updated_at: string;
}

export interface OfflineStudentRecord {
  id: string;
  school_id: string;
  family_id: string | null;
  admission_no: string;
  scholar_no: string | null;
  full_name: string;
  father_name: string;
  phone: string;
  class_id: string | null;
  roll_no: string | null;
  status: string;
  updated_at: string;
  /** Cached directory item for zero-change offline UI fallback (no raw Aadhaar). */
  data?: StudentDirectoryItem;
}

export interface OfflineFeeRecord {
  id: string;
  school_id: string;
  academic_session_id: string;
  family_id: string | null;
  student_id: string | null;
  record_type: "family_summary" | "student_due" | "student_ledger" | "receipt_draft";
  amount: number;
  paid_amount: number;
  pending_amount: number;
  status: string;
  payload: Record<string, unknown>;
  updated_at: string;
}

export interface OfflineAttendanceRecord {
  id: string;
  school_id: string;
  academic_session_id: string;
  class_id: string;
  student_id: string;
  attendance_date: string;
  status: "present" | "absent" | "late" | "half_day" | "leave";
  remarks: string | null;
  is_locked: boolean;
  updated_at: string;
}

export interface OfflineSyncQueueItem {
  id?: number;
  school_id: string;
  module: Exclude<OfflineModule, "classes">;
  tableName: string;
  action: SyncAction;
  /** Stored payload object (intentionally NOT indexed to prevent IndexedDB DataError). */
  payload: Record<string, unknown>;
  clientUuid: string;
  status: SyncStatus;
  createdAt: string;
  errorMessage: string | null;
  retryCount: number;
  updatedAt: string;
}

class NeoZyntraLocalDb extends Dexie {
  classes!: Table<OfflineClassRecord, string>;
  students!: Table<OfflineStudentRecord, string>;
  fees!: Table<OfflineFeeRecord, string>;
  attendance!: Table<OfflineAttendanceRecord, string>;
  syncQueue!: Table<OfflineSyncQueueItem, number>;

  constructor() {
    super("neozyntra_erp_offline");

    // Version 1 schema (kept for clean Dexie upgrades from existing browsers).
    this.version(1).stores({
      students:
        "id, school_id, [school_id+id], [school_id+admission_no], [school_id+status], [school_id+class_id], full_name, updated_at",
      fees:
        "id, school_id, [school_id+family_id], [school_id+student_id], [school_id+status], [school_id+academic_session_id], record_type, updated_at",
      attendance:
        "id, school_id, [school_id+academic_session_id+attendance_date+class_id], [school_id+student_id+attendance_date], class_id, attendance_date, status, updated_at",
      syncQueue:
        "++id, school_id, [school_id+status], [school_id+module], module, entity_type, operation, status, created_at",
    });

    // Version 2: adds `classes` table + standardizes `syncQueue` fields
    // (`tableName, action, clientUuid, status, createdAt, errorMessage`, with `payload` stored unindexed).
    this.version(2)
      .stores({
        classes:
          "id, school_id, [school_id+is_active], display_order, name, updated_at",
        students:
          "id, school_id, [school_id+id], [school_id+admission_no], [school_id+status], [school_id+class_id], full_name, updated_at",
        fees:
          "id, school_id, [school_id+family_id], [school_id+student_id], [school_id+status], [school_id+academic_session_id], record_type, updated_at",
        attendance:
          "id, school_id, [school_id+academic_session_id+attendance_date+class_id], [school_id+student_id+attendance_date], class_id, attendance_date, status, updated_at",
        syncQueue:
          "++id, school_id, [school_id+status], [school_id+tableName], tableName, action, clientUuid, status, createdAt, errorMessage",
      })
      .upgrade((tx) => {
        return tx
          .table("syncQueue")
          .toCollection()
          .modify((row: Record<string, unknown>) => {
            if (!row.tableName) row.tableName = row.entity_type ?? row.module ?? "unknown";
            if (!row.action) row.action = row.operation ?? "create";
            if (!row.clientUuid) {
              row.clientUuid =
                typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                  ? crypto.randomUUID()
                  : `legacy-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
            }
            if (!row.createdAt) row.createdAt = row.created_at ?? new Date().toISOString();
            if (!row.updatedAt) row.updatedAt = row.updated_at ?? row.createdAt;
            if (row.errorMessage === undefined) row.errorMessage = row.last_error ?? null;
            if (typeof row.retryCount !== "number") {
              row.retryCount = typeof row.retry_count === "number" ? row.retry_count : 0;
            }
            delete row.entity_type;
            delete row.entity_id;
            delete row.operation;
            delete row.endpoint;
            delete row.method;
            delete row.retry_count;
            delete row.last_error;
            delete row.created_at;
            delete row.updated_at;
          });
      });
  }
}

let dbInstance: NeoZyntraLocalDb | null = null;

/** Returns the singleton Dexie instance in the browser, or null during SSR. */
export function getLocalDb(): NeoZyntraLocalDb | null {
  if (typeof window === "undefined") return null;
  if (!dbInstance) {
    dbInstance = new NeoZyntraLocalDb();
  }
  return dbInstance;
}

function requireSchoolId(schoolId: string | null | undefined): string {
  const cleaned = String(schoolId ?? "").trim();
  if (!cleaned) {
    throw new Error(
      "Offline DB access blocked: a valid school_id is required for tenant isolation."
    );
  }
  return cleaned;
}

/**
 * Strict multi-tenant offline gating:
 * - Super Admin is ALWAYS online-only.
 * - School Admin: Fees, Students (+ Classes lookup metadata).
 * - Teacher: Attendance (+ Classes lookup metadata).
 */
export function isOfflineAllowedForRoleModule(
  role: OfflineRole | null | undefined,
  mod: OfflineModule
): boolean {
  const normalized = String(role ?? "").trim().toLowerCase();
  if (!normalized || normalized === "super_admin") return false;
  if (normalized === "school_admin") {
    return mod === "fees" || mod === "students" || mod === "classes";
  }
  if (normalized === "teacher") {
    return mod === "attendance" || mod === "classes";
  }
  return false;
}

export function isOfflineAllowedForRoute(
  pathname: string,
  role?: OfflineRole | null
): boolean {
  const path = String(pathname ?? "").trim().toLowerCase();
  if (
    path === "/super-admin" ||
    path.startsWith("/super-admin/") ||
    path === "/api/super-admin" ||
    path.startsWith("/api/super-admin/")
  ) {
    return false;
  }

  const normalizedRole = role ? String(role).trim().toLowerCase() : null;
  if (normalizedRole === "super_admin") return false;

  const isFeesRoute =
    path === "/dashboard/fees" || path.startsWith("/dashboard/fees/");
  const isStudentsRoute =
    path === "/dashboard/students" || path.startsWith("/dashboard/students/");
  const isAttendanceRoute =
    path === "/teacher/attendance" ||
    path.startsWith("/teacher/attendance/") ||
    path === "/dashboard/attendance" ||
    path.startsWith("/dashboard/attendance/");

  if (normalizedRole === "school_admin") {
    return isFeesRoute || isStudentsRoute;
  }
  if (normalizedRole === "teacher") {
    return isAttendanceRoute;
  }
  return isFeesRoute || isStudentsRoute || isAttendanceRoute;
}

// ============================================================================
// TENANT-SCOPED CLASSES HELPERS
// ============================================================================

export async function listOfflineClasses(
  schoolId: string,
  activeOnly = true
): Promise<OfflineClassRecord[]> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return [];

  const rows = await db.classes.where("school_id").equals(scopedSchoolId).toArray();
  const filtered = activeOnly ? rows.filter((c) => c.is_active !== false) : rows;
  return filtered.sort((a, b) => {
    if (a.display_order !== b.display_order) return a.display_order - b.display_order;
    const n = a.name.localeCompare(b.name);
    return n !== 0 ? n : a.section.localeCompare(b.section);
  });
}

export async function putOfflineClasses(
  schoolId: string,
  rows: OfflineClassRecord[],
  replaceSchoolSlice = false
): Promise<number> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return 0;

  const scopedRows = rows.map((row) => {
    if (row.school_id && row.school_id !== scopedSchoolId) {
      throw new Error("Cross-tenant write blocked in localDb.classes.");
    }
    return { ...row, school_id: scopedSchoolId };
  });

  if (replaceSchoolSlice) {
    await db.transaction("rw", db.classes, async () => {
      await db.classes.where("school_id").equals(scopedSchoolId).delete();
      if (scopedRows.length > 0) await db.classes.bulkPut(scopedRows);
    });
  } else if (scopedRows.length > 0) {
    await db.classes.bulkPut(scopedRows);
  }
  return scopedRows.length;
}

// ============================================================================
// TENANT-SCOPED STUDENTS HELPERS & OFFLINE QUERY FALLBACK
// ============================================================================

export async function listOfflineStudents(
  schoolId: string,
  filters?: { classId?: string; status?: string }
): Promise<OfflineStudentRecord[]> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return [];

  if (filters?.classId) {
    const rows = await db.students
      .where("[school_id+class_id]")
      .equals([scopedSchoolId, filters.classId])
      .toArray();
    return filters.status ? rows.filter((r) => r.status === filters.status) : rows;
  }

  if (filters?.status) {
    return db.students
      .where("[school_id+status]")
      .equals([scopedSchoolId, filters.status])
      .toArray();
  }

  return db.students.where("school_id").equals(scopedSchoolId).toArray();
}

export async function putOfflineStudents(
  schoolId: string,
  rows: OfflineStudentRecord[],
  replaceSchoolSlice = false
): Promise<number> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return 0;

  const scopedRows = rows.map((row) => {
    if (row.school_id && row.school_id !== scopedSchoolId) {
      throw new Error("Cross-tenant write blocked in localDb.students.");
    }
    return { ...row, school_id: scopedSchoolId };
  });

  if (replaceSchoolSlice) {
    await db.transaction("rw", db.students, async () => {
      await db.students.where("school_id").equals(scopedSchoolId).delete();
      if (scopedRows.length > 0) await db.students.bulkPut(scopedRows);
    });
  } else if (scopedRows.length > 0) {
    await db.students.bulkPut(scopedRows);
  }
  return scopedRows.length;
}

export function mapDirectoryStudentToOffline(
  schoolId: string,
  item: StudentDirectoryItem,
  updatedAt = new Date().toISOString()
): OfflineStudentRecord {
  const scopedSchoolId = requireSchoolId(schoolId);
  // Ensure raw Aadhaar is never cached locally.
  const sanitized: StudentDirectoryItem = { ...item };
  delete (sanitized as unknown as Record<string, unknown>).aadhaar_no;

  return {
    id: item.id,
    school_id: scopedSchoolId,
    family_id: item.family_id ?? null,
    admission_no: item.admission_no,
    scholar_no: item.scholar_no ?? null,
    full_name: item.full_name,
    father_name: item.father_name,
    phone: item.phone,
    class_id: item.class_id ?? null,
    roll_no: item.roll_no ?? null,
    status: item.status,
    updated_at: item.updated_at || updatedAt,
    data: sanitized,
  };
}

function offlineRowToDirectoryItem(row: OfflineStudentRecord): StudentDirectoryItem {
  if (row.data) return row.data;
  return {
    id: row.id,
    school_id: row.school_id,
    family_id: row.family_id,
    admission_no: row.admission_no,
    full_name: row.full_name,
    gender: null,
    dob: null,
    father_name: row.father_name,
    mother_name: null,
    phone: row.phone,
    alt_phone: null,
    category: null,
    samagra_id: null,
    address: null,
    photo_url: null,
    admission_date: "",
    status: row.status,
    created_at: row.updated_at,
    updated_at: row.updated_at,
    scholar_no: row.scholar_no,
    apaar_id: null,
    pen_no: null,
    family_samagra_id: null,
    name_as_per_aadhaar: null,
    caste: null,
    religion: null,
    nationality: null,
    blood_group: null,
    house: null,
    previous_school: null,
    prev_school_contact: null,
    bank_account_holder: null,
    bank_account_no: null,
    bank_ifsc: null,
    bank_name: null,
    concession_percent: null,
    transport_opted: null,
    transport_route: null,
    medical_notes: null,
    extra_details: null,
    aadhaar_masked: null,
    has_aadhaar: false,
    has_bank: false,
    class_id: row.class_id,
    class_name: null,
    class_section: null,
    roll_no: row.roll_no,
    enrollment_id: null,
    family_code: null,
    sibling_count: 0,
  };
}

function matchesStudentIdFilter(
  s: StudentDirectoryItem,
  filter: StudentIdFilter
): boolean {
  switch (filter) {
    case "missing_apaar":
      return isMissingFieldValue(s.apaar_id);
    case "missing_samagra":
      return isMissingFieldValue(s.samagra_id);
    case "missing_pen":
      return isMissingFieldValue(s.pen_no);
    case "missing_scholar":
      return isMissingFieldValue(s.scholar_no);
    case "missing_bank":
      return !s.has_bank;
    case "missing_photo":
      return isMissingFieldValue(s.photo_url);
    default:
      return true;
  }
}

export async function queryOfflineStudentsResponse(
  schoolId: string,
  params: {
    sessionId?: string | null;
    sessionName?: string | null;
    search?: string;
    classId?: string;
    status?: string;
    idFilter?: StudentIdFilter;
    page?: number;
    pageSize?: number;
  }
): Promise<StudentsListResponse> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const [rows, cachedClasses] = await Promise.all([
    listOfflineStudents(scopedSchoolId),
    listOfflineClasses(scopedSchoolId, false),
  ]);

  const items = rows.map(offlineRowToDirectoryItem);
  const search = (params.search ?? "").trim().toLowerCase();
  const classId = (params.classId ?? "").trim();
  const statusFilter = (params.status ?? "active").trim().toLowerCase();
  const idFilter: StudentIdFilter = params.idFilter ?? "all";
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, params.pageSize ?? 50));

  const statusCounts = {
    all: items.length,
    active: 0,
    tc_issued: 0,
    discontinued: 0,
  };
  for (const s of items) {
    if (s.status === "active") statusCounts.active += 1;
    else if (s.status === "tc_issued") statusCounts.tc_issued += 1;
    else if (s.status === "discontinued") statusCounts.discontinued += 1;
  }

  const baseFiltered = items.filter((s) => {
    if (statusFilter !== "all" && s.status !== statusFilter) return false;
    if (classId && classId !== "all" && s.class_id !== classId) return false;
    if (search) {
      const hay = [
        s.full_name,
        s.admission_no,
        s.scholar_no ?? "",
        s.father_name,
        s.phone,
        s.family_code ?? "",
        s.apaar_id ?? "",
        s.samagra_id ?? "",
        s.pen_no ?? "",
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(search)) return false;
    }
    return true;
  });

  const idFilterCounts: StudentIdFilterCounts = {
    all: baseFiltered.length,
    missing_apaar: 0,
    missing_samagra: 0,
    missing_pen: 0,
    missing_scholar: 0,
    missing_bank: 0,
    missing_photo: 0,
  };
  for (const s of baseFiltered) {
    if (isMissingFieldValue(s.apaar_id)) idFilterCounts.missing_apaar += 1;
    if (isMissingFieldValue(s.samagra_id)) idFilterCounts.missing_samagra += 1;
    if (isMissingFieldValue(s.pen_no)) idFilterCounts.missing_pen += 1;
    if (isMissingFieldValue(s.scholar_no)) idFilterCounts.missing_scholar += 1;
    if (!s.has_bank) idFilterCounts.missing_bank += 1;
    if (isMissingFieldValue(s.photo_url)) idFilterCounts.missing_photo += 1;
  }

  const filtered = baseFiltered
    .filter((s) => matchesStudentIdFilter(s, idFilter))
    .sort((a, b) => a.full_name.localeCompare(b.full_name));

  const start = (page - 1) * pageSize;
  const paged = filtered.slice(start, start + pageSize);

  const classes =
    cachedClasses.length > 0
      ? cachedClasses.map((c) => ({ id: c.id, name: c.name, section: c.section }))
      : Array.from(
          new Map(
            items
              .filter((s) => s.class_id && s.class_name)
              .map((s) => [
                s.class_id!,
                {
                  id: s.class_id!,
                  name: s.class_name!,
                  section: s.class_section ?? "",
                },
              ])
          ).values()
        );

  return {
    students: paged,
    total: filtered.length,
    page,
    pageSize,
    activeSessionId: params.sessionId ?? null,
    activeSessionName: params.sessionName ?? null,
    classes,
    statusCounts,
    idFilterCounts,
  };
}

// ============================================================================
// TENANT-SCOPED FEES HELPERS & OFFLINE QUERY FALLBACK
// ============================================================================

export async function listOfflineFees(
  schoolId: string,
  filters?: {
    academicSessionId?: string;
    status?: string;
    familyId?: string;
    recordType?: OfflineFeeRecord["record_type"];
  }
): Promise<OfflineFeeRecord[]> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return [];

  let rows: OfflineFeeRecord[];
  if (filters?.familyId) {
    rows = await db.fees
      .where("[school_id+family_id]")
      .equals([scopedSchoolId, filters.familyId])
      .toArray();
  } else if (filters?.academicSessionId) {
    rows = await db.fees
      .where("[school_id+academic_session_id]")
      .equals([scopedSchoolId, filters.academicSessionId])
      .toArray();
  } else {
    rows = await db.fees.where("school_id").equals(scopedSchoolId).toArray();
  }

  return rows.filter(
    (r) =>
      (!filters?.academicSessionId ||
        r.academic_session_id === filters.academicSessionId) &&
      (!filters?.status || r.status === filters.status) &&
      (!filters?.recordType || r.record_type === filters.recordType)
  );
}

export async function putOfflineFees(
  schoolId: string,
  rows: OfflineFeeRecord[]
): Promise<number> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db || rows.length === 0) return 0;

  const scopedRows = rows.map((row) => {
    if (row.school_id && row.school_id !== scopedSchoolId) {
      throw new Error("Cross-tenant write blocked in localDb.fees.");
    }
    return { ...row, school_id: scopedSchoolId };
  });

  await db.fees.bulkPut(scopedRows);
  return scopedRows.length;
}

export async function replaceOfflineFamilyLedgerCache(
  schoolId: string,
  sessionId: string,
  families: FamilyLedgerItem[]
): Promise<number> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return 0;

  const nowIso = new Date().toISOString();
  const records: OfflineFeeRecord[] = families.map((f) => ({
    id: `fam:${sessionId || "default"}:${f.family_id}`,
    school_id: scopedSchoolId,
    academic_session_id: sessionId || "default",
    family_id: f.family_id,
    student_id: null,
    record_type: "family_summary",
    amount: f.net_payable,
    paid_amount: f.total_paid,
    pending_amount: f.total_pending,
    status: f.status,
    payload: f as unknown as Record<string, unknown>,
    updated_at: nowIso,
  }));

  await db.transaction("rw", db.fees, async () => {
    const existing = await db.fees
      .where("[school_id+academic_session_id]")
      .equals([scopedSchoolId, sessionId || "default"])
      .toArray();
    const deleteIds = existing
      .filter((r) => r.record_type === "family_summary")
      .map((r) => r.id);
    if (deleteIds.length > 0) await db.fees.bulkDelete(deleteIds);
    if (records.length > 0) await db.fees.bulkPut(records);
  });

  return records.length;
}

export async function queryOfflineFamilyLedgerResponse(
  schoolId: string,
  params: {
    sessionId?: string | null;
    sessionName?: string | null;
    search?: string;
    classId?: string;
    village?: string;
    siblingsOnly?: boolean;
    status?: string;
    feeConfig?: FeePolicyConfig;
  }
): Promise<FamilyLedgerResponse> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const [feeRows, cachedClasses] = await Promise.all([
    listOfflineFees(scopedSchoolId, {
      academicSessionId: params.sessionId || undefined,
      recordType: "family_summary",
    }),
    listOfflineClasses(scopedSchoolId, false),
  ]);

  const allItems = feeRows
    .map((r) => r.payload as unknown as FamilyLedgerItem)
    .filter((item) => item && typeof item.family_id === "string");

  const villageSet = new Set<string>();
  for (const item of allItems) {
    if (item.village?.trim()) villageSet.add(item.village.trim());
  }

  const searchQ = (params.search ?? "").trim().toLowerCase();
  const classFilter = (params.classId ?? "").trim();
  const villageFilter = (params.village ?? "").trim().toLowerCase();
  const statusFilter = (params.status ?? "").trim().toLowerCase();

  const filtered = allItems
    .filter((item) => {
      if (params.siblingsOnly && item.siblings_count < 2) return false;
      if (classFilter && classFilter !== "all") {
        if (!item.siblings.some((s) => s.class_id === classFilter)) return false;
      }
      if (villageFilter && villageFilter !== "all") {
        if ((item.village ?? "").toLowerCase() !== villageFilter) return false;
      }
      if (statusFilter && statusFilter !== "all") {
        if (item.status.toLowerCase() !== statusFilter) return false;
      }
      if (searchQ) {
        const sibText = item.siblings
          .map(
            (s) =>
              `${s.full_name} ${s.admission_no} ${s.scholar_no ?? ""} ${s.class_label}`
          )
          .join(" ");
        const hay =
          `${item.family_code} ${item.father_name} ${item.mother_name ?? ""} ${item.primary_phone} ${item.whatsapp_number ?? ""} ${item.village ?? ""} ${sibText}`.toLowerCase();
        if (!hay.includes(searchQ)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (b.total_pending !== a.total_pending) return b.total_pending - a.total_pending;
      return a.father_name.localeCompare(b.father_name);
    });

  const kpis: FamilyLedgerKpis = {
    totalFamilies: filtered.length,
    totalExpected: 0,
    oldArrearsPending: 0,
    oldArrearsTotal: 0,
    oldArrearsPaidTotal: 0,
    currentDuesTotal: 0,
    currentCollected: 0,
    totalCollected: 0,
    totalConcessions: 0,
    totalAutoWaivers: 0,
    netPending: 0,
    clearedCount: 0,
    partialCount: 0,
    pendingCount: 0,
  };
  for (const f of filtered) {
    kpis.totalExpected = roundCurrency(kpis.totalExpected + f.net_payable);
    kpis.oldArrearsTotal = roundCurrency(kpis.oldArrearsTotal + f.old_fees_arrears);
    kpis.oldArrearsPaidTotal = roundCurrency(
      kpis.oldArrearsPaidTotal + f.old_arrears_paid
    );
    kpis.oldArrearsPending = roundCurrency(
      kpis.oldArrearsPending + f.old_arrears_pending
    );
    kpis.currentDuesTotal = roundCurrency(kpis.currentDuesTotal + f.current_dues_total);
    kpis.currentCollected = roundCurrency(kpis.currentCollected + f.current_paid_total);
    kpis.totalCollected = roundCurrency(kpis.totalCollected + f.total_paid);
    kpis.totalConcessions = roundCurrency(kpis.totalConcessions + f.concession_amount);
    kpis.totalAutoWaivers = roundCurrency(
      kpis.totalAutoWaivers + f.auto_waiver_amount
    );
    kpis.netPending = roundCurrency(kpis.netPending + f.total_pending);
    if (f.status === "Cleared") kpis.clearedCount += 1;
    else if (f.status === "Partial") kpis.partialCount += 1;
    else kpis.pendingCount += 1;
  }

  return {
    families: filtered,
    kpis,
    feeConfig: params.feeConfig ?? DEFAULT_FEE_POLICY_CONFIG,
    classes: cachedClasses.map((c) => ({
      id: c.id,
      name: c.name,
      section: c.section,
      display_order: c.display_order,
    })),
    villages: Array.from(villageSet).sort((a, b) => a.localeCompare(b)),
    activeSessionId: params.sessionId ?? null,
    activeSessionName: params.sessionName ?? null,
  };
}

export async function putOfflineStudentLedger(
  schoolId: string,
  sessionId: string | null,
  ledger: StudentLedgerResponse
): Promise<void> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return;

  const sessKey = sessionId || ledger.activeSessionId || "default";
  await db.fees.put({
    id: `stu:${sessKey}:${ledger.student.id}`,
    school_id: scopedSchoolId,
    academic_session_id: sessKey,
    family_id: ledger.student.family_id ?? null,
    student_id: ledger.student.id,
    record_type: "student_ledger",
    amount: ledger.summary.totalNet,
    paid_amount: ledger.summary.totalPaid,
    pending_amount: ledger.summary.totalPending,
    status: ledger.summary.totalPending > 0 ? "pending" : "paid",
    payload: ledger as unknown as Record<string, unknown>,
    updated_at: new Date().toISOString(),
  });
}

export async function queryOfflineStudentLedgerResponse(
  schoolId: string,
  sessionId: string | null,
  studentId: string
): Promise<StudentLedgerResponse | null> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return null;

  const sessKey = sessionId || "default";
  const exact = await db.fees.get(`stu:${sessKey}:${studentId}`);
  if (exact && exact.school_id === scopedSchoolId) {
    return exact.payload as unknown as StudentLedgerResponse;
  }

  // Fallback synthesis from cached student + family_summary rows strictly within school_id.
  const studentRow = await db.students
    .where("[school_id+id]")
    .equals([scopedSchoolId, studentId])
    .first();
  if (!studentRow) return null;

  const familySummaries = studentRow.family_id
    ? await listOfflineFees(scopedSchoolId, {
        academicSessionId: sessionId || undefined,
        familyId: studentRow.family_id,
        recordType: "family_summary",
      })
    : [];
  const fam = familySummaries[0]?.payload as unknown as FamilyLedgerItem | undefined;
  const sib = fam?.siblings.find((s) => s.student_id === studentId);
  const dir = offlineRowToDirectoryItem(studentRow);

  const dues = (sib?.pending_items ?? []).map((p) => ({
    id: p.due_id,
    school_id: scopedSchoolId,
    academic_session_id: sessKey,
    student_id: studentId,
    fee_head_id: p.fee_head_id,
    billing_period: p.billing_period,
    due_date: p.due_date,
    base_amount: p.net_amount,
    concession_amount: 0,
    net_amount: p.net_amount,
    paid_amount: p.paid_amount,
    balance_amount: p.balance_amount,
    status: p.paid_amount > 0 ? "partial" : "unpaid",
    remarks: null,
    created_at: "",
    updated_at: "",
    student_name: dir.full_name,
    admission_no: dir.admission_no,
    class_id: dir.class_id,
    class_label: sib?.class_label ?? (dir.class_name ? `${dir.class_name} - ${dir.class_section ?? ""}` : "Unassigned"),
    fee_head_name: p.fee_head_name,
  }));

  return {
    activeSessionId: sessionId ?? null,
    activeSessionName: null,
    student: {
      id: dir.id,
      admission_no: dir.admission_no,
      full_name: dir.full_name,
      father_name: dir.father_name,
      phone: dir.phone,
      status: dir.status,
      family_id: dir.family_id,
      family_code: fam?.family_code ?? dir.family_code,
      class_id: dir.class_id,
      class_name: dir.class_name,
      class_section: dir.class_section,
      roll_no: dir.roll_no,
    },
    dues,
    transactions: [],
    summary: {
      totalNet: sib?.dues_total ?? 0,
      totalPaid: sib?.paid_total ?? 0,
      totalPending: sib?.pending_due ?? 0,
    },
    familyLedger: fam
      ? {
          familyCode: fam.family_code,
          combinedPending: fam.total_pending,
          siblings: fam.siblings.map((k) => ({
            student_id: k.student_id,
            admission_no: k.admission_no,
            full_name: k.full_name,
            class_label: k.class_label,
            pending_amount: k.pending_due,
            is_current: k.student_id === studentId,
          })),
        }
      : null,
  };
}

// ============================================================================
// TENANT-SCOPED ATTENDANCE HELPERS
// ============================================================================

export async function listOfflineAttendance(
  schoolId: string,
  filters?: {
    academicSessionId?: string;
    attendanceDate?: string;
    classId?: string;
  }
): Promise<OfflineAttendanceRecord[]> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return [];

  if (
    filters?.academicSessionId &&
    filters?.attendanceDate &&
    filters?.classId
  ) {
    return db.attendance
      .where("[school_id+academic_session_id+attendance_date+class_id]")
      .equals([
        scopedSchoolId,
        filters.academicSessionId,
        filters.attendanceDate,
        filters.classId,
      ])
      .toArray();
  }

  const rows = await db.attendance
    .where("school_id")
    .equals(scopedSchoolId)
    .toArray();
  return rows.filter(
    (r) =>
      (!filters?.academicSessionId ||
        r.academic_session_id === filters.academicSessionId) &&
      (!filters?.attendanceDate ||
        r.attendance_date === filters.attendanceDate) &&
      (!filters?.classId || r.class_id === filters.classId)
  );
}

export async function putOfflineAttendance(
  schoolId: string,
  rows: OfflineAttendanceRecord[]
): Promise<number> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db || rows.length === 0) return 0;

  const scopedRows = rows.map((row) => {
    if (row.school_id && row.school_id !== scopedSchoolId) {
      throw new Error("Cross-tenant write blocked in localDb.attendance.");
    }
    return { ...row, school_id: scopedSchoolId };
  });

  await db.attendance.bulkPut(scopedRows);
  return scopedRows.length;
}

// ============================================================================
// SYNC QUEUE & LOGOUT CACHE CLEARING
// ============================================================================

const UNSYNCED_STATUSES = new Set<SyncStatus>(["pending", "syncing", "failed"]);

export async function enqueueOfflineMutation(
  role: OfflineRole,
  item: {
    school_id: string;
    module: Exclude<OfflineModule, "classes">;
    tableName: string;
    action: SyncAction;
    payload: Record<string, unknown>;
    clientUuid?: string;
  }
): Promise<number | null> {
  const scopedSchoolId = requireSchoolId(item.school_id);
  if (!isOfflineAllowedForRoleModule(role, item.module)) {
    throw new Error(
      `Offline queue is not permitted for role "${role}" in module "${item.module}".`
    );
  }

  const db = getLocalDb();
  if (!db) return null;

  const nowIso = new Date().toISOString();
  const clientUuid =
    item.clientUuid?.trim() ||
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  return db.syncQueue.add({
    school_id: scopedSchoolId,
    module: item.module,
    tableName: item.tableName,
    action: item.action,
    payload: item.payload,
    clientUuid,
    status: "pending",
    createdAt: nowIso,
    errorMessage: null,
    retryCount: 0,
    updatedAt: nowIso,
  });
}

export async function listPendingSyncItems(
  schoolId: string
): Promise<OfflineSyncQueueItem[]> {
  const scopedSchoolId = requireSchoolId(schoolId);
  const db = getLocalDb();
  if (!db) return [];

  const rows = await db.syncQueue
    .where("school_id")
    .equals(scopedSchoolId)
    .toArray();
  return rows.filter((r) => UNSYNCED_STATUSES.has(r.status));
}

/**
 * Counts unsynced `syncQueue` items. Pass `schoolId` to scope to one school,
 * or omit during logout to ensure NO pending offline work on this device is hidden.
 */
export async function countPendingSyncItems(
  schoolId?: string | null
): Promise<number> {
  const db = getLocalDb();
  if (!db) return 0;

  if (schoolId && schoolId.trim()) {
    const rows = await db.syncQueue
      .where("school_id")
      .equals(schoolId.trim())
      .toArray();
    return rows.filter((r) => UNSYNCED_STATUSES.has(r.status)).length;
  }

  const all = await db.syncQueue.toArray();
  return all.filter((r) => UNSYNCED_STATUSES.has(r.status)).length;
}

/**
 * Clears ALL cached tenant tables on logout (`classes`, `students`, `fees`, `attendance`)
 * and removes already-synced queue items while PRESERVING unsynced `syncQueue` items.
 */
export async function clearOfflineCacheOnLogout(): Promise<{
  clearedTables: string[];
  preservedPendingCount: number;
}> {
  const db = getLocalDb();
  if (!db) {
    return { clearedTables: [], preservedPendingCount: 0 };
  }

  let preservedPendingCount = 0;
  await db.transaction(
    "rw",
    [db.classes, db.students, db.fees, db.attendance, db.syncQueue],
    async () => {
      await Promise.all([
        db.classes.clear(),
        db.students.clear(),
        db.fees.clear(),
        db.attendance.clear(),
      ]);

      await db.syncQueue.where("status").equals("synced").delete();
      const remaining = await db.syncQueue.toArray();
      preservedPendingCount = remaining.filter((r) =>
        UNSYNCED_STATUSES.has(r.status)
      ).length;
    }
  );

  return {
    clearedTables: ["classes", "students", "fees", "attendance"],
    preservedPendingCount,
  };
}
