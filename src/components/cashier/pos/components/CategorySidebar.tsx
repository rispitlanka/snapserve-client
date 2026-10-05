type CategoryListProps = {
  categories: Array<{ name: string; iconUrl?: string }>;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
};

function CategoryIcon({
  iconUrl,
  className,
}: {
  iconUrl?: string;
  className: string;
}) {
  if (!iconUrl) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={iconUrl}
      alt=""
      className={`shrink-0 rounded object-cover ${className}`}
    />
  );
}

/** Vertical category list used on tablet landscape and desktop (≥ 1024px). */
export default function CategorySidebar({
  categories,
  selectedCategory,
  onSelectCategory,
}: CategoryListProps) {
  return (
    <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-border-default bg-surface-base p-3 pos-tablet-l:p-2">
      <p className="mb-2 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-content-tertiary pos-tablet-l:px-0.5">
        Categories
      </p>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5 pos-tablet-l:space-y-1.5">
        {categories.map((category) => {
          const active = selectedCategory === category.name;
          return (
            <button
              key={category.name}
              type="button"
              onClick={() => onSelectCategory(category.name)}
              className={`flex w-full shrink-0 items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-medium transition pos-tablet-l:min-h-11 pos-tablet-l:gap-1.5 pos-tablet-l:px-2 pos-tablet-l:py-1.5 ${
                active
                  ? 'bg-brand-primary-soft text-brand-primary'
                  : 'bg-surface-subtle text-content-secondary hover:bg-surface-raised'
              }`}
              title={category.name}
            >
              <CategoryIcon
                iconUrl={category.iconUrl}
                className="h-6 w-6 pos-tablet-l:h-5 pos-tablet-l:w-5"
              />
              <span className="min-w-0 truncate whitespace-nowrap">
                {category.name}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}

/** Horizontally swipeable category pills used below 1024px. */
export function CategoryChipBar({
  categories,
  selectedCategory,
  onSelectCategory,
}: CategoryListProps) {
  return (
    <div
      role="tablist"
      aria-label="Categories"
      className="no-scrollbar -mx-0.5 flex snap-x gap-1.5 overflow-x-auto overscroll-x-contain px-0.5 pb-0.5"
    >
      {categories.map((category) => {
        const active = selectedCategory === category.name;
        return (
          <button
            key={category.name}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onSelectCategory(category.name)}
            className={`flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition ${
              active
                ? 'border-brand-primary bg-brand-primary-soft text-brand-primary'
                : 'border-border-default bg-surface-subtle text-content-secondary hover:bg-surface-raised'
            }`}
            title={category.name}
          >
            <CategoryIcon iconUrl={category.iconUrl} className="h-5 w-5" />
            <span className="max-w-40 truncate">{category.name}</span>
          </button>
        );
      })}
    </div>
  );
}
