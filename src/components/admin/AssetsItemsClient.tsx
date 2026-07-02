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
import SearchableSelect from '@/components/form/SearchableSelect';
import Input from '@/components/form/input/InputField';
import InventoryNameSuggestionField from '@/components/form/InventoryNameSuggestionField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  formatAssetTransactionReasonLabel,
  formatAssetTransactionTypeLabel,
} from '@/lib/format';
import {
  createAssetItem,
  createAssetTransaction,
  deleteAssetItem,
  getAssetItem,
  listAssetCategories,
  listAssetItems,
  listAssetItemTransactions,
  listAssetLocations,
  updateAssetItem,
  updateAssetTransaction,
} from '@/lib/assets';
import {
  getAuthSession,
  getRestaurantDetails,
  listStaff,
  ROLE_DASHBOARD_ROUTE,
  type Staff,
} from '@/lib/auth';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { resolveLastSku, suggestNextSku } from '@/lib/sku/suggest-next-sku';
import type {
  AssetCategory,
  AssetItem,
  AssetLocation,
  AssetTransaction,
  AssetTransactionReason,
} from '@/types/assets.types';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type AssetItemFormState = {
  sku: string;
  name: string;
  categoryId: string;
  locationId: string;
  currentQuantity: string;
};

type AssetTransactionFormState = {
  type: string;
  quantityChanged: string;
  reason: string;
  date: string;
  handledBy: string;
  notes: string;
};

const initialFormState: AssetItemFormState = {
  sku: '',
  name: '',
  categoryId: '',
  locationId: '',
  currentQuantity: '1',
};

const formatDateTimeLocalValue = (value?: string) => {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '';

  const pad = (input: number) => String(input).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(
    date.getMinutes(),
  )}`;
};

const TRANSACTION_REASONS = [
  'PURCHASED',
  'BROKEN',
  'LOST',
  'RETURNED',
] as const;

const isGenericAdminLabel = (value: string) =>
  value.trim().toLowerCase() === 'admin';

const resolveRestaurantAdminHandledByName = (
  sessionName: string | undefined,
  restaurantDisplayName: string,
) => {
  const displayName = restaurantDisplayName.trim();
  if (displayName) return displayName;

  const trimmedName = sessionName?.trim() ?? '';
  if (trimmedName && !isGenericAdminLabel(trimmedName)) return trimmedName;

  return 'Restaurant Admin';
};

const resolveHandledByDisplay = (
  value: string | undefined,
  restaurantDisplayName: string,
) => {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '-';
  if (isGenericAdminLabel(trimmed)) {
    return restaurantDisplayName.trim() || trimmed;
  }
  return trimmed;
};

const resolveHandledByFormValue = (
  value: string | undefined,
  restaurantDisplayName: string,
) => {
  const trimmed = value?.trim() ?? '';
  if (!trimmed) return '';
  if (isGenericAdminLabel(trimmed)) {
    return restaurantDisplayName.trim() || trimmed;
  }
  return trimmed;
};

const createInitialTransactionForm = (): AssetTransactionFormState => ({
  type: 'ADD',
  quantityChanged: '1',
  reason: '',
  date: formatDateTimeLocalValue(),
  handledBy: '',
  notes: '',
});

export default function AssetsItemsClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [items, setItems] = useState<AssetItem[]>([]);
  const [categories, setCategories] = useState<AssetCategory[]>([]);
  const [locations, setLocations] = useState<AssetLocation[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [restaurantDisplayName, setRestaurantDisplayName] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [isTransactionSaving, setIsTransactionSaving] = useState(false);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [originalItemName, setOriginalItemName] = useState('');
  const [editingTransactionId, setEditingTransactionId] = useState<
    string | null
  >(null);
  const [deletingItem, setDeletingItem] = useState<AssetItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<AssetItem | null>(null);
  const [detailError, setDetailError] = useState('');
  const [transactionError, setTransactionError] = useState('');
  const [form, setForm] = useState<AssetItemFormState>(initialFormState);
  const [transactionForm, setTransactionForm] =
    useState<AssetTransactionFormState>(createInitialTransactionForm());
  const [error, setError] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [searchQuery, setSearchQuery] = useState('');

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

  const reload = useCallback(async (accessToken: string) => {
    const [
      nextItems,
      nextCategories,
      nextLocations,
      nextStaff,
      restaurantDetails,
    ] = await Promise.all([
      listAssetItems(accessToken).catch(() => [] as AssetItem[]),
      listAssetCategories(accessToken).catch(() => [] as AssetCategory[]),
      listAssetLocations(accessToken).catch(() => [] as AssetLocation[]),
      listStaff(accessToken).catch(() => [] as Staff[]),
      getRestaurantDetails(accessToken).catch(() => null),
    ]);
    setItems(nextItems);
    setCategories(nextCategories);
    setLocations(nextLocations);
    setStaff(nextStaff);
    setRestaurantDisplayName(restaurantDetails?.displayName?.trim() ?? '');
  }, []);

  useEffect(() => {
    const init = async () => {
      const session = getScopedAdminSession();
      if (!session) return;
      setSessionReady(true);
      setIsLoading(true);
      try {
        await reload(session.accessToken);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Failed to load asset items.',
        );
      } finally {
        setIsLoading(false);
      }
    };
    void init();
  }, [getScopedAdminSession, reload]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const categoryName = item.category?.name ?? '';
      const locationName = item.location?.name ?? '';
      return [
        item.sku ?? '',
        item.name,
        item.categoryId,
        categoryName,
        item.locationId,
        locationName,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [items, searchQuery]);

  const paged = useClientPagedSlice(filtered, page, pageSize);
  const currentPage = paged.safePage;

  const assetItemNameSuggestions = useMemo(
    () =>
      items.map((item) => ({
        id: item.id,
        name: item.name,
        hint:
          [item.category?.name, item.location?.name]
            .filter(Boolean)
            .join(' · ') || undefined,
      })),
    [items],
  );

  const handledByOptions = useMemo(() => {
    const names = new Set<string>();
    const session = getAuthSession();
    const adminHandledByName = resolveRestaurantAdminHandledByName(
      session?.user?.name,
      restaurantDisplayName,
    );
    if (adminHandledByName) names.add(adminHandledByName);

    for (const member of staff) {
      const memberName = member.name?.trim();
      if (memberName && !isGenericAdminLabel(memberName)) names.add(memberName);
    }

    return Array.from(names)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
      .map((name) => ({ value: name, label: name }));
  }, [restaurantDisplayName, staff]);

  const openCreateModal = () => {
    setEditingItemId(null);
    setOriginalItemName('');
    const lastSku = resolveLastSku(items);
    setForm({
      ...initialFormState,
      sku: suggestNextSku(lastSku),
    });
    setError('');
    setIsModalOpen(true);
  };

  const openEditModal = (item: AssetItem) => {
    setEditingItemId(item.id);
    setOriginalItemName(item.name);
    setForm({
      sku: '',
      name: item.name,
      categoryId: item.categoryId,
      locationId: item.locationId,
      currentQuantity: String(item.currentQuantity),
    });
    setError('');
    setIsModalOpen(true);
  };

  const openDeleteModal = (item: AssetItem) => {
    setDeletingItem(item);
    setError('');
    setIsDeleteModalOpen(true);
  };

  const openDetailModal = useCallback(
    async (item: AssetItem) => {
      const session = getScopedAdminSession();
      if (!session) return;

      setSelectedItem(item);
      setDetailError('');
      setIsDetailLoading(true);
      setIsDetailModalOpen(true);

      try {
        const detail = await getAssetItem(session.accessToken, item.id);
        let transactions = detail.transactions;

        if (!transactions || transactions.length === 0) {
          transactions = await listAssetItemTransactions(
            session.accessToken,
            item.id,
          ).catch(() => []);
        }

        setSelectedItem({ ...detail, transactions });
      } catch (err) {
        setDetailError(
          err instanceof Error
            ? err.message
            : 'Failed to load asset item details.',
        );
      } finally {
        setIsDetailLoading(false);
      }
    },
    [getScopedAdminSession],
  );

  const reloadSelectedItem = useCallback(
    async (accessToken: string, itemId: string) => {
      const detail = await getAssetItem(accessToken, itemId);
      let transactions = detail.transactions;

      if (!transactions || transactions.length === 0) {
        transactions = await listAssetItemTransactions(
          accessToken,
          itemId,
        ).catch(() => []);
      }

      const enriched = { ...detail, transactions };
      setSelectedItem(enriched);
      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, ...enriched } : item,
        ),
      );
      return enriched;
    },
    [],
  );

  const closeDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setDeletingItem(null);
  };

  const closeDetailModal = () => {
    setIsDetailModalOpen(false);
    setSelectedItem(null);
    setDetailError('');
    setIsDetailLoading(false);
    setIsTransactionModalOpen(false);
    setEditingTransactionId(null);
    setTransactionError('');
    setTransactionForm(createInitialTransactionForm());
  };

  const openAddTransactionModal = () => {
    if (!selectedItem) return;
    setEditingTransactionId(null);
    setTransactionForm(createInitialTransactionForm());
    setTransactionError('');
    setIsTransactionModalOpen(true);
  };

  const openEditTransactionModal = (transaction: AssetTransaction) => {
    setEditingTransactionId(transaction.id);
    setTransactionForm({
      type: transaction.type || 'ADD',
      quantityChanged: String(transaction.quantityChanged),
      reason: transaction.reason ?? '',
      date: formatDateTimeLocalValue(transaction.date ?? transaction.createdAt),
      handledBy: resolveHandledByFormValue(
        transaction.handledBy,
        restaurantDisplayName,
      ),
      notes: transaction.notes ?? '',
    });
    setTransactionError('');
    setIsTransactionModalOpen(true);
  };

  const closeTransactionModal = () => {
    setIsTransactionModalOpen(false);
    setEditingTransactionId(null);
    setTransactionError('');
    setTransactionForm(createInitialTransactionForm());
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingItemId(null);
    setOriginalItemName('');
    setForm(initialFormState);
    setError('');
  };

  const handleSave = async (event?: React.FormEvent) => {
    event?.preventDefault();
    setError('');

    const sku = form.sku.trim();
    const name = form.name.trim();
    const categoryId = form.categoryId.trim();
    const locationId = form.locationId.trim();
    const quantity = Number(form.currentQuantity);

    if (!name || !categoryId || !locationId) {
      setError('Name, category, and location are required.');
      return;
    }

    if (!editingItemId) {
      if (!sku) {
        setError('Asset SKU is required.');
        return;
      }
      if (!Number.isInteger(quantity) || quantity < 0) {
        setError('Current quantity must be a whole number of 0 or greater.');
        return;
      }
    }

    const session = getScopedAdminSession();
    if (!session) return;

    setIsSaving(true);
    try {
      if (editingItemId) {
        await updateAssetItem(session.accessToken, editingItemId, {
          name,
          categoryId,
          locationId,
        });
        toast.success('Asset item updated.');
      } else {
        await createAssetItem(session.accessToken, {
          sku,
          name,
          categoryId,
          locationId,
          currentQuantity: quantity,
        });
        toast.success('Asset item created.');
      }
      closeModal();
      await reload(session.accessToken);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : editingItemId
            ? 'Failed to update asset item.'
            : 'Failed to create asset item.';
      setError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    const session = getScopedAdminSession();
    if (!session) return;

    setIsSaving(true);
    try {
      await deleteAssetItem(session.accessToken, deletingItem.id);
      toast.success('Asset item deleted.');
      closeDeleteModal();
      await reload(session.accessToken);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to delete asset item.';
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTransaction = async (event?: React.FormEvent) => {
    event?.preventDefault();
    setTransactionError('');

    const session = getScopedAdminSession();
    if (!session || !selectedItem) return;

    const type = transactionForm.type.trim();
    const quantityChanged = Number(transactionForm.quantityChanged);
    const dateValue = transactionForm.date.trim();

    if (!type) {
      setTransactionError('Transaction type is required.');
      return;
    }

    if (!Number.isInteger(quantityChanged) || quantityChanged <= 0) {
      setTransactionError(
        'Quantity changed must be a whole number greater than 0.',
      );
      return;
    }

    if (!dateValue) {
      setTransactionError('Transaction date is required.');
      return;
    }

    const transactionDate = new Date(dateValue);
    if (Number.isNaN(transactionDate.getTime())) {
      setTransactionError('Enter a valid transaction date.');
      return;
    }

    if (transactionDate.getTime() > Date.now()) {
      setTransactionError('Transaction date cannot be in the future.');
      return;
    }

    const reasonValue = transactionForm.reason.trim();
    if (!reasonValue) {
      setTransactionError('Reason is required.');
      return;
    }

    if (
      !TRANSACTION_REASONS.includes(
        reasonValue as (typeof TRANSACTION_REASONS)[number],
      )
    ) {
      setTransactionError(
        'Reason must be one of: BROKEN, LOST, PURCHASED, RETURNED.',
      );
      return;
    }

    const handledByValue = transactionForm.handledBy.trim();
    if (!handledByValue) {
      setTransactionError('Handled by is required.');
      return;
    }

    setIsTransactionSaving(true);
    try {
      if (editingTransactionId) {
        await updateAssetTransaction(
          session.accessToken,
          editingTransactionId,
          {
            type,
            quantityChanged,
            reason: reasonValue as AssetTransactionReason,
            date: transactionDate.toISOString(),
            handledBy: handledByValue,
            notes: transactionForm.notes.trim() || undefined,
          },
        );
        toast.success('Transaction updated.');
      } else {
        await createAssetTransaction(session.accessToken, selectedItem.id, {
          type,
          quantityChanged,
          reason: reasonValue as AssetTransactionReason,
          date: transactionDate.toISOString(),
          handledBy: handledByValue,
          notes: transactionForm.notes.trim() || undefined,
        });
        toast.success('Transaction added.');
      }

      await reloadSelectedItem(session.accessToken, selectedItem.id);
      await reload(session.accessToken);
      closeTransactionModal();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : editingTransactionId
            ? 'Failed to update transaction.'
            : 'Failed to create transaction.';
      setTransactionError(message);
      toast.error(message);
    } finally {
      setIsTransactionSaving(false);
    }
  };

  if (!sessionReady) return <AppLoader message="Loading asset items..." />;

  const categoryOptions = categories.map((category) => ({
    value: category.id,
    label: category.name,
  }));
  const locationOptions = locations.map((location) => ({
    value: location.id,
    label: location.name,
  }));
  const reasonOptions = TRANSACTION_REASONS.map((reason) => ({
    value: reason,
    label: formatAssetTransactionReasonLabel(reason),
  }));
  const maxTransactionDateTime = formatDateTimeLocalValue();

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Manage Asset Items
        </h1>
        <Button type="button" size="sm" onClick={openCreateModal}>
          Add Asset Item
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900/50">
          <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Items
          </p>
          <p className="mt-2 text-2xl font-semibold text-gray-800 dark:text-white/90">
            {items.length}
          </p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900/50">
          <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Categories
          </p>
          <p className="mt-2 text-2xl font-semibold text-gray-800 dark:text-white/90">
            {categories.length}
          </p>
        </div>
        <div className="rounded-2xl border border-gray-200 bg-gray-50 p-4 dark:border-gray-800 dark:bg-gray-900/50">
          <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
            Locations
          </p>
          <p className="mt-2 text-2xl font-semibold text-gray-800 dark:text-white/90">
            {locations.length}
          </p>
        </div>
      </div>

      <AdminTableSection>
        {isLoading ? (
          <AppLoader message="Loading asset items..." />
        ) : error ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300">
            {error}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-400">
            No asset items found. Create the first one using the button above.
          </div>
        ) : (
          <>
            <Input
              id="asset-items-search"
              type="text"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Search by name, SKU, category, or location..."
              className="h-10! md:max-w-sm"
            />
            {paged.slice.length === 0 ? (
              <div className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400">
                No asset items match your search.
              </div>
            ) : (
              <>
                <AdminTableFrame>
                  <Table>
                    <TableHeader>
                      <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                        <TableCell isHeader className="px-3 py-3">
                          SKU
                        </TableCell>
                        <TableCell isHeader className="px-3 py-3">
                          Name
                        </TableCell>
                        <TableCell isHeader className="px-3 py-3">
                          Category
                        </TableCell>
                        <TableCell isHeader className="px-3 py-3">
                          Location
                        </TableCell>
                        <TableCell isHeader className="px-3 py-3 text-right">
                          Quantity
                        </TableCell>
                        <TableCell isHeader className="px-3 py-3 text-right">
                          Actions
                        </TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {paged.slice.map((item) => (
                        <TableRow
                          key={item.id}
                          className="transition-colors hover:bg-gray-50/70 dark:hover:bg-gray-900/40"
                        >
                          <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                            {item.sku ?? '—'}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-white/90">
                            {item.name}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                            {item.category?.name ?? '—'}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                            {item.location?.name ?? '—'}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-right text-sm tabular-nums text-gray-800 dark:text-gray-100">
                            {item.currentQuantity}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => void openDetailModal(item)}
                                className="rounded-md border border-brand-300 px-2.5 py-1 text-xs text-brand-700 hover:bg-brand-50 dark:border-brand-500/50 dark:text-brand-300 dark:hover:bg-brand-500/10"
                              >
                                Transactions
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => openDeleteModal(item)}
                                className="rounded-md border border-error-300 px-2.5 py-1 text-xs text-error-600 hover:bg-error-50 dark:border-error-500/50 dark:text-error-400 dark:hover:bg-error-500/10"
                              >
                                Delete
                              </button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </AdminTableFrame>

                <ClientTablePagination
                  page={currentPage}
                  totalPages={paged.totalPages}
                  totalItems={paged.total}
                  pageSize={pageSize}
                  rangeFrom={paged.rangeFrom}
                  rangeTo={paged.rangeTo}
                  onPageChange={setPage}
                  onPageSizeChange={(size) => {
                    setPageSize(size);
                    setPage(1);
                  }}
                  disabled={isLoading}
                />
              </>
            )}
          </>
        )}
      </AdminTableSection>

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        className="max-w-190 overflow-visible p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {editingItemId ? 'Edit Asset Item' : 'Add Asset Item'}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {editingItemId
                ? 'Update the asset item name, category, and location.'
                : 'Create a new asset item with category, location, and initial stock.'}
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleSave}>
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                {!editingItemId ? (
                  <div>
                    <Label htmlFor="asset-item-sku">
                      Asset SKU <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="asset-item-sku"
                      type="text"
                      value={form.sku}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          sku: event.target.value,
                        }))
                      }
                      placeholder="SKU-ASSET-001"
                      required
                    />
                  </div>
                ) : null}

                <div className={editingItemId ? 'sm:col-span-2' : undefined}>
                  <Label htmlFor="asset-item-name">
                    Name <span className="text-red-500">*</span>
                  </Label>
                  <InventoryNameSuggestionField
                    id="asset-item-name"
                    value={form.name}
                    onChange={(name) =>
                      setForm((current) => ({
                        ...current,
                        name,
                      }))
                    }
                    suggestions={assetItemNameSuggestions}
                    placeholder="Commercial Oven"
                    excludeName={originalItemName || undefined}
                    emptyMessage="No matching asset item names found."
                    duplicateMessage="An asset item with this name already exists."
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="asset-item-category">
                    Category <span className="text-red-500">*</span>
                  </Label>
                  <select
                    id="asset-item-category"
                    value={form.categoryId}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        categoryId: event.target.value,
                      }))
                    }
                    className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                  >
                    <option value="" disabled>
                      Select category
                    </option>
                    {categoryOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <Label htmlFor="asset-item-location">
                    Location <span className="text-red-500">*</span>
                  </Label>
                  <select
                    id="asset-item-location"
                    value={form.locationId}
                    onChange={(event) =>
                      setForm((current) => ({
                        ...current,
                        locationId: event.target.value,
                      }))
                    }
                    className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                  >
                    <option value="" disabled>
                      Select location
                    </option>
                    {locationOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                {!editingItemId ? (
                  <>
                    <Label htmlFor="asset-item-quantity">
                      Current Quantity
                    </Label>
                    <Input
                      id="asset-item-quantity"
                      type="number"
                      min="0"
                      step={1}
                      value={form.currentQuantity}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          currentQuantity: event.target.value,
                        }))
                      }
                      placeholder="3"
                      className="md:max-w-xs"
                    />
                  </>
                ) : (
                  <>
                    <Label htmlFor="asset-item-quantity-readonly">
                      Current Quantity
                    </Label>
                    <Input
                      id="asset-item-quantity-readonly"
                      type="text"
                      value={String(
                        items.find((item) => item.id === editingItemId)
                          ?.currentQuantity ?? '—',
                      )}
                      disabled
                      className="md:max-w-xs"
                    />
                  </>
                )}
              </div>
            </div>

            {error ? (
              <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
            ) : null}

            <div className="flex justify-end gap-3">
              <Button type="button" variant="outline" onClick={closeModal}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving
                  ? 'Saving...'
                  : editingItemId
                    ? 'Update Asset Item'
                    : 'Save Asset Item'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={isDeleteModalOpen}
        onClose={closeDeleteModal}
        className="max-w-140 p-4 sm:p-6"
      >
        <div className="space-y-4">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Delete Asset Item
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {deletingItem
                ? `Delete ${deletingItem.name}${deletingItem.sku ? ` (${deletingItem.sku})` : ''}?`
                : 'Delete this asset item?'}{' '}
              This action cannot be undone.
            </p>
          </div>

          <div className="flex justify-end gap-3">
            <Button type="button" variant="outline" onClick={closeDeleteModal}>
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmDelete}
              disabled={isSaving}
            >
              {isSaving ? 'Deleting...' : 'Delete Asset Item'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isDetailModalOpen}
        onClose={closeDetailModal}
        showCloseButton={false}
        className="max-w-240 p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div className="flex flex-col gap-3 pr-12 sm:flex-row sm:items-start sm:justify-between sm:pr-0">
            <div className="space-y-1">
              <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
                Transaction History
              </h3>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {selectedItem
                  ? `${selectedItem.name}${selectedItem.sku ? ` · ${selectedItem.sku}` : ''}`
                  : 'Load transactions for the selected asset item.'}
              </p>
            </div>

            <div className="flex items-center gap-2 self-start">
              <Button
                type="button"
                size="sm"
                onClick={openAddTransactionModal}
                disabled={!selectedItem || isDetailLoading}
              >
                Add Transaction
              </Button>
              <button
                type="button"
                onClick={closeDetailModal}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-100 text-gray-400 transition-colors hover:bg-gray-200 hover:text-gray-700 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-white"
                aria-label="Close transaction history"
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M6.04289 16.5413C5.65237 16.9318 5.65237 17.565 6.04289 17.9555C6.43342 18.346 7.06658 18.346 7.45711 17.9555L11.9987 13.4139L16.5408 17.956C16.9313 18.3466 17.5645 18.3466 17.955 17.956C18.3455 17.5655 18.3455 16.9323 17.955 16.5418L13.4129 11.9997L17.955 7.4576C18.3455 7.06707 18.3455 6.43391 17.955 6.04338C17.5645 5.65286 16.9313 5.65286 16.5408 6.04338L11.9987 10.5855L7.45711 6.0439C7.06658 5.65338 6.43342 5.65338 6.04289 6.0439C5.65237 6.43442 5.65237 7.06759 6.04289 7.45811L10.5845 11.9997L6.04289 16.5413Z"
                    fill="currentColor"
                  />
                </svg>
              </button>
            </div>
          </div>

          {isDetailLoading ? (
            <AppLoader message="Loading transaction history..." />
          ) : detailError ? (
            <div className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 dark:border-red-900/50 dark:bg-red-950/20 dark:text-red-300">
              {detailError}
            </div>
          ) : selectedItem ? (
            <div className="space-y-5">
              <div className="grid gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm dark:border-gray-800 dark:bg-gray-900/40 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Name
                  </p>
                  <p className="mt-1 font-medium text-gray-800 dark:text-white/90">
                    {selectedItem.name}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    SKU
                  </p>
                  <p className="mt-1 font-medium text-gray-800 dark:text-white/90">
                    {selectedItem.sku ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Current Quantity
                  </p>
                  <p className="mt-1 font-medium tabular-nums text-gray-800 dark:text-white/90">
                    {selectedItem.currentQuantity}
                  </p>
                </div>
                <div>
                  <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    Location
                  </p>
                  <p className="mt-1 font-medium text-gray-800 dark:text-white/90">
                    {selectedItem.location?.name ?? '—'}
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                {selectedItem.transactions &&
                selectedItem.transactions.length > 0 ? (
                  <div className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800">
                    <Table>
                      <TableHeader>
                        <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                          <TableCell isHeader className="px-3 py-3">
                            Date
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3">
                            Type
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3 text-right">
                            Qty
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3">
                            Reason
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3">
                            Handled By
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3">
                            Notes
                          </TableCell>
                          <TableCell isHeader className="px-3 py-3 text-right">
                            Actions
                          </TableCell>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                        {selectedItem.transactions.map((transaction) => (
                          <TableRow key={transaction.id}>
                            <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-300">
                              {transaction.date
                                ? new Date(transaction.date).toLocaleString()
                                : (transaction.createdAt ?? '-')}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm font-medium text-gray-800 dark:text-white/90">
                              {formatAssetTransactionTypeLabel(
                                transaction.type,
                              )}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-white/90">
                              {transaction.quantityChanged}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-300">
                              {transaction.reason
                                ? formatAssetTransactionReasonLabel(
                                    transaction.reason,
                                  )
                                : '-'}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-sm text-gray-700 dark:text-gray-300">
                              {resolveHandledByDisplay(
                                transaction.handledBy,
                                restaurantDisplayName,
                              )}
                            </TableCell>
                            <TableCell className="max-w-xs px-3 py-3 text-sm text-gray-700 dark:text-gray-300">
                              {transaction.notes?.trim() ? (
                                <span className="line-clamp-3 whitespace-pre-wrap">
                                  {transaction.notes.trim()}
                                </span>
                              ) : (
                                '—'
                              )}
                            </TableCell>
                            <TableCell className="px-3 py-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  openEditTransactionModal(transaction)
                                }
                                className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                              >
                                Edit
                              </button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-sm text-gray-500 dark:border-gray-700 dark:bg-gray-900/40 dark:text-gray-400">
                    No transactions found for this asset item.
                  </div>
                )}
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      <Modal
        isOpen={isTransactionModalOpen}
        onClose={closeTransactionModal}
        className="max-w-160 p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {editingTransactionId ? 'Edit Transaction' : 'Add Transaction'}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {selectedItem
                ? `${selectedItem.name}${selectedItem.sku ? ` · ${selectedItem.sku}` : ''}`
                : 'Create or update a transaction for this asset item.'}
            </p>
          </div>

          <form className="space-y-5" onSubmit={handleSaveTransaction}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="asset-transaction-type">Type</Label>
                <select
                  id="asset-transaction-type"
                  value={transactionForm.type}
                  onChange={(event) =>
                    setTransactionForm((current) => ({
                      ...current,
                      type: event.target.value,
                    }))
                  }
                  className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                >
                  <option value="ADD">
                    {formatAssetTransactionTypeLabel('ADD')}
                  </option>
                  <option value="DEDUCT">
                    {formatAssetTransactionTypeLabel('DEDUCT')}
                  </option>
                </select>
              </div>

              <div>
                <Label htmlFor="asset-transaction-quantity">
                  Quantity Changed
                </Label>
                <Input
                  id="asset-transaction-quantity"
                  type="number"
                  min="1"
                  step={1}
                  value={transactionForm.quantityChanged}
                  onChange={(event) =>
                    setTransactionForm((current) => ({
                      ...current,
                      quantityChanged: event.target.value,
                    }))
                  }
                  placeholder="1"
                />
              </div>

              <div>
                <Label htmlFor="asset-transaction-reason" required>
                  Reason
                </Label>
                <SearchableSelect
                  id="asset-transaction-reason"
                  options={reasonOptions}
                  value={transactionForm.reason}
                  onChange={(value) =>
                    setTransactionForm((current) => ({
                      ...current,
                      reason: value,
                    }))
                  }
                  placeholder="Select reason"
                  searchPlaceholder="Search reasons..."
                  emptyMessage="No reasons found."
                />
              </div>

              <div>
                <Label htmlFor="asset-transaction-date" required>
                  Date
                </Label>
                <Input
                  id="asset-transaction-date"
                  type="datetime-local"
                  value={transactionForm.date}
                  max={maxTransactionDateTime}
                  onChange={(event) =>
                    setTransactionForm((current) => ({
                      ...current,
                      date: event.target.value,
                    }))
                  }
                />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="asset-transaction-handled-by" required>
                  Handled By
                </Label>
                <SearchableSelect
                  id="asset-transaction-handled-by"
                  options={handledByOptions}
                  value={transactionForm.handledBy}
                  onChange={(value) =>
                    setTransactionForm((current) => ({
                      ...current,
                      handledBy: value,
                    }))
                  }
                  placeholder="Select person"
                  searchPlaceholder="Search staff..."
                  emptyMessage={
                    handledByOptions.length === 0
                      ? 'No staff found.'
                      : 'No matches found.'
                  }
                />
              </div>

              <div className="sm:col-span-2">
                <Label htmlFor="asset-transaction-notes">Notes</Label>
                <textarea
                  id="asset-transaction-notes"
                  value={transactionForm.notes}
                  onChange={(event) =>
                    setTransactionForm((current) => ({
                      ...current,
                      notes: event.target.value,
                    }))
                  }
                  placeholder="Additional transaction notes"
                  rows={3}
                  className="w-full resize-y rounded-lg border border-gray-300 bg-transparent px-4 py-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                />
              </div>
            </div>

            {transactionError ? (
              <p className="text-sm text-red-600 dark:text-red-400">
                {transactionError}
              </p>
            ) : null}

            <div className="flex justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={closeTransactionModal}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isTransactionSaving}>
                {isTransactionSaving
                  ? 'Saving...'
                  : editingTransactionId
                    ? 'Update Transaction'
                    : 'Add Transaction'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </section>
  );
}
