'use client';

import AppLoader from '@/components/common/AppLoader';
import {
  statusToggleButtonClass,
  statusToggleButtonKnobClass,
} from '@/components/common/StatusToggleControl';
import Input from '@/components/form/input/InputField';
import InventoryNameSuggestionField from '@/components/form/InventoryNameSuggestionField';
import Label from '@/components/form/Label';
import SearchableSelect from '@/components/form/SearchableSelect';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { formatMoney, formatVariantCategoryLabel } from '@/lib/format';
import type { CreateMenuItemPayload, MenuType } from '@/lib/menu';
import { resolveLastSku, suggestNextSku } from '@/lib/sku/suggest-next-sku';
import {
  createMenuAddon,
  createMenuCategory,
  createMenuItem,
  createMenuVariant,
  listMenuAddons,
  listMenuCategories,
  listMenuItems,
  listMenuVariants,
} from '@/lib/menu';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';

const formatVariantOptionLabel = (categoryLabel: string, name: string) =>
  `${formatVariantCategoryLabel(categoryLabel)}: ${name}`;

type CategoryOption = { id: string; name: string; status: boolean };
type VariantOption = { id: string; name: string; categoryLabel: string };
type AddonOption = { id: string; name: string };
type MenuItemNameOption = { id: string; name: string; categoryId: string };

type VariantRow = {
  rowKey: string;
  variantId: string;
  label: string;
  price: number;
  status: boolean;
};
type AddonRow = {
  rowKey: string;
  addonId: string;
  label: string;
  price: number;
};

const sortSelectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const DECIMAL_INPUT_RE = /^\d*\.?\d{0,2}$/;

const getValue = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return '';
};

const getBool = (record: Record<string, unknown>, keys: string[]): boolean => {
  for (const key of keys) {
    const v = record[key];
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === 1) return true;
    if (v === 'false' || v === 0) return false;
  }
  return true;
};

const normalizeCategories = (raw: unknown[]): CategoryOption[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((row) => {
      const id = getValue(row, ['id', 'categoryId']);
      if (!id) return null;
      const name = getValue(row, ['name', 'categoryName']) || '—';
      const status = getBool(row, ['status', 'active', 'isActive']);
      return { id, name, status };
    })
    .filter((c): c is CategoryOption => c !== null);

const normalizeVariants = (raw: unknown[]): VariantOption[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((row) => {
      const id = getValue(row, ['id', 'variantId']);
      if (!id) return null;
      const name = getValue(row, ['name', 'variantName']) || '—';
      const cat = getValue(row, [
        'variantCategory',
        'category',
        'variant_category',
      ]);
      return { id, name, categoryLabel: cat || 'SIZE' };
    })
    .filter((v): v is VariantOption => v !== null);

const normalizeAddons = (raw: unknown[]): AddonOption[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((row) => {
      const id = getValue(row, ['id', 'addonId']);
      if (!id) return null;
      const name = getValue(row, ['name', 'addonName']) || '—';
      return { id, name };
    })
    .filter((a): a is AddonOption => a !== null);

const normalizeMenuItemNames = (raw: unknown[]): MenuItemNameOption[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((row) => {
      const id = getValue(row, ['id', 'menuItemId', 'itemId']);
      if (!id) return null;
      const name = getValue(row, ['name', 'title', 'itemName']) || '—';
      let categoryId = getValue(row, [
        'categoryId',
        'menuCategoryId',
        'category_id',
      ]);
      const nestedCategory = row.category;
      if (
        !categoryId &&
        nestedCategory &&
        typeof nestedCategory === 'object' &&
        !Array.isArray(nestedCategory)
      ) {
        categoryId = getValue(nestedCategory as Record<string, unknown>, [
          'id',
          'categoryId',
        ]);
      }
      return { id, name, categoryId };
    })
    .filter((item): item is MenuItemNameOption => item !== null);

const newRowKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now());

/** Menu variants in this product are always grouped under the SIZE category. */
const VARIANT_CATEGORY_SIZE = 'SIZE';

const toggleSwitchClass = statusToggleButtonClass;
const toggleKnobClass = statusToggleButtonKnobClass;

export default function MenuItemAddClient() {
  const router = useRouter();
  const [formLoaded, setFormLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [addons, setAddons] = useState<AddonOption[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemNameOption[]>([]);

  const [menuSku, setMenuSku] = useState('');
  const [menuName, setMenuName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [typeDineIn, setTypeDineIn] = useState(true);
  const [typeTakeaway, setTypeTakeaway] = useState(true);
  const [kotEnabled, setKotEnabled] = useState(false);
  const [menuImageFile, setMenuImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageDragActive, setImageDragActive] = useState(false);
  const imageDragDepth = useRef(0);

  const [variantDraftId, setVariantDraftId] = useState('');
  const [variantDraftPrice, setVariantDraftPrice] = useState('');
  const [variantRows, setVariantRows] = useState<VariantRow[]>([]);

  const [addonDraftId, setAddonDraftId] = useState('');
  const [addonDraftPrice, setAddonDraftPrice] = useState('');
  const [addonRows, setAddonRows] = useState<AddonRow[]>([]);

  const [categoryModalOpen, setCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [variantModalOpen, setVariantModalOpen] = useState(false);
  const [newVariantName, setNewVariantName] = useState('');
  const [creatingVariant, setCreatingVariant] = useState(false);
  const [addonModalOpen, setAddonModalOpen] = useState(false);
  const [newAddonName, setNewAddonName] = useState('');
  const [creatingAddon, setCreatingAddon] = useState(false);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.status),
    [categories],
  );

  const categorySelectOptions = useMemo(
    () =>
      activeCategories.map((category) => ({
        value: category.id,
        label: category.name,
      })),
    [activeCategories],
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

  const variantNameSuggestions = useMemo(
    () =>
      variants.map((variant) => ({
        id: variant.id,
        name: variant.name,
        hint: formatVariantCategoryLabel(variant.categoryLabel),
      })),
    [variants],
  );

  const addonNameSuggestions = useMemo(
    () =>
      addons.map((addon) => ({
        id: addon.id,
        name: addon.name,
      })),
    [addons],
  );

  const menuItemNameSuggestions = useMemo(
    () =>
      menuItems.map((item) => ({
        id: item.id,
        name: item.name,
        hint: categoryNameById[item.categoryId] || undefined,
      })),
    [categoryNameById, menuItems],
  );

  const loadData = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;
    try {
      const [cats, vars, adds, items] = await Promise.all([
        listMenuCategories(session.accessToken),
        listMenuVariants(session.accessToken),
        listMenuAddons(session.accessToken),
        listMenuItems(session.accessToken),
      ]);
      setCategories(normalizeCategories(cats as unknown[]));
      setVariants(normalizeVariants(vars as unknown[]));
      setAddons(normalizeAddons(adds as unknown[]));
      setMenuItems(normalizeMenuItemNames(items as unknown[]));

      const itemsList = (items || []) as Array<{
        id?: string;
        sku?: string;
        createdAt?: string;
      }>;
      const last = resolveLastSku(itemsList);
      setMenuSku(suggestNextSku(last));

      setFormLoaded(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to load form data.');
    }
  }, []);

  useEffect(() => {
    const session = getAuthSession();
    if (!session) {
      router.replace('/signin');
      return;
    }
    if (session.user.role !== 'admin') {
      router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
      return;
    }
    // Schedule loader asynchronously to avoid synchronous setState inside effect.
    Promise.resolve().then(() => void loadData());
  }, [router, loadData]);

  useEffect(() => {
    return () => {
      if (imagePreview?.startsWith('blob:')) {
        URL.revokeObjectURL(imagePreview);
      }
    };
  }, [imagePreview]);

  const onImageFile = (file: File | null) => {
    if (imagePreview?.startsWith('blob:')) {
      URL.revokeObjectURL(imagePreview);
    }
    if (!file) {
      setMenuImageFile(null);
      setImagePreview(null);
      return;
    }
    if (!file.type.startsWith('image/')) {
      toast.error('Choose an image file.');
      return;
    }
    setMenuImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  };

  const onImageDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    imageDragDepth.current += 1;
    setImageDragActive(true);
  };

  const onImageDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    imageDragDepth.current -= 1;
    if (imageDragDepth.current <= 0) {
      imageDragDepth.current = 0;
      setImageDragActive(false);
    }
  };

  const onImageDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const onImageDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    imageDragDepth.current = 0;
    setImageDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) onImageFile(file);
  };

  const addVariantRow = () => {
    if (!variantDraftId) {
      toast.error('Select the default variant.');
      return;
    }
    if (!variantDraftPrice.trim()) {
      toast.error('Variant price is required.');
      return;
    }
    const price = Number(variantDraftPrice);
    if (!Number.isFinite(price) || price < 0) {
      toast.error('Enter a valid variant price.');
      return;
    }
    if (variantRows.some((r) => r.variantId === variantDraftId)) {
      toast.error('That variant is already added.');
      return;
    }
    const v = variants.find((x) => x.id === variantDraftId);
    setVariantRows((prev) => [
      ...prev,
      {
        rowKey: newRowKey(),
        variantId: variantDraftId,
        label: v
          ? formatVariantOptionLabel(v.categoryLabel, v.name)
          : variantDraftId,
        price,
        status: true,
      },
    ]);
    setVariantDraftId('');
    setVariantDraftPrice('');
  };

  const addAddonRow = () => {
    if (!addonDraftId) {
      toast.error('Select an add-on.');
      return;
    }
    if (!addonDraftPrice.trim()) {
      toast.error('Add-on price is required.');
      return;
    }
    const price = Number(addonDraftPrice);
    if (!Number.isFinite(price) || price < 0) {
      toast.error('Enter a valid add-on price.');
      return;
    }
    if (addonRows.some((r) => r.addonId === addonDraftId)) {
      toast.error('That add-on is already added.');
      return;
    }
    const selectedAddon = addons.find((x) => x.id === addonDraftId);
    setAddonRows((prev) => [
      ...prev,
      {
        rowKey: newRowKey(),
        addonId: addonDraftId,
        label: selectedAddon?.name ?? addonDraftId,
        price,
      },
    ]);
    setAddonDraftId('');
    setAddonDraftPrice('');
  };

  const submitNewCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newCategoryName.trim();
    if (!name) {
      toast.error('Category name is required.');
      return;
    }
    const session = getAuthSession();
    if (!session) return;
    setCreatingCategory(true);
    try {
      await createMenuCategory(session.accessToken, { name, status: true });
      toast.success('Category created.');
      setNewCategoryName('');
      setCategoryModalOpen(false);
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create category.',
      );
    } finally {
      setCreatingCategory(false);
    }
  };

  const submitNewVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newVariantName.trim();
    if (!name) {
      toast.error('Variant name is required.');
      return;
    }
    const session = getAuthSession();
    if (!session) return;
    setCreatingVariant(true);
    try {
      await createMenuVariant(session.accessToken, {
        name,
        variantCategory: VARIANT_CATEGORY_SIZE,
      });
      toast.success('Variant created.');
      setNewVariantName('');
      setVariantModalOpen(false);
      const refreshedVariants = normalizeVariants(
        (await listMenuVariants(session.accessToken)) as unknown[],
      );
      setVariants(refreshedVariants);
      const created = [...refreshedVariants]
        .reverse()
        .find((v) => v.name.toLowerCase() === name.toLowerCase());
      if (created) setVariantDraftId(created.id);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create variant.',
      );
    } finally {
      setCreatingVariant(false);
    }
  };

  const submitNewAddon = async (e: React.FormEvent) => {
    e.preventDefault();
    const name = newAddonName.trim();
    if (!name) {
      toast.error('Add-on name is required.');
      return;
    }
    const session = getAuthSession();
    if (!session) return;
    setCreatingAddon(true);
    try {
      await createMenuAddon(session.accessToken, { name });
      toast.success('Add-on created.');
      setNewAddonName('');
      setAddonModalOpen(false);
      const refreshedAddons = normalizeAddons(
        (await listMenuAddons(session.accessToken)) as unknown[],
      );
      setAddons(refreshedAddons);
      const created = [...refreshedAddons]
        .reverse()
        .find((a) => a.name.toLowerCase() === name.toLowerCase());
      if (created) setAddonDraftId(created.id);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create add-on.',
      );
    } finally {
      setCreatingAddon(false);
    }
  };

  const handleCancel = () => {
    router.push('/manage-menu/list');
  };

  const saveMenuItem = async (rows: VariantRow[]) => {
    const normalizedMenuSku = menuSku.trim();
    if (!normalizedMenuSku) {
      toast.error('Menu SKU is required.');
      return;
    }
    const name = menuName.trim();
    if (!name) {
      toast.error('Menu name is required.');
      return;
    }
    if (!categoryId) {
      toast.error('Menu category is required.');
      return;
    }
    if (!typeDineIn && !typeTakeaway) {
      toast.error('Select at least one menu type.');
      return;
    }

    const menuType: MenuType[] = [];
    if (typeDineIn) menuType.push('DINEIN');
    if (typeTakeaway) menuType.push('TAKE_AWAY');

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }

    const payload: CreateMenuItemPayload = {
      sku: normalizedMenuSku,
      name,
      categoryId,
      menuType,
      kotEnabled,
      cost: 0,
      status: true,
      varients: rows.map((row) => ({
        id: row.variantId,
        varientPrice: row.price,
        status: row.status,
      })),
      addons:
        addonRows.length > 0
          ? addonRows.map((r) => ({ id: r.addonId, addonsPrice: r.price }))
          : undefined,
    };

    setSaving(true);
    try {
      await createMenuItem(
        session.accessToken,
        payload,
        menuImageFile ?? undefined,
      );
      toast.success('Menu item created.');
      router.push('/manage-menu/list');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create menu item.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (variantRows.length === 0) {
      toast.error('Select the default variant.');
      return;
    }
    await saveMenuItem(variantRows);
  };

  if (!formLoaded) {
    return <AppLoader message="Loading menu item form..." />;
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-10 lg:items-start">
        <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-white/3 lg:col-span-7">
          <h1 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Add Menu Item
          </h1>
          <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
            <div>
              <Label>
                Menu SKU <span className="text-red-500">*</span>
              </Label>
              <Input
                value={menuSku}
                onChange={(e) => setMenuSku(e.target.value)}
                placeholder="Enter custom SKU"
                required
              />
            </div>

            <div>
              <Label>
                Menu Name <span className="text-red-500">*</span>
              </Label>
              <InventoryNameSuggestionField
                id="menu-item-name"
                value={menuName}
                onChange={setMenuName}
                suggestions={menuItemNameSuggestions}
                placeholder="Name"
                emptyMessage="No matching menu item names found."
                duplicateMessage="A menu item with this name already exists."
              />
            </div>

            <div>
              <Label>
                Menu Category <span className="text-red-500">*</span>
              </Label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="sm:min-w-0 sm:flex-1">
                  <SearchableSelect
                    id="menu-item-category"
                    options={categorySelectOptions}
                    value={categoryId}
                    onChange={setCategoryId}
                    placeholder="Select category"
                    searchPlaceholder="Search categories..."
                    emptyMessage="No categories found."
                    disabled={categorySelectOptions.length === 0}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCategoryModalOpen(true)}
                >
                  Add new category
                </Button>
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
                Menu Type <span className="text-red-500">*</span>
              </span>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-3 dark:border-gray-700">
                  <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                    Dine-In
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={typeDineIn}
                    onClick={() => setTypeDineIn((v) => !v)}
                    className={toggleSwitchClass(typeDineIn)}
                  >
                    <span className={toggleKnobClass(typeDineIn)} />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-3 dark:border-gray-700">
                  <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                    Takeaway
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={typeTakeaway}
                    onClick={() => setTypeTakeaway((v) => !v)}
                    className={toggleSwitchClass(typeTakeaway)}
                  >
                    <span className={toggleKnobClass(typeTakeaway)} />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-3 dark:border-gray-700">
                  <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                    Is KOT enabled <span className="text-red-500">*</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={kotEnabled}
                    onClick={() => setKotEnabled((v) => !v)}
                    className={toggleSwitchClass(kotEnabled)}
                  >
                    <span className={toggleKnobClass(kotEnabled)} />
                  </button>
                </div>
              </div>
            </div>

            <div>
              <Label>Menu Image</Label>
              <div
                onDragEnter={onImageDragEnter}
                onDragLeave={onImageDragLeave}
                onDragOver={onImageDragOver}
                onDrop={onImageDrop}
                className={`mt-1 rounded-xl border-2 border-dashed transition-colors ${
                  imageDragActive
                    ? 'border-brand-500 bg-brand-50/80 dark:bg-brand-500/10'
                    : 'border-gray-300 bg-gray-50/80 dark:border-gray-600 dark:bg-gray-900/40'
                }`}
              >
                <input
                  id="menu-image-file"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    onImageFile(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
                <label
                  htmlFor="menu-image-file"
                  className="flex min-h-35 cursor-pointer flex-col items-center justify-center gap-2 px-3 py-8 text-center"
                >
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-200">
                    Drag and drop an image here
                  </span>
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    or click to browse
                  </span>
                  <span className="mt-1 rounded-lg bg-brand-500 px-3 py-1.5 text-xs font-medium text-white">
                    Choose file
                  </span>
                </label>
              </div>
              {imagePreview ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={imagePreview}
                  alt=""
                  className="mt-3 h-32 max-w-xs rounded-lg border border-gray-200 object-contain dark:border-gray-700"
                />
              ) : null}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>
                  Variants <span className="text-red-500">*</span>
                </Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setVariantModalOpen(true)}
                >
                  + Create Variant
                </Button>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                <select
                  value={variantDraftId}
                  onChange={(e) => setVariantDraftId(e.target.value)}
                  className={sortSelectClass + ' sm:min-w-48 sm:flex-1'}
                >
                  <option value="">Select Variant</option>
                  {variants.map((v) => (
                    <option key={v.id} value={v.id}>
                      {formatVariantOptionLabel(v.categoryLabel, v.name)}
                    </option>
                  ))}
                </select>
                <Input
                  type="text"
                  inputMode="decimal"
                  pattern="^\\d*\\.?\\d{0,2}$"
                  value={variantDraftPrice}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next === '' || DECIMAL_INPUT_RE.test(next)) {
                      setVariantDraftPrice(next);
                    }
                  }}
                  placeholder="Variant Price"
                  className="sm:max-w-40"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addVariantRow}
                >
                  Add variant
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>Addons</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setAddonModalOpen(true)}
                >
                  + Create Add-on
                </Button>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
                <select
                  value={addonDraftId}
                  onChange={(e) => setAddonDraftId(e.target.value)}
                  className={sortSelectClass + ' sm:min-w-48 sm:flex-1'}
                >
                  <option value="">Select Addons</option>
                  {addons.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                <Input
                  type="text"
                  inputMode="decimal"
                  pattern="^\\d*\\.?\\d{0,2}$"
                  value={addonDraftPrice}
                  onChange={(e) => {
                    const next = e.target.value;
                    if (next === '' || DECIMAL_INPUT_RE.test(next)) {
                      setAddonDraftPrice(next);
                    }
                  }}
                  placeholder="Addons Price"
                  className="sm:max-w-40"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={addAddonRow}
                >
                  Add addon
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-3 border-t border-gray-200 pt-6 dark:border-gray-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCancel}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving}>
                {saving ? 'Saving...' : 'Add Menu'}
              </Button>
            </div>
          </form>
        </section>

        <aside className="flex w-full min-w-0 flex-col gap-6 lg:col-span-3">
          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-white/3">
            <h2 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Variants
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead>
                  <tr className="text-gray-500 dark:text-gray-400">
                    <th className="pb-2 pr-2 font-medium">Variant</th>
                    <th className="pb-2 pr-2 font-medium">Price</th>
                    <th className="pb-2 pr-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {variantRows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-3 text-gray-500">
                        No variants yet.
                      </td>
                    </tr>
                  ) : (
                    variantRows.map((r) => (
                      <tr key={r.rowKey}>
                        <td className="py-2 pr-2 text-gray-800 dark:text-gray-200">
                          {r.label}
                        </td>
                        <td className="py-2 pr-2 text-gray-800 dark:text-gray-200">
                          {formatMoney(r.price)}
                        </td>
                        <td className="py-2 pr-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={r.status}
                            aria-label={`${r.label} is ${r.status ? 'active' : 'inactive'}`}
                            onClick={() =>
                              setVariantRows((prev) =>
                                prev.map((row) =>
                                  row.rowKey === r.rowKey
                                    ? { ...row, status: !row.status }
                                    : row,
                                ),
                              )
                            }
                            className={toggleSwitchClass(r.status)}
                          >
                            <span className={toggleKnobClass(r.status)} />
                          </button>
                        </td>
                        <td className="py-2">
                          <button
                            type="button"
                            className="text-sm text-red-600 hover:underline dark:text-red-400"
                            onClick={() =>
                              setVariantRows((prev) =>
                                prev.filter((x) => x.rowKey !== r.rowKey),
                              )
                            }
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 w-full"
              onClick={() => setVariantRows([])}
            >
              Clear Variants
            </Button>
          </div>

          <div className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-white/3">
            <h2 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Addons
            </h2>
            <div className="mt-3 overflow-x-auto">
              <table className="min-w-full text-left text-xs">
                <thead>
                  <tr className="text-gray-500 dark:text-gray-400">
                    <th className="pb-2 pr-2 font-medium">Addon Name</th>
                    <th className="pb-2 pr-2 font-medium">Price</th>
                    <th className="pb-2 font-medium">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {addonRows.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-3 text-gray-500">
                        No add-ons yet.
                      </td>
                    </tr>
                  ) : (
                    addonRows.map((r) => (
                      <tr key={r.rowKey}>
                        <td className="py-2 pr-2 text-gray-800 dark:text-gray-200">
                          {r.label}
                        </td>
                        <td className="py-2 pr-2 text-gray-800 dark:text-gray-200">
                          {formatMoney(r.price)}
                        </td>
                        <td className="py-2">
                          <button
                            type="button"
                            className="text-sm text-red-600 hover:underline dark:text-red-400"
                            onClick={() =>
                              setAddonRows((prev) =>
                                prev.filter((x) => x.rowKey !== r.rowKey),
                              )
                            }
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-4 w-full"
              onClick={() => setAddonRows([])}
            >
              Clear Addons
            </Button>
          </div>
        </aside>
      </div>

      <Modal
        isOpen={categoryModalOpen}
        onClose={() => !creatingCategory && setCategoryModalOpen(false)}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            New category
          </h3>
          <form className="mt-4 space-y-4" onSubmit={submitNewCategory}>
            <div>
              <Label>Name</Label>
              <InventoryNameSuggestionField
                id="menu-item-new-category-name"
                value={newCategoryName}
                onChange={setNewCategoryName}
                suggestions={categoryNameSuggestions}
                placeholder="Category name"
                emptyMessage="No matching category names found."
                duplicateMessage="A category with this name already exists."
                compact
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCategoryModalOpen(false)}
              >
                Close
              </Button>
              <Button type="submit" size="sm" disabled={creatingCategory}>
                {creatingCategory ? 'Saving...' : 'Create'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={variantModalOpen}
        onClose={() => !creatingVariant && setVariantModalOpen(false)}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            New variant
          </h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Create it here and use it right away in this menu item.
          </p>
          <form className="mt-4 space-y-4" onSubmit={submitNewVariant}>
            <div>
              <Label>Name</Label>
              <InventoryNameSuggestionField
                id="menu-item-new-variant-name"
                value={newVariantName}
                onChange={setNewVariantName}
                suggestions={variantNameSuggestions}
                placeholder="e.g. Large"
                emptyMessage="No matching variant names found."
                duplicateMessage="A variant with this name already exists."
                compact
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setVariantModalOpen(false)}
              >
                Close
              </Button>
              <Button type="submit" size="sm" disabled={creatingVariant}>
                {creatingVariant ? 'Saving...' : 'Create Variant'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={addonModalOpen}
        onClose={() => !creatingAddon && setAddonModalOpen(false)}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72">
          <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            New add-on
          </h3>
          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
            Create it here and instantly attach price for this item.
          </p>
          <form className="mt-4 space-y-4" onSubmit={submitNewAddon}>
            <div>
              <Label>Name</Label>
              <InventoryNameSuggestionField
                id="menu-item-new-addon-name"
                value={newAddonName}
                onChange={setNewAddonName}
                suggestions={addonNameSuggestions}
                placeholder="e.g. Extra Cheese"
                emptyMessage="No matching add-on names found."
                duplicateMessage="An add-on with this name already exists."
                compact
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setAddonModalOpen(false)}
              >
                Close
              </Button>
              <Button type="submit" size="sm" disabled={creatingAddon}>
                {creatingAddon ? 'Saving...' : 'Create Add-on'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
