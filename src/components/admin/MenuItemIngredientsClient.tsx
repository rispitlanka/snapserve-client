'use client';

import AppLoader from '@/components/common/AppLoader';
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import SearchableSelect from '@/components/form/SearchableSelect';
import Button from '@/components/ui/button/Button';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { listInventoryItems, type InventoryItem } from '@/lib/inventory';
import {
  createMenuAddonIngredient,
  createMenuItemIngredient,
  createMenuVariantIngredient,
  listMenuAddons,
  listMenuItems,
} from '@/lib/menu';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type Props = {
  itemId: string;
};

type IngredientDraftState = {
  ingredientId: string;
  quantity: string;
  unit: string;
};

type MenuVariantRow = {
  id: string;
  label: string;
  price: number;
  isDefault: boolean;
};

type AddedIngredientRow = {
  rowKey: string;
  targetType: 'item' | 'variant' | 'addon';
  variantId?: string;
  variantName?: string;
  addonId?: string;
  addonName?: string;
  ingredientId: string;
  ingredientName: string;
  quantity: number;
  unit: string;
};

type MenuItemInfo = {
  id: string;
  name: string;
  cost: number;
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

const formatMoney = (n: number) =>
  n.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const getBool = (record: Record<string, unknown>, keys: string[]): boolean => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'boolean') return value;
    if (value === 1 || value === '1' || value === 'true') return true;
  }
  return false;
};

const getItemIngredientVariants = (
  variantRows: MenuVariantRow[],
): MenuVariantRow[] => variantRows.filter((variant) => !variant.isDefault);

const parseItemAddonRows = (
  row: Record<string, unknown>,
  addonOptions: { id: string; name: string }[],
): { id: string; name: string }[] => {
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

      const nestedName = nested
        ? getValue(nested, ['name', 'addonName'])
        : getValue(record, ['name', 'addonName']);
      const name =
        addonOptions.find((option) => option.id === addonId)?.name ??
        nestedName ??
        addonId;
      return { id: addonId, name };
    })
    .filter((addon): addon is { id: string; name: string } => addon !== null);
};

const parseItemVariantRows = (
  row: Record<string, unknown>,
): MenuVariantRow[] => {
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
      const nestedName = nested
        ? getValue(nested, ['name', 'variantName', 'varientName'])
        : getValue(record, ['name', 'variantName', 'varientName']);
      const category = nested
        ? getValue(nested, ['variantCategory', 'category', 'variant_category'])
        : getValue(record, ['variantCategory', 'category', 'variant_category']);
      const label =
        category && nestedName
          ? `${category}: ${nestedName}`
          : nestedName || variantId;
      const isDefault =
        getBool(record, ['isDefault', 'default', 'is_default']) ||
        (nested
          ? getBool(nested, ['isDefault', 'default', 'is_default'])
          : false);

      return { id: variantId, label, price, isDefault };
    })
    .filter((item): item is MenuVariantRow => item !== null);
};

const mapIngredient = (
  source: Record<string, unknown>,
  targetType: 'item' | 'variant' | 'addon',
  options: {
    variantId?: string;
    variantName?: string;
    addonId?: string;
    addonName?: string;
    index?: number;
  },
): AddedIngredientRow | null => {
  const ingredientId = getValue(source, [
    'inventoryItemId',
    'ingredientId',
    'itemId',
    'id',
  ]);
  if (!ingredientId) return null;

  const quantity = getNumber(source, ['quantity']);
  const unit = getValue(source, ['unit']);
  const ingredientName =
    getValue(source.inventoryItem as Record<string, unknown>, ['name']) ||
    getValue(source, ['ingredientName', 'name']) ||
    ingredientId;

  const scopeId = options.variantId ?? options.addonId ?? 'item';
  return {
    rowKey: `${targetType}-${scopeId}-${ingredientId}-${options.index ?? 0}`,
    targetType,
    variantId: options.variantId,
    variantName: options.variantName,
    addonId: options.addonId,
    addonName: options.addonName,
    ingredientId,
    ingredientName,
    quantity,
    unit,
  };
};

const resolveExistingIngredients = (
  row: Record<string, unknown>,
  itemVariants: MenuVariantRow[],
  addonRows: { id: string; name: string }[],
): AddedIngredientRow[] => {
  const rootIngredientsRaw = Array.isArray(row.ingredients)
    ? (row.ingredients as Record<string, unknown>[])
    : [];

  const itemIngredients = rootIngredientsRaw
    .map((source, index) => mapIngredient(source, 'item', { index }))
    .filter((value): value is AddedIngredientRow => value !== null);

  const variantsRaw = Array.isArray(row.varients)
    ? (row.varients as Record<string, unknown>[])
    : Array.isArray(row.variants)
      ? (row.variants as Record<string, unknown>[])
      : [];

  const variantIngredients = variantsRaw.flatMap((variant, variantIndex) => {
    const nested =
      variant.variant &&
      typeof variant.variant === 'object' &&
      !Array.isArray(variant.variant)
        ? (variant.variant as Record<string, unknown>)
        : null;
    const variantId =
      (nested ? getValue(nested, ['id', 'variantId', 'varientId']) : '') ||
      getValue(variant, ['variantId', 'varientId', 'masterVariantId']) ||
      getValue(variant, ['id', 'variantId', 'varientId']);
    if (!variantId) return [];

    const variantName =
      itemVariants.find((entry) => entry.id === variantId)?.label ||
      (nested
        ? getValue(nested, ['name', 'variantName', 'varientName'])
        : '') ||
      getValue(variant, ['name', 'variantName', 'varientName']) ||
      variantId;

    const ingredients = Array.isArray(variant.ingredients)
      ? (variant.ingredients as Record<string, unknown>[])
      : [];

    return ingredients
      .map((source, index) =>
        mapIngredient(source, 'variant', {
          variantId,
          variantName,
          index: variantIndex * 100 + index,
        }),
      )
      .filter((value): value is AddedIngredientRow => value !== null);
  });

  const addonIngredients = (
    Array.isArray(row.addons) ? (row.addons as Record<string, unknown>[]) : []
  ).flatMap((addon, addonIndex) => {
    const addonId = getValue(addon, ['addonId', 'id']);
    const addonName =
      getValue(addon, ['addon', 'name', 'addonName']) ||
      addonRows.find((entry) => entry.id === addonId)?.name ||
      addonId;
    const ingredients = Array.isArray(addon.ingredients)
      ? (addon.ingredients as Record<string, unknown>[])
      : [];
    return ingredients
      .map((source, index) =>
        mapIngredient(source, 'addon', {
          addonId,
          addonName,
          index: addonIndex * 100 + index,
        }),
      )
      .filter((value): value is AddedIngredientRow => value !== null);
  });

  return [...itemIngredients, ...variantIngredients, ...addonIngredients];
};

export default function MenuItemIngredientsClient({ itemId }: Props) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [item, setItem] = useState<MenuItemInfo | null>(null);
  const [variants, setVariants] = useState<MenuVariantRow[]>([]);
  const [addons, setAddons] = useState<{ id: string; name: string }[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [existingIngredients, setExistingIngredients] = useState<
    AddedIngredientRow[]
  >([]);

  const [itemIngredientDraft, setItemIngredientDraft] =
    useState<IngredientDraftState>(emptyIngredientDraft());

  const [variantIngredientDrafts, setVariantIngredientDrafts] = useState<
    Record<string, IngredientDraftState>
  >({});
  const [addonIngredientDrafts, setAddonIngredientDrafts] = useState<
    Record<string, IngredientDraftState>
  >({});
  const [addedIngredients, setAddedIngredients] = useState<
    AddedIngredientRow[]
  >([]);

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

      setReady(true);
      setLoading(true);
      try {
        const [itemList, addonList, invList] = await Promise.all([
          listMenuItems(session.accessToken),
          listMenuAddons(session.accessToken),
          listInventoryItems(session.accessToken),
        ]);

        const decodedId = decodeURIComponent(itemId);
        const foundRaw = (itemList as unknown[])
          .filter(
            (x): x is Record<string, unknown> =>
              typeof x === 'object' && x !== null,
          )
          .find((row) => {
            return (
              getValue(row, ['id', 'menuItemId', 'itemId']) === decodedId ||
              getValue(row, ['sku', 'menuSku', 'itemSku']) === decodedId
            );
          });

        if (!foundRaw) {
          toast.error('Menu item not found.');
          router.replace('/manage-menu/list');
          return;
        }

        const found = {
          id: getValue(foundRaw, ['id', 'menuItemId', 'itemId']),
          name: getValue(foundRaw, ['name', 'title', 'itemName']) || 'Unnamed',
          cost: getNumber(foundRaw, ['cost', 'baseCost']),
        };

        const itemVariants = parseItemVariantRows(foundRaw);

        const addonCatalog = (addonList as unknown[])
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

        const itemAddons = parseItemAddonRows(foundRaw, addonCatalog);

        setItem(found);
        setVariants(itemVariants);
        setAddons(itemAddons);
        setExistingIngredients(
          resolveExistingIngredients(foundRaw, itemVariants, itemAddons),
        );
        setInventoryItems(invList);
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Failed to load ingredient page.',
        );
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [itemId, router]);

  const onPickItemIngredient = (id: string) => {
    const inv = inventoryItems.find((i) => i.id === id);
    setItemIngredientDraft((prev) => ({
      ...prev,
      ingredientId: id,
      unit: inv?.unit ?? prev.unit,
    }));
  };

  const onPickVariantIngredient = (variantId: string, id: string) => {
    const inv = inventoryItems.find((i) => i.id === id);
    setVariantIngredientDrafts((prev) => ({
      ...prev,
      [variantId]: {
        ...(prev[variantId] ?? emptyIngredientDraft()),
        ingredientId: id,
        unit: inv?.unit ?? prev[variantId]?.unit ?? '',
      },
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

  const addItemIngredientRow = () => {
    const draft = itemIngredientDraft;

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

    setAddedIngredients((prev) => [
      ...prev,
      {
        rowKey: newRowKey(),
        targetType: 'item',
        ingredientId: draft.ingredientId,
        ingredientName,
        quantity: qty,
        unit,
      },
    ]);

    setItemIngredientDraft(emptyIngredientDraft());
  };

  const addVariantIngredientRow = (variantId: string) => {
    const draft = variantIngredientDrafts[variantId] ?? emptyIngredientDraft();

    if (!variantId) {
      toast.error('Select a variant.');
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
    const variantName =
      variants.find((variant) => variant.id === variantId)?.label ?? variantId;

    setAddedIngredients((prev) => [
      ...prev,
      {
        rowKey: newRowKey(),
        targetType: 'variant',
        variantId,
        variantName,
        ingredientId: draft.ingredientId,
        ingredientName,
        quantity: qty,
        unit,
      },
    ]);

    setVariantIngredientDrafts((prev) => ({
      ...prev,
      [variantId]: emptyIngredientDraft(),
    }));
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

  const onSaveIngredients = async (e: React.FormEvent) => {
    e.preventDefault();
    if (addedIngredients.length === 0) {
      toast.error('Add at least one ingredient.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }

    setSaving(true);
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
            item!.id,
            row.addonId,
            payload,
          );
        } else if (row.targetType === 'variant' && row.variantId) {
          await createMenuVariantIngredient(
            session.accessToken,
            item!.id,
            row.variantId,
            payload,
          );
        } else if (row.targetType === 'item') {
          await createMenuItemIngredient(
            session.accessToken,
            item!.id,
            payload,
          );
        }
      }

      toast.success('Ingredients saved.');
      router.push('/manage-menu/list');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save ingredients.',
      );
    } finally {
      setSaving(false);
    }
  };

  const variantRows = addedIngredients.filter(
    (row): row is AddedIngredientRow & { variantId: string } =>
      row.targetType === 'variant' && Boolean(row.variantId),
  );
  const addonRows = addedIngredients.filter(
    (row): row is AddedIngredientRow & { addonId: string } =>
      row.targetType === 'addon' && Boolean(row.addonId),
  );

  const existingVariantIngredients = existingIngredients.filter(
    (row) => row.targetType === 'variant',
  );
  const existingAddonIngredients = existingIngredients.filter(
    (row): row is AddedIngredientRow & { addonId: string } =>
      row.targetType === 'addon' && Boolean(row.addonId),
  );

  const existingItemIngredients = existingIngredients.filter(
    (row) => row.targetType === 'item',
  );
  const combinedItemIngredients = [
    ...existingItemIngredients,
    ...addedIngredients.filter((r) => r.targetType === 'item'),
  ];
  const combinedAllIngredients = [...existingIngredients, ...addedIngredients];

  const itemIngredientVariants = getItemIngredientVariants(variants);
  const showVariantSections = itemIngredientVariants.length > 0;
  const showAddonSections = addons.length > 0;
  const showItemIngredientSection = !showVariantSections;

  const inventoryIngredientOptions = useMemo(
    () =>
      inventoryItems.map((inv) => ({
        value: inv.id,
        label: inv.name,
      })),
    [inventoryItems],
  );

  if (!ready) return <AppLoader message="Loading ingredients..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Add Ingredient
        </h1>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => router.push('/manage-menu/list')}
        >
          Back
        </Button>
      </div>

      {loading || !item ? (
        <AppLoader message="Loading item details..." />
      ) : (
        <form className="space-y-5" onSubmit={onSaveIngredients}>
          <div className="rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
            <h4 className="mb-3 text-sm font-semibold text-gray-800 dark:text-white/90">
              Menu Info
            </h4>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <Label>Food Name</Label>
                <Input value={item.name} disabled />
              </div>
              <div>
                <Label>Total Cost</Label>
                <Input value={formatMoney(item.cost)} disabled />
              </div>
            </div>
            {showVariantSections ? (
              <div className="mt-4 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="text-gray-500 dark:text-gray-400">
                      <th className="pb-2 pr-3 font-medium">Variant</th>
                      <th className="pb-2 pr-3 text-right font-medium">
                        Price
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {itemIngredientVariants.map((variant) => (
                      <tr key={variant.id}>
                        <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">
                          {variant.label}
                        </td>
                        <td className="py-2 pr-3 text-right text-gray-800 dark:text-gray-200">
                          {formatMoney(variant.price)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>

          <div className="border-t border-gray-200 dark:border-gray-800" />

          {showItemIngredientSection ? (
            <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Add Ingredients for Item
              </h4>
              <div className="grid grid-cols-1 gap-2 lg:grid-cols-4 lg:items-end">
                <div>
                  <Label>Ingredient Item</Label>
                  <SearchableSelect
                    options={inventoryIngredientOptions}
                    value={itemIngredientDraft.ingredientId}
                    onChange={onPickItemIngredient}
                    placeholder="Select item"
                    searchPlaceholder="Search inventory items..."
                    emptyMessage="No inventory items found."
                    disabled={inventoryIngredientOptions.length === 0}
                  />
                </div>
                <div>
                  <Label>Quantity</Label>
                  <Input
                    type="number"
                    min="0"
                    step={0.001}
                    value={itemIngredientDraft.quantity}
                    onChange={(ev) =>
                      setItemIngredientDraft((prev) => ({
                        ...prev,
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
                    value={itemIngredientDraft.unit}
                    onChange={(ev) =>
                      setItemIngredientDraft((prev) => ({
                        ...prev,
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
                    onClick={addItemIngredientRow}
                  >
                    Add
                  </Button>
                </div>
              </div>

              <div className="mt-3 overflow-x-auto">
                <table className="min-w-full text-left text-sm">
                  <thead>
                    <tr className="text-gray-500 dark:text-gray-400">
                      <th className="pb-2 pr-3 font-medium">Ingredient Name</th>
                      <th className="pb-2 pr-3 font-medium">Quantity</th>
                      <th className="pb-2 pr-3 font-medium">Unit</th>
                      <th className="pb-2 font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                    {combinedItemIngredients.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-3 text-gray-500">
                          No ingredients added yet
                        </td>
                      </tr>
                    ) : (
                      combinedItemIngredients.map((row) => (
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
                            {addedIngredients.includes(row) ? (
                              <button
                                type="button"
                                className="text-sm text-red-600 hover:underline dark:text-red-400"
                                onClick={() =>
                                  setAddedIngredients((prev) =>
                                    prev.filter((x) => x.rowKey !== row.rowKey),
                                  )
                                }
                              >
                                Delete
                              </button>
                            ) : (
                              <span className="text-sm text-gray-400">
                                Saved
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ) : showVariantSections ? (
            <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Add Ingredients for Variants
              </h4>
              <div className="space-y-3">
                {itemIngredientVariants.map((variant) => {
                  const variantDraft =
                    variantIngredientDrafts[variant.id] ??
                    emptyIngredientDraft();
                  const rows = variantRows.filter(
                    (row) => row.variantId === variant.id,
                  );

                  return (
                    <div
                      key={variant.id}
                      className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h5 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                          {variant.label}
                        </h5>
                      </div>

                      <div className="grid grid-cols-1 gap-2 lg:grid-cols-4 lg:items-end">
                        <div>
                          <Label>Ingredient Item</Label>
                          <SearchableSelect
                            id={`variant-${variant.id}-ingredient`}
                            options={inventoryIngredientOptions}
                            value={variantDraft.ingredientId}
                            onChange={(value) =>
                              onPickVariantIngredient(variant.id, value)
                            }
                            placeholder="Select item"
                            searchPlaceholder="Search inventory items..."
                            emptyMessage="No inventory items found."
                            disabled={inventoryIngredientOptions.length === 0}
                          />
                        </div>
                        <div>
                          <Label>Quantity</Label>
                          <Input
                            type="number"
                            min="0"
                            step={0.001}
                            value={variantDraft.quantity}
                            onChange={(ev) =>
                              setVariantIngredientDrafts((prev) => ({
                                ...prev,
                                [variant.id]: {
                                  ...(prev[variant.id] ??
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
                            value={variantDraft.unit}
                            onChange={(ev) =>
                              setVariantIngredientDrafts((prev) => ({
                                ...prev,
                                [variant.id]: {
                                  ...(prev[variant.id] ??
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
                            onClick={() => addVariantIngredientRow(variant.id)}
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
                                <td colSpan={4} className="py-3 text-gray-500">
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
                                      className="text-sm text-red-600 hover:underline dark:text-red-400"
                                      onClick={() =>
                                        setAddedIngredients((prev) =>
                                          prev.filter(
                                            (x) => x.rowKey !== row.rowKey,
                                          ),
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
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {showAddonSections ? (
            <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Add Ingredients for Addons
              </h4>
              <div className="space-y-3">
                {addons.map((addon) => {
                  const addonDraft =
                    addonIngredientDrafts[addon.id] ?? emptyIngredientDraft();
                  const rows = addonRows.filter(
                    (row) => row.addonId === addon.id,
                  );

                  return (
                    <div
                      key={addon.id}
                      className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                    >
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h5 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                          {addon.name}
                        </h5>
                      </div>

                      <div className="grid grid-cols-1 gap-2 lg:grid-cols-4 lg:items-end">
                        <div>
                          <Label>Ingredient Item</Label>
                          <SearchableSelect
                            id={`addon-${addon.id}-ingredient`}
                            options={inventoryIngredientOptions}
                            value={addonDraft.ingredientId}
                            onChange={(value) =>
                              onPickAddonIngredient(addon.id, value)
                            }
                            placeholder="Select item"
                            searchPlaceholder="Search inventory items..."
                            emptyMessage="No inventory items found."
                            disabled={inventoryIngredientOptions.length === 0}
                          />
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
                                [addon.id]: {
                                  ...(prev[addon.id] ?? emptyIngredientDraft()),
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
                                [addon.id]: {
                                  ...(prev[addon.id] ?? emptyIngredientDraft()),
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
                            onClick={() => addAddonIngredientRow(addon.id)}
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
                                <td colSpan={4} className="py-3 text-gray-500">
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
                                      className="text-sm text-red-600 hover:underline dark:text-red-400"
                                      onClick={() =>
                                        setAddedIngredients((prev) =>
                                          prev.filter(
                                            (x) => x.rowKey !== row.rowKey,
                                          ),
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
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="border-t border-gray-200 dark:border-gray-800" />

          {showVariantSections ? (
            <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Existing Variant Ingredients
              </h4>
              {existingVariantIngredients.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No existing variant ingredients found.
                </p>
              ) : (
                <div className="space-y-3">
                  {itemIngredientVariants.map((variant) => {
                    const rows = existingVariantIngredients.filter(
                      (row) => row.variantId === variant.id,
                    );
                    if (rows.length === 0) return null;

                    return (
                      <div
                        key={variant.id}
                        className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                      >
                        <h5 className="mb-2 text-sm font-semibold text-gray-800 dark:text-white/90">
                          {variant.label}
                        </h5>
                        <div className="overflow-x-auto">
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
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                              {rows.map((row) => (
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
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          {showAddonSections ? (
            <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
              <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Existing Addon Ingredients
              </h4>
              {existingAddonIngredients.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  No existing addon ingredients found.
                </p>
              ) : (
                <div className="space-y-3">
                  {addons.map((addon) => {
                    const rows = existingAddonIngredients.filter(
                      (row) => row.addonId === addon.id,
                    );
                    if (rows.length === 0) return null;

                    return (
                      <div
                        key={addon.id}
                        className="rounded-lg border border-gray-200 p-3 dark:border-gray-700"
                      >
                        <h5 className="mb-2 text-sm font-semibold text-gray-800 dark:text-white/90">
                          {addon.name}
                        </h5>
                        <div className="overflow-x-auto">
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
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                              {rows.map((row) => (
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
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}

          <div className="space-y-3 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
            <h4 className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Current & Added Ingredients
            </h4>
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead>
                  <tr className="text-gray-500 dark:text-gray-400">
                    <th className="pb-2 pr-3 font-medium">Target</th>
                    <th className="pb-2 pr-3 font-medium">Item Name</th>
                    <th className="pb-2 pr-3 font-medium">Quantity</th>
                    <th className="pb-2 pr-3 font-medium">Unit</th>
                    <th className="pb-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {combinedAllIngredients.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-3 text-gray-500">
                        No ingredients found
                      </td>
                    </tr>
                  ) : (
                    combinedAllIngredients.map((row) => (
                      <tr key={row.rowKey}>
                        <td className="py-2 pr-3 text-gray-800 dark:text-gray-200">
                          {row.targetType === 'item'
                            ? 'Menu Item'
                            : row.targetType === 'variant'
                              ? row.variantName
                              : row.addonName}
                        </td>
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
                          {addedIngredients.includes(row) ? (
                            <button
                              type="button"
                              className="text-sm text-red-600 hover:underline dark:text-red-400"
                              onClick={() =>
                                setAddedIngredients((prev) =>
                                  prev.filter((x) => x.rowKey !== row.rowKey),
                                )
                              }
                            >
                              Delete
                            </button>
                          ) : (
                            <span className="text-sm text-gray-400">Saved</span>
                          )}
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
              onClick={() => router.push('/manage-menu/list')}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={saving || addedIngredients.length === 0}
            >
              {saving ? 'Saving...' : 'Save Ingredients'}
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
