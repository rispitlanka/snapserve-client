'use client';

import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import StatusToggleControl from '@/components/common/StatusToggleControl';
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { formatMoney, formatVariantCategoryLabel } from '@/lib/format';
import { listInventoryItems, type InventoryItem } from '@/lib/inventory';
import {
  addAddonPriceToMenuItem,
  addVariantPriceToMenuItem,
  createMenuAddonIngredient,
  createMenuItemIngredient,
  listMenuAddons,
  listMenuCategories,
  listMenuItems,
  listMenuVariants,
  updateMenuItem,
  type MenuAddonPricePayload,
  type MenuType,
  type MenuVariantPricePayload,
  type UpdateMenuItemPayload,
} from '@/lib/menu';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type MenuItemRow = {
  id: string;
  sku?: string;
  name: string;
  categoryId: string;
  categoryName: string;
  sellingPrice: number;
  cost: number;
  status: boolean;
  updatedAtMs: number;
};

type IngredientDraftState = {
  ingredientId: string;
  quantity: string;
  unit: string;
};

type AddonIngredientDraftState = IngredientDraftState;

type AddedIngredientRow = {
  rowKey: string;
  targetType: 'item' | 'addon';
  addonId?: string;
  addonName?: string;
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: string;
};

type SortOption = 'category' | 'price' | 'status' | 'updatedAt';
type VariantOption = { id: string; name: string; categoryLabel: string };

const normalizeText = (value: string) => value.trim().toLowerCase();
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

const getUpdatedMs = (record: Record<string, unknown>): number => {
  const raw = getValue(record, ['updatedAt', 'updated_at']);
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
};

const getSellingPrice = (row: Record<string, unknown>): number => {
  const direct = getNumber(row, [
    'sellingPrice',
    'selling_price',
    'price',
    'salePrice',
    'menuPrice',
    'menu_price',
  ]);
  if (direct !== 0) return direct;
  const variantsRaw = row['varients'] ?? row['variants'];
  if (Array.isArray(variantsRaw) && variantsRaw.length > 0) {
    const first = variantsRaw[0] as Record<string, unknown>;
    const vp = getNumber(first, ['varientPrice', 'variantPrice', 'price']);
    if (vp !== 0) return vp;
  }
  return getNumber(row, ['cost']);
};

const getMenuTypes = (record: Record<string, unknown>): MenuType[] => {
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
  if (values.length === 0) return ['DINEIN', 'TAKE_AWAY'];
  const menuType: MenuType[] = [];
  if (values.includes('DINEIN')) menuType.push('DINEIN');
  if (values.includes('TAKE_AWAY') || values.includes('TAKEAWAY')) {
    menuType.push('TAKE_AWAY');
  }
  return menuType.length > 0 ? menuType : ['DINEIN', 'TAKE_AWAY'];
};

const parseItemVariantPrices = (
  row: Record<string, unknown>,
): MenuVariantPricePayload[] => {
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
      const id =
        (nested ? getValue(nested, ['id', 'variantId', 'varientId']) : '') ||
        getValue(record, ['variantId', 'varientId', 'masterVariantId']) ||
        getValue(record, ['id', 'variantId', 'varientId']);
      if (!id) return null;
      return {
        id,
        varientPrice: getNumber(record, [
          'varientPrice',
          'variantPrice',
          'price',
        ]),
        status: getBool(record, ['status', 'active', 'isActive', 'is_active']),
      };
    })
    .filter((item): item is MenuVariantPricePayload => item !== null);
};

const parseItemAddonPrices = (
  row: Record<string, unknown>,
): MenuAddonPricePayload[] => {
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
      const id =
        (nested ? getValue(nested, ['id', 'addonId']) : '') ||
        (relation ? getValue(relation, ['addonId', 'addonsId']) : '') ||
        getValue(record, ['addonId', 'addonsId', 'masterAddonId']) ||
        getValue(record, ['id']);
      if (!id) return null;
      return {
        id,
        addonsPrice: getNumber(record, ['addonsPrice', 'addonPrice', 'price']),
      };
    })
    .filter((item): item is MenuAddonPricePayload => item !== null);
};

const toUpdateMenuItemPayload = (
  row: Record<string, unknown>,
): UpdateMenuItemPayload => {
  let categoryId = getValue(row, [
    'categoryId',
    'menuCategoryId',
    'category_id',
  ]);
  const nestedCat = row.category;
  if (
    !categoryId &&
    nestedCat &&
    typeof nestedCat === 'object' &&
    !Array.isArray(nestedCat)
  ) {
    categoryId = getValue(nestedCat as Record<string, unknown>, [
      'id',
      'categoryId',
    ]);
  }

  const name = getValue(row, ['name', 'title', 'itemName']);
  const menuImage = getValue(row, ['menuImage', 'image', 'imageUrl', 'photo']);

  const payload: UpdateMenuItemPayload = {
    name: name || undefined,
    categoryId: categoryId || undefined,
    menuType: getMenuTypes(row),
    kotEnabled: getBool(row, ['kotEnabled', 'kot_enabled'], false),
    cost: getNumber(row, ['cost', 'baseCost']),
    status: getBool(row, ['status', 'active', 'isActive']),
    varients: parseItemVariantPrices(row),
    addons: parseItemAddonPrices(row),
  };

  if (menuImage && !menuImage.startsWith('data:')) {
    payload.menuImage = menuImage;
  }

  return payload;
};

const sortSelectClass =
  'h-10 min-w-[12rem] rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const newRowKey = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : String(Date.now());

const emptyIngredientDraft = (): IngredientDraftState => ({
  ingredientId: '',
  quantity: '',
  unit: '',
});

const normalizeMenuItems = (
  raw: unknown[],
  categoryNameById: Record<string, string>,
): MenuItemRow[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((row): MenuItemRow | null => {
      const id = getValue(row, ['id', 'menuItemId', 'itemId']);
      if (!id) return null;

      let categoryId = getValue(row, [
        'categoryId',
        'menuCategoryId',
        'category_id',
      ]);
      const nestedCat = row['category'];
      if (
        !categoryId &&
        nestedCat &&
        typeof nestedCat === 'object' &&
        !Array.isArray(nestedCat)
      ) {
        categoryId = getValue(nestedCat as Record<string, unknown>, [
          'id',
          'categoryId',
        ]);
      }

      let categoryName = '';
      if (
        nestedCat &&
        typeof nestedCat === 'object' &&
        !Array.isArray(nestedCat)
      ) {
        categoryName = getValue(nestedCat as Record<string, unknown>, [
          'name',
          'categoryName',
        ]);
      }
      if (!categoryName && categoryId)
        categoryName = categoryNameById[categoryId] ?? '';
      if (!categoryName) categoryName = '—';

      const name = getValue(row, ['name', 'title', 'itemName']) || 'Unnamed';
      const cost = getNumber(row, ['cost', 'baseCost']);
      const sellingPrice = getSellingPrice(row);
      const status = getBool(row, ['status', 'active', 'isActive']);
      const updatedAtMs = getUpdatedMs(row);
      const sku = getValue(row, ['sku', 'menuSku', 'itemSku']);

      return {
        id,
        sku,
        name,
        categoryId: categoryId || '',
        categoryName,
        sellingPrice,
        cost,
        status,
        updatedAtMs,
      };
    })
    .filter((row): row is MenuItemRow => row !== null);

export default function MenuListClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [rawItemsById, setRawItemsById] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const [addons, setAddons] = useState<{ id: string; name: string }[]>([]);
  const [variants, setVariants] = useState<VariantOption[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('updatedAt');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [addonOpen, setAddonOpen] = useState(false);
  const [addonItemId, setAddonItemId] = useState<string | null>(null);
  const [addonSaving, setAddonSaving] = useState(false);
  const [addonForm, setAddonForm] = useState({ addonId: '', addonsPrice: '' });

  const [variantOpen, setVariantOpen] = useState(false);
  const [variantItemId, setVariantItemId] = useState<string | null>(null);
  const [variantSaving, setVariantSaving] = useState(false);
  const [variantForm, setVariantForm] = useState({
    variantId: '',
    varientPrice: '',
  });

  const [ingredientOpen, setIngredientOpen] = useState(false);
  const [ingredientItemId, setIngredientItemId] = useState<string | null>(null);
  const [ingredientSaving, setIngredientSaving] = useState(false);
  const [menuIngredientDraft, setMenuIngredientDraft] =
    useState<IngredientDraftState>(emptyIngredientDraft);
  const [selectedAddonId, setSelectedAddonId] = useState('');
  const [addonIngredientDrafts, setAddonIngredientDrafts] = useState<
    Record<string, AddonIngredientDraftState>
  >({});
  const [addedIngredients, setAddedIngredients] = useState<
    AddedIngredientRow[]
  >([]);

  const loadAll = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoading(true);
    try {
      const [catList, itemList, addonList, variantList, invList] =
        await Promise.all([
          listMenuCategories(session.accessToken),
          listMenuItems(session.accessToken),
          listMenuAddons(session.accessToken),
          listMenuVariants(session.accessToken),
          listInventoryItems(session.accessToken),
        ]);

      const nameMap: Record<string, string> = {};
      for (const item of catList) {
        if (typeof item !== 'object' || item === null || Array.isArray(item))
          continue;
        const row = item as Record<string, unknown>;
        const id = getValue(row, ['id', 'categoryId']);
        if (id) nameMap[id] = getValue(row, ['name', 'categoryName']) || '—';
      }

      const rawMap: Record<string, Record<string, unknown>> = {};
      for (const item of itemList as unknown[]) {
        if (typeof item !== 'object' || item === null || Array.isArray(item))
          continue;
        const row = item as Record<string, unknown>;
        const id = getValue(row, ['id', 'menuItemId', 'itemId']);
        if (id) rawMap[id] = row;
      }
      setRawItemsById(rawMap);
      setItems(normalizeMenuItems(itemList as unknown[], nameMap));

      const addonRows = addonList
        .filter(
          (x): x is Record<string, unknown> =>
            typeof x === 'object' && x !== null,
        )
        .map((row) => {
          const id = getValue(row, ['id', 'addonId']);
          if (!id) return null;
          const name = getValue(row, ['name', 'addonName']) || '—';
          return { id, name };
        })
        .filter((a): a is { id: string; name: string } => a !== null);
      setAddons(addonRows);

      const variantRows = variantList
        .filter(
          (x): x is Record<string, unknown> =>
            typeof x === 'object' && x !== null,
        )
        .map((row) => {
          const id = getValue(row, ['id', 'variantId']);
          if (!id) return null;
          const name = getValue(row, ['name', 'variantName']) || '—';
          const categoryLabel =
            getValue(row, [
              'variantCategory',
              'category',
              'variant_category',
            ]) || 'SIZE';
          return { id, name, categoryLabel };
        })
        .filter((v): v is VariantOption => v !== null);
      setVariants(variantRows);

      setInventoryItems(invList);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to load menu list.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }
      setSessionReady(true);
      await loadAll();
    };
    void init();
  }, [router, loadAll]);

  const filtered = useMemo(() => {
    const q = normalizeText(searchQuery);
    if (!q) return items;
    return items.filter((row) => {
      const hay = `${row.name} ${row.categoryName}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, searchQuery]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    const byName = (a: MenuItemRow, b: MenuItemRow) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

    if (sortBy === 'category') {
      list.sort((a, b) => {
        const c = a.categoryName.localeCompare(b.categoryName, undefined, {
          sensitivity: 'base',
        });
        if (c !== 0) return c;
        return byName(a, b);
      });
      return list;
    }
    if (sortBy === 'price') {
      list.sort((a, b) => {
        const d = a.sellingPrice - b.sellingPrice;
        if (d !== 0) return d;
        return byName(a, b);
      });
      return list;
    }
    if (sortBy === 'status') {
      list.sort((a, b) => {
        if (a.status !== b.status) return a.status ? -1 : 1;
        return byName(a, b);
      });
      return list;
    }
    list.sort((a, b) => {
      const d = b.updatedAtMs - a.updatedAtMs;
      if (d !== 0) return d;
      return byName(a, b);
    });
    return list;
  }, [filtered, sortBy]);

  const availableVariants = useMemo(() => {
    if (!variantItemId) return variants;
    const existing = rawItemsById[variantItemId];
    if (!existing) return variants;
    const attachedIds = new Set(
      parseItemVariantPrices(existing).map((variant) => variant.id),
    );
    return variants.filter((variant) => !attachedIds.has(variant.id));
  }, [rawItemsById, variantItemId, variants]);

  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const effectivePage = Math.min(Math.max(1, page), totalPages);
  const paged = useClientPagedSlice(sorted, effectivePage, pageSize);

  const handleStatusToggle = async (row: MenuItemRow, next: boolean) => {
    if (next === row.status) return;
    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }
    setUpdatingStatusId(row.id);
    try {
      await updateMenuItem(session.accessToken, row.id, { status: next });
      setItems((prev) =>
        prev.map((r) =>
          r.id === row.id ? { ...r, status: next, updatedAtMs: Date.now() } : r,
        ),
      );
      setRawItemsById((prev) => {
        const current = prev[row.id];
        if (!current) return prev;
        return { ...prev, [row.id]: { ...current, status: next } };
      });
      toast.success(next ? 'Item activated.' : 'Item deactivated.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update status.',
      );
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const openAddon = (row: MenuItemRow) => {
    setAddonItemId(row.id);
    setAddonForm({ addonId: '', addonsPrice: '' });
    setAddonOpen(true);
  };

  const closeAddon = () => {
    setAddonOpen(false);
    setAddonItemId(null);
  };

  const openVariant = (row: MenuItemRow) => {
    setVariantItemId(row.id);
    setVariantForm({ variantId: '', varientPrice: '' });
    setVariantOpen(true);
  };

  const closeVariant = () => {
    setVariantOpen(false);
    setVariantItemId(null);
  };

  const submitVariant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variantItemId) return;
    if (!variantForm.variantId) {
      toast.error('Select a variant.');
      return;
    }
    if (!variantForm.varientPrice.trim()) {
      toast.error('Variant price is required.');
      return;
    }
    const price = Number(variantForm.varientPrice);
    if (!Number.isFinite(price) || price < 0) {
      toast.error('Enter a valid variant price.');
      return;
    }
    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }
    const existingRow = rawItemsById[variantItemId];
    if (!existingRow) {
      toast.error('Menu item not found.');
      return;
    }
    const existingPayload = toUpdateMenuItemPayload(existingRow);
    const existingVariants = existingPayload.varients ?? [];
    if (
      existingVariants.some((variant) => variant.id === variantForm.variantId)
    ) {
      toast.error('That variant is already added.');
      return;
    }
    setVariantSaving(true);
    try {
      await addVariantPriceToMenuItem(
        session.accessToken,
        variantItemId,
        {
          id: variantForm.variantId,
          varientPrice: price,
          status: true,
        },
        existingPayload,
      );
      toast.success('Variant price saved.');
      closeVariant();
      await loadAll();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to add variant.',
      );
    } finally {
      setVariantSaving(false);
    }
  };

  const submitAddon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addonItemId) return;
    if (!addonForm.addonId) {
      toast.error('Select an add-on.');
      return;
    }
    if (!addonForm.addonsPrice.trim()) {
      toast.error('Add-on price is required.');
      return;
    }
    const price = Number(addonForm.addonsPrice);
    if (!Number.isFinite(price) || price < 0) {
      toast.error('Enter a valid add-on price.');
      return;
    }
    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }
    setAddonSaving(true);
    try {
      await addAddonPriceToMenuItem(session.accessToken, addonItemId, {
        id: addonForm.addonId,
        addonsPrice: price,
      });
      toast.success('Add-on price saved.');
      closeAddon();
      await loadAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to add add-on.');
    } finally {
      setAddonSaving(false);
    }
  };

  const openIngredient = (row: MenuItemRow) => {
    router.push(
      `/manage-menu/list/${encodeURIComponent(row.sku || row.id)}/ingredients`,
    );
  };

  const closeIngredient = () => {
    setIngredientOpen(false);
    setIngredientItemId(null);
    setMenuIngredientDraft(emptyIngredientDraft());
    setSelectedAddonId('');
    setAddonIngredientDrafts({});
    setAddedIngredients([]);
  };

  const onPickMenuIngredient = (id: string) => {
    const inv = inventoryItems.find((i) => i.id === id);
    setMenuIngredientDraft((prev) => ({
      ...prev,
      ingredientId: id,
      unit: inv?.unit ?? prev.unit,
    }));
  };

  const onPickAddonIngredient = (addonId: string, id: string) => {
    const inv = inventoryItems.find((i) => i.id === id);
    setAddonIngredientDrafts((prev) => ({
      ...prev,
      [addonId]: {
        ...(prev[addonId] ?? emptyIngredientDraft()),
        ingredientId: id,
        unit: inv?.unit ?? prev[addonId]?.unit ?? '',
      },
    }));
  };

  const addMenuIngredientRow = () => {
    if (!menuIngredientDraft.ingredientId) {
      toast.error('Select an ingredient item.');
      return;
    }
    const qty = Number(menuIngredientDraft.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Enter a valid quantity.');
      return;
    }
    const unit = menuIngredientDraft.unit.trim();
    if (!unit) {
      toast.error('Select a unit.');
      return;
    }

    const ingredientName =
      inventoryItems.find((inv) => inv.id === menuIngredientDraft.ingredientId)
        ?.name ?? menuIngredientDraft.ingredientId;

    setAddedIngredients((prev) => [
      ...prev,
      {
        rowKey: newRowKey(),
        targetType: 'item',
        ingredientId: menuIngredientDraft.ingredientId,
        ingredientName,
        quantity: qty,
        unit,
      },
    ]);

    setMenuIngredientDraft({ ingredientId: '', quantity: '', unit: '' });
  };

  const addAddonIngredientRow = (addonId: string) => {
    const draft = addonIngredientDrafts[addonId] ?? emptyIngredientDraft();

    if (!addonId) {
      toast.error('Select an add-on.');
      return;
    }
    if (!draft.ingredientId) {
      toast.error('Select an ingredient item.');
      return;
    }
    const qty = Number(draft.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      toast.error('Enter a valid quantity.');
      return;
    }
    const unit = draft.unit.trim();
    if (!unit) {
      toast.error('Select a unit.');
      return;
    }

    const ingredientName =
      inventoryItems.find((inv) => inv.id === draft.ingredientId)?.name ??
      draft.ingredientId;
    const addonName = addons.find((a) => a.id === addonId)?.name ?? addonId;

    setAddedIngredients((prev) => [
      ...prev,
      {
        rowKey: newRowKey(),
        targetType: 'addon',
        addonId,
        addonName,
        ingredientId: draft.ingredientId,
        ingredientName,
        quantity: qty,
        unit,
      },
    ]);

    setAddonIngredientDrafts((prev) => ({
      ...prev,
      [addonId]: emptyIngredientDraft(),
    }));
  };

  const submitIngredient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingredientItemId) return;
    if (addedIngredients.length === 0) {
      toast.error('Add at least one ingredient.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }

    setIngredientSaving(true);
    try {
      for (const row of addedIngredients) {
        const payload = {
          ingredientId: row.ingredientId,
          quantity: row.quantity,
          unit: row.unit,
        };

        if (row.targetType === 'addon' && row.addonId) {
          await createMenuAddonIngredient(
            session.accessToken,
            ingredientItemId,
            row.addonId,
            payload,
          );
        } else {
          await createMenuItemIngredient(
            session.accessToken,
            ingredientItemId,
            payload,
          );
        }
      }

      toast.success('Ingredients saved.');
      closeIngredient();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save ingredients.',
      );
    } finally {
      setIngredientSaving(false);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading menu..." />;
  }

  const showInitialMenuLoader = isLoading && items.length === 0;
  if (showInitialMenuLoader) {
    return <AppLoader message="Loading menu..." />;
  }

  const menuAddedIngredients = addedIngredients.filter(
    (row) => row.targetType === 'item',
  );

  const addonRows = addedIngredients.filter(
    (row): row is AddedIngredientRow & { addonId: string } =>
      row.targetType === 'addon' && Boolean(row.addonId),
  );

  const addonGroupIdSet = new Set<string>();
  if (selectedAddonId) addonGroupIdSet.add(selectedAddonId);
  for (const row of addonRows) addonGroupIdSet.add(row.addonId);

  const addonGroupIds = addons
    .map((addon) => addon.id)
    .filter((addonId) => addonGroupIdSet.has(addonId));

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Menu List
        </h1>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
              Sort
            </span>
            <select
              value={sortBy}
              onChange={(ev) => {
                setSortBy(ev.target.value as SortOption);
                setPage(1);
              }}
              className={sortSelectClass}
            >
              <option value="category">Category (A–Z)</option>
              <option value="price">Selling price (low to high)</option>
              <option value="status">Status (active first)</option>
              <option value="updatedAt">Date updated (recent first)</option>
            </select>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={() => router.push('/manage-menu/list/add')}
          >
            Add menu item
          </Button>
        </div>
      </div>

      <section className="space-y-4 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-end">
          <Input
            type="text"
            value={searchQuery}
            onChange={(ev) => {
              setSearchQuery(ev.target.value);
              setPage(1);
            }}
            placeholder="Search by name or category"
            className="h-10! md:max-w-sm"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-240 w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-2 py-3">Food name</th>
                <th className="px-2 py-3">Category</th>
                <th className="px-2 py-3">Selling price</th>
                <th className="px-2 py-3">Status</th>
                <th className="px-2 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-2 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    Loading menu items...
                  </td>
                </tr>
              ) : sorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-2 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    No menu items found.
                  </td>
                </tr>
              ) : (
                paged.slice.map((row) => {
                  const busy = updatingStatusId === row.id;
                  return (
                    <tr key={row.id}>
                      <td className="px-2 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                        {row.name}
                      </td>
                      <td className="px-2 py-3 text-sm text-gray-700 dark:text-gray-300">
                        {row.categoryName}
                      </td>
                      <td className="px-2 py-3 text-sm text-gray-800 dark:text-gray-100">
                        {formatMoney(row.sellingPrice)}
                      </td>
                      <td className="px-2 py-3">
                        <StatusToggleControl
                          checked={row.status}
                          busy={busy}
                          onChange={(checked) =>
                            void handleStatusToggle(row, checked)
                          }
                          ariaLabel={`${row.name} is ${row.status ? 'active' : 'inactive'}`}
                        />
                      </td>
                      <td className="px-2 py-3 text-right">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              router.push(
                                `/manage-menu/list/${encodeURIComponent(row.sku || row.id)}/edit`,
                              )
                            }
                            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => openVariant(row)}
                            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                          >
                            Variants
                          </button>
                          <button
                            type="button"
                            onClick={() => openAddon(row)}
                            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                          >
                            Add-ons
                          </button>
                          <button
                            type="button"
                            onClick={() => openIngredient(row)}
                            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                          >
                            Ingredients
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {!isLoading ? (
          <ClientTablePagination
            page={paged.safePage}
            totalPages={paged.totalPages}
            totalItems={paged.total}
            pageSize={pageSize}
            rangeFrom={paged.rangeFrom}
            rangeTo={paged.rangeTo}
            onPageChange={setPage}
            onPageSizeChange={(s) => {
              setPageSize(s);
              setPage(1);
            }}
            disabled={isLoading}
          />
        ) : null}
      </section>

      <Modal
        isOpen={variantOpen}
        onClose={closeVariant}
        className="max-w-md p-4 sm:p-6"
      >
        <div className="space-y-4">
          <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Add variant to item
          </h3>
          <form className="space-y-4" onSubmit={submitVariant} noValidate>
            <div>
              <Label>Variant</Label>
              <select
                value={variantForm.variantId}
                onChange={(ev) =>
                  setVariantForm((p) => ({ ...p, variantId: ev.target.value }))
                }
                className={sortSelectClass + ' w-full'}
              >
                <option value="">Select variant</option>
                {availableVariants.map((variant) => (
                  <option key={variant.id} value={variant.id}>
                    {formatVariantCategoryLabel(variant.categoryLabel)}:{' '}
                    {variant.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Price</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={variantForm.varientPrice}
                onChange={(ev) => {
                  const next = ev.target.value.replace(',', '.');
                  if (next === '' || DECIMAL_INPUT_RE.test(next)) {
                    setVariantForm((p) => ({ ...p, varientPrice: next }));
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
                onClick={closeVariant}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={variantSaving}>
                {variantSaving ? 'Saving...' : 'Attach variant'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={addonOpen}
        onClose={closeAddon}
        className="max-w-md p-4 sm:p-6"
      >
        <div className="space-y-4">
          <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Add add-on to item
          </h3>
          <form className="space-y-4" onSubmit={submitAddon} noValidate>
            <div>
              <Label>Add-on</Label>
              <select
                value={addonForm.addonId}
                onChange={(ev) =>
                  setAddonForm((p) => ({ ...p, addonId: ev.target.value }))
                }
                className={sortSelectClass + ' w-full'}
              >
                <option value="">Select add-on</option>
                {addons.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>Price</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={addonForm.addonsPrice}
                onChange={(ev) => {
                  const next = ev.target.value.replace(',', '.');
                  if (next === '' || DECIMAL_INPUT_RE.test(next)) {
                    setAddonForm((p) => ({ ...p, addonsPrice: next }));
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
                onClick={closeAddon}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={addonSaving}>
                {addonSaving ? 'Saving...' : 'Attach add-on'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={ingredientOpen}
        onClose={closeIngredient}
        className="max-w-4xl p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Add Ingredient
            </h3>
          </div>

          <form className="space-y-5" onSubmit={submitIngredient}>
            <div className="rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white/90">
                Menu Info
              </h4>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div>
                  <Label>Food Name</Label>
                  <Input
                    value={
                      items.find((it) => it.id === ingredientItemId)?.name ?? ''
                    }
                    disabled
                  />
                </div>
                <div>
                  <Label>Variant</Label>
                  <Input value="Default" disabled />
                </div>
                <div>
                  <Label>Variant Price</Label>
                  <Input
                    value={formatMoney(
                      items.find((it) => it.id === ingredientItemId)
                        ?.sellingPrice ?? 0,
                    )}
                    disabled
                  />
                </div>
                <div>
                  <Label>Total Cost</Label>
                  <Input
                    value={formatMoney(
                      items.find((it) => it.id === ingredientItemId)?.cost ?? 0,
                    )}
                    disabled
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-gray-200 dark:border-gray-800" />

            <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Add Ingredients
              </h4>
              <div className="grid grid-cols-1 gap-2 lg:grid-cols-4 lg:items-end">
                <div>
                  <Label>Ingredient Item</Label>
                  <select
                    value={menuIngredientDraft.ingredientId}
                    onChange={(ev) => onPickMenuIngredient(ev.target.value)}
                    className={sortSelectClass + ' w-full'}
                  >
                    <option value="">Select Item</option>
                    {inventoryItems.map((inv) => (
                      <option key={inv.id} value={inv.id}>
                        {inv.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label>Quantity</Label>
                  <Input
                    type="number"
                    min="0"
                    step={0.001}
                    value={menuIngredientDraft.quantity}
                    onChange={(ev) =>
                      setMenuIngredientDraft((p) => ({
                        ...p,
                        quantity: ev.target.value,
                      }))
                    }
                    placeholder="0"
                    className="h-10! py-2"
                  />
                </div>
                <div>
                  <Label>Unit</Label>
                  <select
                    value={menuIngredientDraft.unit}
                    onChange={(ev) =>
                      setMenuIngredientDraft((p) => ({
                        ...p,
                        unit: ev.target.value,
                      }))
                    }
                    className={sortSelectClass + ' w-full'}
                  >
                    <option value="">Select Unit</option>
                    {[
                      ...new Set(
                        inventoryItems.map((i) => i.unit).filter(Boolean),
                      ),
                    ].map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end">
                  <Button
                    type="button"
                    size="sm"
                    className="h-10 w-full"
                    onClick={addMenuIngredientRow}
                  >
                    Add
                  </Button>
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Add Ingredients for Addons
              </h4>
              <div>
                <Label>Select Addon</Label>
                <select
                  value={selectedAddonId}
                  onChange={(ev) => {
                    const addonId = ev.target.value;
                    setSelectedAddonId(addonId);
                    if (!addonId) return;
                    setAddonIngredientDrafts((prev) => ({
                      ...prev,
                      [addonId]: prev[addonId] ?? emptyIngredientDraft(),
                    }));
                  }}
                  className={sortSelectClass + ' w-full'}
                >
                  <option value="">Select Addon</option>
                  {addons.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>

              {addonGroupIds.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Select an add-on to add ingredients.
                </p>
              ) : (
                <div className="space-y-3">
                  {addonGroupIds.map((addonId) => {
                    const addonName =
                      addons.find((a) => a.id === addonId)?.name ?? addonId;
                    const addonDraft =
                      addonIngredientDrafts[addonId] ?? emptyIngredientDraft();
                    const rows = addonRows.filter(
                      (row) => row.addonId === addonId,
                    );

                    return (
                      <div
                        key={addonId}
                        className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                      >
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <h5 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                            {addonName}
                          </h5>
                        </div>

                        <div className="grid grid-cols-1 gap-2 lg:grid-cols-4 lg:items-end">
                          <div>
                            <Label>Ingredient Item</Label>
                            <select
                              value={addonDraft.ingredientId}
                              onChange={(ev) =>
                                onPickAddonIngredient(addonId, ev.target.value)
                              }
                              className={sortSelectClass + ' w-full'}
                            >
                              <option value="">Select Item</option>
                              {inventoryItems.map((inv) => (
                                <option key={inv.id} value={inv.id}>
                                  {inv.name}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <Label>Quantity</Label>
                            <Input
                              type="number"
                              min="0"
                              step={0.001}
                              value={addonDraft.quantity}
                              onChange={(ev) =>
                                setAddonIngredientDrafts((prev) => ({
                                  ...prev,
                                  [addonId]: {
                                    ...(prev[addonId] ??
                                      emptyIngredientDraft()),
                                    quantity: ev.target.value,
                                  },
                                }))
                              }
                              placeholder="0"
                              className="h-10! py-2"
                            />
                          </div>
                          <div>
                            <Label>Unit</Label>
                            <select
                              value={addonDraft.unit}
                              onChange={(ev) =>
                                setAddonIngredientDrafts((prev) => ({
                                  ...prev,
                                  [addonId]: {
                                    ...(prev[addonId] ??
                                      emptyIngredientDraft()),
                                    unit: ev.target.value,
                                  },
                                }))
                              }
                              className={sortSelectClass + ' w-full'}
                            >
                              <option value="">Select Unit</option>
                              {[
                                ...new Set(
                                  inventoryItems
                                    .map((i) => i.unit)
                                    .filter(Boolean),
                                ),
                              ].map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="flex items-end">
                            <Button
                              type="button"
                              size="sm"
                              className="h-10 w-full"
                              onClick={() => addAddonIngredientRow(addonId)}
                            >
                              Add
                            </Button>
                          </div>
                        </div>

                        <div className="mt-3 overflow-x-auto">
                          <table className="min-w-full text-left text-sm">
                            <thead>
                              <tr className="text-gray-500 dark:text-gray-400">
                                <th className="pb-2 pr-3 font-medium">
                                  Ingredient Name
                                </th>
                                <th className="pb-2 pr-3 font-medium">
                                  Quantity
                                </th>
                                <th className="pb-2 pr-3 font-medium">Unit</th>
                                <th className="pb-2 font-medium">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                              {rows.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={4}
                                    className="py-3 text-gray-500"
                                  >
                                    No ingredients added yet
                                  </td>
                                </tr>
                              ) : (
                                rows.map((row) => (
                                  <tr key={row.rowKey}>
                                    <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">
                                      {row.ingredientName}
                                    </td>
                                    <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">
                                      {row.quantity}
                                    </td>
                                    <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">
                                      {row.unit}
                                    </td>
                                    <td className="py-2">
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setAddedIngredients((prev) =>
                                            prev.filter(
                                              (x) => x.rowKey !== row.rowKey,
                                            ),
                                          )
                                        }
                                        className="rounded-md border border-error-300 px-2.5 py-1 text-xs text-error-600 hover:bg-error-50 dark:border-error-500/50 dark:text-error-400 dark:hover:bg-error-500/10"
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
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="border-t border-gray-200 dark:border-gray-800" />

            <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Added Ingredients
              </h4>
              <div className="overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="text-gray-500 dark:text-gray-400">
                      <th className="pb-2 pr-3 font-medium">Item Name</th>
                      <th className="pb-2 pr-3 font-medium">Quantity</th>
                      <th className="pb-2 pr-3 font-medium">Unit</th>
                      <th className="pb-2 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {menuAddedIngredients.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-3 text-gray-500">
                          No ingredients added yet
                        </td>
                      </tr>
                    ) : (
                      menuAddedIngredients.map((row) => (
                        <tr key={row.rowKey}>
                          <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">
                            {row.ingredientName}
                          </td>
                          <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">
                            {row.quantity}
                          </td>
                          <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">
                            {row.unit}
                          </td>
                          <td className="py-2">
                            <button
                              type="button"
                              onClick={() =>
                                setAddedIngredients((prev) =>
                                  prev.filter((x) => x.rowKey !== row.rowKey),
                                )
                              }
                              className="rounded-md border border-error-300 px-2.5 py-1 text-xs text-error-600 hover:bg-error-50 dark:border-error-500/50 dark:text-error-400 dark:hover:bg-error-500/10"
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
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeIngredient}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={ingredientSaving}>
                {ingredientSaving ? 'Saving...' : 'Save Ingredients'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
