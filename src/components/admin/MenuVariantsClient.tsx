'use client';

import {
  AdminTableFrame,
  AdminTableSection,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Input from '@/components/form/input/InputField';
import InventoryNameSuggestionField from '@/components/form/InventoryNameSuggestionField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { formatVariantCategoryLabel } from '@/lib/format';
import {
  createMenuVariant,
  listMenuVariants,
  updateMenuVariant,
} from '@/lib/menu';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

/** Menu variants in this product are always grouped under the SIZE category. */
const VARIANT_CATEGORY_SIZE = 'SIZE';

type VariantFormState = {
  name: string;
};

const emptyVariantForm: VariantFormState = { name: '' };

type MenuVariantRow = {
  id: string;
  name: string;
  createdAt: string;
};

type VariantSortOption = 'name' | 'recent';

const normalizeText = (value: string) => value.trim().toLowerCase();

const getValue = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return '';
};

const normalizeVariants = (raw: unknown[]): MenuVariantRow[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((row) => {
      const id = getValue(row, ['id', 'variantId']);
      if (!id) return null;
      const variantCategory = getValue(row, [
        'variantCategory',
        'category',
        'variant_category',
        'variantCategoryName',
      ]);
      const name = getValue(row, ['name', 'variantName', 'label']) || 'Unnamed';
      const createdAt = getValue(row, ['createdAt', 'created_at', 'created']);
      return { id, variantCategory, name, createdAt };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null)
    .filter(
      (row) =>
        normalizeText(row.variantCategory) ===
        normalizeText(VARIANT_CATEGORY_SIZE),
    )
    .map(({ id, name, createdAt }) => ({ id, name, createdAt }));

export default function MenuVariantsClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [variants, setVariants] = useState<MenuVariantRow[]>([]);
  const [isLoadingVariants, setIsLoadingVariants] = useState(false);
  const [isSavingVariant, setIsSavingVariant] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isVariantModalOpen, setIsVariantModalOpen] = useState(false);
  const [editingVariantId, setEditingVariantId] = useState<string | null>(null);
  const [variantForm, setVariantForm] =
    useState<VariantFormState>(emptyVariantForm);
  const [variantPage, setVariantPage] = useState(1);
  const [variantPageSize, setVariantPageSize] = useState(10);
  const [variantSort, setVariantSort] = useState<VariantSortOption>('name');

  const refreshVariants = async () => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoadingVariants(true);
    try {
      const list = await listMenuVariants(session.accessToken);
      setVariants(normalizeVariants(list));
    } catch (loadError) {
      toast.error(
        loadError instanceof Error
          ? loadError.message
          : 'Failed to load variants.',
      );
    } finally {
      setIsLoadingVariants(false);
    }
  };

  useEffect(() => {
    const initialize = async () => {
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
      await refreshVariants();
    };

    void initialize();
  }, [router]);

  const filteredVariants = useMemo(() => {
    const query = normalizeText(searchQuery);
    if (!query) return variants;
    return variants.filter((record) =>
      normalizeText(record.name).includes(query),
    );
  }, [variants, searchQuery]);

  const sortedVariants = useMemo(() => {
    const list = [...filteredVariants];
    if (variantSort === 'name') {
      list.sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
      );
    } else {
      list.sort((a, b) => {
        const ta = Date.parse(a.createdAt) || 0;
        const tb = Date.parse(b.createdAt) || 0;
        if (tb !== ta) return tb - ta;
        return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      });
    }
    return list;
  }, [filteredVariants, variantSort]);

  const variantTotalPages = Math.max(
    1,
    Math.ceil(sortedVariants.length / variantPageSize),
  );
  const effectiveVariantPage = Math.min(
    Math.max(1, variantPage),
    variantTotalPages,
  );
  const pagedVariants = useClientPagedSlice(
    sortedVariants,
    effectiveVariantPage,
    variantPageSize,
  );

  const variantNameSuggestions = useMemo(
    () =>
      variants.map((variant) => ({
        id: variant.id,
        name: variant.name,
      })),
    [variants],
  );

  const editingOriginalName = useMemo(() => {
    if (!editingVariantId) return undefined;
    return variants.find((variant) => variant.id === editingVariantId)?.name;
  }, [editingVariantId, variants]);

  const openAddModal = () => {
    setEditingVariantId(null);
    setVariantForm(emptyVariantForm);
    setIsVariantModalOpen(true);
  };

  const openEditModal = (row: MenuVariantRow) => {
    setEditingVariantId(row.id);
    setVariantForm({ name: row.name });
    setIsVariantModalOpen(true);
  };

  const closeVariantModal = () => {
    setIsVariantModalOpen(false);
    setEditingVariantId(null);
    setVariantForm(emptyVariantForm);
  };

  const handleVariantSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const name = variantForm.name.trim();

    if (!name) {
      toast.error('Variant name is required.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsSavingVariant(true);
    try {
      if (editingVariantId) {
        await updateMenuVariant(session.accessToken, editingVariantId, {
          variantCategory: VARIANT_CATEGORY_SIZE,
          name,
        });
        toast.success('Variant updated.');
      } else {
        await createMenuVariant(session.accessToken, {
          variantCategory: VARIANT_CATEGORY_SIZE,
          name,
        });
        toast.success('Variant created.');
      }
      closeVariantModal();
      await refreshVariants();
    } catch (saveError) {
      const message =
        saveError instanceof Error
          ? saveError.message
          : 'Failed to save variant.';
      toast.error(message);
    } finally {
      setIsSavingVariant(false);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading variants..." />;
  }

  const showInitialVariantsLoader = isLoadingVariants && variants.length === 0;
  if (showInitialVariantsLoader) {
    return <AppLoader message="Loading variants..." />;
  }

  const isEditMode = Boolean(editingVariantId);

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Variant
        </h1>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {!isLoadingVariants && variants.length > 0 ? (
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                Sort
              </span>
              <select
                id="menu-variant-sort"
                value={variantSort}
                onChange={(event) => {
                  setVariantSort(event.target.value as VariantSortOption);
                  setVariantPage(1);
                }}
                className="h-10 min-w-44 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              >
                <option value="name">Name (A–Z)</option>
                <option value="recent">Recent (newest first)</option>
              </select>
            </div>
          ) : null}
          <Button type="button" size="sm" onClick={openAddModal}>
            Add variant
          </Button>
        </div>
      </div>

      <AdminTableSection>
        <Input
          type="text"
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Search by name"
          className="h-10! md:max-w-sm"
        />

        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {isLoadingVariants ? (
                <tr>
                  <td
                    colSpan={2}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    Loading variants...
                  </td>
                </tr>
              ) : sortedVariants.length === 0 ? (
                <tr>
                  <td
                    colSpan={2}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    {variants.length === 0
                      ? 'No variants found.'
                      : 'No variants match your search.'}
                  </td>
                </tr>
              ) : (
                pagedVariants.slice.map((row) => (
                  <tr key={row.id}>
                    <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                      {row.name}
                    </td>
                    <td className="px-3 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEditModal(row)}
                        className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                      >
                        Edit
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminTableFrame>

        {!isLoadingVariants ? (
          <ClientTablePagination
            page={pagedVariants.safePage}
            totalPages={pagedVariants.totalPages}
            totalItems={pagedVariants.total}
            pageSize={variantPageSize}
            rangeFrom={pagedVariants.rangeFrom}
            rangeTo={pagedVariants.rangeTo}
            onPageChange={setVariantPage}
            onPageSizeChange={(size) => {
              setVariantPageSize(size);
              setVariantPage(1);
            }}
            disabled={isLoadingVariants}
          />
        ) : null}
      </AdminTableSection>

      <Modal
        isOpen={isVariantModalOpen}
        onClose={closeVariantModal}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72 space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {isEditMode ? 'Edit variant' : 'Add variant'}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Sizes only — category is fixed as{' '}
              {formatVariantCategoryLabel(VARIANT_CATEGORY_SIZE)}. Enter the
              label (e.g. Small, Large).
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleVariantSave}>
            <div>
              <Label>Name</Label>
              <InventoryNameSuggestionField
                id="menu-variant-name"
                value={variantForm.name}
                onChange={(name) =>
                  setVariantForm((prev) => ({
                    ...prev,
                    name,
                  }))
                }
                suggestions={variantNameSuggestions}
                placeholder="e.g. Large"
                excludeName={editingOriginalName}
                emptyMessage="No matching variant names found."
                duplicateMessage="A variant with this name already exists."
                compact
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeVariantModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSavingVariant}>
                {isSavingVariant
                  ? 'Saving...'
                  : isEditMode
                    ? 'Save changes'
                    : 'Create variant'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
