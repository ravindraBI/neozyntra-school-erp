import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { getTodayDateString } from "@/lib/auth/routing";
import { roundCurrency } from "@/lib/fees/calc";
import { resolveSchoolSession } from "@/lib/school/active-session";
import type {
  ClassStrengthItem,
  DashboardStatsResponse,
} from "@/types/students";

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const schoolId = auth.school.id;
  const todayIst = getTodayDateString();
  const monthStart = `${todayIst.slice(0, 7)}-01`;

  const [
    sessionRes,
    activeStudentsRes,
    tcDiscontinuedRes,
    teachersRes,
    classesRes,
    monthTxRes,
  ] = await Promise.all([
    resolveSchoolSession(auth.supabase, schoolId, searchParams.get("sessionId")),
    auth.supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("status", "active"),
    auth.supabase
      .from("students")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .in("status", ["tc_issued", "discontinued"]),
    auth.supabase
      .from("teachers")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("is_active", true),
    auth.supabase
      .from("classes")
      .select("id, name, section, wing")
      .eq("school_id", schoolId)
      .eq("is_active", true)
      .order("display_order", { ascending: true })
      .order("name", { ascending: true })
      .order("section", { ascending: true })
      .returns<{ id: string; name: string; section: string; wing: string | null }[]>(),
    auth.supabase
      .from("fee_transactions")
      .select("payment_date, total_amount")
      .eq("school_id", schoolId)
      .eq("status", "completed")
      .gte("payment_date", monthStart)
      .returns<{ payment_date: string; total_amount: number }[]>(),
  ]);

  if (classesRes.error) {
    return NextResponse.json(
      { error: `Failed to fetch dashboard stats: ${classesRes.error.message}` },
      { status: 500 }
    );
  }

  const activeClasses = classesRes.data ?? [];
  const activeSession = sessionRes.session;
  const enrollCountByClass = new Map<string, number>();

  let pendingFees = 0;

  if (activeSession) {
    const [enrollRes, pendingDuesRes] = await Promise.all([
      activeClasses.length > 0
        ? auth.supabase
            .from("student_enrollments")
            .select("class_id")
            .eq("school_id", schoolId)
            .eq("academic_session_id", activeSession.id)
            .eq("enrollment_status", "active")
            .returns<{ class_id: string }[]>()
        : Promise.resolve({ data: [] as { class_id: string }[] }),
      auth.supabase
        .from("student_fee_dues")
        .select("base_amount, concession_amount, net_amount, paid_amount")
        .eq("school_id", schoolId)
        .eq("academic_session_id", activeSession.id)
        .in("status", ["unpaid", "partial"])
        .returns<
          {
            base_amount: number;
            concession_amount: number;
            net_amount: number | null;
            paid_amount: number;
          }[]
        >(),
    ]);

    for (const e of enrollRes.data ?? []) {
      enrollCountByClass.set(
        e.class_id,
        (enrollCountByClass.get(e.class_id) ?? 0) + 1
      );
    }

    for (const d of pendingDuesRes.data ?? []) {
      const net =
        d.net_amount !== null && d.net_amount !== undefined
          ? Number(d.net_amount)
          : roundCurrency(Number(d.base_amount) - Number(d.concession_amount));
      const bal = Math.max(0, roundCurrency(net - Number(d.paid_amount)));
      pendingFees = roundCurrency(pendingFees + bal);
    }
  }

  let todayCollection = 0;
  let monthCollection = 0;
  for (const tx of monthTxRes.data ?? []) {
    const amt = Number(tx.total_amount) || 0;
    monthCollection = roundCurrency(monthCollection + amt);
    if (tx.payment_date === todayIst) {
      todayCollection = roundCurrency(todayCollection + amt);
    }
  }

  const classStrength: ClassStrengthItem[] = activeClasses.map((c) => ({
    id: c.id,
    name: c.name,
    section: c.section,
    wing: c.wing,
    enrolled_count: enrollCountByClass.get(c.id) ?? 0,
  }));

  const activeStudents = activeStudentsRes.count ?? 0;
  const teachersCount = teachersRes.count ?? 0;
  const classesCount = activeClasses.length;
  const tcDiscontinuedCount = tcDiscontinuedRes.count ?? 0;

  const payload: DashboardStatsResponse = {
    activeSessionId: activeSession?.id ?? null,
    activeSessionName: activeSession?.name ?? null,
    activeStudents,
    maxStudents: auth.school.max_students,
    teachersCount,
    classesCount,
    tcDiscontinuedCount,
    classStrength,
    readiness: {
      classesAdded: classesCount > 0,
      teachersAdded: teachersCount > 0,
      studentsAdded: activeStudents + tcDiscontinuedCount > 0,
    },
    fees: {
      todayCollection,
      monthCollection,
      pendingFees,
    },
  };

  return NextResponse.json(payload, { status: 200 });
}
