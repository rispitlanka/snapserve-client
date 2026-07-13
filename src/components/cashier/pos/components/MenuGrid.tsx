import Input from '@/components/form/input/InputField';
import { formatLkr } from '@/lib/format';
import type { CSSProperties } from 'react';
import type { MenuItem } from '../types';

type MenuGridProps = {
  searchQuery: string;
  itemsError: string;
  isItemsLoading: boolean;
  filteredItems: MenuItem[];
  showItemImages: boolean;
  brandColor?: string | null;
  onSearchQueryChange: (value: string) => void;
  onMenuItemClick: (item: MenuItem) => void;
};

export default function MenuGrid({
  searchQuery,
  itemsError,
  isItemsLoading,
  filteredItems,
  showItemImages,
  brandColor,
  onSearchQueryChange,
  onMenuItemClick,
}: MenuGridProps) {
  const accentStyle = brandColor?.trim()
    ? ({ color: brandColor.trim() } as CSSProperties)
    : undefined;

  return (
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
      <div className="mb-3 w-full shrink-0">
        <Input
          id="pos-search"
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder="Search menu items..."
          className="h-10! w-full border-gray-300 bg-white text-gray-800 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
        />
      </div>
      {itemsError ? (
        <div className="mb-3 shrink-0 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {itemsError}
        </div>
      ) : null}
      <div className="grid min-h-0 flex-1 grid-cols-3 content-start gap-1.5 overflow-y-auto overscroll-contain sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7">
        {isItemsLoading ? (
          <div className="col-span-full rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
            Loading menu items...
          </div>
        ) : null}
        {!isItemsLoading && filteredItems.length === 0 ? (
          <div className="col-span-full rounded-lg border border-dashed border-gray-300 p-5 text-center text-sm text-gray-500 dark:border-gray-700">
            No menu items found.
          </div>
        ) : null}
        {filteredItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onMenuItemClick(item)}
            className="rounded-lg border border-gray-200 bg-gray-50 p-2 text-left transition hover:border-brand-300 hover:bg-brand-50/40 dark:border-gray-700 dark:bg-gray-800 dark:hover:border-brand-500/40 dark:hover:bg-brand-500/10"
          >
            {showItemImages && item.imageUrl ? (
              <div className="mb-1.5 aspect-square overflow-hidden rounded-md bg-gray-100 dark:bg-gray-900">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  className="h-full w-full object-cover"
                  loading="lazy"
                />
              </div>
            ) : null}
            <p className="line-clamp-2 text-xs font-medium leading-snug">
              {item.name}
            </p>
            <p className="text-[11px] text-gray-500 dark:text-gray-400">
              {item.category}
            </p>
            {!item.variants || item.variants.length <= 1 ? (
              <p
                className="mt-0.5 text-sm font-semibold text-brand-600 dark:text-brand-400"
                style={accentStyle}
              >
                {formatLkr(item.price)}
              </p>
            ) : null}
            {item.variants?.length || item.addons?.length ? (
              <p
                className="mt-0.5 text-[10px] text-brand-600 dark:text-brand-400"
                style={accentStyle}
              >
                Customize
              </p>
            ) : null}
          </button>
        ))}
      </div>
    </section>
  );
}
