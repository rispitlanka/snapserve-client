'use client';

import type { AppBranding } from '@/hooks/useRestaurantBranding';
import { useState } from 'react';

type BrandLogoProps = {
  branding: AppBranding;
  size: number;
};

export default function BrandLogo({ branding, size }: BrandLogoProps) {
  const [failedSrc, setFailedSrc] = useState('');
  const src = branding.logoUrl.trim();
  const showImage = Boolean(src) && failedSrc !== src;

  if (!showImage) {
    return (
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-lg bg-brand-primary font-semibold text-content-on-brand"
        style={{ width: size, height: size, fontSize: Math.round(size * 0.45) }}
        aria-hidden
      >
        {branding.name.trim().charAt(0).toUpperCase() || 'R'}
      </span>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt={branding.name}
      width={size}
      height={size}
      className="shrink-0 rounded-lg object-contain"
      style={{ width: size, height: size }}
      onError={() => setFailedSrc(src)}
    />
  );
}
