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
    <aside className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-gray-200 bg-white p-3 dark:border-gray-800 dark:bg-gray-900">
      <p className="mb-2 shrink-0 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
        Categories
      </p>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain pr-0.5">
        {categories.map((category) => {
          const active = selectedCategory === category.name;
          return (
            <button
              key={category.name}
              type="button"
              onClick={() => onSelectCategory(category.name)}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-medium ${
                active
                  ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300'
                  : 'bg-gray-100 text-gray-700 dark:bg-gray-800 dark:text-gray-300'
              }`}
              title={category.name}
            >
              {category.iconUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={category.iconUrl}
                  alt=""
                  className="h-6 w-6 shrink-0 rounded object-cover"
                />
              ) : null}
              <span className="min-w-0 truncate">{category.name}</span>
            </button>
          );
        })}
      </div>
    </aside>
  );
}
