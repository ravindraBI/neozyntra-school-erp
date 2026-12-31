import type { SchoolRole, SubscriptionCheckResult } from "@/types/auth";
import type { GradingScaleTier } from "@/lib/exams/grading";
import type { HallTicketConfig } from "@/types/exams";
import type { FeePolicyConfig } from "@/types/fees";
import type { UiPreferences, WhatsAppTemplates } from "@/types/preferences";

export interface SchoolDetails {
  id: string;
  school_code: string;
  name: string;
  logo_url: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  plan_type: string;
  max_students: number;
  subscription_status: string;
  valid_until: string;
  created_at: string;
  updated_at: string;
}

export interface SchoolSettingsRecord {
  id: string;
  school_id: string;
  school_start_time: string;
  school_end_time: string;
  receipt_prefix: string;
  tc_prefix: string;
  tagline?: string | null;
  principal_signature_url?: string | null;
  school_stamp_url?: string | null;
  ui_preferences?: Partial<UiPreferences> | null;
  whatsapp_templates?: Partial<WhatsAppTemplates> | null;
  fee_config?: Partial<FeePolicyConfig> | null;
  grading_scale?: GradingScaleTier[] | null;
  hall_ticket_config?: Partial<HallTicketConfig> | null;
  udise_code?: string | null;
  short_name?: string | null;
  working_days?: string[] | null;
  campus_lat?: number | null;
  campus_lng?: number | null;
  attendance_radius_meters?: number | null;
  whatsapp_config: Record<string, unknown>;
  updated_at: string;
}

export interface AcademicSessionRecord {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  fee_rollover_completed_at?: string | null;
  fee_rollover_by?: string | null;
  created_at: string;
}

export interface SchoolUserProfile {
  id: string;
  school_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  emp_code: string | null;
  role: SchoolRole;
  is_active: boolean;
}

export interface SchoolContextPayload {
  school: SchoolDetails;
  settings: SchoolSettingsRecord | null;
  sessions: AcademicSessionRecord[];
  profile: SchoolUserProfile;
  subscription: SubscriptionCheckResult;
  activeSessionId: string | null;
  isOfflineFallback?: boolean;
}

export interface SchoolAuditLogItem {
  id: string;
  school_id: string | null;
  user_id: string | null;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string | null;
  details: Record<string, unknown>;
  created_at: string;
}
