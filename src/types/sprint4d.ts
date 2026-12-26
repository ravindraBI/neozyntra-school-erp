export const DISCIPLINE_CATEGORIES = [
  "behavior",
  "uniform",
  "bullying",
  "property_damage",
  "academic_dishonesty",
  "attendance",
  "other",
] as const;
export type DisciplineCategory = (typeof DISCIPLINE_CATEGORIES)[number];

export const DISCIPLINE_SEVERITIES = ["minor", "moderate", "severe"] as const;
export type DisciplineSeverity = (typeof DISCIPLINE_SEVERITIES)[number];

export const DISCIPLINE_STATUSES = ["open", "resolved"] as const;
export type DisciplineStatus = (typeof DISCIPLINE_STATUSES)[number];

export interface DisciplineRecordItem {
  id: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  father_name: string;
  parent_phone: string;
  class_id: string | null;
  class_label: string;
  incident_date: string;
  category: string;
  severity: string;
  title: string;
  description: string | null;
  action_taken: string | null;
  parent_notified: boolean;
  status: string;
  created_at: string;
}

export const CONDUCT_RATINGS = [
  "Excellent",
  "Good",
  "Satisfactory",
  "Needs Improvement",
] as const;
export type ConductRating = (typeof CONDUCT_RATINGS)[number];

export interface ConductRecordItem {
  id: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  class_id: string | null;
  class_label: string;
  record_date: string;
  term: string;
  rating: string;
  punctuality: string | null;
  behavior_note: string | null;
  strengths: string | null;
  created_at: string;
}

export const ACTIVITY_CATEGORIES = [
  "sports",
  "cultural",
  "debate",
  "science",
  "arts",
  "ncc_nss",
  "club",
  "other",
] as const;
export type ActivityCategory = (typeof ACTIVITY_CATEGORIES)[number];

export const ACTIVITY_LEVELS = [
  "School",
  "Cluster",
  "District",
  "State",
  "National",
] as const;

export interface StudentActivityItem {
  id: string;
  student_id: string;
  student_name: string;
  admission_no: string;
  class_id: string | null;
  class_label: string;
  activity_name: string;
  category: string;
  activity_date: string;
  level: string;
  achievement: string | null;
  remarks: string | null;
  created_at: string;
}

export const SUPPORT_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type SupportPriority = (typeof SUPPORT_PRIORITIES)[number];

export const SUPPORT_STATUSES = [
  "open",
  "in_progress",
  "resolved",
  "closed",
] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];

export const COMPLAINANT_TYPES = [
  "parent",
  "student",
  "teacher",
  "staff",
  "visitor",
] as const;

export interface ComplaintItem {
  id: string;
  complaint_no: string;
  complainant_type: string;
  complainant_name: string;
  phone: string | null;
  student_id: string | null;
  student_name: string | null;
  category: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface HelpdeskTicketItem {
  id: string;
  ticket_no: string;
  title: string;
  category: string;
  description: string;
  priority: string;
  status: string;
  requested_by_name: string;
  assigned_to_name: string | null;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
}

export const ASSET_CATEGORIES = [
  "furniture",
  "electronics",
  "computer_it",
  "lab_equipment",
  "sports",
  "transport",
  "library",
  "other",
] as const;

export const ASSET_CONDITIONS = [
  "excellent",
  "good",
  "fair",
  "needs_repair",
  "damaged",
  "retired",
] as const;

export interface AssetItem {
  id: string;
  asset_code: string;
  name: string;
  category: string;
  location: string | null;
  quantity: number;
  purchase_date: string | null;
  purchase_cost: number;
  vendor_name: string | null;
  condition: string;
  warranty_until: string | null;
  notes: string | null;
  created_at: string;
}

export const MAINTENANCE_TYPES = [
  "repair",
  "preventive",
  "servicing",
  "inspection",
  "replacement",
] as const;

export const MAINTENANCE_STATUSES = [
  "scheduled",
  "in_progress",
  "completed",
  "cancelled",
] as const;

export interface AssetMaintenanceItem {
  id: string;
  asset_id: string;
  asset_code: string;
  asset_name: string;
  maintenance_date: string;
  maintenance_type: string;
  vendor_name: string | null;
  cost: number;
  status: string;
  next_due_date: string | null;
  notes: string | null;
  created_at: string;
}

export const STOCK_CATEGORIES = [
  "stationery",
  "cleaning",
  "lab_consumables",
  "sports",
  "uniforms",
  "books",
  "medical",
  "other",
] as const;

export interface StockItemRecord {
  id: string;
  item_code: string;
  name: string;
  category: string;
  unit: string;
  current_qty: number;
  min_stock_level: number;
  unit_price: number;
  location: string | null;
  expiry_date?: string | null;
  is_active: boolean;
  isLowStock: boolean;
  isExpiringSoon?: boolean;
  isExpired?: boolean;
  created_at: string;
}

export interface StockTransactionItem {
  id: string;
  item_id: string;
  item_code: string;
  item_name: string;
  unit: string;
  txn_type: "in" | "out" | "adjustment" | string;
  quantity: number;
  unit_price: number;
  txn_date: string;
  party_or_dept: string | null;
  reference_no: string | null;
  remarks: string | null;
  created_at: string;
}
