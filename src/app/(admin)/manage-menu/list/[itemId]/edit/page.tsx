import MenuItemEditClient from "@/components/admin/MenuItemEditClient";
import type { Metadata } from "next";

type PageProps = {
  params: Promise<{ itemId: string }>;
};

export const metadata: Metadata = {
  title: "Update Menu Item",
  description: "Update an existing menu item",
};

export default async function EditMenuItemPage({ params }: PageProps) {
  const { itemId } = await params;
  return (
    <div className="p-4 md:p-6">
      <MenuItemEditClient itemId={itemId} />
    </div>
  );
}
