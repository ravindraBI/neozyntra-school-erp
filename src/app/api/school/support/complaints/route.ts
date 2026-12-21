import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidUuid } from "@/lib/super-admin/validation";
import {
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  type ComplaintItem,
} from "@/types/sprint4d";

interface ComplaintRow {
  id: string;
  complaint_no: string;
  complainant_type: string;
  complainant_name: string;
  phone: string | null;
  student_id: string | null;
  category: string;
  subject: string;
  description: string;
  priority: string;
  status: string;
  resolution_notes: string | null;
  resolved_at: string | null;
  created_at: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const priority = (searchParams.get("priority") ?? "all").trim().toLowerCase();
  const status = (searchParams.get("status") ?? "all").trim().toLowerCase();
  const schoolId = auth.school.id;

  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    searchParams.get("sessionId")
  );
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }
  const sessionId = sessionRes.session?.id ?? null;

  let query = auth.supabase
    .from("complaints")
    .select(
      "id, complaint_no, complainant_type, complainant_name, phone, student_id, category, subject, description, priority, status, resolution_notes, resolved_at, created_at"
    )
    .eq("school_id", schoolId)
    .order("created_at", { ascending: false });

  if (sessionId) query = query.eq("academic_session_id", sessionId);

  const { data, error } = await query.returns<ComplaintRow[]>();
  if (error) {
    return NextResponse.json(
      { error: `Failed to load complaints: ${error.message}` },
      { status: 500 }
    );
  }

  const rows = data ?? [];
  const studentIds = Array.from(
    new Set(rows.map((r) => r.student_id).filter(Boolean) as string[])
  );
  const studentsRes =
    studentIds.length > 0
      ? await auth.supabase
          .from("students")
          .select("id, full_name")
          .eq("school_id", schoolId)
          .in("id", studentIds)
          .returns<{ id: string; full_name: string }[]>()
      : { data: [] };

  const studentMap = new Map(
    (studentsRes.data ?? []).map((s) => [s.id, s.full_name])
  );

  const allItems: ComplaintItem[] = rows.map((r) => ({
    ...r,
    student_name: r.student_id ? studentMap.get(r.student_id) ?? null : null,
  }));

  const kpis = {
    open: allItems.filter((i) => i.status === "open" || i.status === "in_progress").length,
    urgent: allItems.filter((i) => i.priority === "urgent" && i.status !== "closed").length,
    resolved: allItems.filter((i) => i.status === "resolved" || i.status === "closed").length,
  };

  let filtered = allItems;
  if (SUPPORT_PRIORITIES.includes(priority as (typeof SUPPORT_PRIORITIES)[number])) {
    filtered = filtered.filter((i) => i.priority === priority);
  }
  if (SUPPORT_STATUSES.includes(status as (typeof SUPPORT_STATUSES)[number])) {
    filtered = filtered.filter((i) => i.status === status);
  }

  return NextResponse.json({ complaints: filtered, kpis }, { status: 200 });
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser([
    "school_admin",
    "staff",
    "teacher",
    "accountant",
  ]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const complainantType =
    String(body.complainant_type ?? "parent").trim().toLowerCase() || "parent";
  const complainantName = String(body.complainant_name ?? "").trim().slice(0, 120);
  const phone = String(body.phone ?? "").trim().slice(0, 20) || null;
  const rawStudentId = String(body.student_id ?? "").trim();
  const studentId = rawStudentId && isValidUuid(rawStudentId) ? rawStudentId : null;
  const category = String(body.category ?? "general").trim().toLowerCase() || "general";
  const subject = String(body.subject ?? "").trim().slice(0, 160);
  const description = String(body.description ?? "").trim().slice(0, 1500);
  const priority = String(body.priority ?? "medium").trim().toLowerCase();

  if (complainantName.length < 2 || subject.length < 3 || description.length < 5) {
    return NextResponse.json(
      { error: "Complainant name, subject, and description are required." },
      { status: 400 }
    );
  }
  if (!SUPPORT_PRIORITIES.includes(priority as (typeof SUPPORT_PRIORITIES)[number])) {
    return NextResponse.json({ error: "Invalid priority." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    typeof body.academic_session_id === "string"
      ? body.academic_session_id
      : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  if (studentId) {
    const { data: st } = await auth.supabase
      .from("students")
      .select("id")
      .eq("id", studentId)
      .eq("school_id", schoolId)
      .maybeSingle();
    if (!st) {
      return NextResponse.json({ error: "Linked student not found." }, { status: 404 });
    }
  }

  const year = new Date().getFullYear();
  const prefix = `CMP-${year}-`;
  const { data: existingNos } = await auth.supabase
    .from("complaints")
    .select("complaint_no")
    .eq("school_id", schoolId)
    .like("complaint_no", `${prefix}%`)
    .returns<{ complaint_no: string }[]>();

  let maxSeq = 0;
  for (const row of existingNos ?? []) {
    const tail = Number(row.complaint_no.slice(prefix.length));
    if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
  }

  let inserted: ComplaintRow | null = null;
  let lastErr: string | null = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const seqNo = `${prefix}${String(maxSeq + attempt).padStart(4, "0")}`;
    const res = await auth.supabase
      .from("complaints")
      .insert({
        school_id: schoolId,
        academic_session_id: sessionRes.session.id,
        complaint_no: seqNo,
        complainant_type: complainantType,
        complainant_name: complainantName,
        phone,
        student_id: studentId,
        category,
        subject,
        description,
        priority,
        status: "open",
        created_by: auth.profile.id,
      })
      .select(
        "id, complaint_no, complainant_type, complainant_name, phone, student_id, category, subject, description, priority, status, resolution_notes, resolved_at, created_at"
      )
      .single()
      .returns<ComplaintRow>();
    if (!res.error && res.data) {
      inserted = res.data;
      break;
    }
    lastErr = res.error?.message ?? "Insert failed";
    if (!lastErr.toLowerCase().includes("duplicate")) break;
  }

  if (!inserted) {
    return NextResponse.json(
      { error: `Failed to log complaint: ${lastErr}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "COMPLAINT_LOGGED",
    entity_type: "complaint",
    details: { complaint_id: inserted.id, complaint_no: inserted.complaint_no, priority },
  });

  return NextResponse.json({ complaint: inserted }, { status: 201 });
}
