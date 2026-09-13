'use client';

import {
  AdminTableFrame,
  AdminTableSection,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import StatusToggleControl, {
  statusToggleButtonClass,
  statusToggleButtonKnobClass,
} from '@/components/common/StatusToggleControl';
import Input from '@/components/form/input/InputField';
import InventoryNameSuggestionField from '@/components/form/InventoryNameSuggestionField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import {
  createMenuCategory,
  listMenuCategories,
  updateMenuCategory,
} from '@/lib/menu';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type CategoryFormState = {
  name: string;
  status: boolean;
};

const emptyCategoryForm: CategoryFormState = { name: '', status: true };

type MenuCategoryRow = {
  id: string;
  name: string;
  iconUrl: string;
  status: boolean;
  updatedAtMs: number;
};

type SortOption = 'status' | 'name' | 'updatedAt';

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

const getBool = (record: Record<string, unknown>, keys: string[]): boolean => {
  for (const key of keys) {
    const v = record[key];
    if (typeof v === 'boolean') return v;
    if (v === 'true' || v === 1) return true;
    if (v === 'false' || v === 0) return false;
  }
  return true;
};

const getUpdatedMs = (record: Record<string, unknown>): number => {
  const raw = getValue(record, ['updatedAt', 'updated_at']);
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
};

const localeSortName = (a: MenuCategoryRow, b: MenuCategoryRow) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

const normalizeCategories = (raw: unknown[]): MenuCategoryRow[] =>
  raw
    .filter(
      (item): item is Record<string, unknown> =>
        typeof item === 'object' && item !== null,
    )
    .map((row) => {
      const id = getValue(row, ['id', 'categoryId']);
      if (!id) return null;
      const name =
        getValue(row, ['name', 'categoryName', 'label']) || 'Unnamed';
      const status = getBool(row, ['status', 'active', 'isActive']);
      const iconUrl = getValue(row, ['iconUrl', 'icon', 'imageUrl']);
      const updatedAtMs = getUpdatedMs(row);
      return { id, name, iconUrl, status, updatedAtMs };
    })
    .filter((row): row is MenuCategoryRow => row !== null);

const sortSelectClass =
  'h-10 min-w-[12rem] rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

export default function MenuCategoriesClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingModal, setIsSavingModal] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('updatedAt');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'add' | 'edit'>('add');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null,
  );
  const [form, setForm] = useState<CategoryFormState>(emptyCategoryForm);
  const [iconFile, setIconFile] = useState<File | null>(null);
  const [iconPreview, setIconPreview] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const refreshCategories = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoading(true);
    try {
      const list = await listMenuCategories(session.accessToken);
      setCategories(normalizeCategories(list));
    } catch (loadError) {
      toast.error(
        loadError instanceof Error
          ? loadError.message
          : 'Failed to load categories.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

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
      await refreshCategories();
    };

    void initialize();
  }, [router, refreshCategories]);

  const filtered = useMemo(() => {
    const query = normalizeText(searchQuery);
    if (!query) return categories;
    return categories.filter((c) => normalizeText(c.name).includes(query));
  }, [categories, searchQuery]);

  const sorted = useMemo(() => {
    const list = [...filtered];
    if (sortBy === 'name') {
      list.sort(localeSortName);
      return list;
    }
    if (sortBy === 'updatedAt') {
      list.sort((a, b) => {
        const diff = b.updatedAtMs - a.updatedAtMs;
        if (diff !== 0) return diff;
        return localeSortName(a, b);
      });
      return list;
    }
    // status: active first, then name
    list.sort((a, b) => {
      if (a.status !== b.status) return a.status ? -1 : 1;
      return localeSortName(a, b);
    });
    return list;
  }, [filtered, sortBy]);

  // Derive an effective page that is clamped to the available total pages
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const effectivePage = Math.min(Math.max(1, page), totalPages);
  const paged = useClientPagedSlice(sorted, effectivePage, pageSize);

  const categoryNameSuggestions = useMemo(
    () =>
      categories.map((category) => ({
        id: category.id,
        name: category.name,
      })),
    [categories],
  );

  const editingOriginalName = useMemo(() => {
    if (modalMode !== 'edit' || !editingCategoryId) return undefined;
    return categories.find((category) => category.id === editingCategoryId)
      ?.name;
  }, [categories, editingCategoryId, modalMode]);

  const resetIconState = () => {
    setIconFile(null);
    setIconPreview(null);
  };

  const openAdd = () => {
    setModalMode('add');
    setEditingCategoryId(null);
    setForm(emptyCategoryForm);
    resetIconState();
    setIsModalOpen(true);
  };

  const openEdit = (row: MenuCategoryRow) => {
    setModalMode('edit');
    setEditingCategoryId(row.id);
    setForm({ name: row.name, status: row.status });
    setIconFile(null);
    setIconPreview(row.iconUrl || null);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setModalMode('add');
    setEditingCategoryId(null);
    setForm(emptyCategoryForm);
    resetIconState();
  };

  const onIconFile = (file: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('Please choose an image file for the category icon.');
      return;
    }
    setIconFile(file);
    setIconPreview(URL.createObjectURL(file));
  };

  const handleModalSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = form.name.trim();
    if (!name) {
      toast.error('Category name is required.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsSavingModal(true);
    try {
      if (modalMode === 'edit' && editingCategoryId) {
        await updateMenuCategory(
          session.accessToken,
          editingCategoryId,
          {
            name,
            status: form.status,
          },
          iconFile ?? undefined,
        );
        toast.success('Category updated.');
      } else {
        await createMenuCategory(
          session.accessToken,
          {
            name,
            status: form.status,
          },
          iconFile ?? undefined,
        );
        toast.success('Category created.');
      }
      closeModal();
      await refreshCategories();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save category.',
      );
    } finally {
      setIsSavingModal(false);
    }
  };

  const handleStatusToggle = async (row: MenuCategoryRow, next: boolean) => {
    if (next === row.status) return;

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setUpdatingStatusId(row.id);
    try {
      await updateMenuCategory(session.accessToken, row.id, {
        name: row.name,
        status: next,
      });
      setCategories((prev) =>
        prev.map((c) =>
          c.id === row.id ? { ...c, status: next, updatedAtMs: Date.now() } : c,
        ),
      );
      toast.success(next ? 'Category activated.' : 'Category deactivated.');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update status.',
      );
    } finally {
      setUpdatingStatusId(null);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading categories..." />;
  }

  const showInitialCategoriesLoader = isLoading && categories.length === 0;
  if (showInitialCategoriesLoader) {
    return <AppLoader message="Loading categories..." />;
  }

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Menu Category
        </h1>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
              Sort
            </span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as SortOption);
                setPage(1);
              }}
              className={sortSelectClass}
            >
              <option value="status">Status (active first)</option>
              <option value="name">Name (A–Z)</option>
              <option value="updatedAt">Updated (recent first)</option>
            </select>
          </div>
          <Button type="button" size="sm" onClick={openAdd}>
            Add category
          </Button>
        </div>
      </div>

      <AdminTableSection>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
          <Input
            type="text"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Search by name"
            className="h-10! md:max-w-sm"
          />
        </div>

        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Icon</th>
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    Loading categories...
                  </td>
                </tr>
              ) : sorted.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    No categories found.
                  </td>
                </tr>
              ) : (
                paged.slice.map((row) => {
                  const busy = updatingStatusId === row.id;
                  return (
                    <tr key={row.id}>
                      <td className="px-3 py-3">
                        {row.iconUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={row.iconUrl}
                            alt=""
                            className="h-9 w-9 rounded-lg object-cover"
                          />
                        ) : (
                          <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-gray-100 text-[10px] text-gray-400 dark:bg-gray-800">
                            —
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                        {row.name}
                      </td>
                      <td className="px-3 py-3">
                        <StatusToggleControl
                          checked={row.status}
                          busy={busy}
                          onChange={(checked) =>
                            void handleStatusToggle(row, checked)
                          }
                          ariaLabel={`${row.name} is ${row.status ? 'active' : 'inactive'}`}
                        />
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEdit(row)}
                          className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </AdminTableFrame>

        {!isLoading ? (
          <ClientTablePagination
            page={paged.safePage}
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
        ) : null}
      </AdminTableSection>

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <div className="min-h-72 space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {modalMode === 'edit' ? 'Edit category' : 'Add category'}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {modalMode === 'edit'
                ? 'Update the display name or icon. Use the table toggle to change active status.'
                : 'Set the display name, optional icon, and whether this category is active on the menu.'}
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleModalSubmit}>
            <div>
              <Label>Name</Label>
              <InventoryNameSuggestionField
                id="menu-category-name"
                value={form.name}
                onChange={(name) => setForm((prev) => ({ ...prev, name }))}
                suggestions={categoryNameSuggestions}
                placeholder="e.g. Starters"
                excludeName={editingOriginalName}
                emptyMessage="No matching category names found."
                duplicateMessage="A category with this name already exists."
                compact
              />
            </div>

            <div>
              <Label>Icon</Label>
              <div className="mt-1 flex items-center gap-3">
                {iconPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={iconPreview}
                    alt=""
                    className="h-12 w-12 rounded-lg object-cover"
                  />
                ) : (
                  <span className="inline-flex h-12 w-12 items-center justify-center rounded-lg bg-gray-100 text-xs text-gray-400 dark:bg-gray-800">
                    None
                  </span>
                )}
                <div className="space-y-1">
                  <input
                    id="menu-category-icon"
                    type="file"
                    accept="image/*"
                    className="block text-sm text-gray-600 file:mr-3 file:rounded-md file:border-0 file:bg-brand-500 file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-white dark:text-gray-300"
                    onChange={(event) => {
                      onIconFile(event.target.files?.[0] ?? null);
                      event.target.value = '';
                    }}
                  />
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Optional. PNG or JPG works best.
                  </p>
                </div>
              </div>
            </div>

            {modalMode === 'add' ? (
              <div className="flex items-center justify-between gap-4 rounded-lg border border-gray-200 px-3 py-3 dark:border-gray-700">
                <div>
                  <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                    Active
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Inactive categories can be hidden from ordering flows.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={form.status}
                  onClick={() =>
                    setForm((prev) => ({ ...prev, status: !prev.status }))
                  }
                  className={statusToggleButtonClass(form.status)}
                >
                  <span className={statusToggleButtonKnobClass(form.status)} />
                </button>
              </div>
            ) : null}

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSavingModal}>
                {isSavingModal
                  ? 'Saving...'
                  : modalMode === 'edit'
                    ? 'Save category'
                    : 'Create category'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
