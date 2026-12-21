import type { ReactNode } from "react";
import { TeacherAppShell } from "@/components/teacher/TeacherAppShell";
import { requireTeacherPageContext } from "@/lib/auth/require-teacher";

export const dynamic = "force-dynamic";

export default async function TeacherLayout({
  children,
}: {
  children: ReactNode;
}) {
  const initialContext = await requireTeacherPageContext();
  return (
    <TeacherAppShell initialContext={initialContext}>
      {children}
    </TeacherAppShell>
  );
}
