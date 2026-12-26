import { PrintableNoticeView } from "@/components/notices/PrintableNoticeView";

interface NoticePrintPageProps {
  params: Promise<{ id: string }>;
}

export default async function NoticePrintPage({ params }: NoticePrintPageProps) {
  const { id } = await params;
  return <PrintableNoticeView id={id} />;
}
