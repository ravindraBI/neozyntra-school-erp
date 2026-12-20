export type ImportDatasetKey = "classes" | "teachers" | "students";

export interface ImportTemplateDefinition {
  key: ImportDatasetKey;
  label: string;
  description: string;
  fileName: string;
  requiredColumns: string[];
  optionalColumns: string[];
  allColumns: string[];
  sampleRows: Record<string, string>[];
}

export interface ValidatedImportRow {
  rowNumber: number; // 1-indexed Excel row number (header = row 1, first data = row 2)
  data: Record<string, string>;
  errors: string[];
  isValid: boolean;
}

export interface ImportValidationResult {
  dataset: ImportDatasetKey;
  fileName: string;
  missingRequiredColumns: string[];
  rows: ValidatedImportRow[];
  totalRows: number;
  validCount: number;
  errorCount: number;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const HEADER_ALIASES: Record<ImportDatasetKey, Record<string, string>> = {
  classes: {
    class_name: "name",
    class: "name",
    section_name: "section",
    room: "room_no",
    order: "display_order",
  },
  teachers: {
    teacher_name: "full_name",
    employee_code: "emp_code",
    mobile: "phone",
    subject_specialization: "specialization",
  },
  students: {
    student_name: "full_name",
    section_name: "section",
    parent_name: "father_name",
    parent_phone: "phone",
    mobile: "phone",
  },
};

export const IMPORT_TEMPLATES: Record<ImportDatasetKey, ImportTemplateDefinition> = {
  classes: {
    key: "classes",
    label: "Classes & Sections",
    description:
      "Bulk upsert classes, sections, wings, room numbers, and sort order directly into your school.",
    fileName: "neozyntra-classes-template.xlsx",
    requiredColumns: ["name", "section"],
    optionalColumns: ["wing", "room_no", "display_order"],
    allColumns: ["name", "section", "wing", "room_no", "display_order"],
    sampleRows: [
      {
        name: "6TH",
        section: "A",
        wing: "Middle",
        room_no: "201",
        display_order: "6",
      },
      {
        name: "6TH",
        section: "B",
        wing: "Middle",
        room_no: "202",
        display_order: "6",
      },
    ],
  },
  teachers: {
    key: "teachers",
    label: "Teachers",
    description:
      "Bulk upsert faculty records with employee code, Indian phone number, email, and specialization.",
    fileName: "neozyntra-teachers-template.xlsx",
    requiredColumns: ["emp_code", "full_name", "phone"],
    optionalColumns: ["email", "designation", "specialization"],
    allColumns: [
      "emp_code",
      "full_name",
      "phone",
      "email",
      "designation",
      "specialization",
    ],
    sampleRows: [
      {
        emp_code: "TCH001",
        full_name: "Priya Verma",
        phone: "9876543210",
        email: "priya.verma@exampleschool.edu.in",
        designation: "PGT Mathematics",
        specialization: "Mathematics",
      },
      {
        emp_code: "TCH002",
        full_name: "Amit Kulkarni",
        phone: "9823456789",
        email: "amit.kulkarni@exampleschool.edu.in",
        designation: "TGT Science",
        specialization: "Physics",
      },
    ],
  },
  students: {
    key: "students",
    label: "Students",
    description:
      "Bulk upsert students for the active session with automatic family/sibling grouping by phone.",
    fileName: "neozyntra-students-template.xlsx",
    requiredColumns: [
      "admission_no",
      "full_name",
      "class_name",
      "section",
      "father_name",
      "phone",
    ],
    optionalColumns: [
      "roll_no",
      "mother_name",
      "gender",
      "dob",
      "category",
      "samagra_id",
      "address",
    ],
    allColumns: [
      "admission_no",
      "full_name",
      "class_name",
      "section",
      "roll_no",
      "father_name",
      "mother_name",
      "phone",
      "gender",
      "dob",
      "category",
      "samagra_id",
      "address",
    ],
    sampleRows: [
      {
        admission_no: "ADM-2026-0001",
        full_name: "Aarav Sharma",
        class_name: "6TH",
        section: "A",
        roll_no: "1",
        father_name: "Rajesh Sharma",
        mother_name: "Sunita Sharma",
        phone: "9811223344",
        gender: "Male",
        dob: "2014-05-14",
        category: "General",
        samagra_id: "123456789",
        address: "Vaishali Nagar, Jaipur",
      },
      {
        admission_no: "ADM-2026-0002",
        full_name: "Ananya Sharma",
        class_name: "6TH",
        section: "B",
        roll_no: "2",
        father_name: "Rajesh Sharma",
        mother_name: "Sunita Sharma",
        phone: "9811223344",
        gender: "Female",
        dob: "2015-08-22",
        category: "General",
        samagra_id: "987654321",
        address: "Vaishali Nagar, Jaipur",
      },
    ],
  },
};

export const IMPORT_DATASET_LIST: ImportTemplateDefinition[] = [
  IMPORT_TEMPLATES.classes,
  IMPORT_TEMPLATES.teachers,
  IMPORT_TEMPLATES.students,
];

export function normalizeHeaderName(
  raw: string,
  dataset?: ImportDatasetKey
): string {
  const clean = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (dataset && HEADER_ALIASES[dataset][clean]) {
    return HEADER_ALIASES[dataset][clean];
  }
  return clean;
}

export function normalizeCellValue(raw: unknown): string {
  if (raw === null || raw === undefined) return "";
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, "0");
    const d = String(raw.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(raw).trim();
}

function normalizeIndianPhone(raw: string): string {
  let digits = raw.replace(/[^\d]/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return digits;
}

function isValidIsoCalendarDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Validates parsed spreadsheet rows against the chosen dataset template.
 * Checks required columns, required cell values, 10-digit Indian phone numbers,
 * email format, dates, numeric fields, and duplicates within the file.
 */
export function validateImportSheetRows(
  dataset: ImportDatasetKey,
  fileName: string,
  headerKeys: string[],
  rawRows: Record<string, unknown>[]
): ImportValidationResult {
  const template = IMPORT_TEMPLATES[dataset];
  const normalizedHeaderSet = new Set(
    headerKeys.map((h) => normalizeHeaderName(h, dataset))
  );

  const missingRequiredColumns = template.requiredColumns.filter(
    (col) => !normalizedHeaderSet.has(col)
  );

  if (missingRequiredColumns.length > 0) {
    return {
      dataset,
      fileName,
      missingRequiredColumns,
      rows: [],
      totalRows: 0,
      validCount: 0,
      errorCount: 0,
    };
  }

  const seenClassSection = new Map<string, number>();
  const seenEmails = new Map<string, number>();
  const seenEmpCodes = new Map<string, number>();
  const seenAdmissions = new Map<string, number>();

  const rows: ValidatedImportRow[] = [];

  rawRows.forEach((rawRow, index) => {
    const normalizedRow: Record<string, string> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      normalizedRow[normalizeHeaderName(k, dataset)] = normalizeCellValue(v);
    }

    const rowData: Record<string, string> = {};
    let hasAnyValue = false;
    for (const col of template.allColumns) {
      const value = normalizedRow[col] ?? "";
      rowData[col] = value;
      if (value !== "") hasAnyValue = true;
    }

    if (!hasAnyValue) {
      return;
    }

    const rowNumber = index + 2;
    const errors: string[] = [];

    for (const reqCol of template.requiredColumns) {
      if (!rowData[reqCol]) {
        errors.push(`Missing required "${reqCol}"`);
      }
    }

    if (dataset === "classes") {
      if (rowData.section) {
        rowData.section = rowData.section.toUpperCase();
      }
      if (rowData.display_order) {
        const orderNum = Number(rowData.display_order);
        if (!Number.isInteger(orderNum) || orderNum < 0 || orderNum > 999) {
          errors.push("display_order must be a whole number (0-999)");
        }
      }

      if (rowData.name && rowData.section) {
        const key = `${rowData.name.toLowerCase()}||${rowData.section.toLowerCase()}`;
        const prevRow = seenClassSection.get(key);
        if (prevRow !== undefined) {
          errors.push(
            `Duplicate class & section (already in row ${prevRow})`
          );
        } else {
          seenClassSection.set(key, rowNumber);
        }
      }
    }

    if (dataset === "teachers") {
      if (rowData.emp_code) {
        const code = rowData.emp_code.toUpperCase();
        rowData.emp_code = code;
        const prevRow = seenEmpCodes.get(code);
        if (prevRow !== undefined) {
          errors.push(`Duplicate emp_code (already in row ${prevRow})`);
        } else {
          seenEmpCodes.set(code, rowNumber);
        }
      }

      if (rowData.email) {
        const email = rowData.email.toLowerCase();
        rowData.email = email;
        if (!EMAIL_RE.test(email)) {
          errors.push("Invalid email format");
        } else {
          const prevRow = seenEmails.get(email);
          if (prevRow !== undefined) {
            errors.push(`Duplicate email (already in row ${prevRow})`);
          } else {
            seenEmails.set(email, rowNumber);
          }
        }
      }

      if (rowData.phone) {
        const phone = normalizeIndianPhone(rowData.phone);
        if (!INDIAN_MOBILE_RE.test(phone)) {
          errors.push(
            "phone must be a valid 10-digit Indian mobile number"
          );
        } else {
          rowData.phone = phone;
        }
      }
    }

    if (dataset === "students") {
      if (rowData.admission_no) {
        const adm = rowData.admission_no.toUpperCase();
        rowData.admission_no = adm;
        const prevRow = seenAdmissions.get(adm);
        if (prevRow !== undefined) {
          errors.push(`Duplicate admission_no (already in row ${prevRow})`);
        } else {
          seenAdmissions.set(adm, rowNumber);
        }
      }

      if (rowData.section) {
        rowData.section = rowData.section.toUpperCase();
      }

      if (rowData.phone) {
        const phone = normalizeIndianPhone(rowData.phone);
        if (!INDIAN_MOBILE_RE.test(phone)) {
          errors.push("phone must be a valid 10-digit Indian mobile number");
        } else {
          rowData.phone = phone;
        }
      }

      if (rowData.dob && !isValidIsoCalendarDate(rowData.dob)) {
        errors.push("dob must be a valid YYYY-MM-DD date");
      }
    }

    rows.push({
      rowNumber,
      data: rowData,
      errors,
      isValid: errors.length === 0,
    });
  });

  const validCount = rows.filter((r) => r.isValid).length;
  const errorCount = rows.length - validCount;

  return {
    dataset,
    fileName,
    missingRequiredColumns: [],
    rows,
    totalRows: rows.length,
    validCount,
    errorCount,
  };
}
