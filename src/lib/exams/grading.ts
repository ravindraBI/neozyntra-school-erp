export interface GradingScaleTier {
  grade: string;
  minPct: number;
  label?: string;
  passing?: boolean;
}

export type IndianGradeCode = string;

export interface GradeResult {
  code: string;
  label: string;
  percentage: number;
  passed: boolean;
}

/**
 * Default CBSE / MP-Board 8-point grading scale:
 * A1 (91–100), A2 (81–90), B1 (71–80), B2 (61–70), C1 (51–60), C2 (41–50), D (33–40), E (<33)
 */
export const DEFAULT_CBSE_GRADING_SCALE: GradingScaleTier[] = [
  { grade: "A1", minPct: 91, passing: true },
  { grade: "A2", minPct: 81, passing: true },
  { grade: "B1", minPct: 71, passing: true },
  { grade: "B2", minPct: 61, passing: true },
  { grade: "C1", minPct: 51, passing: true },
  { grade: "C2", minPct: 41, passing: true },
  { grade: "D", minPct: 33, passing: true },
  { grade: "E", minPct: 0, label: "Needs Improvement", passing: false },
];

/**
 * Classic A+..F (33% pass) grading scale preset for schools migrating from legacy.
 */
export const LEGACY_LETTER_GRADING_SCALE: GradingScaleTier[] = [
  { grade: "A+", minPct: 90, passing: true },
  { grade: "A", minPct: 80, passing: true },
  { grade: "B+", minPct: 70, passing: true },
  { grade: "B", minPct: 60, passing: true },
  { grade: "C", minPct: 50, passing: true },
  { grade: "D", minPct: 33, passing: true },
  { grade: "F", minPct: 0, label: "Fail", passing: false },
];

export const INDIAN_GRADING_SCALE = [
  { grade: "A1", range: "91% – 100%" },
  { grade: "A2", range: "81% – 90%" },
  { grade: "B1", range: "71% – 80%" },
  { grade: "B2", range: "61% – 70%" },
  { grade: "C1", range: "51% – 60%" },
  { grade: "C2", range: "41% – 50%" },
  { grade: "D", range: "33% – 40%" },
  { grade: "E", range: "Below 33% (Needs Imp.)" },
] as const;

export function roundMarks(value: number): number {
  return Math.round(value * 100) / 100;
}

export function isHalfMarkIncrement(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value * 2 - Math.round(value * 2)) < 1e-6;
}

/**
 * Validates and sorts a school's grading scale descending by minPct.
 * Falls back to DEFAULT_CBSE_GRADING_SCALE when empty or invalid.
 */
export function normalizeGradingScale(raw: unknown): GradingScaleTier[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_CBSE_GRADING_SCALE.map((t) => ({ ...t }));
  }

  const parsed: GradingScaleTier[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const grade = String(obj.grade ?? "")
      .trim()
      .toUpperCase()
      .slice(0, 6);
    const minPct = Number(obj.minPct ?? obj.min_pct);
    if (!grade || !Number.isFinite(minPct) || minPct < 0 || minPct > 100) {
      continue;
    }
    if (seen.has(grade)) continue;
    seen.add(grade);

    const labelRaw = String(obj.label ?? "").trim().slice(0, 40);
    const passing =
      typeof obj.passing === "boolean" ? obj.passing : minPct >= 33;

    parsed.push({
      grade,
      minPct: Math.round(minPct * 100) / 100,
      ...(labelRaw ? { label: labelRaw } : {}),
      passing,
    });
  }

  if (parsed.length === 0) {
    return DEFAULT_CBSE_GRADING_SCALE.map((t) => ({ ...t }));
  }

  parsed.sort((a, b) => b.minPct - a.minPct);
  return parsed;
}

export function formatGradingScaleRanges(
  scale: GradingScaleTier[] = DEFAULT_CBSE_GRADING_SCALE
): { grade: string; range: string; label?: string; passing: boolean }[] {
  const normalized = normalizeGradingScale(scale);
  return normalized.map((tier, idx) => {
    let range: string;
    if (idx === 0) {
      range = `${tier.minPct}% – 100%`;
    } else {
      const upper = normalized[idx - 1].minPct;
      const upperDisplay =
        Number.isInteger(upper) && Number.isInteger(tier.minPct)
          ? upper - 1
          : Math.round((upper - 0.1) * 10) / 10;
      range =
        tier.minPct <= 0
          ? `Below ${upper}%`
          : `${tier.minPct}% – ${upperDisplay}%`;
    }
    return {
      grade: tier.grade,
      range,
      label: tier.label,
      passing: tier.passing ?? tier.minPct >= 33,
    };
  });
}

/**
 * Resolves grade code & label from percentage against the configured scale
 * (defaults to CBSE / MP-Board 8-point scale).
 */
export function getGradeFromPercentage(
  percentage: number,
  scale?: GradingScaleTier[] | null
): {
  code: string;
  label: string;
} {
  const tiers = normalizeGradingScale(scale);
  for (const tier of tiers) {
    if (percentage >= tier.minPct) {
      return {
        code: tier.grade,
        label: tier.label ? `${tier.grade} (${tier.label})` : tier.grade,
      };
    }
  }
  const last = tiers[tiers.length - 1];
  return {
    code: last.grade,
    label: last.label ? `${last.grade} (${last.label})` : last.grade,
  };
}

export function evaluateStudentMarks(params: {
  totalMarks: number;
  maxTotalMarks: number;
  passingMarks: number;
  isAbsent: boolean;
  gradingScale?: GradingScaleTier[] | null;
}): GradeResult {
  const safeMax = params.maxTotalMarks > 0 ? params.maxTotalMarks : 0;
  if (params.isAbsent) {
    const tiers = normalizeGradingScale(params.gradingScale);
    const lowest = tiers[tiers.length - 1];
    return {
      code: lowest.grade,
      label: "AB",
      percentage: 0,
      passed: false,
    };
  }
  const total = roundMarks(Math.max(0, params.totalMarks));
  const percentage =
    safeMax > 0 ? Math.round((total / safeMax) * 1000) / 10 : 0;
  // Use 0.001 epsilon so 32.999999 from float math doesn't wrongly fail 33
  const passed = total + 0.001 >= params.passingMarks;
  const grade = getGradeFromPercentage(percentage, params.gradingScale);

  return {
    code: grade.code,
    label: grade.label,
    percentage,
    passed,
  };
}

export function getGradeBadgeClass(code: string | null): string {
  switch ((code ?? "").toUpperCase()) {
    case "A1":
    case "A+":
      return "bg-emerald-100 text-emerald-800 ring-emerald-300";
    case "A2":
    case "A":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "B1":
    case "B+":
      return "bg-sky-100 text-sky-800 ring-sky-200";
    case "B2":
    case "B":
      return "bg-sky-50 text-sky-700 ring-sky-200";
    case "C1":
    case "C+":
      return "bg-indigo-50 text-indigo-700 ring-indigo-200";
    case "C2":
    case "C":
      return "bg-amber-50 text-amber-800 ring-amber-200";
    case "D":
      return "bg-orange-50 text-orange-800 ring-orange-200";
    case "E":
    case "F":
    case "AB":
      return "bg-rose-100 text-rose-800 ring-rose-300";
    default:
      return "bg-slate-100 text-slate-500 ring-slate-200";
  }
}

export function buildResultWhatsAppUrl(params: {
  phone: string | null | undefined;
  schoolName: string;
  examName: string;
  studentName: string;
  classLabel: string;
  totalObtained: number;
  totalMax: number;
  percentage: number;
  grade: string;
  rank: number | null;
  resultStatus: string;
}): string | null {
  if (!params.phone) return null;
  const digits = params.phone.replace(/[^\d]/g, "");
  if (digits.length < 10) return null;
  const tenDigit = digits.slice(-10);

  const lines = [
    `*${params.schoolName}*`,
    `Result Update — *${params.examName}*`,
    ``,
    `Student: *${params.studentName}*`,
    `Class: ${params.classLabel}`,
    `Total Marks: *${params.totalObtained} / ${params.totalMax}*`,
    `Percentage: *${params.percentage.toFixed(2)}%*`,
    `Grade: *${params.grade}*`,
  ];
  if (params.rank !== null) {
    lines.push(`Class Rank: *#${params.rank}*`);
  }
  lines.push(`Result: *${params.resultStatus}*`);
  lines.push(``, `Congratulations & best wishes for your continued progress!`);

  return `https://wa.me/91${tenDigit}?text=${encodeURIComponent(lines.join("\n"))}`;
}
