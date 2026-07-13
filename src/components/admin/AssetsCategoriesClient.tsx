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
import Input from '@/components/form/input/InputField';
import InventoryNameSuggestionField from '@/components/form/InventoryNameSuggestionField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  createAssetCategory,
  deleteAssetCategory,
  listAssetCategories,
} from '@/lib/assets';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import type { AssetCategory } from '@/types/assets.types';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

export default function AssetsCategoriesClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [categories, setCategories] = useState<AssetCategory[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deletingName, setDeletingName] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [name, setName] = useState('');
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
    const list = await listAssetCategories(accessToken).catch(
      () => [] as AssetCategory[],
    );
    setCategories(list);
  }, []);

  useEffect(() => {
    const init = async () => {
      const s = getScopedAdminSession();
      if (!s) return;
      setSessionReady(true);
      setIsLoading(true);
      try {
        await reload(s.accessToken);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load asset categories.',
        );
      } finally {
        setIsLoading(false);
      }
    };
    void init();
  }, [getScopedAdminSession, reload]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, searchQuery]);

  const paged = useClientPagedSlice(filtered, page, pageSize);

  const categoryNameSuggestions = useMemo(
    () =>
      categories.map((category) => ({
        id: category.id,
        name: category.name,
      })),
    [categories],
  );

  const openModal = () => {
    setName('');
    setError('');
    setIsModalOpen(true);
  };

  const openDeleteModal = (id: string, name: string) => {
    setDeletingId(id);
    setDeletingName(name);
    setIsDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    setIsDeleteModalOpen(false);
    setDeletingId(null);
    setDeletingName('');
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setName('');
    setError('');
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setError('');
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Category name is required.');
      return;
    }

    const session = getScopedAdminSession();
    if (!session) return;

    setIsCreating(true);
    try {
      await createAssetCategory(session.accessToken, { name: trimmed });
      toast.success('Category created.');
      closeModal();
      await reload(session.accessToken);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to create category.';
      setError(msg);
      toast.error(msg);
    } finally {
      setIsCreating(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingId) return;
    const session = getScopedAdminSession();
    if (!session) return;

    setIsDeleting(true);
    try {
      await deleteAssetCategory(session.accessToken, deletingId);
      toast.success('Category deleted.');
      closeDeleteModal();
      await reload(session.accessToken);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to delete category.';
      toast.error(msg);
    } finally {
      setIsDeleting(false);
    }
  };

  if (!sessionReady) return <AppLoader message="Loading asset categories..." />;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Manage Asset Categories
        </h1>
        <Button type="button" size="sm" onClick={openModal}>
          Add Category
        </Button>
      </div>

      <AdminTableSection>
        {isLoading ? (
          <AppLoader message="Loading asset categories..." />
        ) : categories.length === 0 ? (
          <div className="rounded-xl border border-dashed border-gray-300 bg-gray-50 p-6 text-sm text-gray-500">
            No categories found.
          </div>
        ) : (
          <>
            <Input
              id="asset-categories-search"
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by name..."
              className="h-10! md:max-w-sm"
            />
            {paged.slice.length === 0 ? (
              <div className="px-3 py-8 text-sm text-gray-500">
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
                        <TableCell isHeader className="px-3 py-3 text-right">
                          Actions
                        </TableCell>
                      </TableRow>
                    </TableHeader>
                    <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
                      {paged.slice.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-white/90">
                            {c.name}
                          </TableCell>
                          <TableCell className="px-3 py-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => openDeleteModal(c.id, c.name)}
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
              </>
            )}
          </>
        )}
      </AdminTableSection>

      <Modal
        isOpen={isModalOpen}
        onClose={closeModal}
        className="w-full max-w-lg overflow-visible p-5 sm:p-6"
      >
        <form onSubmit={handleSave} className="flex min-h-72 flex-col gap-4">
          <div className="min-h-0 flex-1">
            <Label htmlFor="asset-category-name">Name</Label>
            <InventoryNameSuggestionField
              id="asset-category-name"
              value={name}
              onChange={setName}
              suggestions={categoryNameSuggestions}
              placeholder="e.g. Kitchen Equipment"
              emptyMessage="No matching category names found."
              duplicateMessage="A category with this name already exists."
              compact
            />
            {error ? (
              <p className="mt-1 text-sm text-red-600 dark:text-red-400">
                {error}
              </p>
            ) : null}
          </div>
          <div className="mt-auto flex justify-end gap-2 border-t border-gray-100 pt-4 dark:border-gray-800">
            <Button type="button" variant="outline" onClick={closeModal}>
              Cancel
            </Button>
            <Button type="submit" disabled={isCreating}>
              {isCreating ? 'Saving…' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={isDeleteModalOpen}
        onClose={closeDeleteModal}
        className="max-w-105 p-4 sm:p-6"
      >
        <div className="space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-800 dark:text-white/90">
              Delete category
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Are you sure you want to delete &quot;{deletingName}&quot;? This
              action cannot be undone.
            </p>
          </div>

          <div className="flex justify-end gap-3">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={closeDeleteModal}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isDeleting}
              onClick={handleConfirmDelete}
            >
              {isDeleting ? 'Deleting...' : 'Delete'}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
