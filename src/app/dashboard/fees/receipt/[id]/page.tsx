import { PrintableReceiptView } from "@/components/fees/PrintableReceiptView";

interface ReceiptPageProps {
  params: Promise<{ id: string }>;
}

export default async function FeeReceiptPage({ params }: ReceiptPageProps) {
  const { id } = await params;
  return <PrintableReceiptView receiptId={id} />;
}
