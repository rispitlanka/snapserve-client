import Input from '@/components/form/input/InputField';
import { formatLkr } from '@/lib/format';
import type { CSSProperties, ReactNode } from 'react';
import type { MenuItem } from '../types';

type MenuGridProps = {
  /** Category chips shown inside the card below `lg`, where the sidebar is hidden. */
  categoryBar?: ReactNode;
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
  categoryBar,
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
    <section className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border-default bg-surface-base p-3 pos-phone:p-2">
      <div className="mb-3 shrink-0 max-xl:mb-2">
        <Input
          id="pos-search"
          type="text"
          value={searchQuery}
          onChange={(e) => onSearchQueryChange(e.target.value)}
          placeholder="Search menu items..."
          className="h-10! w-full border-border-default bg-surface-base text-content-primary max-xl:h-11! max-xl:text-base!"
        />
      </div>

      {categoryBar ? (
        <div className="mb-2 shrink-0 lg:hidden pos-split:order-first">
          {categoryBar}
        </div>
      ) : null}

      {itemsError ? (
        <div className="mb-3 shrink-0 rounded-lg border border-feedback-negative/40 bg-feedback-negative-surface px-3 py-2 text-xs text-feedback-negative max-xl:mb-2">
          {itemsError}
        </div>
      ) : null}

      <div className="grid min-h-0 flex-1 grid-cols-7 content-start gap-1.5 overflow-y-auto overscroll-contain max-lg:gap-2 max-lg:grid-cols-2 pos-compact:gap-2.5 pos-tablet-l:grid-cols-3 min-[1280px]:max-[1367px]:grid-cols-4">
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

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onMenuItemClick(item)}
              className="rounded-lg border border-border-default bg-surface-raised p-2 text-left transition hover:border-border-strong hover:bg-surface-subtle max-xl:touch-manipulation max-xl:p-2.5 max-xl:active:scale-[0.98] max-xl:active:bg-surface-subtle"
            >
              {showItemImages ? (
                <div className="mb-1.5 aspect-square overflow-hidden rounded-md bg-surface-subtle max-xl:aspect-4/3">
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

              <p className="line-clamp-2 text-xs font-medium leading-snug text-content-primary max-xl:text-sm">
                {item.name}
              </p>
              <p className="truncate text-[11px] text-content-tertiary">
                {item.category}
              </p>
              {showPrice ? (
                <p
                  className="mt-0.5 text-sm font-semibold tabular-nums text-content-primary"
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
