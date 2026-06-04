import PrintSettingsClient from "@/components/admin/PrintSettingsClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Bill Print Settings",
  description:
    "Customize bill receipt visibility, header/footer text, and preview with Handlebars print settings.",
};

export default function PrintingSettingsPage() {
  return <PrintSettingsClient />;
}
