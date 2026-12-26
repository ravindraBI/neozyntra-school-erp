import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { isValidIsoDate, isValidUuid } from "@/lib/super-admin/validation";
import {
  LESSON_PLAN_REVIEW_STATUSES,
  LESSON_PLAN_STATUSES,
  LESSON_PLAN_TYPES,
  type LessonPlanReviewStatus,
  type LessonPlanStatus,
  type LessonPlanType,
} from "@/types/sprint4c";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "supervisor", "teacher"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid plan ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = (rawBody ?? {}) as Record<string, unknown>;
  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  if (typeof body.status === "string") {
    const status = body.status.trim().toLowerCase();
    if (!LESSON_PLAN_STATUSES.includes(status as LessonPlanStatus)) {
      return NextResponse.json({ error: "Invalid status." }, { status: 400 });
    }
    updates.status = status;
  }
  if (typeof body.plan_type === "string") {
    const pt = body.plan_type.trim().toLowerCase();
    if (!LESSON_PLAN_TYPES.includes(pt as LessonPlanType)) {
      return NextResponse.json({ error: "Invalid plan type." }, { status: 400 });
    }
    updates.plan_type = pt;
  }
  if (typeof body.title === "string") {
    const title = body.title.trim().slice(0, 160);
    if (title.length < 3) {
      return NextResponse.json({ error: "Title too short." }, { status: 400 });
    }
    updates.title = title;
  }
  if (body.objectives !== undefined) {
    updates.objectives =
      String(body.objectives ?? "").trim().slice(0, 1000) || null;
  }
  if (typeof body.start_date === "string" && isValidIsoDate(body.start_date)) {
    updates.start_date = body.start_date;
  }
  if (body.end_date !== undefined) {
    const ed = String(body.end_date ?? "").trim();
    updates.end_date = ed && isValidIsoDate(ed) ? ed : null;
  }

  let didReview = false;
  if (
    body.review_status !== undefined ||
    body.reviewer_remarks !== undefined
  ) {
    if (
      auth.profile.role !== "school_admin" &&
      auth.profile.role !== "supervisor"
    ) {
      return NextResponse.json(
        {
          error:
            "Only School Admin or Supervisor can review or approve lesson plans.",
        },
        { status: 403 }
      );
    }

    if (body.review_status !== undefined) {
      const rs = String(body.review_status ?? "").trim().toLowerCase();
      if (!LESSON_PLAN_REVIEW_STATUSES.includes(rs as LessonPlanReviewStatus)) {
        return NextResponse.json(
          {
            error:
              "Invalid review_status. Must be pending, approved, or needs_revision.",
          },
          { status: 400 }
        );
      }
      updates.review_status = rs;
      updates.reviewed_by = rs === "pending" ? null : auth.profile.id;
      updates.reviewed_at = rs === "pending" ? null : new Date().toISOString();
      didReview = true;
    }

    if (body.reviewer_remarks !== undefined) {
      updates.reviewer_remarks =
        String(body.reviewer_remarks ?? "").trim().slice(0, 600) || null;
      if (!didReview && updates.reviewed_by === undefined) {
        updates.reviewed_by = auth.profile.id;
        updates.reviewed_at = new Date().toISOString();
      }
    }
  }

  const { data: updated, error } = await auth.supabase
    .from("lesson_plans")
    .update(updates)
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select(
      "id, teacher_id, class_id, subject_id, plan_type, start_date, end_date, title, objectives, status, review_status, reviewed_by, reviewed_at, reviewer_remarks, created_at, updated_at"
    )
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to update lesson plan: ${error.message}` },
      { status: 500 }
    );
  }
  if (!updated) {
    return NextResponse.json({ error: "Lesson plan not found." }, { status: 404 });
  }

  if (didReview) {
    const supabaseAdmin = createAdminClient();
    await supabaseAdmin.from("audit_logs").insert({
      school_id: auth.school.id,
      user_id: auth.profile.id,
      action: "LESSON_PLAN_REVIEWED",
      entity_type: "lesson_plan",
      details: {
        lesson_plan_id: id,
        title: updated.title,
        review_status: updated.review_status,
        reviewer_remarks: updated.reviewer_remarks,
      },
    });
  }

  return NextResponse.json({ plan: updated }, { status: 200 });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSchoolUser(["school_admin", "teacher"]);
  if (!auth.authorized) return auth.response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json({ error: "Invalid plan ID." }, { status: 400 });
  }

  const { data: deleted, error } = await auth.supabase
    .from("lesson_plans")
    .delete()
    .eq("id", id)
    .eq("school_id", auth.school.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: `Failed to delete lesson plan: ${error.message}` },
      { status: 500 }
    );
  }
  if (!deleted) {
    return NextResponse.json({ error: "Lesson plan not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true }, { status: 200 });
}
