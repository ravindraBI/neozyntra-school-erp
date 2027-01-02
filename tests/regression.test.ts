import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  acquireCampusLocation,
  formatGeolocationError,
  validateSelfCheckInStatus,
  type GeolocationLike,
} from "../src/lib/attendance/self-checkin.ts";
import { calculateDistanceMeters } from "../src/lib/attendance/geofence.ts";
import { evaluateExamPublishEligibility } from "../src/lib/exams/publish-guard.ts";
import {
  computeActiveClassEnrollmentCounts,
  computePendingFeeScopes,
} from "../src/lib/school/reconcile.ts";
import { fetchAllPaged } from "../src/lib/supabase/pagination.ts";

const ROOT = path.resolve(import.meta.dirname, "..");

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

describe("A. Teacher GPS Check-In — Two-Stage Acquisition & Status Validation", () => {
  it("succeeds on Stage 1 high-accuracy GPS without invoking Stage 2", async () => {
    const calls: PositionOptions[] = [];
    const stages: string[] = [];
    const mockGeo: GeolocationLike = {
      getCurrentPosition(success, _error, options) {
        calls.push(options ?? {});
        success({ coords: { latitude: 23.2599, longitude: 77.4126, accuracy: 18 } });
      },
    };

    const loc = await acquireCampusLocation({
      geolocation: mockGeo,
      onStageChange: (s) => stages.push(s),
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].enableHighAccuracy, true);
    assert.deepEqual(stages, ["gps"]);
    assert.equal(loc.source, "gps");
    assert.equal(loc.accuracy, 18);
  });

  it("falls back to Stage 2 network/Wi-Fi location when Stage 1 times out indoors", async () => {
    const calls: PositionOptions[] = [];
    const stages: string[] = [];
    const mockGeo: GeolocationLike = {
      getCurrentPosition(success, error, options) {
        calls.push(options ?? {});
        if (options?.enableHighAccuracy) {
          error?.({ code: 3, message: "Timeout expired" });
        } else {
          success({ coords: { latitude: 23.2599, longitude: 77.4126, accuracy: 65 } });
        }
      },
    };

    const loc = await acquireCampusLocation({
      geolocation: mockGeo,
      onStageChange: (s) => stages.push(s),
    });

    assert.equal(calls.length, 2);
    assert.equal(calls[0].enableHighAccuracy, true);
    assert.equal(calls[1].enableHighAccuracy, false);
    assert.deepEqual(stages, ["gps", "network"]);
    assert.equal(loc.source, "network");
    assert.equal(loc.accuracy, 65);
  });

  it("falls back to Stage 2 on POSITION_UNAVAILABLE (code 2)", async () => {
    let attempts = 0;
    const mockGeo: GeolocationLike = {
      getCurrentPosition(success, error, options) {
        attempts += 1;
        if (options?.enableHighAccuracy) {
          error?.({ code: 2, message: "Position unavailable" });
        } else {
          success({ coords: { latitude: 23.26, longitude: 77.413, accuracy: 90 } });
        }
      },
    };

    const loc = await acquireCampusLocation({ geolocation: mockGeo });
    assert.equal(attempts, 2);
    assert.equal(loc.source, "network");
  });

  it("does NOT fall back when permission is denied (code 1)", async () => {
    let attempts = 0;
    const mockGeo: GeolocationLike = {
      getCurrentPosition(_success, error) {
        attempts += 1;
        error?.({ code: 1, message: "Permission denied" });
      },
    };

    await assert.rejects(
      () => acquireCampusLocation({ geolocation: mockGeo }),
      (err) => formatGeolocationError(err).toLowerCase().includes("permission denied")
    );
    assert.equal(attempts, 1);
  });

  it("rejects overly coarse readings exceeding max accuracy threshold", async () => {
    const mockGeo: GeolocationLike = {
      getCurrentPosition(success) {
        success({ coords: { latitude: 23.26, longitude: 77.413, accuracy: 1200 } });
      },
    };

    await assert.rejects(
      () => acquireCampusLocation({ geolocation: mockGeo }),
      /too coarse/i
    );
  });

  it("validates Haversine campus geofence distance accurately", () => {
    // Same campus point -> 0m
    assert.equal(calculateDistanceMeters(23.2599, 77.4126, 23.2599, 77.4126), 0);
    // ~50m north
    const nearDist = calculateDistanceMeters(23.2599, 77.4126, 23.26035, 77.4126);
    assert.ok(nearDist > 30 && nearDist < 70, `Expected ~50m, got ${nearDist}m`);
    // ~300m away -> outside 100m geofence
    const farDist = calculateDistanceMeters(23.2599, 77.4126, 23.2626, 77.4126);
    assert.ok(farDist > 100, `Expected >100m, got ${farDist}m`);
  });

  it("validates post-location check-in statuses strictly", () => {
    assert.deepEqual(validateSelfCheckInStatus("present", "late"), {
      ok: true,
      status: "present",
    });
    assert.deepEqual(validateSelfCheckInStatus("HALF_DAY", "present"), {
      ok: true,
      status: "half_day",
    });
    assert.deepEqual(validateSelfCheckInStatus("late", "present"), {
      ok: true,
      status: "late",
    });
    assert.deepEqual(validateSelfCheckInStatus("", "late"), {
      ok: true,
      status: "late",
    });
    const invalid = validateSelfCheckInStatus("absent", "present");
    assert.equal(invalid.ok, false);
  });
});

describe("B5. Pagination & Enrollment Count Reconciliation Beyond 1,000 Rows", () => {
  it("fetchAllPaged retrieves all 2,350 synthetic rows across multiple pages", async () => {
    const dataset = Array.from({ length: 2350 }, (_, i) => ({ id: `row-${i + 1}` }));
    const res = await fetchAllPaged(async (from, to) => ({
      data: dataset.slice(from, to + 1),
      error: null,
    }));

    assert.equal(res.error, null);
    assert.equal(res.data.length, 2350);
    assert.equal(res.data[0].id, "row-1");
    assert.equal(res.data[2349].id, "row-2350");
  });

  it("fetchAllPaged surfaces errors cleanly without returning partial rows", async () => {
    const res = await fetchAllPaged(async (from) => {
      if (from === 1000) return { data: null, error: { message: "boom" } };
      return { data: Array.from({ length: 1000 }, (_, i) => ({ id: i })), error: null };
    });

    assert.equal(res.data.length, 0);
    assert.equal(res.error?.message, "boom");
  });

  it("reconciles active class counts accurately for 1,250 active + 50 TC students", () => {
    const students = [
      ...Array.from({ length: 1250 }, (_, i) => ({ id: `s-${i}`, status: "active" })),
      ...Array.from({ length: 50 }, (_, i) => ({ id: `tc-${i}`, status: "tc_issued" })),
    ];
    const enrollments = [
      ...Array.from({ length: 1250 }, (_, i) => ({
        student_id: `s-${i}`,
        class_id: `c-${i % 10}`,
        enrollment_status: "active",
      })),
      // Duplicate enrollment row for s-0 must not double count
      { student_id: "s-0", class_id: "c-0", enrollment_status: "active" },
      // TC-issued student enrollment must be excluded
      { student_id: "tc-0", class_id: "c-0", enrollment_status: "active" },
      // Inactive enrollment row must be excluded
      { student_id: "s-1", class_id: "c-1", enrollment_status: "promoted" },
    ];

    const out = computeActiveClassEnrollmentCounts(students, enrollments);
    assert.equal(out.totalEnrolledActive, 1250);
    assert.equal(out.countByClass.get("c-0"), 125);
    assert.equal(out.countByClass.get("c-9"), 125);
  });
});

describe("B6. Pending-Fee Scope Reconciliation (Synthetic Figures)", () => {
  it("reconciles Dashboard, Fees Header, and Family Ledger pending scopes cleanly", () => {
    const students = [
      { id: "st-1", status: "active", family_id: "fam-1" },
      { id: "st-2", status: "active", family_id: "fam-1" },
      { id: "st-3", status: "active", family_id: "fam-2" },
      { id: "st-tc", status: "tc_issued", family_id: "fam-3" },
    ];
    const families = [
      { id: "fam-1", old_fees_arrears: 200, old_arrears_paid: 50, concession_amount: 100 },
      { id: "fam-2", old_fees_arrears: 0, old_arrears_paid: 0, concession_amount: 0 },
      { id: "fam-3", old_fees_arrears: 0, old_arrears_paid: 0, concession_amount: 0 },
    ];
    const dues = [
      { student_id: "st-1", base_amount: 1000, concession_amount: 0, net_amount: 1000, paid_amount: 200, status: "partial" },
      { student_id: "st-2", base_amount: 500, concession_amount: 0, net_amount: 500, paid_amount: 0, status: "unpaid" },
      { student_id: "st-3", base_amount: 400, concession_amount: 0, net_amount: 400, paid_amount: 400, status: "paid" },
      { student_id: "st-tc", base_amount: 300, concession_amount: 0, net_amount: 300, paid_amount: 0, status: "unpaid" },
    ];
    const autoWaiverByFamily = new Map<string, number>([["fam-1", 50]]);

    const r = computePendingFeeScopes({
      students,
      families,
      dues,
      autoWaiverByFamily,
    });

    // Fees header: session dues gross pending (all statuses, excl. old arrears) = 800 + 500 + 300 = 1600
    assert.equal(r.sessionDuesGrossPending, 1600);
    // Old arrears pending = 200 - 50 = 150
    assert.equal(r.oldArrearsPending, 150);
    // Dashboard gross pending = old arrears (150) + session dues (1600) = 1750
    assert.equal(r.dashboardTotalGrossPending, 1750);
    // Inactive/TC dues pending = 300
    assert.equal(r.inactiveOrUnlinkedDuesPending, 300);
    // Family Ledger net pending (active families only, net of family conc & auto-waiver):
    // fam-1: (200 + 1500 - 100 - 50) - (50 + 200) = 1550 - 250 = 1300
    assert.equal(r.familyLedgerNetPending, 1300);
  });
});

describe("B7. Exam Publish Eligibility Rules", () => {
  it("blocks publishing when 0/0 papers exist", () => {
    const res = evaluateExamPublishEligibility({
      scheduleCount: 0,
      marksSubmittedPapersCount: 0,
    });
    assert.equal(res.canPublish, false);
    assert.equal(res.level, "block");
  });

  it("blocks publishing when 0/N papers have marks entered", () => {
    const res = evaluateExamPublishEligibility({
      scheduleCount: 6,
      marksSubmittedPapersCount: 0,
    });
    assert.equal(res.canPublish, false);
    assert.equal(res.level, "block");
    assert.match(res.reason, /0 of 6/);
  });

  it("requires confirmation for partial marks (staggered publishing preserved)", () => {
    const res = evaluateExamPublishEligibility({
      scheduleCount: 6,
      marksSubmittedPapersCount: 2,
    });
    assert.equal(res.canPublish, true);
    assert.equal(res.requiresConfirmation, true);
    assert.equal(res.level, "warn");
    assert.equal(res.missingPapersCount, 4);
  });

  it("allows direct publish when all papers have marks entered", () => {
    const res = evaluateExamPublishEligibility({
      scheduleCount: 6,
      marksSubmittedPapersCount: 6,
    });
    assert.equal(res.canPublish, true);
    assert.equal(res.requiresConfirmation, false);
    assert.equal(res.level, "ready");
    assert.equal(res.missingPapersCount, 0);
  });
});

describe("B1–B4. Static UI Layout, Focus, Sticky Action & Loading State Contracts", () => {
  it("globals.css does not hold a lingering transform on .animate-ui-enter", () => {
    const css = readRepoFile("src/app/globals.css");
    const block = css.match(/@keyframes ui-enter[\s\S]*?\n\.animate-ui-enter\s*\{[^}]*\}/);
    assert.ok(block, "animate-ui-enter block must exist");
    assert.match(block[0], /transform:\s*none/);
    assert.match(block[0], /backwards/);
  });

  it("ModalPortal renders into document.body with Escape, focus trap, and short-viewport scroll safety", () => {
    const src = readRepoFile("src/components/ui/ModalPortal.tsx");
    assert.match(src, /createPortal\(/);
    assert.match(src, /document\.body/);
    assert.match(src, /role="dialog"/);
    assert.match(src, /aria-modal="true"/);
    assert.match(src, /items-start/);
    assert.match(src, /my-auto/);
    assert.match(src, /e\.key === "Escape"/);
    assert.match(src, /e\.key !== "Tab"/);
  });

  it("AdmissionsPipelineTab uses ModalPortal for New Registration with accessible close label", () => {
    const src = readRepoFile("src/components/students/AdmissionsPipelineTab.tsx");
    assert.match(src, /<ModalPortal[\s\S]*?ariaLabelledBy="new-reg-modal-title"/);
    assert.match(src, /aria-label="Close new registration dialog"/);
    assert.match(src, /htmlFor="reg-student-name"/);
  });

  it("StudentsView pins Action column sticky-right and announces updating state", () => {
    const src = readRepoFile("src/components/students/StudentsView.tsx");
    assert.match(src, /aria-busy=\{swrValidating\}/);
    assert.match(src, /Updating results\.\.\./);
    assert.match(src, /sticky right-0 z-20[\s\S]*?Action/);
    assert.match(src, /sticky right-0 z-10/);
  });

  it("ReportsHub scrolls preview into view, focuses it, and announces politely", () => {
    const src = readRepoFile("src/components/reports/ReportsHub.tsx");
    assert.match(src, /scrollIntoView\(\{ behavior: "smooth", block: "start" \}\)/);
    assert.match(src, /tabIndex=\{-1\}/);
    assert.match(src, /focus\(\{ preventScroll: true \}\)/);
    assert.match(src, /aria-live="polite"/);
  });

  it("Attendance, MonthlyRegister, and Admissions never show 'No active classes' while loading", () => {
    for (const file of [
      "src/components/attendance/StudentAttendanceTab.tsx",
      "src/components/attendance/MonthlyRegisterTab.tsx",
      "src/components/students/AdmissionsView.tsx",
    ]) {
      const src = readRepoFile(file);
      assert.match(
        src,
        /isLoadingClasses \?\s*\(\s*<option value="">Loading classes\.\.\.<\/option>/,
        `${file} must show Loading classes... while loading`
      );
    }
  });

  it("ClassesView, ExamsStatusTab, and FamilyLedgerTab render skeletons instead of fake 0 totals", () => {
    for (const file of [
      "src/components/academics/ClassesView.tsx",
      "src/components/exams/ExamsStatusTab.tsx",
      "src/components/fees/FamilyLedgerTab.tsx",
    ]) {
      const src = readRepoFile(file);
      assert.match(src, /<SkeletonBar/, `${file} must render SkeletonBar while loading`);
    }
  });

  it("API routes use fetchAllPaged on high-row student/enrollment/fee/mark tables", () => {
    for (const file of [
      "src/app/api/school/classes/route.ts",
      "src/app/api/school/dashboard-stats/route.ts",
      "src/app/api/school/dashboard-ops/route.ts",
      "src/app/api/school/dashboard-analytics/route.ts",
      "src/app/api/school/fees/dues/route.ts",
      "src/app/api/school/fees/defaulters/route.ts",
      "src/app/api/school/fees/eod-analytics/route.ts",
      "src/app/api/school/parents/route.ts",
      "src/app/api/school/exams/route.ts",
      "src/app/api/school/exams/[id]/route.ts",
      "src/lib/fees/family-ledger-server.ts",
    ]) {
      const src = readRepoFile(file);
      assert.match(src, /fetchAllPaged/, `${file} must use fetchAllPaged`);
    }
  });
});
