"use client";

import { useSearchParams } from "next/navigation";
import { QuestionPaperStudio } from "@/components/question-papers/QuestionPaperStudio";

export default function TeacherQuestionPapersPage() {
  const sp = useSearchParams();
  const editId = sp.get("edit");
  return <QuestionPaperStudio mode="teacher" initialEditId={editId} />;
}
