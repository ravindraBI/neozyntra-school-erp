import { NextResponse } from "next/server";
import { requireSchoolUser } from "@/lib/auth/require-school-user";
import { escapeLike } from "@/lib/school/academics-validation";

/**
 * Strip characters that could break PostgREST `.or()` filter grammar.
 */
function sanitizeSearchTerm(raw: string): string {
  return raw.replace(/[,()*]/g, " ").trim().slice(0, 60);
}

export async function GET(request: Request) {
  const auth = await requireSchoolUser();
  if (!auth.authorized) return auth.response;

  const { searchParams } = new URL(request.url);
  const rawQuery = searchParams.get("q") ?? "";
  const cleaned = sanitizeSearchTerm(rawQuery);
  const schoolId = auth.school.id;

  if (cleaned.length < 2) {
    return NextResponse.json(
      { students: [], teachers: [], receipts: [] },
      { status: 200 }
    );
  }

  const pattern = `%${escapeLike(cleaned)}%`;
  const canViewReceipts = auth.profile.role !== "teacher";

  const [studentsRes, teachersRes, receiptsRes] = await Promise.all([
    auth.supabase
      .from("students")
      .select("id, full_name, admission_no, phone, father_name, status")
      .eq("school_id", schoolId)
      .or(
        `full_name.ilike.${pattern},admission_no.ilike.${pattern},phone.ilike.${pattern}`
      )
      .order("full_name", { ascending: true })
      .limit(5)
      .returns<
        {
          id: string;
          full_name: string;
          admission_no: string;
          phone: string;
          father_name: string;
          status: string;
        }[]
      >(),
    auth.supabase
      .from("teachers")
      .select("id, full_name, emp_code, phone, designation")
      .eq("school_id", schoolId)
      .or(
        `full_name.ilike.${pattern},emp_code.ilike.${pattern},phone.ilike.${pattern}`
      )
      .order("full_name", { ascending: true })
      .limit(5)
      .returns<
        {
          id: string;
          full_name: string;
          emp_code: string | null;
          phone: string | null;
          designation: string | null;
        }[]
      >(),
    canViewReceipts
      ? auth.supabase
          .from("fee_transactions")
          .select("id, receipt_no, total_amount, payment_date, payment_mode, status")
          .eq("school_id", schoolId)
          .ilike("receipt_no", pattern)
          .order("payment_date", { ascending: false })
          .limit(5)
          .returns<
            {
              id: string;
              receipt_no: string;
              total_amount: number;
              payment_date: string;
              payment_mode: string;
              status: string;
            }[]
          >()
      : Promise.resolve({
          data: [] as {
            id: string;
            receipt_no: string;
            total_amount: number;
            payment_date: string;
            payment_mode: string;
            status: string;
          }[],
        }),
  ]);

  return NextResponse.json(
    {
      students: studentsRes.data ?? [],
      teachers: teachersRes.data ?? [],
      receipts: (receiptsRes.data ?? []).map((r) => ({
        ...r,
        total_amount: Number(r.total_amount),
      })),
    },
    { status: 200 }
  );
}
