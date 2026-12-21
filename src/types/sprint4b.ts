export type IdCardFontFamily =
  | "Inter"
  | "Plus Jakarta Sans"
  | "Roboto"
  | "Poppins";

export interface IdCardConfig {
  // Spacing & layout
  rowGap: number; // 2 - 12
  cardsPerPage: 6 | 8 | 10;
  cardHeight: number; // 150 - 230
  fontFamily: IdCardFontFamily;
  // Branding overrides
  schoolName: string;
  schoolTagline: string;
  academicSession: string;
  logoUrl: string;
  address: string;
  phone: string;
  // Colors
  headerBg: string;
  headerText: string;
  nameBg: string;
  nameText: string;
  footerBg: string;
  borderColor: string;
  // Visible fields & toggles
  showIcons: boolean;
  showFatherName: boolean;
  showDob: boolean;
  showPhone: boolean;
  showAdmissionNo: boolean;
  showBloodGroup: boolean;
  showAddress: boolean;
  showQr: boolean;
  showWatermark: boolean;
}

export const DEFAULT_ID_CARD_CONFIG: IdCardConfig = {
  rowGap: 4,
  cardsPerPage: 8,
  cardHeight: 192,
  fontFamily: "Inter",
  schoolName: "",
  schoolTagline: "Excellence in Education & Character",
  academicSession: "",
  logoUrl: "",
  address: "",
  phone: "",
  headerBg: "#F59E0B",
  headerText: "#0F172A",
  nameBg: "#FFF1F2",
  nameText: "#881337",
  footerBg: "#4C1D95",
  borderColor: "#0F172A",
  showIcons: true,
  showFatherName: true,
  showDob: true,
  showPhone: true,
  showAdmissionNo: true,
  showBloodGroup: true,
  showAddress: true,
  showQr: true,
  showWatermark: true,
};

export function mergeIdCardConfig(
  raw: unknown,
  fallback?: Partial<IdCardConfig>
): IdCardConfig {
  const src =
    raw && typeof raw === "object" ? (raw as Partial<IdCardConfig>) : {};
  const merged: IdCardConfig = {
    ...DEFAULT_ID_CARD_CONFIG,
    ...fallback,
    ...src,
  };
  merged.rowGap = Math.min(12, Math.max(2, Number(merged.rowGap) || 4));
  merged.cardHeight = Math.min(
    230,
    Math.max(150, Number(merged.cardHeight) || 192)
  );
  if (![6, 8, 10].includes(Number(merged.cardsPerPage))) {
    merged.cardsPerPage = 8;
  } else {
    merged.cardsPerPage = Number(merged.cardsPerPage) as 6 | 8 | 10;
  }
  return merged;
}

export interface IdCardPerson {
  id: string;
  type: "student" | "teacher";
  code: string; // admission_no or emp_code
  name: string;
  subtitle: string; // Class & Section or Designation
  fatherName: string | null;
  dob: string | null;
  phone: string | null;
  bloodGroup: string | null;
  address: string | null;
  photoUrl: string | null;
  classId?: string | null;
}

export const TC_DOC_TYPES = ["tc", "bonafide", "character"] as const;
export type TcDocType = (typeof TC_DOC_TYPES)[number];

export interface TcRecordItem {
  id: string;
  school_id: string;
  academic_session_id: string;
  student_id: string;
  tc_number: string;
  doc_type: TcDocType | string;
  issue_date: string;
  last_class_studied: string | null;
  date_of_leaving: string | null;
  reason_for_leaving: string | null;
  conduct: string;
  promoted_to: string | null;
  fee_dues_cleared: boolean;
  remarks: string | null;
  status: string;
  issued_by: string | null;
  created_at: string;
  student_name: string;
  admission_no: string;
  father_name: string;
  mother_name: string | null;
  dob: string | null;
  pending_fee_amount: number;
}

export const ACCOUNT_CATEGORIES = [
  "Electricity",
  "Stationery",
  "Maintenance",
  "Salary",
  "Transport",
  "Events",
  "Rent",
  "Donation",
  "Other",
] as const;

export interface AccountLedgerItem {
  id: string;
  source: "fee_receipt" | "manual";
  txn_date: string;
  txn_type: "income" | "expense";
  category: string;
  title: string;
  amount: number;
  payment_mode: string;
  party_name: string | null;
  reference_no: string | null;
  remarks: string | null;
  status: string;
  receipt_id?: string;
}

export const DOCUMENT_CATEGORIES = [
  { value: "school_record", label: "School Records" },
  { value: "circular", label: "Circulars" },
  { value: "student_doc", label: "Student Docs" },
  { value: "staff_doc", label: "Staff Docs" },
  { value: "affiliation", label: "Affiliation" },
] as const;

export interface DocumentItem {
  id: string;
  school_id: string;
  title: string;
  category: string;
  entity_type: string | null;
  entity_id: string | null;
  file_url: string;
  storage_path: string | null;
  file_type: string | null;
  file_size_kb: number | null;
  notes: string | null;
  uploaded_by: string | null;
  created_at: string;
}
