import { PrintableTcView } from "@/components/tc/PrintableTcView";

interface TcPrintPageProps {
  params: Promise<{ id: string }>;
}

export default async function TcPrintPage({ params }: TcPrintPageProps) {
  const { id } = await params;
  return <PrintableTcView id={id} />;
}
