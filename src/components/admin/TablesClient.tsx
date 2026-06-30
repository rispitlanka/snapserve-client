'use client';

import {
  AdminTableFrame,
  AdminTableSection,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import StatusToggleControl from '@/components/common/StatusToggleControl';
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  createTable,
  getAuthSession,
  listTables,
  RestaurantTable,
  ROLE_DASHBOARD_ROUTE,
  updateTable,
} from '@/lib/auth';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const normalizeText = (v: string) => v.trim().toLowerCase();

export default function TablesClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [nameError, setNameError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(
    null,
  );
  const [editName, setEditName] = useState('');
  const [editNameError, setEditNameError] = useState('');
  const [isEditSaving, setIsEditSaving] = useState(false);

  const loadTables = useCallback(
    async (accessToken: string, restaurantId: string) => {
      setIsLoading(true);
      try {
        const rows = await listTables(accessToken, restaurantId);
        setTables(rows);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Failed to load tables.',
        );
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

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
      await loadTables(session.accessToken, session.user.restaurantId);
    };
    void init();
  }, [router, loadTables]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    if (!q) return tables;
    return tables.filter((t) => t.name.toLowerCase().includes(q));
  }, [tables, search]);

  const openEditModal = (table: RestaurantTable) => {
    setEditingTable(table);
    setEditName(table.name);
    setEditNameError('');
  };

  const closeEditModal = () => {
    if (isEditSaving) return;
    setEditingTable(null);
    setEditName('');
    setEditNameError('');
  };

  const handleToggle = async (table: RestaurantTable) => {
    const session = getAuthSession();
    if (!session) return;

    setUpdatingId(table.id);
    try {
      const updated = await updateTable(session.accessToken, table.id, {
        isActive: !table.isActive,
      });
      setTables((prev) => prev.map((t) => (t.id === table.id ? updated : t)));
      toast.success(
        `"${updated.name}" ${updated.isActive ? 'activated' : 'deactivated'}.`,
      );
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update table.',
      );
    } finally {
      setUpdatingId(null);
    }
  };

  const handleRename = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingTable) return;

    const trimmed = editName.trim();
    if (!trimmed) {
      setEditNameError('Table name is required.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session expired. Please sign in again.');
      return;
    }

    setIsEditSaving(true);
    setEditNameError('');
    try {
      const updated = await updateTable(session.accessToken, editingTable.id, {
        name: trimmed,
      });
      setTables((prev) =>
        prev.map((t) => (t.id === editingTable.id ? updated : t)),
      );
      toast.success(`Table renamed to "${updated.name}".`);
      setEditingTable(null);
      setEditName('');
      setEditNameError('');
    } catch (err) {
      setEditNameError(
        err instanceof Error ? err.message : 'Failed to update table.',
      );
    } finally {
      setIsEditSaving(false);
    }
  };

  const openAddModal = () => {
    setNewName('');
    setNameError('');
    setIsAddModalOpen(true);
  };

  const closeAddModal = () => {
    if (isSaving) return;
    setIsAddModalOpen(false);
  };

  const handleCreate = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setNameError('Table name is required.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session expired. Please sign in again.');
      return;
    }

    setIsSaving(true);
    setNameError('');
    try {
      const created = await createTable(session.accessToken, { name: trimmed });
      setTables((prev) => [...prev, created]);
      toast.success(`Table "${created.name}" created.`);
      setIsAddModalOpen(false);
    } catch (err) {
      setNameError(
        err instanceof Error ? err.message : 'Failed to create table.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (!sessionReady) return <AppLoader message="Loading tables..." />;
  if (isLoading && tables.length === 0)
    return <AppLoader message="Loading tables..." />;

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Tables
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Manage dining tables for your restaurant.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
        >
          Add Table
        </button>
      </div>

      <AdminTableSection>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search tables by name"
          className="h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 md:max-w-sm"
        />

        <AdminTableFrame className="mt-5">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    Loading tables...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    {tables.length === 0
                      ? 'No tables yet. Add one to get started.'
                      : 'No tables match your search.'}
                  </td>
                </tr>
              ) : (
                filtered.map((table) => {
                  const isUpdating = updatingId === table.id;

                  return (
                    <tr
                      key={table.id}
                      className="transition-colors hover:bg-gray-50/70 dark:hover:bg-white/5"
                    >
                      <td className="px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                        {table.name}
                      </td>

                      <td className="px-3 py-3 text-sm">
                        <StatusToggleControl
                          checked={table.isActive}
                          busy={isUpdating}
                          onChange={() => void handleToggle(table)}
                          ariaLabel={`${table.name} is ${table.isActive ? 'active' : 'inactive'}`}
                        />
                      </td>

                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openEditModal(table)}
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
      </AdminTableSection>

      <Modal
        isOpen={isAddModalOpen}
        onClose={closeAddModal}
        className="max-w-[480px] p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Add Table
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a new dining table for your restaurant.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleCreate}>
            <div>
              <Label>Table Name</Label>
              <Input
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setNameError('');
                }}
                placeholder="e.g. Table 1, Window Seat"
                disabled={isSaving}
              />
              {nameError ? (
                <p className="mt-1 text-sm text-error-600 dark:text-error-400">
                  {nameError}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeAddModal}
                disabled={isSaving}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSaving}>
                {isSaving ? 'Creating...' : 'Create Table'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(editingTable)}
        onClose={closeEditModal}
        allowDismiss={!isEditSaving}
        className="max-w-[480px] p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Rename Table
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Update the table name shown in POS and reports.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleRename}>
            <div>
              <Label>Table Name</Label>
              <Input
                type="text"
                value={editName}
                onChange={(e) => {
                  setEditName(e.target.value);
                  setEditNameError('');
                }}
                placeholder="e.g. Table 1, Window Seat"
                disabled={isEditSaving}
              />
              {editNameError ? (
                <p className="mt-1 text-sm text-error-600 dark:text-error-400">
                  {editNameError}
                </p>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeEditModal}
                disabled={isEditSaving}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isEditSaving}>
                {isEditSaving ? 'Saving...' : 'Save Name'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
