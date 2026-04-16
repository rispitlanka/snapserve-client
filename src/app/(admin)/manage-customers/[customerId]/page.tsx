import CustomerDetailsClient from "@/components/cashier/CustomerDetailsClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Customer Details",
  description: "View customer sales and credit settlement details",
};

type PageProps = {
  params: Promise<{ customerId: string }>;
};

export default async function CustomerDetailsPage({ params }: PageProps) {
  const { customerId } = await params;
  return <CustomerDetailsClient customerId={customerId} />;
}

