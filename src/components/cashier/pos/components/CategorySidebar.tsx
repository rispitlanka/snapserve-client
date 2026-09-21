type CategorySidebarProps = {
  categories: Array<{ name: string; iconUrl?: string }>;
  selectedCategory: string;
  onSelectCategory: (category: string) => void;
};

export default function CategorySidebar({
  categories,
  selectedCategory,
  onSelectCategory,
}: CategorySidebarProps) {
  return (
    <aside className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border-default bg-surface-base p-2 max-[699px]:p-1.5 min-[700px]:h-full min-[700px]:p-3">
      <p className="mb-1.5 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-content-tertiary max-[699px]:mb-1 max-[699px]:px-0.5 min-[700px]:mb-2">
        Categories
      </p>

      {/* Mobile: horizontal chips · Desktop: vertical list */}
      <div className="min-h-0 max-[699px]:-mx-0.5 max-[699px]:flex max-[699px]:gap-1.5 max-[699px]:overflow-x-auto max-[699px]:overscroll-x-contain max-[699px]:px-0.5 max-[699px]:pb-0.5 min-[700px]:flex-1 min-[700px]:space-y-2 min-[700px]:overflow-y-auto min-[700px]:overscroll-contain min-[700px]:pr-0.5">
        {categories.map((category) => {
          const active = selectedCategory === category.name;
          return (
            <button
              key={category.name}
              type="button"
              onClick={() => onSelectCategory(category.name)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg text-left text-xs font-medium transition max-[699px]:px-3 max-[699px]:py-1.5 min-[700px]:w-full min-[700px]:gap-2 min-[700px]:px-3 min-[700px]:py-2.5 ${
                active
                  ? 'bg-brand-primary-soft text-brand-primary'
                  : 'bg-surface-subtle text-content-secondary hover:bg-surface-raised'
              }`}
              title={category.name}
            >
              {category.iconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={category.iconUrl}
                  alt=""
                  className="h-5 w-5 shrink-0 rounded object-cover min-[700px]:h-6 min-[700px]:w-6"
                />
              ) : null}
              <span className="min-w-0 whitespace-nowrap max-[699px]:max-w-[9rem] max-[699px]:truncate min-[700px]:truncate">
                {category.name}
              </span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
