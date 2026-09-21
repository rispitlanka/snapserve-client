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
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border-default bg-surface-base p-2 min-[700px]:p-3">
      <div className="mb-2 shrink-0 min-[700px]:mb-3">
        <Input
          id="pos-search"
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder="Search menu items..."
          className="h-9! w-full border-border-default bg-surface-base text-content-primary min-[700px]:h-10!"
        />
      </div>

      {itemsError ? (
        <div className="mb-2 shrink-0 rounded-lg border border-feedback-negative/40 bg-feedback-negative-surface px-3 py-2 text-xs text-feedback-negative min-[700px]:mb-3">
          {itemsError}
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-3 content-start gap-1.5 overflow-y-auto overscroll-contain min-[700px]:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-7">
        {isItemsLoading ? (
          <div className="col-span-full rounded-lg border border-dashed border-border-strong p-5 text-center text-sm text-content-muted">
            Loading menu items...
          </div>
        ) : null}
        {!isItemsLoading && filteredItems.length === 0 ? (
          <div className="col-span-full rounded-lg border border-dashed border-border-strong p-5 text-center text-sm text-content-muted">
            No menu items found.
          </div>
        ) : null}

        {filteredItems.map((item) => {
          const hasCustomize = Boolean(
            item.variants?.length || item.addons?.length,
          );
          const showPrice = !item.variants || item.variants.length <= 1;
          // Image preview only on larger screens when setting is enabled
          const showPreview = showItemImages;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onMenuItemClick(item)}
              className="rounded-lg border border-border-default bg-surface-raised p-1.5 text-left transition hover:border-border-strong hover:bg-surface-subtle min-[700px]:p-2"
            >
              {showPreview ? (
                <div className="mb-1.5 hidden aspect-square overflow-hidden rounded-md bg-surface-subtle min-[700px]:block">
                  {item.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[10px] font-medium uppercase tracking-wide text-content-muted">
                      No image
                    </div>
                  )}
                </div>
              ) : null}

              <p className="line-clamp-2 text-[11px] font-medium leading-snug text-content-primary min-[700px]:text-xs">
                {item.name}
              </p>
              <p className="truncate text-[10px] text-content-tertiary min-[700px]:text-[11px]">
                {item.category}
              </p>
              {showPrice ? (
                <p
                  className="mt-0.5 text-xs font-semibold tabular-nums text-content-primary min-[700px]:text-sm"
                  style={accentStyle}
                >
                  {formatLkr(item.price)}
                </p>
              ) : null}
              {hasCustomize ? (
                <p
                  className="mt-0.5 text-[10px] font-medium text-content-secondary"
                  style={accentStyle}
                >
                  Customize
                </p>
              ) : null}
            </button>
          );
        })}
      </div>
    </section>
  );
}
