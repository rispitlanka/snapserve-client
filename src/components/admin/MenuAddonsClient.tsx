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
import { createMenuAddon, listMenuAddons, updateMenuAddon } from '@/lib/menu';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type AddonFormState = {
  name: string;
};

const emptyAddonForm: AddonFormState = { name: '' };

type MenuAddonRow = {
  id: string;
  name: string;
  createdAt: string;
};

type AddonSortOption = 'name' | 'recent';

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

const normalizeAddons = (raw: unknown[]): MenuAddonRow[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((row) => {
      const id = getValue(row, ['id', 'addonId']);
      if (!id) return null;
      const name = getValue(row, ['name', 'addonName', 'label']) || 'Unnamed';
      const createdAt = getValue(row, ['createdAt', 'created_at', 'created']);
      return { id, name, createdAt };
    })
    .filter((row): row is MenuAddonRow => row !== null);

export default function MenuAddonsClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [addons, setAddons] = useState<MenuAddonRow[]>([]);
  const [isLoadingAddons, setIsLoadingAddons] = useState(false);
  const [isSavingAddon, setIsSavingAddon] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddonModalOpen, setIsAddonModalOpen] = useState(false);
  const [editingAddonId, setEditingAddonId] = useState<string | null>(null);
  const [addonForm, setAddonForm] = useState<AddonFormState>(emptyAddonForm);
  const [addonPage, setAddonPage] = useState(1);
  const [addonPageSize, setAddonPageSize] = useState(10);
  const [addonSort, setAddonSort] = useState<AddonSortOption>('name');

  const refreshAddons = async () => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoadingAddons(true);
    try {
      const list = await listMenuAddons(session.accessToken);
      setAddons(normalizeAddons(list));
    } catch (loadError) {
      toast.error(
        loadError instanceof Error
          ? loadError.message
          : 'Failed to load add-ons.',
      );
    } finally {
      setIsLoadingAddons(false);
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
      await refreshAddons();
    };

    void initialize();
  }, [router]);

  const filteredAddons = useMemo(() => {
    const query = normalizeText(searchQuery);
    if (!query) return addons;
    return addons.filter((record) =>
      normalizeText(record.name).includes(query),
    );
  }, [addons, searchQuery]);

  const sortedAddons = useMemo(() => {
    const list = [...filteredAddons];
    if (addonSort === 'name') {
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
  }, [filteredAddons, addonSort]);

  const addonTotalPages = Math.max(
    1,
    Math.ceil(sortedAddons.length / addonPageSize),
  );
  const effectiveAddonPage = Math.min(Math.max(1, addonPage), addonTotalPages);
  const pagedAddons = useClientPagedSlice(
    sortedAddons,
    effectiveAddonPage,
    addonPageSize,
  );

  const addonNameSuggestions = useMemo(
    () =>
      addons.map((addon) => ({
        id: addon.id,
        name: addon.name,
      })),
    [addons],
  );

  const editingOriginalName = useMemo(() => {
    if (!editingAddonId) return undefined;
    return addons.find((addon) => addon.id === editingAddonId)?.name;
  }, [addons, editingAddonId]);

  const openAddModal = () => {
    setEditingAddonId(null);
    setAddonForm(emptyAddonForm);
    setIsAddonModalOpen(true);
  };

  const openEditModal = (row: MenuAddonRow) => {
    setEditingAddonId(row.id);
    setAddonForm({ name: row.name });
    setIsAddonModalOpen(true);
  };

  const closeAddonModal = () => {
    setIsAddonModalOpen(false);
    setEditingAddonId(null);
    setAddonForm(emptyAddonForm);
  };

  const handleAddonSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const name = addonForm.name.trim();
    if (!name) {
      toast.error('Add-on name is required.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsSavingAddon(true);
    try {
      if (editingAddonId) {
        await updateMenuAddon(session.accessToken, editingAddonId, { name });
        toast.success('Add-on updated.');
      } else {
        await createMenuAddon(session.accessToken, { name });
        toast.success('Add-on created.');
      }
      closeAddonModal();
      await refreshAddons();
    } catch (saveError) {
      const message =
        saveError instanceof Error
          ? saveError.message
          : 'Failed to save add-on.';
      toast.error(message);
    } finally {
      setIsSavingAddon(false);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading add-ons..." />;
  }

  const showInitialAddonsLoader = isLoadingAddons && addons.length === 0;
  if (showInitialAddonsLoader) {
    return <AppLoader message="Loading add-ons..." />;
  }

  const isEditMode = Boolean(editingAddonId);

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Add On
        </h1>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {!isLoadingAddons && addons.length > 0 ? (
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                Sort
              </span>
              <select
                id="menu-addon-sort"
                value={addonSort}
                onChange={(event) => {
                  setAddonSort(event.target.value as AddonSortOption);
                  setAddonPage(1);
                }}
                className="h-10 min-w-44 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              >
                <option value="name">Name (A–Z)</option>
                <option value="recent">Recent (newest first)</option>
              </select>
            </div>
          ) : null}
          <Button type="button" size="sm" onClick={openAddModal}>
            Add add-on
          </Button>
        </div>
      </div>

      <AdminTableSection>
        <Input
          type="text"
          value={searchQuery}
          onChange={(event) => {
            setSearchQuery(event.target.value);
            setAddonPage(1);
          }}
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
              {isLoadingAddons ? (
                <tr>
                  <td
                    colSpan={2}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    Loading add-ons...
                  </td>
                </tr>
              ) : sortedAddons.length === 0 ? (
                <tr>
                  <td
                    colSpan={2}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    {addons.length === 0
                      ? 'No add-ons found.'
                      : 'No add-ons match your search.'}
                  </td>
                </tr>
              ) : (
                pagedAddons.slice.map((row) => (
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

        {!isLoadingAddons ? (
          <ClientTablePagination
            page={pagedAddons.safePage}
            totalPages={pagedAddons.totalPages}
            totalItems={pagedAddons.total}
            pageSize={addonPageSize}
            rangeFrom={pagedAddons.rangeFrom}
            rangeTo={pagedAddons.rangeTo}
            onPageChange={setAddonPage}
            onPageSizeChange={(size) => {
              setAddonPageSize(size);
              setAddonPage(1);
            }}
            disabled={isLoadingAddons}
          />
        ) : null}
      </AdminTableSection>

      <Modal
        isOpen={isAddonModalOpen}
        onClose={closeAddonModal}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72 space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {isEditMode ? 'Edit add-on' : 'Add add-on'}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {isEditMode
                ? 'Update the add-on name.'
                : 'Create a reusable add-on for menu items.'}
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleAddonSave}>
            <div>
              <Label>Name</Label>
              <InventoryNameSuggestionField
                id="menu-addon-name"
                value={addonForm.name}
                onChange={(name) =>
                  setAddonForm((prev) => ({
                    ...prev,
                    name,
                  }))
                }
                suggestions={addonNameSuggestions}
                placeholder="e.g. Extra cheese"
                excludeName={editingOriginalName}
                emptyMessage="No matching add-on names found."
                duplicateMessage="An add-on with this name already exists."
                compact
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeAddonModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSavingAddon}>
                {isSavingAddon
                  ? 'Saving...'
                  : isEditMode
                    ? 'Save changes'
                    : 'Create add-on'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
