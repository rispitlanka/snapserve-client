'use client';

import {
  AdminTableFrame,
  AdminTableSection,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import MetricCard from '@/components/common/MetricCard';
import Input from '@/components/form/input/InputField';
import InventoryNameSuggestionField from '@/components/form/InventoryNameSuggestionField';
import Label from '@/components/form/Label';
import SearchableSelect from '@/components/form/SearchableSelect';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  BrandIcon,
  FolderIcon,
  PlusIcon,
  SubcategoryIcon,
  TableIcon,
} from '@/icons';
import RemoveRoundedIcon from '@mui/icons-material/RemoveRounded';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { downloadCsv } from '@/lib/export/csv';
import { formatDateTimeForDisplay, formatPriceDisplay } from '@/lib/format';
import type {
  InventoryBrand,
  InventoryCategory,
  InventoryItem,
  InventoryItemHistoryEntry,
  InventorySubCategory,
} from '@/lib/inventory';
import {
  createInventoryBrand,
  createInventoryCategory,
  createInventorySubCategory,
  getInventoryItem,
  getInventoryItemHistory,
  listInventoryBrands,
  listInventoryCategories,
  listInventoryItems,
  listInventorySubCategories,
  updateInventoryItemCurrentStock,
} from '@/lib/inventory';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { listPurchases, type Purchase } from '@/lib/purchases';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type InventoryTab = 'categories' | 'subCategories' | 'brands' | 'items';
type InventorySection = 'overview' | InventoryTab;
type ManualStockDirection = 'add' | 'deduct';

/** Allow only digits and a single decimal point (no spinner, no letters). */
function sanitizeManualStockInput(raw: string): string {
  let s = raw.replace(/[^\d.]/g, '');
  const dot = s.indexOf('.');
  if (dot !== -1) {
    s = `${s.slice(0, dot + 1)}${s.slice(dot + 1).replace(/\./g, '')}`;
  }
  return s;
}

function ManualStockPreview({
  currentStock,
  unit,
  quantity,
  direction,
}: {
  currentStock: string | number;
  unit: string;
  quantity: string;
  direction: ManualStockDirection;
}) {
  const current = Number.parseFloat(String(currentStock));
  const amount = Number.parseFloat(quantity);
  if (!Number.isFinite(current) || !Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  const next = direction === 'add' ? current + amount : current - amount;
  const exceedsStock = direction === 'deduct' && next < 0;

  return (
    <p
      className={`text-sm ${
        exceedsStock
          ? 'text-error-600 dark:text-error-400'
          : 'text-gray-600 dark:text-gray-300'
      }`}
    >
      {exceedsStock
        ? 'That deduction is larger than the current stock.'
        : `New stock will be ${Number(next.toFixed(3))} ${unit}.`}
    </p>
  );
}

type CategoryFormState = { name: string };
type SubCategoryFormState = { name: string; categoryId: string };
type BrandFormState = { name: string };

const emptyCategoryForm: CategoryFormState = { name: '' };
const emptySubCategoryForm: SubCategoryFormState = { name: '', categoryId: '' };
const emptyBrandForm: BrandFormState = { name: '' };

const localeSort = (a: string, b: string) =>
  a.localeCompare(b, undefined, { sensitivity: 'base' });

const createdAtTime = (value: string) => {
  const t = new Date(value).getTime();
  return Number.isFinite(t) ? t : 0;
};

const sortByCreatedAtDesc = <T extends { createdAt: string }>(a: T, b: T) =>
  createdAtTime(b.createdAt) - createdAtTime(a.createdAt);

type NameRecentSort = 'name' | 'recent';
type SubCategorySortOption = 'category' | 'name' | 'recent';
type ItemSortOption = 'name' | 'category' | 'stock' | 'price';

type PurchaseUnitPriceLookup = {
  byId: Map<string, number>;
  byNameNorm: Map<string, number>;
};

function normalizeInventoryName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function getPurchaseLineRows(
  record: Record<string, unknown>,
): Array<Record<string, unknown>> {
  const direct =
    record.items ?? record.lines ?? record.lineItems ?? record.orderItems;
  if (Array.isArray(direct)) return direct as Array<Record<string, unknown>>;

  const nestedCandidates = [record.purchase, record.payload, record.data];
  for (const nested of nestedCandidates) {
    if (!nested || typeof nested !== 'object' || Array.isArray(nested))
      continue;
    const obj = nested as Record<string, unknown>;
    const nestedRows =
      obj.items ?? obj.lines ?? obj.lineItems ?? obj.orderItems;
    if (Array.isArray(nestedRows))
      return nestedRows as Array<Record<string, unknown>>;
  }

  return [];
}

function purchaseHeaderDateTs(record: Record<string, unknown>): number {
  const s = String(
    record.receiveDate ??
      record.receive_date ??
      record.createdAt ??
      record.created_at ??
      '',
  ).trim();
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : 0;
}

function lineItemField(line: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const v = line[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  }
  return '';
}

function extractPurchaseLineUnitPrice(
  line: Record<string, unknown>,
): number | null {
  const fields = [
    line.purchasePrice,
    line.purchase_price,
    line.unitPrice,
    line.unit_price,
    line.price,
    line.costPrice,
    line.cost_price,
  ];
  for (const v of fields) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim()) {
      const n = Number.parseFloat(v.replace(',', ''));
      if (Number.isFinite(n)) return n;
    }
  }
  return null;
}

function buildLatestPurchaseUnitPriceLookup(
  purchases: Purchase[],
): PurchaseUnitPriceLookup {
  const byId = new Map<string, number>();
  const byNameNorm = new Map<string, number>();

  const rows = purchases.map((p) => p as unknown as Record<string, unknown>);
  rows.sort((a, b) => purchaseHeaderDateTs(b) - purchaseHeaderDateTs(a));

  for (const pr of rows) {
    for (const line of getPurchaseLineRows(pr)) {
      const id = lineItemField(line, [
        'inventoryItemId',
        'inventory_item_id',
        'itemId',
        'item_id',
      ]);
      const name = lineItemField(line, [
        'itemName',
        'item_name',
        'name',
        'productName',
        'product_name',
        'orderName',
        'order_name',
      ]);
      const price = extractPurchaseLineUnitPrice(line);
      if (price == null) continue;
      if (id && !byId.has(id)) byId.set(id, price);
      const nn = normalizeInventoryName(name);
      if (nn && !byNameNorm.has(nn)) byNameNorm.set(nn, price);
    }
  }

  return { byId, byNameNorm };
}

function resolveItemCurrentPriceRaw(
  item: InventoryItem,
  lookup: PurchaseUnitPriceLookup,
): string | undefined {
  const api = item.lastPurchasePrice?.trim();
  if (api) return api;
  const idHit = lookup.byId.get(item.id);
  if (idHit != null && Number.isFinite(idHit)) return String(idHit);
  const nn = normalizeInventoryName(item.name);
  if (!nn) return undefined;
  const nameHit = lookup.byNameNorm.get(nn);
  if (nameHit != null && Number.isFinite(nameHit)) return String(nameHit);
  return undefined;
}

const inventorySelectClass =
  'h-11 min-w-[12rem] rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

type InventoryManagementClientProps = {
  section?: InventorySection;
};

export default function InventoryManagementClient({
  section = 'overview',
}: InventoryManagementClientProps) {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [subCategories, setSubCategories] = useState<InventorySubCategory[]>(
    [],
  );
  const [brands, setBrands] = useState<InventoryBrand[]>([]);
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [itemHistory, setItemHistory] = useState<InventoryItemHistoryEntry[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isItemDetailLoading, setIsItemDetailLoading] = useState(false);
  const [error, setError] = useState('');
  const [itemDetailError, setItemDetailError] = useState('');

  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isSubCategoryModalOpen, setIsSubCategoryModalOpen] = useState(false);
  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);
  const [isItemDetailModalOpen, setIsItemDetailModalOpen] = useState(false);
  const [viewingCategory, setViewingCategory] =
    useState<InventoryCategory | null>(null);
  const [categoryDetailSubName, setCategoryDetailSubName] = useState('');
  const [isAddingCategoryDetailSub, setIsAddingCategoryDetailSub] =
    useState(false);

  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [isCreatingSubCategory, setIsCreatingSubCategory] = useState(false);
  const [isCreatingBrand, setIsCreatingBrand] = useState(false);

  const [categoryForm, setCategoryForm] =
    useState<CategoryFormState>(emptyCategoryForm);
  const [subCategoryForm, setSubCategoryForm] =
    useState<SubCategoryFormState>(emptySubCategoryForm);
  const [brandForm, setBrandForm] = useState<BrandFormState>(emptyBrandForm);

  const [categoryError, setCategoryError] = useState('');
  const [subCategoryError, setSubCategoryError] = useState('');
  const [brandError, setBrandError] = useState('');

  const [categorySuccess, setCategorySuccess] = useState('');
  const [subCategorySuccess, setSubCategorySuccess] = useState('');
  const [brandSuccess, setBrandSuccess] = useState('');

  void error;
  void categoryError;
  void subCategoryError;
  void brandError;
  void categorySuccess;
  void subCategorySuccess;
  void brandSuccess;

  const [categoryPage, setCategoryPage] = useState(1);
  const [categoryPageSize, setCategoryPageSize] = useState(10);
  const [subCategoryPage, setSubCategoryPage] = useState(1);
  const [subCategoryPageSize, setSubCategoryPageSize] = useState(10);
  const [brandPage, setBrandPage] = useState(1);
  const [brandPageSize, setBrandPageSize] = useState(10);
  const [itemPage, setItemPage] = useState(1);
  const [itemPageSize, setItemPageSize] = useState(10);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(10);

  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [brandSearchQuery, setBrandSearchQuery] = useState('');
  const [subCategorySearchQuery, setSubCategorySearchQuery] = useState('');
  const [itemSort, setItemSort] = useState<ItemSortOption>('name');
  const [categorySort, setCategorySort] = useState<NameRecentSort>('name');
  const [brandSort, setBrandSort] = useState<NameRecentSort>('name');
  const [subCategorySort, setSubCategorySort] =
    useState<SubCategorySortOption>('category');

  const [showManualStockInput, setShowManualStockInput] = useState(false);
  const [manualStockDirection, setManualStockDirection] =
    useState<ManualStockDirection>('add');
  const [manualStockInput, setManualStockInput] = useState('');
  const [manualAdjustmentDescription, setManualAdjustmentDescription] =
    useState('');
  const [isSavingStock, setIsSavingStock] = useState(false);

  const getScopedAdminSession = useCallback(() => {
    const session = getAuthSession();
    if (!session) {
      router.replace('/signin');
      return null;
    }

    if (session.user.role !== 'admin') {
      router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
      return null;
    }

    if (!session.user.restaurantId) {
      setError('Invalid session scope. Please sign in again.');
      router.replace('/signin');
      return null;
    }

    return session;
  }, [router]);

  const reloadInventory = async (accessToken: string) => {
    const [categoryList, subCategoryList, brandList, itemList, purchaseList] =
      await Promise.all([
        listInventoryCategories(accessToken),
        listInventorySubCategories(accessToken),
        listInventoryBrands(accessToken),
        listInventoryItems(accessToken),
        listPurchases(accessToken).catch(() => [] as Purchase[]),
      ]);

    setCategories(categoryList);
    setSubCategories(subCategoryList);
    setBrands(brandList);
    setItems(itemList);
    setPurchases(purchaseList);
    setSelectedItemId((current) => current ?? itemList[0]?.id ?? null);
  };

  const reloadSelectedItem = async (accessToken: string, itemId: string) => {
    const [detail, history] = await Promise.all([
      getInventoryItem(accessToken, itemId),
      getInventoryItemHistory(accessToken, itemId),
    ]);

    setSelectedItem(detail);
    setItemHistory(history);
  };

  useEffect(() => {
    const initialize = async () => {
      const session = getScopedAdminSession();
      if (!session) {
        return;
      }

      setSessionReady(true);
      setIsLoading(true);
      setError('');
      setItemDetailError('');

      try {
        await reloadInventory(session.accessToken);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load inventory data.',
        );
      } finally {
        setIsLoading(false);
      }
    };

    void initialize();
  }, [getScopedAdminSession]);

  useEffect(() => {
    const loadSelectedItem = async () => {
      if (!selectedItemId) {
        setSelectedItem(null);
        setItemHistory([]);
        return;
      }

      const session = getScopedAdminSession();
      if (!session) return;

      setIsItemDetailLoading(true);
      setItemDetailError('');

      try {
        await reloadSelectedItem(session.accessToken, selectedItemId);
      } catch (err) {
        setItemDetailError(
          err instanceof Error ? err.message : 'Failed to load item details.',
        );
        setSelectedItem(null);
        setItemHistory([]);
      } finally {
        setIsItemDetailLoading(false);
      }
    };

    void loadSelectedItem();
  }, [getScopedAdminSession, selectedItemId]);

  const activeCounts = useMemo(
    () => ({
      categories: categories.length,
      subCategories: subCategories.length,
      brands: brands.length,
      items: items.length,
    }),
    [categories.length, subCategories.length, brands.length, items.length],
  );

  const categoryNameById = useMemo(() => {
    return categories.reduce<Record<string, string>>(
      (accumulator, category) => {
        accumulator[category.id] = category.name;
        return accumulator;
      },
      {},
    );
  }, [categories]);

  const categorySelectOptions = useMemo(
    () =>
      categories.map((category) => ({
        value: category.id,
        label: category.name,
      })),
    [categories],
  );

  const categoryNameSuggestions = useMemo(
    () =>
      categories.map((category) => ({
        id: category.id,
        name: category.name,
      })),
    [categories],
  );

  const brandNameSuggestions = useMemo(
    () =>
      brands.map((brand) => ({
        id: brand.id,
        name: brand.name,
      })),
    [brands],
  );

  const subCategoryNameSuggestions = useMemo(() => {
    const pool = subCategoryForm.categoryId
      ? subCategories.filter(
          (subCategory) =>
            subCategory.categoryId === subCategoryForm.categoryId,
        )
      : subCategories;

    return pool.map((subCategory) => ({
      id: subCategory.id,
      name: subCategory.name,
      hint:
        subCategory.category?.name ??
        categoryNameById[subCategory.categoryId] ??
        undefined,
    }));
  }, [subCategories, subCategoryForm.categoryId, categoryNameById]);

  const viewingCategorySubCategories = useMemo(() => {
    if (!viewingCategory) return [];
    return subCategories
      .filter((sub) => sub.categoryId === viewingCategory.id)
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      );
  }, [viewingCategory, subCategories]);

  const viewingCategorySubNameSuggestions = useMemo(
    () =>
      viewingCategorySubCategories.map((subCategory) => ({
        id: subCategory.id,
        name: subCategory.name,
      })),
    [viewingCategorySubCategories],
  );

  const subCategoryCountByCategoryId = useMemo(() => {
    return subCategories.reduce<Record<string, number>>((acc, sub) => {
      acc[sub.categoryId] = (acc[sub.categoryId] ?? 0) + 1;
      return acc;
    }, {});
  }, [subCategories]);

  const purchaseUnitPriceLookup = useMemo(
    () => buildLatestPurchaseUnitPriceLookup(purchases),
    [purchases],
  );

  const filteredCategories = useMemo(() => {
    const q = categorySearchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, categorySearchQuery]);

  const sortedCategories = useMemo(() => {
    const list = [...filteredCategories];
    if (categorySort === 'name') {
      list.sort((a, b) => localeSort(a.name, b.name));
    } else {
      list.sort(sortByCreatedAtDesc);
    }
    return list;
  }, [filteredCategories, categorySort]);

  const filteredBrands = useMemo(() => {
    const q = brandSearchQuery.trim().toLowerCase();
    if (!q) return brands;
    return brands.filter((b) => b.name.toLowerCase().includes(q));
  }, [brands, brandSearchQuery]);

  const sortedBrands = useMemo(() => {
    const list = [...filteredBrands];
    if (brandSort === 'name') {
      list.sort((a, b) => localeSort(a.name, b.name));
    } else {
      list.sort(sortByCreatedAtDesc);
    }
    return list;
  }, [filteredBrands, brandSort]);

  const filteredSubCategories = useMemo(() => {
    const q = subCategorySearchQuery.trim().toLowerCase();
    if (!q) return subCategories;
    const categoryLabel = (sub: InventorySubCategory) =>
      sub.category?.name ?? categoryNameById[sub.categoryId] ?? '';
    return subCategories.filter((sub) => {
      const hay = `${sub.name} ${categoryLabel(sub)}`.toLowerCase();
      return hay.includes(q);
    });
  }, [subCategories, subCategorySearchQuery, categoryNameById]);

  const sortedSubCategories = useMemo(() => {
    const list = [...filteredSubCategories];
    const categoryLabel = (sub: InventorySubCategory) =>
      sub.category?.name ?? categoryNameById[sub.categoryId] ?? '';

    if (subCategorySort === 'category') {
      list.sort((a, b) => {
        const byCat = localeSort(categoryLabel(a), categoryLabel(b));
        if (byCat !== 0) return byCat;
        return localeSort(a.name, b.name);
      });
    } else if (subCategorySort === 'name') {
      list.sort((a, b) => localeSort(a.name, b.name));
    } else {
      list.sort(sortByCreatedAtDesc);
    }
    return list;
  }, [filteredSubCategories, subCategorySort, categoryNameById]);

  const filteredItems = useMemo(() => {
    const q = itemSearchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const resolvedPrice = resolveItemCurrentPriceRaw(
        item,
        purchaseUnitPriceLookup,
      );
      const haystack = [
        item.name,
        item.category?.name,
        item.currentStock,
        item.lastPurchasePrice,
        resolvedPrice,
        formatPriceDisplay(resolvedPrice),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [items, itemSearchQuery, purchaseUnitPriceLookup]);

  const sortedFilteredItems = useMemo(() => {
    const list = [...filteredItems];

    const itemName = (item: InventoryItem) => item.name ?? '';
    const categoryName = (item: InventoryItem) =>
      item.category?.name ?? item.categoryId ?? '';
    const stockValue = (item: InventoryItem) => {
      const parsed = Number(item.currentStock);
      return Number.isFinite(parsed) ? parsed : 0;
    };
    const priceValue = (item: InventoryItem) => {
      const raw = resolveItemCurrentPriceRaw(item, purchaseUnitPriceLookup);
      if (!raw?.trim()) return -1;
      const parsed = Number.parseFloat(raw.replace(',', ''));
      return Number.isFinite(parsed) ? parsed : -1;
    };

    if (itemSort === 'name') {
      list.sort((a, b) => localeSort(itemName(a), itemName(b)));
    } else if (itemSort === 'category') {
      list.sort((a, b) => {
        const byCategory = localeSort(categoryName(a), categoryName(b));
        if (byCategory !== 0) return byCategory;
        return localeSort(itemName(a), itemName(b));
      });
    } else if (itemSort === 'stock') {
      list.sort((a, b) => {
        const byStock = stockValue(b) - stockValue(a);
        if (byStock !== 0) return byStock;
        return localeSort(itemName(a), itemName(b));
      });
    } else {
      list.sort((a, b) => {
        const pa = priceValue(a);
        const pb = priceValue(b);
        const byPrice = pb - pa;
        if (byPrice !== 0) return byPrice;
        return localeSort(itemName(a), itemName(b));
      });
    }

    return list;
  }, [filteredItems, itemSort, purchaseUnitPriceLookup]);

  const categoryTotalPages = Math.max(
    1,
    Math.ceil(sortedCategories.length / categoryPageSize),
  );
  const effectiveCategoryPage = Math.min(
    Math.max(1, categoryPage),
    categoryTotalPages,
  );
  const categoryPaged = useClientPagedSlice(
    sortedCategories,
    effectiveCategoryPage,
    categoryPageSize,
  );

  const subCategoryTotalPages = Math.max(
    1,
    Math.ceil(sortedSubCategories.length / subCategoryPageSize),
  );
  const effectiveSubCategoryPage = Math.min(
    Math.max(1, subCategoryPage),
    subCategoryTotalPages,
  );
  const subCategoryPaged = useClientPagedSlice(
    sortedSubCategories,
    effectiveSubCategoryPage,
    subCategoryPageSize,
  );

  const brandTotalPages = Math.max(
    1,
    Math.ceil(sortedBrands.length / brandPageSize),
  );
  const effectiveBrandPage = Math.min(Math.max(1, brandPage), brandTotalPages);
  const brandPaged = useClientPagedSlice(
    sortedBrands,
    effectiveBrandPage,
    brandPageSize,
  );

  const itemTotalPages = Math.max(
    1,
    Math.ceil(sortedFilteredItems.length / itemPageSize),
  );
  const effectiveItemPage = Math.min(Math.max(1, itemPage), itemTotalPages);
  const itemPaged = useClientPagedSlice(
    sortedFilteredItems,
    effectiveItemPage,
    itemPageSize,
  );

  const historyTotalPages = Math.max(
    1,
    Math.ceil(itemHistory.length / historyPageSize),
  );
  const effectiveHistoryPage = Math.min(
    Math.max(1, historyPage),
    historyTotalPages,
  );
  const historyPaged = useClientPagedSlice(
    itemHistory,
    effectiveHistoryPage,
    historyPageSize,
  );

  const renderEmptyState = (message: string) => (
    <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-400">
      {message}
    </div>
  );

  const openCategoryModal = () => {
    setCategoryError('');
    setCategorySuccess('');
    setCategoryForm(emptyCategoryForm);
    setIsCategoryModalOpen(true);
  };

  const closeCategoryModal = () => {
    setIsCategoryModalOpen(false);
    setCategoryForm(emptyCategoryForm);
  };

  const openSubCategoryModal = () => {
    setSubCategoryError('');
    setSubCategorySuccess('');
    setSubCategoryForm({ name: '', categoryId: categories[0]?.id ?? '' });
    setIsSubCategoryModalOpen(true);
  };

  const closeSubCategoryModal = () => {
    setIsSubCategoryModalOpen(false);
    setSubCategoryForm(emptySubCategoryForm);
  };

  const openCategoryDetail = (category: InventoryCategory) => {
    setViewingCategory(category);
    setCategoryDetailSubName('');
  };

  const closeCategoryDetail = () => {
    setViewingCategory(null);
    setCategoryDetailSubName('');
  };

  const handleAddSubCategoryFromDetail = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    if (!viewingCategory) return;

    const trimmedName = categoryDetailSubName.trim();
    if (!trimmedName) {
      toast.error('Sub-category name is required.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsAddingCategoryDetailSub(true);
    try {
      await createInventorySubCategory(session.accessToken, {
        name: trimmedName,
        categoryId: viewingCategory.id,
      });
      toast.success('Sub-category created successfully.');
      setCategoryDetailSubName('');
      await reloadInventory(session.accessToken);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create sub-category.',
      );
    } finally {
      setIsAddingCategoryDetailSub(false);
    }
  };

  const openBrandModal = () => {
    setBrandError('');
    setBrandSuccess('');
    setBrandForm(emptyBrandForm);
    setIsBrandModalOpen(true);
  };

  const closeBrandModal = () => {
    setIsBrandModalOpen(false);
    setBrandForm(emptyBrandForm);
  };

  const openAddItemPage = () => {
    router.push('/manage-inventory/items/add');
  };

  const handleExportItemsCsv = () => {
    if (items.length === 0) {
      toast.error('No items to export.');
      return;
    }

    const subCategoryNameById = subCategories.reduce<Record<string, string>>(
      (acc, sub) => {
        acc[sub.id] = sub.name;
        return acc;
      },
      {},
    );
    const brandNameById = brands.reduce<Record<string, string>>(
      (acc, brand) => {
        acc[brand.id] = brand.name;
        return acc;
      },
      {},
    );

    const exportRows = [...items]
      .sort((a, b) => localeSort(a.name, b.name))
      .map((item) => {
        const currentPrice = formatPriceDisplay(
          resolveItemCurrentPriceRaw(item, purchaseUnitPriceLookup),
        );
        return [
          item.name,
          item.sku?.trim() || '',
          item.category?.name ?? categoryNameById[item.categoryId] ?? '',
          item.subCategory?.name ??
            subCategoryNameById[item.subCategoryId] ??
            '',
          item.brand?.name ?? brandNameById[item.brandId] ?? '',
          item.unit?.trim() || '',
          String(item.currentStock ?? ''),
          item.minStock != null && Number.isFinite(item.minStock)
            ? String(item.minStock)
            : '',
          currentPrice === '—' ? '' : currentPrice,
          item.expiryDate?.trim() || '',
          item.alertEnabled === true
            ? 'Yes'
            : item.alertEnabled === false
              ? 'No'
              : '',
        ];
      });

    downloadCsv(
      `inventory-items-${new Date().toISOString().slice(0, 10)}`,
      [
        'Name',
        'SKU',
        'Category',
        'Sub-category',
        'Brand',
        'Unit',
        'Current Stock',
        'Min Stock',
        'Current Price',
        'Expiry Date',
        'Alert Enabled',
      ],
      exportRows,
    );
    toast.success(`Exported ${exportRows.length} item(s).`);
  };

  const openItemDetailModal = (itemId?: string) => {
    const idToUse = itemId ?? selectedItemId;
    if (!idToUse) return;
    setSelectedItemId(idToUse);
    setHistoryPage(1);
    setIsItemDetailModalOpen(true);
  };

  const closeItemDetailModal = () => {
    setIsItemDetailModalOpen(false);
    setShowManualStockInput(false);
    setManualStockDirection('add');
    setManualStockInput('');
    setManualAdjustmentDescription('');
  };

  const handleToggleManualAdjustment = () => {
    setShowManualStockInput((prev) => {
      const next = !prev;
      if (next) {
        setManualStockDirection('add');
        setManualStockInput('');
      } else {
        setManualAdjustmentDescription('');
      }
      return next;
    });
  };

  const handleApplyManualStock = async () => {
    if (!selectedItemId || !selectedItem) return;

    const parsed = Number.parseFloat(
      String(manualStockInput).trim().replace(',', ''),
    );
    const currentStock = Number.parseFloat(String(selectedItem.currentStock));
    const reason = String(manualAdjustmentDescription).trim();
    if (!Number.isFinite(parsed) || parsed <= 0) {
      toast.error('Enter a quantity greater than zero.');
      return;
    }
    if (
      manualStockDirection === 'deduct' &&
      Number.isFinite(currentStock) &&
      parsed > currentStock
    ) {
      toast.error('Deduction is larger than the current stock.');
      return;
    }
    if (typeof reason !== 'string' || reason.length < 2) {
      toast.error('Reason must be a string with at least 2 characters.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) return;

    setIsSavingStock(true);
    try {
      const updated = await updateInventoryItemCurrentStock(
        session.accessToken,
        selectedItemId,
        {
          count: parsed,
          direction: manualStockDirection === 'add' ? 'ADD' : 'DEDUCT',
          reason,
        },
      );
      setSelectedItem(updated);
      setItems((prev) =>
        prev.map((item) =>
          item.id === updated.id
            ? { ...item, currentStock: updated.currentStock }
            : item,
        ),
      );
      const history = await getInventoryItemHistory(
        session.accessToken,
        selectedItemId,
      );
      setItemHistory(history);
      toast.success(
        manualStockDirection === 'add' ? 'Stock added.' : 'Stock deducted.',
      );
      setShowManualStockInput(false);
      setManualStockDirection('add');
      setManualStockInput('');
      setManualAdjustmentDescription('');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update stock.',
      );
    } finally {
      setIsSavingStock(false);
    }
  };

  const handleCategorySave = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setCategoryError('');
    setCategorySuccess('');

    const trimmedName = categoryForm.name.trim();
    if (!trimmedName) {
      setCategoryError('Category name is required.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) {
      setCategoryError('Session not found. Please sign in again.');
      return;
    }

    setIsCreatingCategory(true);
    try {
      await createInventoryCategory(session.accessToken, { name: trimmedName });
      setCategorySuccess('Category created successfully.');
      toast.success('Category created successfully.');
      closeCategoryModal();
      await reloadInventory(session.accessToken);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to create category.';
      setCategoryError(message);
      toast.error(message);
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleSubCategorySave = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setSubCategoryError('');
    setSubCategorySuccess('');

    const trimmedName = subCategoryForm.name.trim();
    if (!trimmedName) {
      setSubCategoryError('Sub-category name is required.');
      return;
    }

    if (!subCategoryForm.categoryId) {
      setSubCategoryError('Category is required.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) {
      setSubCategoryError('Session not found. Please sign in again.');
      return;
    }

    setIsCreatingSubCategory(true);
    try {
      await createInventorySubCategory(session.accessToken, {
        name: trimmedName,
        categoryId: subCategoryForm.categoryId,
      });
      setSubCategorySuccess('Sub-category created successfully.');
      toast.success('Sub-category created successfully.');
      closeSubCategoryModal();
      await reloadInventory(session.accessToken);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to create sub-category.';
      setSubCategoryError(message);
      toast.error(message);
    } finally {
      setIsCreatingSubCategory(false);
    }
  };

  const handleBrandSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBrandError('');
    setBrandSuccess('');

    const trimmedName = brandForm.name.trim();
    if (!trimmedName) {
      setBrandError('Brand name is required.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) {
      setBrandError('Session not found. Please sign in again.');
      return;
    }

    setIsCreatingBrand(true);
    try {
      await createInventoryBrand(session.accessToken, { name: trimmedName });
      setBrandSuccess('Brand created successfully.');
      toast.success('Brand created successfully.');
      closeBrandModal();
      await reloadInventory(session.accessToken);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to create brand.';
      setBrandError(message);
      toast.error(message);
    } finally {
      setIsCreatingBrand(false);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading inventory dashboard..." />;
  }

  const showInitialInventorySectionLoader =
    section !== 'overview' &&
    isLoading &&
    categories.length === 0 &&
    subCategories.length === 0 &&
    brands.length === 0 &&
    items.length === 0;

  if (showInitialInventorySectionLoader) {
    return <AppLoader message="Loading inventory..." />;
  }

  const sectionHeading =
    section === 'items'
      ? 'Manage Items'
      : section === 'brands'
        ? 'Manage Brands'
        : section === 'categories'
          ? 'Manage Category'
          : section === 'subCategories'
            ? 'Manage Sub Category'
            : 'Manage Inventory';
  const sectionAction =
    section === 'items'
      ? { label: 'Add Item', onClick: openAddItemPage, disabled: false }
      : section === 'brands'
        ? { label: 'Add Brand', onClick: openBrandModal, disabled: false }
        : section === 'categories'
          ? {
              label: 'Add Category',
              onClick: openCategoryModal,
              disabled: false,
            }
          : section === 'subCategories'
            ? {
                label: 'Add Sub-category',
                onClick: openSubCategoryModal,
                disabled: categories.length === 0,
              }
            : null;

  const headerSortClass = `${inventorySelectClass} min-w-[11rem] max-w-full sm:max-w-[min(100%,18rem)]`;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <div className="flex min-w-0 shrink-0 flex-wrap items-center gap-2 sm:gap-3">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            {sectionHeading}
          </h1>
          {section === 'items' ? (
            <span className="rounded-lg bg-brand-50 px-2.5 py-1 text-sm font-semibold tabular-nums text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
              {isLoading ? '…' : `${activeCounts.items.toLocaleString()} items`}
            </span>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 sm:gap-3 lg:justify-end">
          {section === 'categories' && !isLoading && categories.length > 0 ? (
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
              <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                Sort
              </span>
              <select
                id="inventory-category-sort"
                value={categorySort}
                onChange={(event) => {
                  setCategorySort(event.target.value as NameRecentSort);
                  setCategoryPage(1);
                }}
                className={headerSortClass}
              >
                <option value="name">Name (A–Z)</option>
                <option value="recent">Recent (newest first)</option>
              </select>
            </div>
          ) : null}

          {section === 'subCategories' &&
          !isLoading &&
          subCategories.length > 0 ? (
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
              <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                Sort
              </span>
              <select
                id="inventory-subcategory-sort"
                value={subCategorySort}
                onChange={(event) => {
                  setSubCategorySort(
                    event.target.value as SubCategorySortOption,
                  );
                  setSubCategoryPage(1);
                }}
                className={`${headerSortClass} sm:max-w-[min(100%,22rem)]`}
              >
                <option value="category">Category, then name</option>
                <option value="name">Name (A–Z)</option>
                <option value="recent">Recent (newest first)</option>
              </select>
            </div>
          ) : null}

          {section === 'brands' && !isLoading && brands.length > 0 ? (
            <div className="flex min-w-0 flex-1 items-center gap-2 sm:flex-initial">
              <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                Sort
              </span>
              <select
                id="inventory-brand-sort"
                value={brandSort}
                onChange={(event) => {
                  setBrandSort(event.target.value as NameRecentSort);
                  setBrandPage(1);
                }}
                className={headerSortClass}
              >
                <option value="name">Name (A–Z)</option>
                <option value="recent">Recent (newest first)</option>
              </select>
            </div>
          ) : null}

          {section === 'items' && !isLoading && items.length > 0 ? (
            <div className="flex w-full min-w-0 flex-1 flex-wrap items-center gap-2 lg:justify-end">
              <div className="flex min-w-0 items-center gap-2">
                <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                  Sort
                </span>
                <select
                  id="inventory-items-sort"
                  value={itemSort}
                  onChange={(event) => {
                    setItemSort(event.target.value as ItemSortOption);
                    setItemPage(1);
                  }}
                  className={`${headerSortClass} h-10 min-w-48 py-2`}
                >
                  <option value="name">Name (A-Z)</option>
                  <option value="category">Category (A-Z)</option>
                  <option value="stock">Stock (high to low)</option>
                  <option value="price">Current price (high to low)</option>
                </select>
              </div>
              {itemSearchQuery ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setItemSearchQuery('')}
                >
                  Clear
                </Button>
              ) : null}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="shrink-0"
                onClick={handleExportItemsCsv}
              >
                Export CSV
              </Button>
            </div>
          ) : null}

          {sectionAction ? (
            <Button
              type="button"
              size="sm"
              className="shrink-0"
              onClick={sectionAction.onClick}
              disabled={sectionAction.disabled}
            >
              {sectionAction.label}
            </Button>
          ) : null}
        </div>
      </div>

      {section === 'overview' ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            title="Categories"
            value={activeCounts.categories.toLocaleString()}
            description="Item categories available to this restaurant"
            icon={
              <FolderIcon className="size-6 text-brand-600 dark:text-brand-400" />
            }
            accentClassName="bg-brand-50 dark:bg-brand-500/10"
            isLoading={isLoading}
            href="/manage-inventory/categories"
          />
          <MetricCard
            title="Sub-categories"
            value={activeCounts.subCategories.toLocaleString()}
            description="Nested category groups"
            icon={
              <SubcategoryIcon className="size-6 text-success-600 dark:text-success-400" />
            }
            accentClassName="bg-success-50 dark:bg-success-500/10"
            isLoading={isLoading}
            href="/manage-inventory/sub-categories"
          />
          <MetricCard
            title="Brands"
            value={activeCounts.brands.toLocaleString()}
            description="Inventory brands configured"
            icon={
              <BrandIcon className="size-6 text-warning-600 dark:text-warning-400" />
            }
            accentClassName="bg-warning-50 dark:bg-warning-500/10"
            isLoading={isLoading}
            href="/manage-inventory/brands"
          />
          <MetricCard
            title="Items"
            value={activeCounts.items.toLocaleString()}
            description="Tracked inventory items"
            icon={
              <TableIcon className="size-6 text-indigo-600 dark:text-indigo-400" />
            }
            accentClassName="bg-indigo-50 dark:bg-indigo-500/10"
            isLoading={isLoading}
            href="/manage-inventory/items"
          />
        </div>
      ) : null}

      {section === 'categories' ? (
        <AdminTableSection>
          {isLoading ? (
            renderEmptyState('Loading categories...')
          ) : categories.length === 0 ? (
            renderEmptyState('No categories found.')
          ) : (
            <>
              <Input
                id="inventory-categories-search"
                type="text"
                value={categorySearchQuery}
                onChange={(event) => {
                  setCategorySearchQuery(event.target.value);
                  setCategoryPage(1);
                }}
                placeholder="Search by name..."
                className="h-10! md:max-w-sm"
              />
              {sortedCategories.length === 0 ? (
                <div className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                  No categories match your search.
                </div>
              ) : (
                <>
                  <AdminTableFrame>
                    <Table>
                      <TableHeader>
                        <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                          <TableCell isHeader className="px-3 py-3">
                            Name
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3">
                            Sub-categories
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3 text-right">
                            Actions
                          </TableCell>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {categoryPaged.slice.map((category) => (
                          <TableRow
                            key={category.id}
                            className="cursor-pointer hover:bg-gray-50 dark:hover:bg-white/5"
                            onClick={() => openCategoryDetail(category)}
                          >
                            <TableCell className="px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                              {category.name}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {subCategoryCountByCategoryId[category.id] ?? 0}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-right">
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  openCategoryDetail(category);
                                }}
                                className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                              >
                                View
                              </button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </AdminTableFrame>
                  <ClientTablePagination
                    page={categoryPaged.safePage}
                    totalPages={categoryPaged.totalPages}
                    totalItems={categoryPaged.total}
                    pageSize={categoryPageSize}
                    rangeFrom={categoryPaged.rangeFrom}
                    rangeTo={categoryPaged.rangeTo}
                    onPageChange={setCategoryPage}
                    onPageSizeChange={(size) => {
                      setCategoryPageSize(size);
                      setCategoryPage(1);
                    }}
                    disabled={isLoading}
                  />
                </>
              )}
            </>
          )}
        </AdminTableSection>
      ) : null}

      {section === 'subCategories' ? (
        <AdminTableSection>
          {isLoading ? (
            renderEmptyState('Loading sub-categories...')
          ) : subCategories.length === 0 ? (
            renderEmptyState('No sub-categories found.')
          ) : (
            <>
              <Input
                id="inventory-subcategories-search"
                type="text"
                value={subCategorySearchQuery}
                onChange={(event) => {
                  setSubCategorySearchQuery(event.target.value);
                  setSubCategoryPage(1);
                }}
                placeholder="Search by name or category..."
                className="h-10! md:max-w-sm"
              />
              {sortedSubCategories.length === 0 ? (
                <div className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                  No sub-categories match your search.
                </div>
              ) : (
                <>
                  <AdminTableFrame>
                    <Table>
                      <TableHeader>
                        <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                          <TableCell isHeader className="px-3 py-3">
                            Name
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3">
                            Category
                          </TableCell>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {subCategoryPaged.slice.map((subCategory) => (
                          <TableRow key={subCategory.id}>
                            <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                              {subCategory.name}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                              {subCategory.category?.name ??
                                categoryNameById[subCategory.categoryId] ??
                                '-'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </AdminTableFrame>
                  <ClientTablePagination
                    page={subCategoryPaged.safePage}
                    totalPages={subCategoryPaged.totalPages}
                    totalItems={subCategoryPaged.total}
                    pageSize={subCategoryPageSize}
                    rangeFrom={subCategoryPaged.rangeFrom}
                    rangeTo={subCategoryPaged.rangeTo}
                    onPageChange={setSubCategoryPage}
                    onPageSizeChange={(size) => {
                      setSubCategoryPageSize(size);
                      setSubCategoryPage(1);
                    }}
                    disabled={isLoading}
                  />
                </>
              )}
            </>
          )}
        </AdminTableSection>
      ) : null}

      {section === 'brands' ? (
        <AdminTableSection>
          {isLoading ? (
            renderEmptyState('Loading brands...')
          ) : brands.length === 0 ? (
            renderEmptyState('No brands found.')
          ) : (
            <>
              <Input
                id="inventory-brands-search"
                type="text"
                value={brandSearchQuery}
                onChange={(event) => {
                  setBrandSearchQuery(event.target.value);
                  setBrandPage(1);
                }}
                placeholder="Search by name..."
                className="h-10! md:max-w-sm"
              />
              {sortedBrands.length === 0 ? (
                <div className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                  No brands match your search.
                </div>
              ) : (
                <>
                  <AdminTableFrame>
                    <Table>
                      <TableHeader>
                        <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                          <TableCell isHeader className="px-3 py-3">
                            Name
                          </TableCell>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {brandPaged.slice.map((brand) => (
                          <TableRow key={brand.id}>
                            <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                              {brand.name}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </AdminTableFrame>
                  <ClientTablePagination
                    page={brandPaged.safePage}
                    totalPages={brandPaged.totalPages}
                    totalItems={brandPaged.total}
                    pageSize={brandPageSize}
                    rangeFrom={brandPaged.rangeFrom}
                    rangeTo={brandPaged.rangeTo}
                    onPageChange={setBrandPage}
                    onPageSizeChange={(size) => {
                      setBrandPageSize(size);
                      setBrandPage(1);
                    }}
                    disabled={isLoading}
                  />
                </>
              )}
            </>
          )}
        </AdminTableSection>
      ) : null}

      {section === 'items' ? (
        <AdminTableSection>
          {isLoading ? (
            renderEmptyState('Loading inventory items...')
          ) : items.length === 0 ? (
            renderEmptyState('No inventory items found.')
          ) : sortedFilteredItems.length === 0 ? (
            renderEmptyState('No items match your search.')
          ) : (
            <>
              <Input
                id="inventory-items-search"
                type="text"
                value={itemSearchQuery}
                onChange={(event) => {
                  setItemSearchQuery(event.target.value);
                  setItemPage(1);
                }}
                placeholder="Search name, category, stock, current price…"
                className="h-10! md:max-w-sm"
              />
              <AdminTableFrame>
                <Table>
                  <TableHeader>
                    <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                      <TableCell isHeader className="px-3 py-3">
                        Name
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3">
                        Category
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3">
                        Stock
                      </TableCell>
                      <TableCell isHeader className="px-3 py-3 text-right">
                        Current price
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {itemPaged.slice.map((item) => (
                      <TableRow
                        key={item.id}
                        className="cursor-pointer"
                        onClick={() => openItemDetailModal(item.id)}
                      >
                        <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                          {item.name}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {item.category?.name ??
                            categoryNameById[item.categoryId] ??
                            '—'}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {item.currentStock}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-right text-sm tabular-nums text-gray-800 dark:text-gray-100">
                          {formatPriceDisplay(
                            resolveItemCurrentPriceRaw(
                              item,
                              purchaseUnitPriceLookup,
                            ),
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </AdminTableFrame>
              <ClientTablePagination
                page={itemPaged.safePage}
                totalPages={itemPaged.totalPages}
                totalItems={itemPaged.total}
                pageSize={itemPageSize}
                rangeFrom={itemPaged.rangeFrom}
                rangeTo={itemPaged.rangeTo}
                onPageChange={setItemPage}
                onPageSizeChange={(size) => {
                  setItemPageSize(size);
                  setItemPage(1);
                }}
                disabled={isLoading}
              />
            </>
          )}
        </AdminTableSection>
      ) : null}

      <Modal
        isOpen={isCategoryModalOpen}
        onClose={closeCategoryModal}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72 space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Add Category
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a new inventory category.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleCategorySave}>
            <div>
              <Label htmlFor="category-name">Name</Label>
              <InventoryNameSuggestionField
                id="category-name"
                value={categoryForm.name}
                onChange={(name) =>
                  setCategoryForm((current) => ({
                    ...current,
                    name,
                  }))
                }
                suggestions={categoryNameSuggestions}
                placeholder="Vegetables"
                emptyMessage="No matching category names found."
                duplicateMessage="A category with this name already exists."
                compact
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeCategoryModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isCreatingCategory}>
                {isCreatingCategory ? 'Saving...' : 'Save Category'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(viewingCategory)}
        onClose={closeCategoryDetail}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        {viewingCategory ? (
          <div className="space-y-5">
            <div>
              <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
                {viewingCategory.name}
              </h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                Sub-categories under this category. Add new ones below.
              </p>
            </div>

            <div className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2 dark:border-gray-700">
              {viewingCategorySubCategories.length === 0 ? (
                <p className="px-2 py-4 text-center text-sm text-gray-500 dark:text-gray-400">
                  No sub-categories yet.
                </p>
              ) : (
                viewingCategorySubCategories.map((sub) => (
                  <div
                    key={sub.id}
                    className="rounded-md px-2.5 py-2 text-sm text-gray-800 dark:text-gray-100"
                  >
                    {sub.name}
                  </div>
                ))
              )}
            </div>

            <form
              className="space-y-3 border-t border-gray-200 pt-4 dark:border-gray-700"
              onSubmit={handleAddSubCategoryFromDetail}
            >
              <Label htmlFor="category-detail-sub-name">Add sub-category</Label>
              <InventoryNameSuggestionField
                id="category-detail-sub-name"
                value={categoryDetailSubName}
                onChange={setCategoryDetailSubName}
                suggestions={viewingCategorySubNameSuggestions}
                placeholder="e.g. Leafy greens"
                emptyMessage="No matching sub-category names found."
                duplicateMessage="A sub-category with this name already exists."
                compact
              />
              <div className="flex items-center justify-end gap-3">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={closeCategoryDetail}
                >
                  Close
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={
                    isAddingCategoryDetailSub || !categoryDetailSubName.trim()
                  }
                >
                  {isAddingCategoryDetailSub ? 'Saving...' : 'Add sub-category'}
                </Button>
              </div>
            </form>
          </div>
        ) : null}
      </Modal>

      <Modal
        isOpen={isSubCategoryModalOpen}
        onClose={closeSubCategoryModal}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-80 space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Add Sub-category
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a new inventory sub-category.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleSubCategorySave}>
            <div>
              <Label htmlFor="subcategory-category">Category</Label>
              <SearchableSelect
                id="subcategory-category"
                options={categorySelectOptions}
                value={subCategoryForm.categoryId}
                onChange={(value) =>
                  setSubCategoryForm((current) => ({
                    ...current,
                    categoryId: value,
                  }))
                }
                placeholder="Select category"
                searchPlaceholder="Search categories..."
                emptyMessage="No categories found."
                disabled={
                  isCreatingSubCategory || categorySelectOptions.length === 0
                }
              />
            </div>

            <div>
              <Label htmlFor="subcategory-name">Name</Label>
              <InventoryNameSuggestionField
                id="subcategory-name"
                value={subCategoryForm.name}
                onChange={(name) =>
                  setSubCategoryForm((current) => ({
                    ...current,
                    name,
                  }))
                }
                suggestions={subCategoryNameSuggestions}
                placeholder="Leafy"
                emptyMessage="No matching sub-category names found."
                duplicateMessage="A sub-category with this name already exists."
                compact
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeSubCategoryModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isCreatingSubCategory}>
                {isCreatingSubCategory ? 'Saving...' : 'Save Sub-category'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={isBrandModalOpen}
        onClose={closeBrandModal}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72 space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Add Brand
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a new inventory brand.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleBrandSave}>
            <div>
              <Label htmlFor="brand-name">Name</Label>
              <InventoryNameSuggestionField
                id="brand-name"
                value={brandForm.name}
                onChange={(name) =>
                  setBrandForm((current) => ({
                    ...current,
                    name,
                  }))
                }
                suggestions={brandNameSuggestions}
                placeholder="FreshCo"
                emptyMessage="No matching brand names found."
                duplicateMessage="A brand with this name already exists."
                compact
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeBrandModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isCreatingBrand}>
                {isCreatingBrand ? 'Saving...' : 'Save Brand'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={isItemDetailModalOpen}
        onClose={closeItemDetailModal}
        showCloseButton={false}
        className="m-4 w-[min(100%,760px)] max-w-190 p-5 shadow-theme-lg sm:m-6 sm:p-6 md:p-8"
      >
        <div className="min-w-0 space-y-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
            <div className="min-w-0 pr-0 sm:pr-2">
              <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
                Purchase History
              </h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {selectedItem ? selectedItem.name : 'Item history records'}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 sm:max-w-[min(100%,22rem)]">
              <Button
                type="button"
                size="sm"
                variant={showManualStockInput ? 'outline' : 'primary'}
                onClick={handleToggleManualAdjustment}
                disabled={!selectedItem || isItemDetailLoading}
              >
                Manual Adjustment
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeItemDetailModal}
              >
                Close
              </Button>
            </div>
          </div>

          {showManualStockInput && selectedItem ? (
            <div className="flex flex-col gap-4 rounded-xl border border-gray-200 p-4 sm:p-5 dark:border-gray-800">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                  Manual stock adjustment
                </p>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Current stock:{' '}
                  <span className="font-medium text-gray-800 tabular-nums dark:text-white/90">
                    {selectedItem.currentStock} {selectedItem.unit}
                  </span>
                </p>
              </div>
              <div
                className="grid grid-cols-2 gap-2"
                role="group"
                aria-label="Add or deduct stock"
              >
                <button
                  type="button"
                  aria-pressed={manualStockDirection === 'add'}
                  onClick={() => setManualStockDirection('add')}
                  className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition ${
                    manualStockDirection === 'add'
                      ? 'border-success-500 bg-success-50 text-success-700 dark:border-success-500/40 dark:bg-success-500/10 dark:text-success-400'
                      : 'border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'
                  }`}
                >
                  <PlusIcon className="size-4" />
                  Add
                </button>
                <button
                  type="button"
                  aria-pressed={manualStockDirection === 'deduct'}
                  onClick={() => setManualStockDirection('deduct')}
                  className={`inline-flex h-11 items-center justify-center gap-2 rounded-lg border text-sm font-medium transition ${
                    manualStockDirection === 'deduct'
                      ? 'border-error-500 bg-error-50 text-error-700 dark:border-error-500/40 dark:bg-error-500/10 dark:text-error-400'
                      : 'border-gray-300 text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-white/5'
                  }`}
                >
                  <RemoveRoundedIcon className="size-4" />
                  Deduct
                </button>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:items-end sm:gap-4">
                <div className="space-y-2">
                  <Label htmlFor="manual-stock" className="mb-0">
                    {manualStockDirection === 'add'
                      ? 'Quantity to add'
                      : 'Quantity to deduct'}{' '}
                    ({selectedItem.unit})
                  </Label>
                  <input
                    id="manual-stock"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={manualStockInput}
                    onChange={(e) =>
                      setManualStockInput(
                        sanitizeManualStockInput(e.target.value),
                      )
                    }
                    onBlur={() => {
                      const n = Number.parseFloat(
                        String(manualStockInput).trim(),
                      );
                      if (
                        !Number.isFinite(n) ||
                        manualStockInput.trim() === '' ||
                        manualStockInput === '.'
                      ) {
                        setManualStockInput('');
                        return;
                      }
                      setManualStockInput(String(Number(n.toFixed(2))));
                    }}
                    placeholder="0"
                    className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs tabular-nums placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="manual-adjustment-reason" className="mb-0">
                    Reason
                  </Label>
                  <input
                    id="manual-adjustment-reason"
                    type="text"
                    inputMode="text"
                    minLength={2}
                    autoComplete="off"
                    value={manualAdjustmentDescription}
                    onChange={(e) =>
                      setManualAdjustmentDescription(e.target.value)
                    }
                    placeholder="Min. 2 characters (e.g. stock recount)"
                    className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs placeholder:text-gray-400 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
                  />
                </div>
              </div>
              <ManualStockPreview
                currentStock={selectedItem.currentStock}
                unit={selectedItem.unit}
                quantity={manualStockInput}
                direction={manualStockDirection}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handleApplyManualStock}
                  disabled={isSavingStock || isItemDetailLoading}
                  startIcon={
                    manualStockDirection === 'add' ? (
                      <PlusIcon className="size-4" />
                    ) : (
                      <RemoveRoundedIcon className="size-4" />
                    )
                  }
                >
                  {isSavingStock
                    ? 'Saving...'
                    : manualStockDirection === 'add'
                      ? 'Add stock'
                      : 'Deduct stock'}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setShowManualStockInput(false);
                    setManualStockDirection('add');
                    setManualStockInput('');
                    setManualAdjustmentDescription('');
                  }}
                  disabled={isSavingStock}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}

          {isItemDetailLoading ? (
            renderEmptyState('Loading item details...')
          ) : itemDetailError ? (
            renderEmptyState(itemDetailError)
          ) : selectedItem ? (
            <>
              <div className="space-y-3">
                {itemHistory.length === 0 ? (
                  renderEmptyState('No purchase history found for this item.')
                ) : (
                  <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800">
                    <div className="overflow-x-auto">
                      <Table>
                        <TableHeader className="bg-gray-50 dark:bg-gray-900/60">
                          <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                            <TableCell
                              isHeader
                              className="whitespace-nowrap px-4 py-3 sm:px-5"
                            >
                              Date
                            </TableCell>
                            <TableCell
                              isHeader
                              className="min-w-32 px-4 py-3 sm:px-5"
                            >
                              Description
                            </TableCell>
                            <TableCell
                              isHeader
                              className="whitespace-nowrap px-4 py-3 sm:px-5"
                            >
                              Qty
                            </TableCell>
                            <TableCell
                              isHeader
                              className="whitespace-nowrap px-4 py-3 sm:px-5"
                            >
                              Ending Stock
                            </TableCell>
                          </TableRow>
                        </TableHeader>
                        <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                          {historyPaged.slice.map((entry, index) => (
                            <TableRow
                              key={entry.id ?? `${entry.date}-${index}`}
                              className="bg-white dark:bg-transparent"
                            >
                              <TableCell className="whitespace-nowrap px-4 py-3 text-sm text-gray-600 dark:text-gray-300 sm:px-5">
                                {formatDateTimeForDisplay(entry.date)}
                              </TableCell>
                              <TableCell className="px-4 py-3 text-sm text-gray-800 dark:text-gray-100 sm:px-5">
                                {entry.description || 'History entry'}
                              </TableCell>
                              <TableCell className="whitespace-nowrap px-4 py-3 text-sm text-gray-600 dark:text-gray-300 sm:px-5">
                                {entry.qty !== '' ? entry.qty : '-'}
                              </TableCell>
                              <TableCell className="whitespace-nowrap px-4 py-3 text-sm text-gray-600 dark:text-gray-300 sm:px-5">
                                {entry.endingStock !== ''
                                  ? entry.endingStock
                                  : '-'}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                    <ClientTablePagination
                      page={historyPaged.safePage}
                      totalPages={historyPaged.totalPages}
                      totalItems={historyPaged.total}
                      pageSize={historyPageSize}
                      rangeFrom={historyPaged.rangeFrom}
                      rangeTo={historyPaged.rangeTo}
                      onPageChange={setHistoryPage}
                      onPageSizeChange={(size) => {
                        setHistoryPageSize(size);
                        setHistoryPage(1);
                      }}
                      disabled={isItemDetailLoading}
                      className="border-t border-gray-200 px-4 pb-4 pt-4 dark:border-gray-800 sm:px-5 sm:pb-5"
                    />
                  </div>
                )}
              </div>
            </>
          ) : (
            renderEmptyState('Select an item to inspect details.')
          )}
        </div>
      </Modal>
    </section>
  );
}
