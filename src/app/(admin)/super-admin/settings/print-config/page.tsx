import PrintConfigClient from "@/components/superadmin/PrintConfigClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Print Configuration",
  description: "Manage global BILL and KOT print templates",
};

export default function PrintConfigPage() {
  return <PrintConfigClient />;
}