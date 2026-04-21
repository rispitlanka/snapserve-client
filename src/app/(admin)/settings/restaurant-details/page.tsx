import RestaurantDetailsClient from "@/components/admin/RestaurantDetailsClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Restaurant Details",
  description: "Manage restaurant profile details",
};

export default function RestaurantDetailsPage() {
  return <RestaurantDetailsClient />;
}
