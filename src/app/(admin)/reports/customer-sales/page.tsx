import CustomerSalesReportClient from "@/components/admin/reports/CustomerSalesReportClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Customer Sales Report",
  description: "View customer purchases by date range",
};

export default function CustomerSalesReportPage() {
  return <CustomerSalesReportClient />;
}
