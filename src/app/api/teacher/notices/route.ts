import { NextResponse } from "next/server";
import {
  getTeacherAssignedClassIds,
  requireTeacherApi,
} from "@/lib/auth/require-teacher";
import { isValidUuid } from "@/lib/super-admin/validation";
import { NOTICE_PRIORITIES, type NoticePriority } from "@/types/sprint4c";

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const { supabase, school, teacher, session } = auth;
  const [noticesRes, classesRes, assigned] = await Promise.all([
    supabase
      .from("notices")
      .select(
        "id, title, body, audience, class_id, priority, is_pinned, ref_no, expires_at, created_at"
      )
      .eq("school_id", school.id)
      .eq("academic_session_id", session.id)
      .order("is_pinned", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(40)
      .returns<
        {
          id: string;
          title: string;
          body: string;
          audience: string;
          class_id: string | null;
          priority: string;
          is_pinned: boolean;
          created_at: string;
        }[]
      >(),
    supabase
      .from("classes")
      .select("id, name, section")
      .eq("school_id", school.id)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .returns<{ id: string; name: string; section: string }[]>(),
    getTeacherAssignedClassIds(supabase, school.id, session.id, teacher.id),
  ]);

  const classMap = new Map(
    (classesRes.data ?? []).map((c) => [c.id, `${c.name} - ${c.section}`])
  );
  const classSet = new Set(assigned.classIds);

  const notices = (noticesRes.data ?? [])
    .filter(
      (n) =>
        n.audience === "all" ||
        n.audience === "teachers" ||
        (n.audience === "class" && n.class_id !== null && classSet.has(n.class_id))
    )
    .map((n) => ({
      ...n,
      class_label: n.class_id ? classMap.get(n.class_id) ?? "Class" : null,
    }));

  return NextResponse.json(
    {
      notices,
      classes: (classesRes.data ?? []).filter((c) => classSet.has(c.id)),
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;

  const classId = String(body.class_id ?? "").trim();
  const title = String(body.title ?? "").trim().slice(0, 140);
  const content = String(body.body ?? "").trim().slice(0, 1500);
  const priority = String(body.priority ?? "normal").trim().toLowerCase();

  if (!isValidUuid(classId) || title.length < 3 || content.length < 5) {
    return NextResponse.json(
      { error: "Assigned class, title, and message body are required." },
      { status: 400 }
    );
  }
  if (!NOTICE_PRIORITIES.includes(priority as NoticePriority)) {
    return NextResponse.json({ error: "Invalid priority." }, { status: 400 });
  }

  const assigned = await getTeacherAssignedClassIds(
    auth.supabase,
    auth.school.id,
    auth.session.id,
    auth.teacher.id
  );
  if (!assigned.classIds.includes(classId)) {
    return NextResponse.json(
      { error: "Teachers can only post notices for their assigned classes." },
      { status: 403 }
    );
  }

  const { data: inserted, error } = await auth.supabase
    .from("notices")
    .insert({
      school_id: auth.school.id,
      academic_session_id: auth.session.id,
      title,
      body: content,
      audience: "class",
      class_id: classId,
      priority,
      is_pinned: false,
      created_by: auth.profile.id,
    })
    .select("id")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ notice: inserted }, { status: 201 });
}
