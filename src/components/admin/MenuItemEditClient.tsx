'use client';

import AppLoader from '@/components/common/AppLoader';
import {
  statusToggleButtonClass,
  statusToggleButtonKnobClass,
} from '@/components/common/StatusToggleControl';
import Input from '@/components/form/input/InputField';
import InventoryNameSuggestionField from '@/components/form/InventoryNameSuggestionField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { formatMoney, formatVariantCategoryLabel } from '@/lib/format';
import { DEFAULT_VARIANT_NAME } from '@/lib/menu/constants';
import type { MenuType } from '@/lib/menu';
import {
  createMenuAddon,
  createMenuCategory,
  createMenuVariant,
  listMenuAddons,
  listMenuCategories,
  listMenuItems,
  listMenuVariants,
  updateMenuItem,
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

type MenuItemEditClientProps = {
  itemId: string;
};

const sortSelectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-3 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const DECIMAL_INPUT_RE = /^\d*\.?\d{0,2}$/;

const VARIANT_CATEGORY_SIZE = 'SIZE';

const getValue = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return '';
};

const getNumber = (record: Record<string, unknown>, keys: string[]): number => {
  for (const key of keys) {
    const v = record[key];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
    }
  }
  return 0;
};

const getBool = (
  record: Record<string, unknown>,
  keys: string[],
  fallback = true,
): boolean => {
  for (const key of keys) {
    const v = record[key];
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === 1) return true;
    if (v === 'false' || v === 0) return false;
  }
  return fallback;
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

const toggleSwitchClass = statusToggleButtonClass;
const toggleKnobClass = statusToggleButtonKnobClass;

const getMenuTypeFlags = (record: Record<string, unknown>) => {
  const raw = record.menuType ?? record.menu_type ?? record.menuTypes;
  const values: string[] = [];
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === 'string' && entry.trim())
        values.push(entry.trim().toUpperCase());
    }
  } else if (typeof raw === 'string' && raw.trim()) {
    values.push(
      ...raw
        .split(',')
        .map((part) => part.trim().toUpperCase())
        .filter(Boolean),
    );
  }
  if (values.length === 0) {
    return { typeDineIn: true, typeTakeaway: true };
  }
  return {
    typeDineIn: values.includes('DINEIN'),
    typeTakeaway: values.includes('TAKE_AWAY') || values.includes('TAKEAWAY'),
  };
};

const findMenuItemRow = (
  items: unknown[],
  itemIdOrSku: string,
): Record<string, unknown> | null => {
  const decoded = decodeURIComponent(itemIdOrSku);
  for (const item of items) {
    if (typeof item !== 'object' || item === null || Array.isArray(item))
      continue;
    const row = item as Record<string, unknown>;
    if (getValue(row, ['id', 'menuItemId', 'itemId']) === decoded) return row;
    if (getValue(row, ['sku', 'menuSku', 'itemSku']) === decoded) return row;
  }
  return null;
};

const parseItemVariantRows = (
  row: Record<string, unknown>,
  variantOptions: VariantOption[],
): VariantRow[] => {
  const raw = row.varients ?? row.variants;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry))
        return null;
      const record = entry as Record<string, unknown>;
      const nested =
        record.variant &&
        typeof record.variant === 'object' &&
        !Array.isArray(record.variant)
          ? (record.variant as Record<string, unknown>)
          : null;
      const variantId =
        (nested ? getValue(nested, ['id', 'variantId', 'varientId']) : '') ||
        getValue(record, ['variantId', 'varientId', 'masterVariantId']) ||
        getValue(record, ['id', 'variantId', 'varientId']);
      if (!variantId) return null;
      const price = getNumber(record, [
        'varientPrice',
        'variantPrice',
        'price',
      ]);
      const option = variantOptions.find((item) => item.id === variantId);
      const nestedName = nested
        ? getValue(nested, ['name', 'variantName', 'varientName'])
        : getValue(record, ['name', 'variantName', 'varientName']);
      const label = option
        ? formatVariantOptionLabel(option.categoryLabel, option.name)
        : nestedName || variantId;
      const status = getBool(record, [
        'status',
        'active',
        'isActive',
        'is_active',
      ]);
      return { rowKey: newRowKey(), variantId, label, price, status };
    })
    .filter((item): item is VariantRow => item !== null);
};

const parseItemAddonRows = (
  row: Record<string, unknown>,
  addonOptions: AddonOption[],
): AddonRow[] => {
  const raw = row.addons ?? row.addOns ?? row.add_on;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((entry) => {
      if (typeof entry !== 'object' || entry === null || Array.isArray(entry))
        return null;
      const record = entry as Record<string, unknown>;
      const nested =
        record.addon &&
        typeof record.addon === 'object' &&
        !Array.isArray(record.addon)
          ? (record.addon as Record<string, unknown>)
          : null;
      const relation =
        record.menuAddon &&
        typeof record.menuAddon === 'object' &&
        !Array.isArray(record.menuAddon)
          ? (record.menuAddon as Record<string, unknown>)
          : null;
      const addonId =
        (nested ? getValue(nested, ['id', 'addonId']) : '') ||
        (relation ? getValue(relation, ['addonId', 'addonsId']) : '') ||
        getValue(record, ['addonId', 'addonsId', 'masterAddonId']) ||
        getValue(record, ['id']);
      if (!addonId) return null;
      const price = getNumber(record, ['addonsPrice', 'addonPrice', 'price']);
      const option = addonOptions.find((item) => item.id === addonId);
      const nestedName = nested
        ? getValue(nested, ['name', 'addonName'])
        : getValue(record, ['name', 'addonName']);
      const label = option?.name ?? nestedName ?? addonId;
      return { rowKey: newRowKey(), addonId, label, price };
    })
    .filter((item): item is AddonRow => item !== null);
};

export default function MenuItemEditClient({
  itemId,
}: MenuItemEditClientProps) {
  const router = useRouter();
  const [formLoaded, setFormLoaded] = useState(false);
  const [saving, setSaving] = useState(false);

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [addons, setAddons] = useState<AddonOption[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemNameOption[]>([]);

  const [resolvedItemId, setResolvedItemId] = useState('');
  const [resolvedSku, setResolvedSku] = useState('');

  const [menuName, setMenuName] = useState('');
  const [originalMenuName, setOriginalMenuName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [typeDineIn, setTypeDineIn] = useState(true);
  const [typeTakeaway, setTypeTakeaway] = useState(true);
  const [kotEnabled, setKotEnabled] = useState(false);
  const [status, setStatus] = useState(true);
  const [cost, setCost] = useState('');
  const [existingMenuImage, setExistingMenuImage] = useState('');
  const [newImageData, setNewImageData] = useState<string | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageUploadName, setImageUploadName] = useState('');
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
  const [defaultVariantPromptOpen, setDefaultVariantPromptOpen] =
    useState(false);
  const [defaultVariantSellingPrice, setDefaultVariantSellingPrice] =
    useState('');
  const [creatingDefaultVariant, setCreatingDefaultVariant] = useState(false);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.status),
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
      const [cats, vars, adds, menuItems] = await Promise.all([
        listMenuCategories(session.accessToken),
        listMenuVariants(session.accessToken),
        listMenuAddons(session.accessToken),
        listMenuItems(session.accessToken),
      ]);

      const categoryList = normalizeCategories(cats as unknown[]);
      const variantList = normalizeVariants(vars as unknown[]);
      const addonList = normalizeAddons(adds as unknown[]);
      const itemRow = findMenuItemRow(menuItems as unknown[], itemId);

      if (!itemRow) {
        toast.error('Menu item not found.');
        router.replace('/manage-menu/list');
        return;
      }

      let resolvedCategoryId = getValue(itemRow, [
        'categoryId',
        'menuCategoryId',
        'category_id',
      ]);
      const nestedCategory = itemRow.category;
      if (
        !resolvedCategoryId &&
        nestedCategory &&
        typeof nestedCategory === 'object' &&
        !Array.isArray(nestedCategory)
      ) {
        resolvedCategoryId = getValue(
          nestedCategory as Record<string, unknown>,
          ['id', 'categoryId'],
        );
      }

      const menuTypeFlags = getMenuTypeFlags(itemRow);
      const menuImage = getValue(itemRow, [
        'menuImage',
        'image',
        'imageUrl',
        'photo',
      ]);
      const itemCost = getNumber(itemRow, ['cost', 'baseCost']);

      setResolvedItemId(getValue(itemRow, ['id', 'menuItemId', 'itemId']));
      setResolvedSku(getValue(itemRow, ['sku', 'menuSku', 'itemSku']));

      setCategories(categoryList);
      setVariants(variantList);
      setAddons(addonList);
      setMenuItems(normalizeMenuItemNames(menuItems as unknown[]));

      const loadedName = getValue(itemRow, ['name', 'title', 'itemName']) || '';
      setMenuName(loadedName);
      setOriginalMenuName(loadedName);
      setCategoryId(resolvedCategoryId);
      setTypeDineIn(menuTypeFlags.typeDineIn);
      setTypeTakeaway(menuTypeFlags.typeTakeaway);
      setKotEnabled(getBool(itemRow, ['kotEnabled', 'kot_enabled'], false));
      setStatus(getBool(itemRow, ['status', 'active', 'isActive']));
      setCost(itemCost ? String(itemCost) : '');
      setExistingMenuImage(menuImage);
      setNewImageData(null);
      setImagePreview(menuImage || null);
      setImageUploadName('');
      setVariantRows(parseItemVariantRows(itemRow, variantList));
      setAddonRows(parseItemAddonRows(itemRow, addonList));
      setFormLoaded(true);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to load menu item.');
    }
  }, [itemId, router]);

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
    Promise.resolve().then(() => void loadData());
  }, [router, loadData]);

  const onImageFile = (file: File | null) => {
    if (!file) {
      setNewImageData(null);
      setImagePreview(existingMenuImage || null);
      setImageUploadName('');
      return;
    }
    if (!file.type.startsWith('image/')) {
      toast.error('Choose an image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result;
      if (typeof result === 'string') {
        setNewImageData(result);
        setImagePreview(result);
        setImageUploadName(file.name);
      }
    };
    reader.readAsDataURL(file);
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
      toast.error('Select a variant.');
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
    const selected = variants.find((x) => x.id === variantDraftId);
    setVariantRows((prev) => [
      ...prev,
      {
        rowKey: newRowKey(),
        variantId: variantDraftId,
        label: selected
          ? formatVariantOptionLabel(selected.categoryLabel, selected.name)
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

  const resolveDefaultVariantRow = async (
    accessToken: string,
    sellingPrice: number,
  ): Promise<VariantRow | null> => {
    let catalog = variants;
    let defaultOption = catalog.find(
      (variant) => variant.name.trim().toLowerCase() === DEFAULT_VARIANT_NAME,
    );

    if (!defaultOption) {
      await createMenuVariant(accessToken, {
        name: DEFAULT_VARIANT_NAME,
        variantCategory: VARIANT_CATEGORY_SIZE,
      });
      catalog = normalizeVariants(
        (await listMenuVariants(accessToken)) as unknown[],
      );
      setVariants(catalog);
      defaultOption = catalog.find(
        (variant) => variant.name.trim().toLowerCase() === DEFAULT_VARIANT_NAME,
      );
    }

    if (!defaultOption) return null;

    return {
      rowKey: newRowKey(),
      variantId: defaultOption.id,
      label: formatVariantOptionLabel(
        defaultOption.categoryLabel,
        defaultOption.name,
      ),
      price: sellingPrice,
      status: true,
    };
  };

  const saveMenuItem = async (rows: VariantRow[]) => {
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
    const trimmedCost = cost.trim();
    const costNum = trimmedCost === '' ? 0 : Number(trimmedCost);
    if (!Number.isFinite(costNum) || costNum < 0) {
      toast.error('Enter a valid cost (0 or greater).');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }

    const menuType: MenuType[] = [];
    if (typeDineIn) menuType.push('DINEIN');
    if (typeTakeaway) menuType.push('TAKE_AWAY');

    const menuImage = newImageData ?? (existingMenuImage.trim() || undefined);

    setSaving(true);
    try {
      await updateMenuItem(session.accessToken, resolvedItemId, {
        name,
        categoryId,
        menuType,
        kotEnabled,
        cost: costNum,
        menuImage,
        status,
        varients: rows.map((row) => ({
          id: row.variantId,
          varientPrice: row.price,
          status: row.status,
        })),
        addons: addonRows.map((row) => ({
          id: row.addonId,
          addonsPrice: row.price,
        })),
      });
      toast.success('Menu item updated.');
      router.push('/manage-menu/list');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update menu item.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (variantRows.length === 0) {
      setDefaultVariantSellingPrice(cost.trim() || '0');
      setDefaultVariantPromptOpen(true);
      return;
    }
    await saveMenuItem(variantRows);
  };

  const submitDefaultVariantPrompt = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedPrice = defaultVariantSellingPrice.trim();
    if (!trimmedPrice) {
      toast.error('Default variant price is required.');
      return;
    }
    const sellingPrice = Number(trimmedPrice);
    if (!Number.isFinite(sellingPrice) || sellingPrice < 0) {
      toast.error('Enter a valid default variant price.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }

    setCreatingDefaultVariant(true);
    try {
      const defaultRow = await resolveDefaultVariantRow(
        session.accessToken,
        sellingPrice,
      );
      if (!defaultRow) {
        toast.error('Could not create the default variant.');
        return;
      }
      setVariantRows([defaultRow]);
      setDefaultVariantPromptOpen(false);
      await saveMenuItem([defaultRow]);
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Failed to create default variant.',
      );
    } finally {
      setCreatingDefaultVariant(false);
    }
  };

  if (!formLoaded) {
    return <AppLoader message="Loading menu item..." />;
  }

  return (
    <div className="space-y-6">
      <div>
        <button
          type="button"
          onClick={handleCancel}
          className="mb-4 inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-600 transition hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          <span aria-hidden="true">←</span>
          <span>Back to menu list</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-10 lg:items-start">
        <section className="min-w-0 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm dark:border-gray-800 dark:bg-white/3 lg:col-span-7">
          <h1 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Update Menu Item
          </h1>
          <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
            <div>
              <Label>Menu SKU</Label>
              <Input value={resolvedSku || resolvedItemId} disabled />
            </div>

            <div>
              <Label>
                Menu Name <span className="text-red-500">*</span>
              </Label>
              <InventoryNameSuggestionField
                id="menu-item-edit-name"
                value={menuName}
                onChange={setMenuName}
                suggestions={menuItemNameSuggestions}
                placeholder="Name"
                excludeName={originalMenuName}
                emptyMessage="No matching menu item names found."
                duplicateMessage="A menu item with this name already exists."
              />
            </div>

            <div>
              <Label>
                Menu Category <span className="text-red-500">*</span>
              </Label>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className={sortSelectClass + ' sm:min-w-0 sm:flex-1'}
                  required
                >
                  <option value="">Select category</option>
                  {activeCategories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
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
                Menu Settings <span className="text-red-500">*</span>
              </span>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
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
                    KOT enabled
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
                <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-3 dark:border-gray-700">
                  <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                    Active
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={status}
                    onClick={() => setStatus((v) => !v)}
                    className={toggleSwitchClass(status)}
                  >
                    <span className={toggleKnobClass(status)} />
                  </button>
                </div>
              </div>
            </div>

            <div>
              <Label>Cost</Label>
              <Input
                type="number"
                min="0"
                step={0.01}
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                placeholder="0.00"
              />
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
                  id="menu-edit-image-file"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={(e) => {
                    onImageFile(e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
                <label
                  htmlFor="menu-edit-image-file"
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
              {imageUploadName ? (
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {imageUploadName}
                </p>
              ) : (
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Leave empty to keep current image
                </p>
              )}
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
                <Label>Variants</Label>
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
                {saving ? 'Saving...' : 'Update Menu Item'}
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
        isOpen={defaultVariantPromptOpen}
        onClose={() =>
          !creatingDefaultVariant && setDefaultVariantPromptOpen(false)
        }
        className="max-w-md p-4 sm:p-6"
      >
        <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
          Default variant required
        </h3>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
          Every menu item needs at least one variant. Create a variant named
          &quot;{DEFAULT_VARIANT_NAME}&quot; to continue.
        </p>
        <form className="mt-4 space-y-4" onSubmit={submitDefaultVariantPrompt}>
          <div>
            <Label>Variant name</Label>
            <Input value={DEFAULT_VARIANT_NAME} disabled />
          </div>
          <div>
            <Label>
              Selling price <span className="text-red-500">*</span>
            </Label>
            <Input
              type="text"
              inputMode="decimal"
              pattern="^\\d*\\.?\\d{0,2}$"
              value={defaultVariantSellingPrice}
              onChange={(e) => {
                const next = e.target.value;
                if (next === '' || DECIMAL_INPUT_RE.test(next)) {
                  setDefaultVariantSellingPrice(next);
                }
              }}
              placeholder="0.00"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDefaultVariantPromptOpen(false)}
              disabled={creatingDefaultVariant}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={creatingDefaultVariant || saving}
            >
              {creatingDefaultVariant || saving
                ? 'Saving...'
                : 'Create default & save'}
            </Button>
          </div>
        </form>
      </Modal>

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
                id="menu-item-edit-new-category-name"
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
                id="menu-item-edit-new-variant-name"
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
                id="menu-item-edit-new-addon-name"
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
