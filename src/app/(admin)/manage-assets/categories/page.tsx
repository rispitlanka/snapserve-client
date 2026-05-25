import AssetsCategoriesClient from "@/components/admin/AssetsCategoriesClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Asset Categories",
  description: "Manage asset categories",
};

export default function ManageAssetsCategoriesPage() {
  return <AssetsCategoriesClient />;
}
