import Link from "next/link";
import React from "react";

type MetricCardProps = {
  title: string;
  value: string;
  description?: string;
  icon: React.ReactNode;
  accentClassName: string;
  isLoading?: boolean;
  href?: string;
};

export default function MetricCard({
  title,
  value,
  description,
  icon,
  accentClassName,
  isLoading = false,
  href,
}: MetricCardProps) {
  const content = (
    <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-theme-xs dark:border-gray-800 dark:bg-white/3 sm:p-5 md:p-6">
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-xl sm:h-12 sm:w-12 ${accentClassName}`}
      >
        {icon}
      </div>

      <div className="mt-4 sm:mt-5">
        <span className="line-clamp-2 text-xs font-medium text-gray-500 sm:text-sm dark:text-gray-400">
          {title}
        </span>
        <div className="mt-1.5 min-h-8 sm:mt-2 sm:min-h-10">
          {isLoading ? (
            <div className="h-7 w-24 animate-pulse rounded-md bg-gray-100 sm:h-8 dark:bg-gray-800" />
          ) : (
            <h4 className="break-words text-lg font-bold leading-tight tracking-tight text-gray-800 sm:text-xl md:text-2xl xl:text-title-sm dark:text-white/90">
              {value}
            </h4>
          )}
        </div>
        {description ? (
          <p className="mt-1 line-clamp-2 text-xs text-gray-500 sm:text-sm dark:text-gray-400">
            {description}
          </p>
        ) : null}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="block rounded-2xl transition-transform hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40"
      >
        {content}
      </Link>
    );
  }

  return content;
}
