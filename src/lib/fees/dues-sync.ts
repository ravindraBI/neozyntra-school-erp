import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { computeConcessionAmount, type ConcessionRule } from "@/lib/fees/calc";

/**
 * Recalculates `concession_amount` on all existing `unpaid` dues (paid_amount = 0)
 * for one student in one academic session using their currently active concessions.
 * Never touches `net_amount` directly because PostgreSQL computes it as a generated column.
 */
export async function recalculateStudentUnpaidDues(
  supabase: SupabaseClient,
  schoolId: string,
  academicSessionId: string,
  studentId: string
): Promise<{ updatedCount: number; error: string | null }> {
  const [concessionsRes, duesRes] = await Promise.all([
    supabase
      .from("fee_concessions")
      .select("fee_head_id, concession_type, value, is_active")
      .eq("school_id", schoolId)
      .eq("academic_session_id", academicSessionId)
      .eq("student_id", studentId)
      .eq("is_active", true)
      .returns<ConcessionRule[]>(),
    supabase
      .from("student_fee_dues")
      .select("id, fee_head_id, base_amount, concession_amount, paid_amount, status")
      .eq("school_id", schoolId)
      .eq("academic_session_id", academicSessionId)
      .eq("student_id", studentId)
      .eq("status", "unpaid")
      .returns<
        {
          id: string;
          fee_head_id: string;
          base_amount: number;
          concession_amount: number;
          paid_amount: number;
          status: string;
        }[]
      >(),
  ]);

  if (concessionsRes.error) {
    return { updatedCount: 0, error: concessionsRes.error.message };
  }
  if (duesRes.error) {
    return { updatedCount: 0, error: duesRes.error.message };
  }

  const rules = concessionsRes.data ?? [];
  let updatedCount = 0;

  for (const due of duesRes.data ?? []) {
    if (Number(due.paid_amount) > 0) continue;
    const base = Number(due.base_amount);
    const nextConcession = computeConcessionAmount(base, due.fee_head_id, rules);
    if (Math.abs(nextConcession - Number(due.concession_amount)) < 0.005) {
      continue;
    }

    const { error: updErr } = await supabase
      .from("student_fee_dues")
      .update({
        concession_amount: nextConcession,
        updated_at: new Date().toISOString(),
      })
      .eq("id", due.id)
      .eq("school_id", schoolId);

    if (updErr) {
      return { updatedCount, error: updErr.message };
    }
    updatedCount += 1;
  }

  return { updatedCount, error: null };
}
