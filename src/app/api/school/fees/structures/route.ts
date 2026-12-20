import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { validateFeeStructureUpsert } from "@/lib/fees/validation";
import { isValidUuid } from "@/lib/super-admin/validation";
import type {
  FeeHeadRecord,
  FeeStructureItem,
  FeeStructureRecord,
} from "@/types/fees";

const FEE_ROLES = ["school_admin", "accountant"] as const;

export async function GET(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  const [classesRes, headsRes] = await Promise.all([
    auth.supabase
      .from("classes")
      .select("id, name, section, display_order, is_active")
      .eq("school_id", schoolId)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<
        {
          id: string;
          name: string;
          section: string;
          display_order: number;
          is_active: boolean;
        }[]
      >(),
    auth.supabase
      .from("fee_heads")
      .select("id, school_id, name, code, is_optional, is_active, created_at")
      .eq("school_id", schoolId)
      .order("is_optional", { ascending: true })
      .order("name", { ascending: true })
      .returns<FeeHeadRecord[]>(),
  ]);

  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch classes: ${classesRes.error.message}` },
      { status: 500 }
    );
  }
  if (headsRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch fee heads: ${headsRes.error.message}` },
      { status: 500 }
    );
  }

  const classes = classesRes.data ?? [];
  const heads = headsRes.data ?? [];
  const activeSession = sessionRes.session;

  if (!activeSession) {
    return NextResponse.json(
      {
        structures: [],
        classes,
        heads,
        activeSessionId: null,
        activeSessionName: null,
      },
      { status: 200 }
    );
  }

  const { data: structRows, error: structErr } = await auth.supabase
    .from("fee_structures")
    .select(
      "id, school_id, academic_session_id, class_id, fee_head_id, amount, frequency, due_day, is_active, created_at"
    )
    .eq("school_id", schoolId)
    .eq("academic_session_id", activeSession.id)
    .returns<FeeStructureRecord[]>();

  if (structErr) {
    return NextResponse.json(
      { error: `Failed to fetch fee structures: ${structErr.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(classes.map((c) => [c.id, c]));
  const headMap = new Map(heads.map((h) => [h.id, h]));

  const items: FeeStructureItem[] = (structRows ?? []).map((row) => {
    const cls = classMap.get(row.class_id);
    const head = headMap.get(row.fee_head_id);
    return {
      ...row,
      amount: Number(row.amount),
      class_name: cls?.name ?? "Unknown",
      class_section: cls?.section ?? "",
      fee_head_name: head?.name ?? "Unknown",
      fee_head_code: head?.code ?? null,
      fee_head_is_optional: head?.is_optional ?? false,
    };
  });

  items.sort((a, b) => {
    const ca = classMap.get(a.class_id)?.display_order ?? 999;
    const cb = classMap.get(b.class_id)?.display_order ?? 999;
    if (ca !== cb) return ca - cb;
    const labelA = `${a.class_name}-${a.class_section}`;
    const labelB = `${b.class_name}-${b.class_section}`;
    if (labelA !== labelB) return labelA.localeCompare(labelB);
    return a.fee_head_name.localeCompare(b.fee_head_name);
  });

  return NextResponse.json(
    {
      structures: items,
      classes,
      heads,
      activeSessionId: activeSession.id,
      activeSessionName: activeSession.name,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(FEE_ROLES);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const schoolId = auth.school.id;
  const bodyObj = (rawBody ?? {}) as Record<string, unknown>;

  // Mode 1: Copy Structure to Other Classes
  if (bodyObj.action === "copy") {
    const sourceClassId = String(bodyObj.source_class_id ?? "").trim();
    const targetIdsRaw = Array.isArray(bodyObj.target_class_ids)
      ? bodyObj.target_class_ids
      : [];
    const targetClassIds = Array.from(
      new Set(
        targetIdsRaw
          .map((id) => String(id).trim())
          .filter((id) => isValidUuid(id) && id !== sourceClassId)
      )
    );

    if (!isValidUuid(sourceClassId)) {
      return NextResponse.json(
        { error: "Please select a valid source class." },
        { status: 400 }
      );
    }
    if (targetClassIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one target class." },
        { status: 400 }
      );
    }

    const sessionRes = await resolveSchoolSession(
      auth.supabase,
      schoolId,
      bodyObj.academic_session_id ? String(bodyObj.academic_session_id) : null
    );
    if (sessionRes.error || !sessionRes.session) {
      return NextResponse.json(
        { error: sessionRes.error ?? "No active academic session found." },
        { status: 400 }
      );
    }
    const sessionId = sessionRes.session.id;

    // Verify source + target classes belong to this school.
    const { data: validClasses } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("school_id", schoolId)
      .in("id", [sourceClassId, ...targetClassIds])
      .returns<{ id: string }[]>();

    const validSet = new Set((validClasses ?? []).map((c) => c.id));
    if (!validSet.has(sourceClassId)) {
      return NextResponse.json(
        { error: "Source class does not belong to your school." },
        { status: 404 }
      );
    }
    const filteredTargets = targetClassIds.filter((id) => validSet.has(id));
    if (filteredTargets.length === 0) {
      return NextResponse.json(
        { error: "No valid target classes found in your school." },
        { status: 404 }
      );
    }

    const { data: sourceRules, error: srcErr } = await auth.supabase
      .from("fee_structures")
      .select("fee_head_id, amount, frequency, due_day, is_active")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .eq("class_id", sourceClassId)
      .returns<
        {
          fee_head_id: string;
          amount: number;
          frequency: string;
          due_day: number;
          is_active: boolean;
        }[]
      >();

    if (srcErr) {
      return NextResponse.json(
        { error: `Failed to read source fee structure: ${srcErr.message}` },
        { status: 500 }
      );
    }
    if (!sourceRules || sourceRules.length === 0) {
      return NextResponse.json(
        { error: "Source class has no fee structure rules to copy." },
        { status: 400 }
      );
    }

    const { data: existingTargetRules } = await auth.supabase
      .from("fee_structures")
      .select("id, class_id, fee_head_id")
      .eq("school_id", schoolId)
      .eq("academic_session_id", sessionId)
      .in("class_id", filteredTargets)
      .returns<{ id: string; class_id: string; fee_head_id: string }[]>();

    const existingMap = new Map<string, string>();
    for (const row of existingTargetRules ?? []) {
      existingMap.set(`${row.class_id}||${row.fee_head_id}`, row.id);
    }

    let created = 0;
    let updated = 0;

    for (const targetClassId of filteredTargets) {
      for (const rule of sourceRules) {
        const key = `${targetClassId}||${rule.fee_head_id}`;
        const existingId = existingMap.get(key);
        if (existingId) {
          const { error: uErr } = await auth.supabase
            .from("fee_structures")
            .update({
              amount: rule.amount,
              frequency: rule.frequency,
              due_day: rule.due_day,
              is_active: rule.is_active,
            })
            .eq("id", existingId)
            .eq("school_id", schoolId);
          if (!uErr) updated += 1;
        } else {
          const { error: iErr } = await auth.supabase
            .from("fee_structures")
            .insert({
              school_id: schoolId,
              academic_session_id: sessionId,
              class_id: targetClassId,
              fee_head_id: rule.fee_head_id,
              amount: rule.amount,
              frequency: rule.frequency,
              due_day: rule.due_day,
              is_active: rule.is_active,
            });
          if (!iErr) created += 1;
        }
      }
    }

    return NextResponse.json(
      {
        copiedToClasses: filteredTargets.length,
        rulesCount: sourceRules.length,
        created,
        updated,
      },
      { status: 200 }
    );
  }

  // Mode 2: Create or upsert single structure rule
  const validation = validateFeeStructureUpsert(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }
  const input = validation.data;

  const [sessionRes, classRes, headRes] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, input.academic_session_id),
    auth.supabase
      .from("classes")
      .select("id")
      .eq("id", input.class_id)
      .eq("school_id", schoolId)
      .maybeSingle(),
    auth.supabase
      .from("fee_heads")
      .select("id")
      .eq("id", input.fee_head_id)
      .eq("school_id", schoolId)
      .maybeSingle(),
  ]);

  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }
  if (!classRes.data) {
    return NextResponse.json(
      { error: "Selected class does not belong to your school." },
      { status: 404 }
    );
  }
  if (!headRes.data) {
    return NextResponse.json(
      { error: "Selected fee head does not belong to your school." },
      { status: 404 }
    );
  }

  const sessionId = sessionRes.session.id;

  const { data: existing } = await auth.supabase
    .from("fee_structures")
    .select("id")
    .eq("school_id", schoolId)
    .eq("academic_session_id", sessionId)
    .eq("class_id", input.class_id)
    .eq("fee_head_id", input.fee_head_id)
    .maybeSingle<{ id: string }>();

  if (existing) {
    const { data: updated, error: updErr } = await auth.supabase
      .from("fee_structures")
      .update({
        amount: input.amount,
        frequency: input.frequency,
        due_day: input.due_day,
        is_active: input.is_active,
      })
      .eq("id", existing.id)
      .eq("school_id", schoolId)
      .select(
        "id, school_id, academic_session_id, class_id, fee_head_id, amount, frequency, due_day, is_active, created_at"
      )
      .single<FeeStructureRecord>();

    if (updErr || !updated) {
      return NextResponse.json(
        { error: `Failed to update fee structure: ${updErr?.message ?? "Unknown"}` },
        { status: 500 }
      );
    }
    return NextResponse.json({ structure: updated, upserted: "updated" }, { status: 200 });
  }

  const { data: inserted, error: insErr } = await auth.supabase
    .from("fee_structures")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionId,
      class_id: input.class_id,
      fee_head_id: input.fee_head_id,
      amount: input.amount,
      frequency: input.frequency,
      due_day: input.due_day,
      is_active: input.is_active,
    })
    .select(
      "id, school_id, academic_session_id, class_id, fee_head_id, amount, frequency, due_day, is_active, created_at"
    )
    .single<FeeStructureRecord>();

  if (insErr || !inserted) {
    return NextResponse.json(
      { error: `Failed to save fee structure: ${insErr?.message ?? "Unknown"}` },
      { status: insErr?.code === "23505" ? 409 : 500 }
    );
  }

  return NextResponse.json({ structure: inserted, upserted: "created" }, { status: 201 });
}
