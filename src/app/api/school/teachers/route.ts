import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveSchoolSession } from "@/lib/school/active-session";
import {
  escapeLike,
  validateTeacherCreate,
} from "@/lib/school/academics-validation";
import type {
  TeacherAssignmentItem,
  TeacherDirectoryItem,
  TeacherRecord,
} from "@/types/academics";

interface RawAssignmentRow {
  id: string;
  school_id: string;
  academic_session_id: string;
  teacher_id: string;
  class_id: string;
  subject_id: string | null;
  is_class_teacher: boolean;
  created_at: string;
}

interface ProfileStatusRow {
  id: string;
  email: string;
  is_active: boolean;
}

function isDuplicateAuthError(msg: string): boolean {
  const lower = msg.toLowerCase();
  return (
    lower.includes("already been registered") ||
    lower.includes("already registered") ||
    lower.includes("already exists") ||
    lower.includes("duplicate")
  );
}

async function rollbackTeacherLogin(
  supabaseAdmin: ReturnType<typeof createAdminClient>,
  authUserId: string | null,
  teacherId: string | null
) {
  if (teacherId) {
    await supabaseAdmin.from("teachers").delete().eq("id", teacherId);
  }
  if (authUserId) {
    await supabaseAdmin.from("user_profiles").delete().eq("id", authUserId);
    await supabaseAdmin.auth.admin.deleteUser(authUserId);
  }
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const requestedSessionId = searchParams.get("sessionId");
  const schoolId = auth.school.id;

  const [teachersRes, sessionRes] = await Promise.all([
    auth.supabase
      .from("teachers")
      .select(
        "id, school_id, user_profile_id, emp_code, full_name, email, phone, designation, specialization, photo_url, joining_date, is_active, created_at, updated_at"
      )
      .eq("school_id", schoolId)
      .order("full_name", { ascending: true })
      .returns<TeacherRecord[]>(),
    resolveSchoolSession(auth.supabase, schoolId, requestedSessionId),
  ]);

  if (teachersRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch teachers: ${teachersRes.error.message}` },
      { status: 500 }
    );
  }
  if (sessionRes.error) {
    return NextResponse.json({ error: sessionRes.error }, { status: 400 });
  }

  const teacherRows = teachersRes.data ?? [];
  const activeSession = sessionRes.session;

  const profileMap = new Map<string, ProfileStatusRow>();
  const assignmentsByTeacher = new Map<string, TeacherAssignmentItem[]>();

  if (teacherRows.length > 0) {
    const profileIds = teacherRows
      .map((t) => t.user_profile_id)
      .filter((v): v is string => Boolean(v));
    const teacherIds = teacherRows.map((t) => t.id);

    const [profilesRes, assignRes, classesRes, subjectsRes] = await Promise.all([
      profileIds.length > 0
        ? auth.supabase
            .from("user_profiles")
            .select("id, email, is_active")
            .eq("school_id", schoolId)
            .in("id", profileIds)
            .returns<ProfileStatusRow[]>()
        : Promise.resolve({ data: [] as ProfileStatusRow[] }),
      activeSession
        ? auth.supabase
            .from("teacher_assignments")
            .select(
              "id, school_id, academic_session_id, teacher_id, class_id, subject_id, is_class_teacher, created_at"
            )
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .in("teacher_id", teacherIds)
            .order("created_at", { ascending: true })
            .returns<RawAssignmentRow[]>()
        : Promise.resolve({ data: [] as RawAssignmentRow[], error: null }),
      activeSession
        ? auth.supabase
            .from("classes")
            .select("id, name, section")
            .eq("school_id", schoolId)
            .returns<{ id: string; name: string; section: string }[]>()
        : Promise.resolve({
            data: [] as { id: string; name: string; section: string }[],
          }),
      activeSession
        ? auth.supabase
            .from("subjects")
            .select("id, name, code")
            .eq("school_id", schoolId)
            .returns<{ id: string; name: string; code: string | null }[]>()
        : Promise.resolve({
            data: [] as { id: string; name: string; code: string | null }[],
          }),
    ]);

    for (const p of profilesRes.data ?? []) {
      profileMap.set(p.id, p);
    }

    if (activeSession && !assignRes.error && assignRes.data) {
      const classMap = new Map((classesRes.data ?? []).map((c) => [c.id, c]));
      const subjectMap = new Map(
        (subjectsRes.data ?? []).map((s) => [s.id, s])
      );

      for (const a of assignRes.data) {
        const cls = classMap.get(a.class_id);
        const subj = a.subject_id ? subjectMap.get(a.subject_id) : undefined;
        const item: TeacherAssignmentItem = {
          ...a,
          class_name: cls?.name ?? "Unknown",
          class_section: cls?.section ?? "",
          subject_name: subj?.name ?? null,
          subject_code: subj?.code ?? null,
        };
        const existing = assignmentsByTeacher.get(a.teacher_id) ?? [];
        existing.push(item);
        assignmentsByTeacher.set(a.teacher_id, existing);
      }
    }
  }

  const items: TeacherDirectoryItem[] = teacherRows.map((t) => {
    const profile = t.user_profile_id
      ? profileMap.get(t.user_profile_id)
      : undefined;
    const hasLogin = Boolean(t.user_profile_id);
    return {
      ...t,
      has_login: hasLogin,
      login_email: profile?.email ?? t.email ?? null,
      login_active: hasLogin ? profile?.is_active !== false : false,
      assignments: assignmentsByTeacher.get(t.id) ?? [],
    };
  });

  return NextResponse.json(
    {
      teachers: items,
      activeSessionId: activeSession?.id ?? null,
      activeSessionName: activeSession?.name ?? null,
    },
    { status: 200 }
  );
}

export async function POST(request: Request) {
  const auth = await requireSchoolUser(["school_admin"]);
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

  const validation = validateTeacherCreate(rawBody);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const input = validation.data;
  const schoolId = auth.school.id;

  const { data: dupEmp, error: dupErr } = await auth.supabase
    .from("teachers")
    .select("id")
    .eq("school_id", schoolId)
    .ilike("emp_code", escapeLike(input.emp_code))
    .maybeSingle();

  if (dupErr) {
    return NextResponse.json(
      { error: `Failed to verify employee code: ${dupErr.message}` },
      { status: 500 }
    );
  }
  if (dupEmp) {
    return NextResponse.json(
      { error: `Employee code "${input.emp_code}" already exists in your school.` },
      { status: 409 }
    );
  }

  if (!input.create_login) {
    const { data: inserted, error: insertError } = await auth.supabase
      .from("teachers")
      .insert({
        school_id: schoolId,
        emp_code: input.emp_code,
        full_name: input.full_name,
        email: input.email,
        phone: input.phone,
        designation: input.designation,
        specialization: input.specialization,
        joining_date: input.joining_date,
        is_active: input.is_active,
      })
      .select(
        "id, school_id, user_profile_id, emp_code, full_name, email, phone, designation, specialization, photo_url, joining_date, is_active, created_at, updated_at"
      )
      .single<TeacherRecord>();

    if (insertError || !inserted) {
      return NextResponse.json(
        {
          error: `Failed to add teacher: ${
            insertError?.message ?? "Unknown error"
          }`,
        },
        { status: insertError?.code === "23505" ? 409 : 500 }
      );
    }

    return NextResponse.json(
      { teacher: inserted, loginCreated: false },
      { status: 201 }
    );
  }

  // Atomic teacher + Supabase Auth login provisioning (school_admin already verified above)
  const supabaseAdmin = createAdminClient();
  const loginEmail = input.email!;
  const loginPassword = input.password!;

  const { data: existingProfile } = await supabaseAdmin
    .from("user_profiles")
    .select("id")
    .ilike("email", escapeLike(loginEmail))
    .maybeSingle();

  if (existingProfile) {
    return NextResponse.json(
      { error: `An account with email "${loginEmail}" already exists.` },
      { status: 409 }
    );
  }

  let createdAuthId: string | null = null;
  let createdTeacherId: string | null = null;

  try {
    // 1. Create Supabase Auth user
    const { data: createdAuth, error: authCreateError } =
      await supabaseAdmin.auth.admin.createUser({
        email: loginEmail,
        password: loginPassword,
        email_confirm: true,
        user_metadata: {
          full_name: input.full_name,
          role: "teacher",
          school_code: auth.school.school_code,
        },
      });

    if (authCreateError || !createdAuth.user) {
      const msg = authCreateError?.message ?? "Failed to create Auth account.";
      return NextResponse.json(
        {
          error: isDuplicateAuthError(msg)
            ? `An authentication account with email "${loginEmail}" already exists.`
            : `Failed to create teacher login: ${msg}`,
        },
        { status: isDuplicateAuthError(msg) ? 409 : 500 }
      );
    }
    createdAuthId = createdAuth.user.id;

    // 2. Insert user_profiles
    const { error: profileError } = await supabaseAdmin
      .from("user_profiles")
      .insert({
        id: createdAuthId,
        school_id: schoolId,
        full_name: input.full_name,
        email: loginEmail,
        phone: input.phone,
        emp_code: input.emp_code,
        role: "teacher",
        is_active: input.is_active,
      });

    if (profileError) {
      await rollbackTeacherLogin(supabaseAdmin, createdAuthId, null);
      return NextResponse.json(
        {
          error: `Failed to create teacher profile (rolled back): ${profileError.message}`,
        },
        { status: 500 }
      );
    }

    // 3. Insert teacher linked to user_profile_id
    const { data: teacherRow, error: teacherError } = await supabaseAdmin
      .from("teachers")
      .insert({
        school_id: schoolId,
        user_profile_id: createdAuthId,
        emp_code: input.emp_code,
        full_name: input.full_name,
        email: loginEmail,
        phone: input.phone,
        designation: input.designation,
        specialization: input.specialization,
        joining_date: input.joining_date,
        is_active: input.is_active,
      })
      .select(
        "id, school_id, user_profile_id, emp_code, full_name, email, phone, designation, specialization, photo_url, joining_date, is_active, created_at, updated_at"
      )
      .single<TeacherRecord>();

    if (teacherError || !teacherRow) {
      await rollbackTeacherLogin(supabaseAdmin, createdAuthId, null);
      return NextResponse.json(
        {
          error: `Failed to create teacher record (rolled back): ${
            teacherError?.message ?? "Unknown error"
          }`,
        },
        { status: teacherError?.code === "23505" ? 409 : 500 }
      );
    }
    createdTeacherId = teacherRow.id;

    // 4. Audit log (never log password)
    const { error: auditError } = await supabaseAdmin
      .from("audit_logs")
      .insert({
        school_id: schoolId,
        user_id: auth.profile.id,
        action: "TEACHER_LOGIN_CREATED",
        entity_type: "teacher",
        details: {
          teacher_id: teacherRow.id,
          emp_code: teacherRow.emp_code,
          full_name: teacherRow.full_name,
          email: loginEmail,
        },
      });

    return NextResponse.json(
      {
        teacher: teacherRow,
        loginCreated: true,
        credentials: {
          schoolCode: auth.school.school_code,
          schoolName: auth.school.name,
          fullName: teacherRow.full_name,
          email: loginEmail,
        },
        ...(auditError
          ? { auditWarning: `Teacher created, but audit log failed: ${auditError.message}` }
          : {}),
      },
      { status: 201 }
    );
  } catch (err) {
    await rollbackTeacherLogin(supabaseAdmin, createdAuthId, createdTeacherId);
    const message = err instanceof Error ? err.message : "Unexpected error.";
    return NextResponse.json(
      { error: `Teacher creation failed and was rolled back: ${message}` },
      { status: 500 }
    );
  }
}
