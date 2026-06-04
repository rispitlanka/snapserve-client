import PrintConfigPageClient from "@/components/superadmin/PrintConfigPageClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Global Print Templates | Super Admin",
  description:
    "Manage global Handlebars KOT and BILL HTML templates used by all restaurants.",
};

export default function PrintConfigPage() {
  return <PrintConfigPageClient />;
}
