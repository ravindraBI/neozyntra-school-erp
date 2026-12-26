import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  NOTICE_AUDIENCES,
  NOTICE_PRIORITIES,
  type NoticeAudience,
  type NoticeItem,
  type NoticePriority,
} from "@/types/sprint4c";

interface NoticeRow {
  id: string;
  title: string;
  body: string;
  audience: string;
  class_id: string | null;
  priority: string;
  is_pinned: boolean;
  ref_no: string | null;
  expires_at: string | null;
  created_at: string;
}

function buildShortSessionTag(sessionName: string | null | undefined): string {
  const m = String(sessionName ?? "").match(/(\d{4})\s*[-–/]\s*(\d{2,4})/);
  if (m) {
    const startYr = m[1];
    const endYr = m[2].slice(-2);
    return `${startYr}-${endYr}`;
  }
  const yr = new Date().getFullYear();
  return `${yr}-${String(yr + 1).slice(-2)}`;
}

function computeNextNoticeRefNo(
  existingRefNos: (string | null | undefined)[],
  sessionName: string | null | undefined
): string {
  const tag = buildShortSessionTag(sessionName);
  const prefix = `CIR/${tag}/`;
  let maxSeq = 0;
  for (const raw of existingRefNos) {
    const ref = String(raw ?? "").trim().toUpperCase();
    const match = ref.match(/\/(\d{1,5})$/);
    if (match && ref.startsWith(prefix.toUpperCase())) {
      const n = Number.parseInt(match[1], 10);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `${prefix}${String(maxSeq + 1).padStart(3, "0")}`;
}

interface ClassRow {
  id: string;
  name: string;
  section: string;
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const audience = (searchParams.get("audience") ?? "all_filter")
    .trim()
    .toLowerCase();
  const priority = (searchParams.get("priority") ?? "all").trim().toLowerCase();
  const search = (searchParams.get("search") ?? "").trim().toLowerCase();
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
    .from("notices")
    .select(
      "id, title, body, audience, class_id, priority, is_pinned, ref_no, expires_at, created_at"
    )
    .eq("school_id", schoolId)
    .order("is_pinned", { ascending: false })
    .order("created_at", { ascending: false });

  if (sessionId) query = query.eq("academic_session_id", sessionId);
  if (NOTICE_AUDIENCES.includes(audience as NoticeAudience)) {
    query = query.eq("audience", audience);
  }
  if (NOTICE_PRIORITIES.includes(priority as NoticePriority)) {
    query = query.eq("priority", priority);
  }

  const [noticesRes, classesRes] = await Promise.all([
    query.returns<NoticeRow[]>(),
    auth.supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .returns<ClassRow[]>(),
  ]);

  if (noticesRes.error) {
    return NextResponse.json(
      { error: `Failed to load notices: ${noticesRes.error.message}` },
      { status: 500 }
    );
  }

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );

  let items: NoticeItem[] = (noticesRes.data ?? []).map((n) => ({
    ...n,
    class_label: n.class_id ? classMap.get(n.class_id) ?? "Class" : null,
  }));

  if (search) {
    items = items.filter(
      (n) =>
        n.title.toLowerCase().includes(search) ||
        n.body.toLowerCase().includes(search) ||
        (n.ref_no ?? "").toLowerCase().includes(search)
    );
  }

  const suggestedRefNo = computeNextNoticeRefNo(
    (noticesRes.data ?? []).map((n) => n.ref_no),
    sessionRes.session?.name
  );

  return NextResponse.json(
    { notices: items, classes: classesRes.data ?? [], suggestedRefNo },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin", "supervisor", "clerk"]);
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const title = String(body.title ?? "").trim().slice(0, 160);
  const content = String(body.body ?? "").trim().slice(0, 2500);
  const audience = String(body.audience ?? "all").trim().toLowerCase();
  const priority = String(body.priority ?? "normal").trim().toLowerCase();
  const isPinned = Boolean(body.is_pinned);
  const rawClassId = String(body.class_id ?? "").trim();
  const refNo = String(body.ref_no ?? "").trim().slice(0, 60) || null;
  const rawExpiresAt = String(body.expires_at ?? "").trim();
  const expiresAt = rawExpiresAt || null;

  if (expiresAt && !isValidIsoDate(expiresAt)) {
    return NextResponse.json(
      { error: "Expiry date must be a valid YYYY-MM-DD date." },
      { status: 400 }
    );
  }

  if (title.length < 3 || content.length < 5) {
    return NextResponse.json(
      { error: "Title (min 3 chars) and message body (min 5 chars) are required." },
      { status: 400 }
    );
  }
  if (!NOTICE_AUDIENCES.includes(audience as NoticeAudience)) {
    return NextResponse.json({ error: "Invalid audience." }, { status: 400 });
  }
  if (!NOTICE_PRIORITIES.includes(priority as NoticePriority)) {
    return NextResponse.json({ error: "Invalid priority." }, { status: 400 });
  }

  const schoolId = auth.school.id;
  const sessionRes = await resolveSchoolSession(
    auth.supabase,
    schoolId,
    typeof body.academic_session_id === "string" ? body.academic_session_id : null
  );
  if (sessionRes.error || !sessionRes.session) {
    return NextResponse.json(
      { error: sessionRes.error ?? "No active academic session found." },
      { status: 400 }
    );
  }

  let classId: string | null = null;
  if (audience === "class") {
    if (!isValidUuid(rawClassId)) {
      return NextResponse.json(
        { error: "Please select a target class." },
        { status: 400 }
      );
    }
    const { data: cls } = await auth.supabase
      .from("classes")
      .select("id")
      .eq("id", rawClassId)
      .eq("school_id", schoolId)
      .maybeSingle();
    if (!cls) {
      return NextResponse.json(
        { error: "Selected class not found in your school." },
        { status: 404 }
      );
    }
    classId = rawClassId;
  }

  const { data: inserted, error } = await auth.supabase
    .from("notices")
    .insert({
      school_id: schoolId,
      academic_session_id: sessionRes.session.id,
      title,
      body: content,
      audience,
      class_id: classId,
      priority,
      is_pinned: isPinned,
      ref_no: refNo,
      expires_at: expiresAt,
      created_by: auth.profile.id,
    })
    .select(
      "id, title, body, audience, class_id, priority, is_pinned, ref_no, expires_at, created_at"
    )
    .single();

  if (error) {
    return NextResponse.json(
      { error: `Failed to publish notice: ${error.message}` },
      { status: 500 }
    );
  }

  const supabaseAdmin = createAdminClient();
  await supabaseAdmin.from("audit_logs").insert({
    school_id: schoolId,
    user_id: auth.profile.id,
    action: "NOTICE_CREATED",
    entity_type: "notice",
    details: { notice_id: inserted.id, title, audience, priority, isPinned },
  });

  return NextResponse.json({ notice: inserted }, { status: 201 });
}
