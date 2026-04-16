import PurchaseItemsViewClient from "@/components/admin/PurchaseItemsViewClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Purchases — View Items",
  description: "View purchase line items",
};

type PageProps = {
  params: Promise<{ purchaseId: string }>;
};

export default async function PurchaseItemsPage({ params }: PageProps) {
  const { purchaseId } = await params;
  return <PurchaseItemsViewClient purchaseId={purchaseId} />;
}

