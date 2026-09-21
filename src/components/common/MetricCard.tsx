import Link from 'next/link';
import React from 'react';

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
    <div className="rounded-2xl border border-border-default bg-surface-base p-4 shadow-theme-xs sm:p-5 md:p-6">
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-xl sm:h-12 sm:w-12 ${accentClassName}`}
      >
        {icon}
      </div>

      <div className="mt-4 sm:mt-5">
        <span className="line-clamp-2 text-xs font-medium text-content-tertiary sm:text-sm">
          {title}
        </span>
        <div className="mt-1.5 min-h-8 sm:mt-2 sm:min-h-10">
          {isLoading ? (
            <div className="h-7 w-24 animate-pulse rounded-md bg-surface-subtle sm:h-8" />
          ) : (
            <h4 className="break-words text-lg font-bold leading-tight tracking-tight text-content-primary sm:text-xl md:text-2xl xl:text-title-sm">
              {value}
            </h4>
          )}
        </div>
        {description ? (
          <p className="mt-1 line-clamp-2 text-xs text-content-tertiary sm:text-sm">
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
