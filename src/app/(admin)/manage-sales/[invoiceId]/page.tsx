import SalesOrderDetailsClient from "@/components/admin/SalesOrderDetailsClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Sales Order Details",
  description: "View sales invoice order details",
};

type PageProps = {
  params: Promise<{ invoiceId: string }>;
};

export default async function SalesOrderDetailsPage({ params }: PageProps) {
  const { invoiceId } = await params;
  return <SalesOrderDetailsClient invoiceId={invoiceId} />;
}
