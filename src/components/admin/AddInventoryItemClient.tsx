'use client';

import AppLoader from '@/components/common/AppLoader';
import {
  statusToggleButtonClass,
  statusToggleButtonKnobClass,
} from '@/components/common/StatusToggleControl';
import FlatpickrDateInput from '@/components/form/FlatpickrDateInput';
import Input from '@/components/form/input/InputField';
import InventoryNameSuggestionField from '@/components/form/InventoryNameSuggestionField';
import Label from '@/components/form/Label';
import SearchableSelect from '@/components/form/SearchableSelect';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { PlusIcon } from '@/icons';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import type {
  InventoryBrand,
  InventoryCategory,
  InventoryItem,
  InventorySubCategory,
} from '@/lib/inventory';
import {
  createInventoryBrand,
  createInventoryCategory,
  createInventoryItem,
  createInventorySubCategory,
  listInventoryBrands,
  listInventoryCategories,
  listInventoryItems,
  listInventorySubCategories,
} from '@/lib/inventory';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type ItemFormState = {
  sku: string;
  name: string;
  categoryId: string;
  subCategoryId: string;
  brandId: string;
  unit: string;
  alertEnabled: boolean;
  minStock: string;
  expiryDate: string;
};

type CategoryCreateFormState = { name: string };
type SubCategoryCreateFormState = { name: string; categoryId: string };
type BrandCreateFormState = { name: string };

const emptyItemForm: ItemFormState = {
  sku: '',
  name: '',
  categoryId: '',
  subCategoryId: '',
  brandId: '',
  unit: 'PCS',
  alertEnabled: false,
  minStock: '',
  expiryDate: '',
};

const emptyCategoryCreateForm: CategoryCreateFormState = { name: '' };
const emptySubCategoryCreateForm: SubCategoryCreateFormState = {
  name: '',
  categoryId: '',
};
const emptyBrandCreateForm: BrandCreateFormState = { name: '' };

const INVENTORY_UNIT_TYPES = ['PCS', 'KG', 'L'] as const;

const normalizeId = (value: unknown): string => {
  if (typeof value !== 'string') return '';
  return value.trim();
};

export default function AddInventoryItemClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [categories, setCategories] = useState<InventoryCategory[]>([]);
  const [subCategories, setSubCategories] = useState<InventorySubCategory[]>(
    [],
  );
  const [brands, setBrands] = useState<InventoryBrand[]>([]);
  const [isCreatingItem, setIsCreatingItem] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [isSubCategoryModalOpen, setIsSubCategoryModalOpen] = useState(false);
  const [isBrandModalOpen, setIsBrandModalOpen] = useState(false);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [isCreatingSubCategory, setIsCreatingSubCategory] = useState(false);
  const [isCreatingBrand, setIsCreatingBrand] = useState(false);
  const [existingItems, setExistingItems] = useState<InventoryItem[]>([]);
  const [isNameSuggestionsOpen, setIsNameSuggestionsOpen] = useState(false);
  const [lastSku, setLastSku] = useState<string>('');
  const [itemForm, setItemForm] = useState<ItemFormState>(emptyItemForm);
  const [categoryCreateForm, setCategoryCreateForm] =
    useState<CategoryCreateFormState>(emptyCategoryCreateForm);
  const [subCategoryCreateForm, setSubCategoryCreateForm] =
    useState<SubCategoryCreateFormState>(emptySubCategoryCreateForm);
  const [brandCreateForm, setBrandCreateForm] =
    useState<BrandCreateFormState>(emptyBrandCreateForm);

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
      toast.error('Invalid session scope. Please sign in again.');
      router.replace('/signin');
      return null;
    }

    return session;
  }, [router]);

  useEffect(() => {
    const initialize = async () => {
      const session = getScopedAdminSession();
      if (!session) {
        return;
      }

      setSessionReady(true);
      try {
        const [categoryList, subCategoryList, brandList, existingItems] =
          await Promise.all([
            listInventoryCategories(session.accessToken),
            listInventorySubCategories(session.accessToken),
            listInventoryBrands(session.accessToken),
            listInventoryItems(session.accessToken),
          ]);

        setCategories(categoryList);
        setSubCategories(subCategoryList);
        setBrands(brandList);
        setExistingItems(existingItems);

        const itemsWithSku = existingItems.filter(
          (item) => item.sku && item.sku.trim(),
        );
        if (itemsWithSku.length > 0) {
          itemsWithSku.sort((a, b) => {
            const dateA = new Date(a.createdAt || 0).getTime();
            const dateB = new Date(b.createdAt || 0).getTime();
            if (dateA !== dateB) return dateA - dateB;
            return (a.id || '').localeCompare(b.id || '');
          });
          const lastItem = itemsWithSku[itemsWithSku.length - 1];
          setLastSku(lastItem.sku || '');
        }

        setItemForm({
          sku: '',
          name: '',
          categoryId: '',
          subCategoryId: '',
          brandId: '',
          unit: 'PCS',
          alertEnabled: false,
          minStock: '',
          expiryDate: '',
        });
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Failed to load inventory data.',
        );
      }
    };

    void initialize();
  }, [getScopedAdminSession]);

  const filteredSubCategories = useMemo(() => {
    if (!itemForm.categoryId) return subCategories;
    return subCategories.filter(
      (subCategory) => subCategory.categoryId === itemForm.categoryId,
    );
  }, [itemForm.categoryId, subCategories]);

  const categorySelectOptions = useMemo(
    () =>
      categories.map((category) => ({
        value: category.id,
        label: category.name,
      })),
    [categories],
  );

  const categoryNameById = useMemo(
    () =>
      categories.reduce<Record<string, string>>((accumulator, category) => {
        accumulator[category.id] = category.name;
        return accumulator;
      }, {}),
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
    const pool = subCategoryCreateForm.categoryId
      ? subCategories.filter(
          (subCategory) =>
            subCategory.categoryId === subCategoryCreateForm.categoryId,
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
  }, [subCategories, subCategoryCreateForm.categoryId, categoryNameById]);

  const itemNameSuggestions = useMemo(() => {
    const query = itemForm.name.trim().toLowerCase();
    if (!query) return [];
    return existingItems
      .filter((item) => item.name.trim().toLowerCase().includes(query))
      .slice(0, 8);
  }, [existingItems, itemForm.name]);

  const hasExactNameMatch = useMemo(() => {
    const query = itemForm.name.trim().toLowerCase();
    if (!query) return false;
    return existingItems.some(
      (item) => item.name.trim().toLowerCase() === query,
    );
  }, [existingItems, itemForm.name]);

  const openCategoryModal = () => {
    setCategoryCreateForm(emptyCategoryCreateForm);
    setIsCategoryModalOpen(true);
  };

  const openSubCategoryModal = () => {
    setSubCategoryCreateForm({
      name: '',
      categoryId: itemForm.categoryId || categories[0]?.id || '',
    });
    setIsSubCategoryModalOpen(true);
  };

  const openBrandModal = () => {
    setBrandCreateForm(emptyBrandCreateForm);
    setIsBrandModalOpen(true);
  };

  const handleCreateCategory = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const name = categoryCreateForm.name.trim();
    if (!name) {
      toast.error('Category name is required.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsCreatingCategory(true);
    try {
      const created = await createInventoryCategory(session.accessToken, {
        name,
      });
      setCategories((current) => [...current, created]);
      setItemForm((current) => ({
        ...current,
        categoryId: created.id,
        subCategoryId: '',
      }));
      setIsCategoryModalOpen(false);
      toast.success('Category created.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create category.',
      );
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleCreateSubCategory = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const name = subCategoryCreateForm.name.trim();
    if (!name) {
      toast.error('Sub-category name is required.');
      return;
    }

    if (!subCategoryCreateForm.categoryId) {
      toast.error('Category is required.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsCreatingSubCategory(true);
    try {
      const created = await createInventorySubCategory(session.accessToken, {
        name,
        categoryId: subCategoryCreateForm.categoryId,
      });
      setSubCategories((current) => [...current, created]);
      setItemForm((current) => ({
        ...current,
        categoryId: created.categoryId || current.categoryId,
        subCategoryId: created.id,
      }));
      setIsSubCategoryModalOpen(false);
      toast.success('Sub-category created.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create sub-category.',
      );
    } finally {
      setIsCreatingSubCategory(false);
    }
  };

  const handleCreateBrand = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = brandCreateForm.name.trim();
    if (!name) {
      toast.error('Brand name is required.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsCreatingBrand(true);
    try {
      const created = await createInventoryBrand(session.accessToken, { name });
      setBrands((current) => [...current, created]);
      setItemForm((current) => ({ ...current, brandId: created.id }));
      setIsBrandModalOpen(false);
      toast.success('Brand created.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create brand.',
      );
    } finally {
      setIsCreatingBrand(false);
    }
  };

  const handleItemSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedSku = itemForm.sku.trim();
    const trimmedName = itemForm.name.trim();
    const trimmedUnit = itemForm.unit.trim();
    const trimmedMinStock = itemForm.minStock.trim();
    const trimmedExpiryDate = itemForm.expiryDate.trim();
    const normalizedCategoryId = normalizeId(itemForm.categoryId);
    const normalizedSubCategoryId = normalizeId(itemForm.subCategoryId);
    const normalizedBrandId = normalizeId(itemForm.brandId);

    if (!trimmedSku) {
      toast.error('SKU is required.');
      return;
    }

    if (!trimmedName) {
      toast.error('Item name is required.');
      return;
    }

    if (!normalizedCategoryId) {
      toast.error('Category is required.');
      return;
    }

    const categoryExists = categories.some(
      (category) => category.id === normalizedCategoryId,
    );
    if (!categoryExists) {
      toast.error('Selected category is invalid. Please select again.');
      return;
    }

    if (normalizedBrandId) {
      const brandExists = brands.some(
        (brand) => brand.id === normalizedBrandId,
      );
      if (!brandExists) {
        toast.error('Selected brand is invalid. Please select again.');
        return;
      }
    }

    if (normalizedSubCategoryId) {
      const subCategoryExists = subCategories.some(
        (subCategory) => subCategory.id === normalizedSubCategoryId,
      );
      if (!subCategoryExists) {
        toast.error('Selected sub-category is invalid.');
        return;
      }

      if (normalizedCategoryId) {
        const matchesCategory = subCategories.some(
          (subCategory) =>
            subCategory.id === normalizedSubCategoryId &&
            subCategory.categoryId === normalizedCategoryId,
        );
        if (!matchesCategory) {
          toast.error(
            'Selected sub-category is invalid for the chosen category.',
          );
          return;
        }
      }
    }

    if (!trimmedUnit) {
      toast.error('Unit is required.');
      return;
    }

    let normalizedMinStock: number | null = null;
    if (trimmedMinStock) {
      const parsedMinStock = Number.parseFloat(trimmedMinStock);
      if (!Number.isFinite(parsedMinStock) || parsedMinStock < 0) {
        toast.error(
          'Minimum stock must be a valid number greater than or equal to 0.',
        );
        return;
      }
      normalizedMinStock = parsedMinStock;
    }

    if (itemForm.alertEnabled && normalizedMinStock === null) {
      toast.error('Min stock is required when low-stock alert is enabled.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsCreatingItem(true);
    try {
      await createInventoryItem(session.accessToken, {
        sku: trimmedSku,
        name: trimmedName,
        ...(normalizedCategoryId ? { categoryId: normalizedCategoryId } : {}),
        ...(normalizedSubCategoryId
          ? { subCategoryId: normalizedSubCategoryId }
          : {}),
        ...(normalizedBrandId ? { brandId: normalizedBrandId } : {}),
        unit: trimmedUnit,
        alertEnabled: itemForm.alertEnabled,
        ...(normalizedMinStock !== null
          ? { minStock: normalizedMinStock }
          : {}),
        ...(trimmedExpiryDate ? { expiryDate: trimmedExpiryDate } : {}),
      });

      toast.success('Inventory item created successfully.');
      router.push('/manage-inventory/items');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to create inventory item.';
      toast.error(message);
    } finally {
      setIsCreatingItem(false);
    }
  };

  const selectClass =
    'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';
  const inputClass =
    'h-11 rounded-lg border-gray-300 bg-transparent text-sm text-gray-800 placeholder:text-gray-400 focus:border-brand-300 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-gray-500';
  const fieldLabelClass =
    'mb-2 block text-sm font-medium text-gray-700 dark:text-gray-300';

  if (!sessionReady) {
    return <AppLoader message="Loading inventory form..." />;
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="mb-6 border-b border-gray-200 pb-5 dark:border-gray-800">
        <div>
          <button
            type="button"
            onClick={() => router.back()}
            className="mb-4 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-600 transition hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
          >
            <span aria-hidden="true">←</span>
            <span>Back</span>
          </button>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Add Inventory Item
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-gray-500 dark:text-gray-400">
            Create a new tracked inventory item for your restaurant.
          </p>
        </div>
      </div>

      <div className="w-full">
        <form
          className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-gray-900/40 sm:p-6"
          onSubmit={handleItemSave}
        >
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-6">
            <div>
              <Label htmlFor="item-sku" className={fieldLabelClass}>
                SKU <span className="text-red-500">*</span>
              </Label>
              <Input
                id="item-sku"
                type="text"
                value={itemForm.sku}
                onChange={(event) =>
                  setItemForm((current) => ({
                    ...current,
                    sku: event.target.value,
                  }))
                }
                placeholder="Enter custom SKU (e.g. ITEM-001)"
                className={inputClass}
                required
              />
              {lastSku && (
                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                  Last SKU:{' '}
                  <span className="font-semibold text-gray-700 dark:text-gray-200">
                    {lastSku}
                  </span>
                </p>
              )}
            </div>

            <div>
              <Label htmlFor="item-name" className={fieldLabelClass}>
                Name <span className="text-red-500">*</span>
              </Label>
              <div className="relative">
                <Input
                  id="item-name"
                  type="text"
                  autoComplete="off"
                  value={itemForm.name}
                  onFocus={() => setIsNameSuggestionsOpen(true)}
                  onBlur={() => {
                    window.setTimeout(
                      () => setIsNameSuggestionsOpen(false),
                      120,
                    );
                  }}
                  onChange={(event) => {
                    setItemForm((current) => ({
                      ...current,
                      name: event.target.value,
                    }));
                    setIsNameSuggestionsOpen(true);
                  }}
                  placeholder="Enter inventory item name"
                  className={inputClass}
                  required
                />
                {isNameSuggestionsOpen && itemForm.name.trim() ? (
                  <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
                    {itemNameSuggestions.length > 0 ? (
                      <div className="max-h-64 overflow-y-auto py-1">
                        {itemNameSuggestions.map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                            onMouseDown={(event) => {
                              event.preventDefault();
                              setItemForm((current) => ({
                                ...current,
                                name: item.name,
                              }));
                              setIsNameSuggestionsOpen(false);
                            }}
                          >
                            <span className="truncate">
                              {item.sku ? `${item.sku} - ` : ''}
                              {item.name}
                            </span>
                            <span className="ml-3 shrink-0 text-xs text-gray-400">
                              {item.unit}
                            </span>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <div className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400">
                        No matching inventory item names found.
                      </div>
                    )}
                  </div>
                ) : null}
              </div>
              {hasExactNameMatch ? (
                <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">
                  An item with this name already exists.
                </p>
              ) : null}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-6 xl:grid-cols-3">
            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <Label
                  htmlFor="item-category"
                  className="mb-0 text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  Category <span className="text-red-500">*</span>
                </Label>
                <button
                  type="button"
                  onClick={openCategoryModal}
                  aria-label="Add category"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
                >
                  <PlusIcon className="size-4" />
                </button>
              </div>
              <div>
                <select
                  id="item-category"
                  value={itemForm.categoryId}
                  onChange={(event) => {
                    const nextCategoryId = event.target.value;
                    setItemForm((current) => {
                      if (!nextCategoryId) {
                        return {
                          ...current,
                          categoryId: '',
                          subCategoryId: '',
                        };
                      }
                      const subCategoryStillValid =
                        !current.subCategoryId ||
                        subCategories.some(
                          (subCategory) =>
                            subCategory.id === current.subCategoryId &&
                            subCategory.categoryId === nextCategoryId,
                        );
                      return {
                        ...current,
                        categoryId: nextCategoryId,
                        subCategoryId: subCategoryStillValid
                          ? current.subCategoryId
                          : '',
                      };
                    });
                  }}
                  className={selectClass}
                  required
                >
                  <option value="">Select category</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <Label
                  htmlFor="item-sub-category"
                  className="mb-0 text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  Sub-category
                </Label>
                <button
                  type="button"
                  onClick={openSubCategoryModal}
                  aria-label="Add sub-category"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
                >
                  <PlusIcon className="size-4" />
                </button>
              </div>
              <div>
                <select
                  id="item-sub-category"
                  value={itemForm.subCategoryId}
                  onChange={(event) => {
                    const nextSubCategoryId = event.target.value;
                    setItemForm((current) => {
                      if (!nextSubCategoryId) {
                        return { ...current, subCategoryId: '' };
                      }
                      const selectedSubCategory = subCategories.find(
                        (subCategory) => subCategory.id === nextSubCategoryId,
                      );
                      return {
                        ...current,
                        subCategoryId: nextSubCategoryId,
                        categoryId:
                          selectedSubCategory?.categoryId ?? current.categoryId,
                      };
                    });
                  }}
                  className={selectClass}
                >
                  <option value="">No sub-category</option>
                  {filteredSubCategories.map((subCategory) => (
                    <option key={subCategory.id} value={subCategory.id}>
                      {subCategory.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <Label
                  htmlFor="item-brand"
                  className="mb-0 text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  Brand
                </Label>
                <button
                  type="button"
                  onClick={openBrandModal}
                  aria-label="Add brand"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
                >
                  <PlusIcon className="size-4" />
                </button>
              </div>
              <div>
                <select
                  id="item-brand"
                  value={itemForm.brandId}
                  onChange={(event) =>
                    setItemForm((current) => ({
                      ...current,
                      brandId: event.target.value,
                    }))
                  }
                  className={selectClass}
                >
                  <option value="">No brand</option>
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-6">
            <div>
              <Label htmlFor="item-unit" className={fieldLabelClass}>
                Type <span className="text-red-500">*</span>
              </Label>
              <select
                id="item-unit"
                value={itemForm.unit}
                onChange={(event) =>
                  setItemForm((current) => ({
                    ...current,
                    unit: event.target.value,
                  }))
                }
                className={selectClass}
                required
              >
                {INVENTORY_UNIT_TYPES.map((unit) => (
                  <option key={unit} value={unit}>
                    {unit}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="item-min-stock" className={fieldLabelClass}>
                Min stock{' '}
                {itemForm.alertEnabled ? (
                  <span className="text-red-500">*</span>
                ) : null}
              </Label>
              <Input
                id="item-min-stock"
                type="text"
                inputMode="decimal"
                value={itemForm.minStock}
                onChange={(event) =>
                  setItemForm((current) => ({
                    ...current,
                    minStock: event.target.value,
                  }))
                }
                placeholder="Enter low-stock threshold"
                className={inputClass}
                required={itemForm.alertEnabled}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 md:gap-6">
            <div>
              <Label htmlFor="item-alert-enabled" className={fieldLabelClass}>
                Low-stock alert <span className="text-red-500">*</span>
              </Label>
              <button
                id="item-alert-enabled"
                type="button"
                role="switch"
                aria-checked={itemForm.alertEnabled}
                onClick={() =>
                  setItemForm((current) => ({
                    ...current,
                    alertEnabled: !current.alertEnabled,
                  }))
                }
                className="flex h-11 w-full items-center justify-between rounded-lg border border-gray-300 px-4 text-left dark:border-gray-700"
              >
                <span className="text-sm text-gray-700 dark:text-gray-300">
                  Enable alert when stock is low
                </span>
                <span
                  className={statusToggleButtonClass(itemForm.alertEnabled)}
                  aria-hidden="true"
                >
                  <span
                    className={statusToggleButtonKnobClass(
                      itemForm.alertEnabled,
                    )}
                  />
                </span>
              </button>
            </div>
            <div>
              <Label className={fieldLabelClass}>Expiry date</Label>
              <FlatpickrDateInput
                label="Expiry date"
                hideLabel
                value={itemForm.expiryDate}
                onChange={(dateStr) =>
                  setItemForm((current) => ({
                    ...current,
                    expiryDate: dateStr,
                  }))
                }
              />
            </div>
          </div>

          <div className="flex flex-col-reverse items-stretch justify-end gap-3 border-t border-gray-200 pt-6 dark:border-gray-800 sm:flex-row sm:items-center">
            <Button
              type="button"
              size="md"
              variant="outline"
              onClick={() => router.back()}
              className="rounded-xl px-6 py-3"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="md"
              disabled={isCreatingItem}
              className="rounded-xl px-7 py-3"
            >
              {isCreatingItem ? 'Saving...' : 'Save Item'}
            </Button>
          </div>
        </form>
      </div>

      <Modal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Add Category
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a category without leaving this page.
            </p>
          </div>

          <form className="space-y-3" onSubmit={handleCreateCategory}>
            <div>
              <Label htmlFor="new-category-name">Name</Label>
              <InventoryNameSuggestionField
                id="new-category-name"
                value={categoryCreateForm.name}
                onChange={(name) => setCategoryCreateForm({ name })}
                suggestions={categoryNameSuggestions}
                placeholder="Vegetables"
                className={inputClass}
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
                onClick={() => setIsCategoryModalOpen(false)}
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
        isOpen={isSubCategoryModalOpen}
        onClose={() => setIsSubCategoryModalOpen(false)}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-80 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Add Sub-category
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a sub-category and link it to a category.
            </p>
          </div>

          <form className="space-y-3" onSubmit={handleCreateSubCategory}>
            <div>
              <Label htmlFor="new-sub-category-category">Category</Label>
              <SearchableSelect
                id="new-sub-category-category"
                options={categorySelectOptions}
                value={subCategoryCreateForm.categoryId}
                onChange={(value) =>
                  setSubCategoryCreateForm((current) => ({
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
              <Label htmlFor="new-sub-category-name">Name</Label>
              <InventoryNameSuggestionField
                id="new-sub-category-name"
                value={subCategoryCreateForm.name}
                onChange={(name) =>
                  setSubCategoryCreateForm((current) => ({
                    ...current,
                    name,
                  }))
                }
                suggestions={subCategoryNameSuggestions}
                placeholder="Leafy"
                className={inputClass}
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
                onClick={() => setIsSubCategoryModalOpen(false)}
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
        onClose={() => setIsBrandModalOpen(false)}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Add Brand
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a brand without leaving this page.
            </p>
          </div>

          <form className="space-y-3" onSubmit={handleCreateBrand}>
            <div>
              <Label htmlFor="new-brand-name">Name</Label>
              <InventoryNameSuggestionField
                id="new-brand-name"
                value={brandCreateForm.name}
                onChange={(name) => setBrandCreateForm({ name })}
                suggestions={brandNameSuggestions}
                placeholder="FreshCo"
                className={inputClass}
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
                onClick={() => setIsBrandModalOpen(false)}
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
    </section>
  );
}
