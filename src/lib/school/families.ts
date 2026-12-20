import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { FamilyRecord } from "@/types/students";

export async function generateNextAdmissionNo(
  supabase: SupabaseClient,
  schoolId: string,
  year: number = new Date().getFullYear()
): Promise<string> {
  const prefix = `ADM-${year}-`;
  const { data } = await supabase
    .from("students")
    .select("admission_no")
    .eq("school_id", schoolId)
    .ilike("admission_no", `${prefix}%`)
    .returns<{ admission_no: string }[]>();

  let maxNum = 0;
  for (const row of data ?? []) {
    const tail = row.admission_no.slice(prefix.length);
    const num = Number.parseInt(tail, 10);
    if (Number.isFinite(num) && num > maxNum) {
      maxNum = num;
    }
  }
  return `${prefix}${String(maxNum + 1).padStart(4, "0")}`;
}

export async function getNextFamilySequence(
  supabase: SupabaseClient,
  schoolId: string
): Promise<number> {
  const { data } = await supabase
    .from("families")
    .select("family_code")
    .eq("school_id", schoolId)
    .returns<{ family_code: string }[]>();

  let maxNum = 0;
  for (const row of data ?? []) {
    const match = row.family_code.match(/(\d+)$/);
    if (match) {
      const num = Number.parseInt(match[1], 10);
      if (Number.isFinite(num) && num > maxNum) {
        maxNum = num;
      }
    }
  }
  return maxNum + 1;
}

export function formatFamilyCode(seq: number): string {
  return `FAM-${String(seq).padStart(4, "0")}`;
}

export async function createFamilyRecord(
  supabase: SupabaseClient,
  schoolId: string,
  input: {
    father_name: string;
    mother_name: string | null;
    primary_phone: string;
    alt_phone: string | null;
    address: string | null;
  },
  suggestedSeq?: number
): Promise<{ family: FamilyRecord | null; error: string | null }> {
  const seq = suggestedSeq ?? (await getNextFamilySequence(supabase, schoolId));

  for (let attempt = 0; attempt < 5; attempt++) {
    const family_code = formatFamilyCode(seq + attempt);
    const { data, error } = await supabase
      .from("families")
      .insert({
        school_id: schoolId,
        family_code,
        father_name: input.father_name,
        mother_name: input.mother_name,
        primary_phone: input.primary_phone,
        alt_phone: input.alt_phone,
        address: input.address,
      })
      .select(
        "id, school_id, family_code, father_name, mother_name, primary_phone, alt_phone, address, created_at"
      )
      .single<FamilyRecord>();

    if (!error && data) {
      return { family: data, error: null };
    }
    if (error?.code === "23505") {
      // Retry with next code if concurrent insert hit family_code uniqueness.
      continue;
    }
    return { family: null, error: error?.message ?? "Failed to create family." };
  }

  return {
    family: null,
    error: "Could not allocate a unique family code. Please retry.",
  };
}
