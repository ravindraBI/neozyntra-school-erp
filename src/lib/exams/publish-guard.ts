/**
 * Pure, testable exam publish eligibility guard.
 *
 * Business rule verified against codebase (`ExamsStatusTab`, `exams/route.ts`,
 * `exams/[id]/unpublish/route.ts`, `results-server.ts`):
 * - Exams with 0 scheduled papers OR 0 papers with marks MUST NOT be published.
 * - Exams with partial marks (0 < marksSubmitted < scheduled) MAY be published
 *   (to support staggered class/subject publication) ONLY after explicit
 *   confirmation showing completion counts.
 */

export type ExamPublishEligibilityLevel = "block" | "warn" | "ready";

export interface ExamPublishEligibility {
  canPublish: boolean;
  requiresConfirmation: boolean;
  level: ExamPublishEligibilityLevel;
  scheduleCount: number;
  marksSubmittedPapersCount: number;
  missingPapersCount: number;
  reason: string;
}

export function evaluateExamPublishEligibility(input: {
  scheduleCount: number;
  marksSubmittedPapersCount: number;
}): ExamPublishEligibility {
  const scheduleCount = Math.max(0, Math.floor(Number(input.scheduleCount) || 0));
  const marksSubmittedPapersCount = Math.max(
    0,
    Math.min(
      scheduleCount,
      Math.floor(Number(input.marksSubmittedPapersCount) || 0)
    )
  );
  const missingPapersCount = Math.max(0, scheduleCount - marksSubmittedPapersCount);

  if (scheduleCount === 0) {
    return {
      canPublish: false,
      requiresConfirmation: false,
      level: "block",
      scheduleCount,
      marksSubmittedPapersCount,
      missingPapersCount,
      reason:
        "Add at least one scheduled paper and enter marks before publishing results.",
    };
  }

  if (marksSubmittedPapersCount === 0) {
    return {
      canPublish: false,
      requiresConfirmation: false,
      level: "block",
      scheduleCount,
      marksSubmittedPapersCount,
      missingPapersCount,
      reason: `Cannot publish: 0 of ${scheduleCount} scheduled papers have marks entered.`,
    };
  }

  if (marksSubmittedPapersCount < scheduleCount) {
    return {
      canPublish: true,
      requiresConfirmation: true,
      level: "warn",
      scheduleCount,
      marksSubmittedPapersCount,
      missingPapersCount,
      reason: `${marksSubmittedPapersCount} of ${scheduleCount} papers entered (${missingPapersCount} remaining without marks). Confirm if you want to publish partial results.`,
    };
  }

  return {
    canPublish: true,
    requiresConfirmation: false,
    level: "ready",
    scheduleCount,
    marksSubmittedPapersCount,
    missingPapersCount: 0,
    reason: `All ${scheduleCount} of ${scheduleCount} scheduled papers have marks entered.`,
  };
}
