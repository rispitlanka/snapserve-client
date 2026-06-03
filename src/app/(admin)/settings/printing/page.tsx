import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Printing Configuration",
  description: "Manage receipt, KOT, and printer routing settings",
};

export default function PrintingSettingsPage() {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/[0.03]">
      <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
        Print Config
      </h1>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
        Configure print settings for your restaurant.
      </p>
    </div>
  );
}
