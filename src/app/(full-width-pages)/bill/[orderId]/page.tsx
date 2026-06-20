import PublicBillViewClient from "@/components/public/PublicBillViewClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Your Bill",
  description: "View your restaurant bill",
  robots: { index: false, follow: false },
};

type PageProps = {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<{ token?: string | string[] }>;
};

export default async function PublicBillPage({ params, searchParams }: PageProps) {
  const { orderId } = await params;
  const query = await searchParams;
  const tokenRaw = query.token;
  const shareToken = Array.isArray(tokenRaw) ? tokenRaw[0] : tokenRaw;

  return <PublicBillViewClient orderId={orderId} shareToken={shareToken} />;
}
