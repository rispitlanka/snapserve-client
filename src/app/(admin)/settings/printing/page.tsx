import PrintSettingsClient from "@/components/admin/PrintSettingsClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Printing Configuration",
  description: "Manage receipt, KOT, and printer routing settings",
};

export default function PrintingSettingsPage() {
  return <PrintSettingsClient />;
}
