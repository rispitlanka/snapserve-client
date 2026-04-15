import ExpensesClient from "@/components/admin/ExpensesClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Manage Expenses",
  description: "View, create, update, and delete restaurant expenses",
};

export default function ManageExpensesPage() {
  return <ExpensesClient />;
}
