import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { resolveSchoolSession } from "@/lib/school/active-session";
import {
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
  type HelpdeskTicketItem,
} from "@/types/sprint4d";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const category = (searchParams.get("category") ?? "all").trim().toLowerCase();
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
    .from("helpdesk_tickets")
    .select(
      "id, ticket_no, title, category, description, priority, status, requested_by_name, assigned_to_name, resolution_notes, resolved_at, created_at"
    )
    .eq("school_id", schoolId)
    .order("created_at", { ascending: false });

  if (sessionId) query = query.eq("academic_session_id", sessionId);

  const { data, error } = await query.returns<HelpdeskTicketItem[]>();
  if (error) {
    return NextResponse.json(
      { error: `Failed to load tickets: ${error.message}` },
      { status: 500 }
    );
  }

  const allItems = data ?? [];
  const kpis = {
    open: allItems.filter((i) => i.status === "open").length,
    in_progress: allItems.filter((i) => i.status === "in_progress").length,
    resolved: allItems.filter(
      (i) => i.status === "resolved" || i.status === "closed"
    ).length,
  };

  let filtered = allItems;
  if (category !== "all") filtered = filtered.filter((i) => i.category === category);
  if (SUPPORT_PRIORITIES.includes(priority as (typeof SUPPORT_PRIORITIES)[number])) {
    filtered = filtered.filter((i) => i.priority === priority);
  }
  if (SUPPORT_STATUSES.includes(status as (typeof SUPPORT_STATUSES)[number])) {
    filtered = filtered.filter((i) => i.status === status);
  }

  return NextResponse.json({ tickets: filtered, kpis }, { status: 200 });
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

  const title = String(body.title ?? "").trim().slice(0, 160);
  const category = String(body.category ?? "it").trim().toLowerCase() || "general";
  const description = String(body.description ?? "").trim().slice(0, 1500);
  const priority = String(body.priority ?? "medium").trim().toLowerCase();
  const requestedBy =
    String(body.requested_by_name ?? auth.profile.full_name ?? "Staff")
      .trim()
      .slice(0, 120) || "Staff";
  const assignedTo =
    String(body.assigned_to_name ?? "").trim().slice(0, 120) || null;

  if (title.length < 3 || description.length < 5) {
    return NextResponse.json(
      { error: "Title and description are required." },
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

  const year = new Date().getFullYear();
  const prefix = `TKT-${year}-`;
  const { data: existingNos } = await auth.supabase
    .from("helpdesk_tickets")
    .select("ticket_no")
    .eq("school_id", schoolId)
    .like("ticket_no", `${prefix}%`)
    .returns<{ ticket_no: string }[]>();

  let maxSeq = 0;
  for (const row of existingNos ?? []) {
    const tail = Number(row.ticket_no.slice(prefix.length));
    if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
  }

  let inserted: HelpdeskTicketItem | null = null;
  let lastErr: string | null = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    const seqNo = `${prefix}${String(maxSeq + attempt).padStart(4, "0")}`;
    const res = await auth.supabase
      .from("helpdesk_tickets")
      .insert({
        school_id: schoolId,
        academic_session_id: sessionRes.session.id,
        ticket_no: seqNo,
        title,
        category,
        description,
        priority,
        status: "open",
        requested_by_name: requestedBy,
        assigned_to_name: assignedTo,
        created_by: auth.profile.id,
      })
      .select(
        "id, ticket_no, title, category, description, priority, status, requested_by_name, assigned_to_name, resolution_notes, resolved_at, created_at"
      )
      .single()
      .returns<HelpdeskTicketItem>();
    if (!res.error && res.data) {
      inserted = res.data;
      break;
    }
    lastErr = res.error?.message ?? "Insert failed";
    if (!lastErr.toLowerCase().includes("duplicate")) break;
  }

  if (!inserted) {
    return NextResponse.json(
      { error: `Failed to create ticket: ${lastErr}` },
      { status: 500 }
    );
  }

  return NextResponse.json({ ticket: inserted }, { status: 201 });
}
