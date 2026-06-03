import PrintConfigClient from "@/components/superadmin/PrintConfigClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Print Configuration | Super Admin",
};

export default function PrintConfigPage() {
  return <PrintConfigClient />;
}
