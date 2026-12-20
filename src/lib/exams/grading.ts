export type IndianGradeCode = "A1" | "A2" | "B1" | "B2" | "C1" | "C2" | "D" | "E";

export interface GradeResult {
  code: IndianGradeCode;
  label: string;
  percentage: number;
  passed: boolean;
}

export function roundMarks(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Standard Indian CBSE / MP-Board 8-point grading scale:
 * >= 91: A1, >= 81: A2, >= 71: B1, >= 61: B2, >= 51: C1, >= 41: C2, >= 33: D, < 33: E (Needs Improvement).
 */
export function getGradeFromPercentage(percentage: number): {
  code: IndianGradeCode;
  label: string;
} {
  if (percentage >= 91) return { code: "A1", label: "A1" };
  if (percentage >= 81) return { code: "A2", label: "A2" };
  if (percentage >= 71) return { code: "B1", label: "B1" };
  if (percentage >= 61) return { code: "B2", label: "B2" };
  if (percentage >= 51) return { code: "C1", label: "C1" };
  if (percentage >= 41) return { code: "C2", label: "C2" };
  if (percentage >= 33) return { code: "D", label: "D" };
  return { code: "E", label: "E (Needs Improvement)" };
}

export function evaluateStudentMarks(params: {
  totalMarks: number;
  maxTotalMarks: number;
  passingMarks: number;
  isAbsent: boolean;
}): GradeResult {
  const safeMax = params.maxTotalMarks > 0 ? params.maxTotalMarks : 0;
  if (params.isAbsent) {
    return {
      code: "E",
      label: "AB",
      percentage: 0,
      passed: false,
    };
  }
  const total = roundMarks(Math.max(0, params.totalMarks));
  const percentage =
    safeMax > 0 ? Math.round((total / safeMax) * 1000) / 10 : 0;
  const passed = total >= params.passingMarks;
  const grade = getGradeFromPercentage(percentage);

  return {
    code: grade.code,
    label: grade.label,
    percentage,
    passed,
  };
}

export function getGradeBadgeClass(code: IndianGradeCode | null): string {
  switch (code) {
    case "A1":
      return "bg-emerald-100 text-emerald-800 ring-emerald-300";
    case "A2":
      return "bg-emerald-50 text-emerald-700 ring-emerald-200";
    case "B1":
      return "bg-sky-100 text-sky-800 ring-sky-200";
    case "B2":
      return "bg-sky-50 text-sky-700 ring-sky-200";
    case "C1":
      return "bg-indigo-50 text-indigo-700 ring-indigo-200";
    case "C2":
      return "bg-amber-50 text-amber-800 ring-amber-200";
    case "D":
      return "bg-orange-50 text-orange-800 ring-orange-200";
    case "E":
      return "bg-rose-100 text-rose-800 ring-rose-300";
    default:
      return "bg-slate-100 text-slate-500 ring-slate-200";
  }
}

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
