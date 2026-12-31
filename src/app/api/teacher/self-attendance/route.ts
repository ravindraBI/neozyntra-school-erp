import { NextResponse } from "next/server";
import { requireTeacherApi } from "@/lib/auth/require-teacher";
import { getTodayDateString } from "@/lib/auth/routing";
import {
  calculateDistanceMeters,
  getIstTimeHHMM,
  hhmmToMinutes,
  isValidCoordinatePair,
} from "@/lib/attendance/geofence";
import { createAdminClient } from "@/lib/supabase/admin";

interface SelfAttendanceRow {
  id: string;
  school_id: string;
  teacher_id: string;
  attendance_date: string;
  status: string;
  check_in_at: string;
  check_in_lat: number;
  check_in_lng: number;
  check_in_distance_m: number;
  check_out_at: string | null;
  check_out_lat: number | null;
  check_out_lng: number | null;
  check_out_distance_m: number | null;
  device_note: string | null;
  created_at: string;
}

interface CampusSettingsRow {
  campus_lat: number | null;
  campus_lng: number | null;
  attendance_radius_meters: number | null;
  school_start_time: string | null;
}

const LATE_GRACE_MINUTES = 15;

export async function GET() {
  const auth = await requireTeacherApi();
  if (!auth.authorized) return auth.response;

  const schoolId = auth.school.id;
  const teacherId = auth.teacher.id;
  const today = getTodayDateString();

  // Compute 30 days ago YYYY-MM-DD
  const [y, m, d] = today.split("-").map(Number);
  const thirtyDaysAgo = new Date(Date.UTC(y, m - 1, d - 29))
    .toISOString()
    .slice(0, 10);

  const [settingsRes, historyRes] = await Promise.all([
    auth.supabase
      .from("school_settings")
      .select(
        "campus_lat, campus_lng, attendance_radius_meters, school_start_time"
      )
      .eq("school_id", schoolId)
      .maybeSingle<CampusSettingsRow>(),
    auth.supabase
      .from("teacher_self_attendance")
      .select(
        "id, school_id, teacher_id, attendance_date, status, check_in_at, check_in_lat, check_in_lng, check_in_distance_m, check_out_at, check_out_lat, check_out_lng, check_out_distance_m, device_note, created_at"
      )
      .eq("school_id", schoolId)
      .eq("teacher_id", teacherId)
      .gte("attendance_date", thirtyDaysAgo)
      .order("attendance_date", { ascending: false })
      .returns<SelfAttendanceRow[]>(),
  ]);

  if (historyRes.error) {
    return NextResponse.json(
      { error: `Failed to load attendance history: ${historyRes.error.message}` },
      { status: 500 }
    );
  }

  const s = settingsRes.data;
  const configured =
    s !== null &&
    s !== undefined &&
    s.campus_lat !== null &&
    s.campus_lng !== null &&
    Number.isFinite(Number(s.campus_lat)) &&
    Number.isFinite(Number(s.campus_lng));
  const radiusMeters =
    s?.attendance_radius_meters && Number(s.attendance_radius_meters) >= 50
      ? Math.round(Number(s.attendance_radius_meters))
      : 150;

  const history = (historyRes.data ?? []).map((r) => ({
    id: r.id,
    attendance_date: r.attendance_date,
    status: r.status,
    check_in_at: r.check_in_at,
    check_in_distance_m: r.check_in_distance_m,
    check_out_at: r.check_out_at,
    check_out_distance_m: r.check_out_distance_m,
    device_note: r.device_note,
  }));

  const todayRow =
    history.find((r) => r.attendance_date === today) ?? null;

  return NextResponse.json(
    {
      date: today,
      configured,
      radiusMeters,
      schoolStartTime: s?.school_start_time
        ? s.school_start_time.slice(0, 5)
        : "08:00",
      today: todayRow,
      history,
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
    return NextResponse.json(
      { error: "Request body must be valid JSON." },
      { status: 400 }
    );
  }

  const b = (rawBody ?? {}) as Record<string, unknown>;
  const action = String(b.action ?? "check_in").trim().toLowerCase();
  if (action !== "check_in" && action !== "check_out") {
    return NextResponse.json(
      { error: "action must be 'check_in' or 'check_out'." },
      { status: 400 }
    );
  }

  if (!isValidCoordinatePair(b.lat, b.lng)) {
    return NextResponse.json(
      { error: "Valid GPS latitude and longitude are required." },
      { status: 400 }
    );
  }

  const userLat = Number(b.lat);
  const userLng = Number(b.lng);
  const accuracy =
    b.accuracy !== undefined && Number.isFinite(Number(b.accuracy))
      ? Math.round(Number(b.accuracy))
      : null;

  const schoolId = auth.school.id;
  const teacherId = auth.teacher.id;
  const today = getTodayDateString();

  // Fetch campus coordinates strictly for this teacher's school
  const { data: settings, error: settingsErr } = await auth.supabase
    .from("school_settings")
    .select(
      "campus_lat, campus_lng, attendance_radius_meters, school_start_time"
    )
    .eq("school_id", schoolId)
    .maybeSingle<CampusSettingsRow>();

  if (settingsErr) {
    return NextResponse.json(
      { error: `Failed to verify school location: ${settingsErr.message}` },
      { status: 500 }
    );
  }

  if (
    !settings ||
    settings.campus_lat === null ||
    settings.campus_lng === null ||
    !Number.isFinite(Number(settings.campus_lat)) ||
    !Number.isFinite(Number(settings.campus_lng))
  ) {
    return NextResponse.json(
      {
        error: "School campus location is not configured by Admin yet.",
      },
      { status: 400 }
    );
  }

  const campusLat = Number(settings.campus_lat);
  const campusLng = Number(settings.campus_lng);
  const radius =
    settings.attendance_radius_meters &&
    Number(settings.attendance_radius_meters) >= 50
      ? Math.round(Number(settings.attendance_radius_meters))
      : 150;

  // Strict server-side Haversine validation
  const distance = calculateDistanceMeters(
    userLat,
    userLng,
    campusLat,
    campusLng
  );

  if (distance > radius) {
    return NextResponse.json(
      {
        error: `Outside school campus! You are ${distance}m away (allowed radius: ${radius}m).`,
        distanceMeters: distance,
        allowedRadiusMeters: radius,
      },
      { status: 403 }
    );
  }

  const now = new Date();
  const nowIso = now.toISOString();
  const nowHHMM = getIstTimeHHMM(now);
  const deviceNote =
    accuracy !== null ? `GPS accuracy ±${accuracy}m` : null;

  // Check if today's row already exists
  const { data: existing, error: existingErr } = await auth.supabase
    .from("teacher_self_attendance")
    .select(
      "id, attendance_date, status, check_in_at, check_in_distance_m, check_out_at, check_out_distance_m, device_note"
    )
    .eq("school_id", schoolId)
    .eq("teacher_id", teacherId)
    .eq("attendance_date", today)
    .maybeSingle<Partial<SelfAttendanceRow>>();

  if (existingErr) {
    return NextResponse.json(
      { error: `Failed to check today's attendance: ${existingErr.message}` },
      { status: 500 }
    );
  }

  if (action === "check_in") {
    if (existing?.id) {
      return NextResponse.json(
        {
          error: "You have already checked in today.",
          record: existing,
          distanceMeters: distance,
        },
        { status: 409 }
      );
    }

    const startTimeStr = settings.school_start_time
      ? settings.school_start_time.slice(0, 5)
      : "08:00";
    const status: "present" | "late" =
      hhmmToMinutes(nowHHMM) > hhmmToMinutes(startTimeStr) + LATE_GRACE_MINUTES
        ? "late"
        : "present";

    const { data: inserted, error: insertErr } = await auth.supabase
      .from("teacher_self_attendance")
      .insert({
        school_id: schoolId,
        teacher_id: teacherId,
        attendance_date: today,
        status,
        check_in_at: nowIso,
        check_in_lat: userLat,
        check_in_lng: userLng,
        check_in_distance_m: distance,
        device_note: deviceNote,
      })
      .select(
        "id, attendance_date, status, check_in_at, check_in_distance_m, check_out_at, check_out_distance_m, device_note"
      )
      .single();

    if (insertErr || !inserted) {
      return NextResponse.json(
        {
          error: `Failed to record check-in: ${
            insertErr?.message ?? "Unknown error"
          }`,
        },
        { status: 500 }
      );
    }

    // Sync live with staff_attendance so Admin Dashboard "Staff Today" reflects it immediately
    const supabaseAdmin = createAdminClient();
    const { error: syncErr } = await supabaseAdmin
      .from("staff_attendance")
      .upsert(
        {
          school_id: schoolId,
          academic_session_id: auth.session.id,
          teacher_id: teacherId,
          attendance_date: today,
          status,
          check_in_time: `${nowHHMM}:00`,
          remarks: `GPS Self Check-In (${distance}m)`,
          marked_by: auth.profile.id,
          updated_at: nowIso,
        },
        { onConflict: "school_id,teacher_id,attendance_date" }
      );

    return NextResponse.json(
      {
        ok: true,
        action: "check_in",
        status,
        distanceMeters: distance,
        allowedRadiusMeters: radius,
        record: inserted,
        message:
          status === "late"
            ? `Checked in (Late) • Verified ${distance}m from campus.`
            : `Checked in (Present) • Verified ${distance}m from campus.`,
        ...(syncErr ? { syncWarning: syncErr.message } : {}),
      },
      { status: 201 }
    );
  }

  // CHECK OUT
  if (!existing?.id) {
    return NextResponse.json(
      { error: "Please check in first before checking out." },
      { status: 400 }
    );
  }
  if (existing.check_out_at) {
    return NextResponse.json(
      {
        error: "You have already checked out today.",
        record: existing,
        distanceMeters: distance,
      },
      { status: 409 }
    );
  }

  const { data: updated, error: updErr } = await auth.supabase
    .from("teacher_self_attendance")
    .update({
      check_out_at: nowIso,
      check_out_lat: userLat,
      check_out_lng: userLng,
      check_out_distance_m: distance,
    })
    .eq("id", existing.id)
    .eq("school_id", schoolId)
    .eq("teacher_id", teacherId)
    .select(
      "id, attendance_date, status, check_in_at, check_in_distance_m, check_out_at, check_out_distance_m, device_note"
    )
    .single();

  if (updErr || !updated) {
    return NextResponse.json(
      {
        error: `Failed to record check-out: ${
          updErr?.message ?? "Unknown error"
        }`,
      },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      action: "check_out",
      distanceMeters: distance,
      allowedRadiusMeters: radius,
      record: updated,
      message: `Checked out successfully • Verified ${distance}m from campus.`,
    },
    { status: 200 }
  );
}
