"use client";

import { AdminTableFrame, AdminTableSection } from "@/components/admin/AdminTable";
import AppLoader from "@/components/common/AppLoader";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import {
  createRegister,
  getAuthSession,
  listRegisters,
  Register,
  ROLE_DASHBOARD_ROUTE,
  updateRegister,
} from "@/lib/auth";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

const normalizeText = (v: string) => v.trim().toLowerCase();

export default function RegistersClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [registers, setRegisters] = useState<Register[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [nameError, setNameError] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const loadRegisters = useCallback(async (accessToken: string, restaurantId: string) => {
    setIsLoading(true);
    try {
      const rows = await listRegisters(accessToken, restaurantId);
      setRegisters(rows);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load registers.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const init = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace("/signin");
        return;
      }
      if (session.user.role !== "admin") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }
      setSessionReady(true);
      await loadRegisters(session.accessToken, session.user.restaurantId);
    };
    void init();
  }, [router, loadRegisters]);

  const filtered = useMemo(() => {
    const q = normalizeText(search);
    if (!q) return registers;
    return registers.filter((r) => r.name.toLowerCase().includes(q));
  }, [registers, search]);

  const handleToggle = async (register: Register) => {
    const session = getAuthSession();
    if (!session) return;

    setUpdatingId(register.id);
    try {
      const updated = await updateRegister(session.accessToken, register.id, {
        isActive: !register.isActive,
      });
      setRegisters((prev) => prev.map((r) => (r.id === register.id ? updated : r)));
      toast.success(
        `"${updated.name}" ${updated.isActive ? "activated" : "deactivated"}.`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update register.");
    } finally {
      setUpdatingId(null);
    }
  };

  const openAddModal = () => {
    setNewName("");
    setNameError("");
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
      setNameError("Register name is required.");
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error("Session expired. Please sign in again.");
      return;
    }

    setIsSaving(true);
    setNameError("");
    try {
      const created = await createRegister(session.accessToken, { name: trimmed });
      setRegisters((prev) => [...prev, created]);
      toast.success(`Register "${created.name}" created.`);
      setIsAddModalOpen(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Failed to create register.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!sessionReady) return <AppLoader message="Loading registers..." />;
  if (isLoading && registers.length === 0) return <AppLoader message="Loading registers..." />;

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">Registers</h1>
        </div>
        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
        >
          Add Register
        </button>
      </div>

      <AdminTableSection>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search registers by name"
          className="h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 md:max-w-sm"
        />

        <AdminTableFrame className="mt-5">
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Terminal</th>
                <th className="px-3 py-3">Created</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                    Loading registers...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                    {registers.length === 0
                      ? "No registers yet. Add one to get started."
                      : "No registers match your search."}
                  </td>
                </tr>
              ) : (
                filtered.map((register) => {
                  const isOccupied = Boolean(register.occupiedBySessionId);
                  const isUpdating = updatingId === register.id;
                  const createdDate = register.createdAt
                    ? new Date(register.createdAt).toLocaleDateString(undefined, {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })
                    : "—";

                  return (
                    <tr
                      key={register.id}
                      className="transition-colors hover:bg-gray-50/70 dark:hover:bg-white/5"
                    >
                      <td className="px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                        {register.name}
                      </td>

                      <td className="px-3 py-3 text-sm">
                        <div className="inline-flex items-center gap-3">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                              register.isActive
                                ? "bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400"
                                : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                            }`}
                          >
                            {register.isActive ? "Active" : "Inactive"}
                          </span>
                          <label className="inline-flex cursor-pointer items-center gap-2">
                            <input
                              type="checkbox"
                              checked={register.isActive}
                              disabled={isUpdating}
                              onChange={() => void handleToggle(register)}
                              className="sr-only"
                              aria-label={`${register.name} is ${register.isActive ? "active" : "inactive"}`}
                            />
                            <span
                              className={`relative h-6 w-11 rounded-full transition-colors duration-200 ${
                                register.isActive
                                  ? "bg-success-500"
                                  : "bg-gray-300 dark:bg-gray-700"
                              } ${isUpdating ? "opacity-70" : ""}`}
                            >
                              <span
                                className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ${
                                  register.isActive ? "translate-x-5" : "translate-x-0"
                                }`}
                              />
                            </span>
                            <span className="text-xs font-medium text-gray-600 dark:text-gray-300">
                              {isUpdating ? "Updating..." : register.isActive ? "On" : "Off"}
                            </span>
                          </label>
                        </div>
                      </td>

                      <td className="px-3 py-3 text-sm">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            isOccupied
                              ? "bg-warning-50 text-warning-700 dark:bg-warning-500/10 dark:text-warning-400"
                              : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
                          }`}
                        >
                          {isOccupied ? "In use" : "Available"}
                        </span>
                      </td>

                      <td className="px-3 py-3 text-sm text-gray-500 dark:text-gray-400">
                        {createdDate}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </AdminTableFrame>
      </AdminTableSection>

      <Modal isOpen={isAddModalOpen} onClose={closeAddModal} className="max-w-[480px] p-4 sm:p-6">
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">Add Register</h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a new POS terminal for cashiers to select.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleCreate}>
            <div>
              <Label>Register Name</Label>
              <Input
                type="text"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setNameError("");
                }}
                placeholder="e.g. Counter 1, Terminal A"
                disabled={isSaving}
              />
              {nameError ? (
                <p className="mt-1 text-sm text-error-600 dark:text-error-400">{nameError}</p>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button type="button" size="sm" variant="outline" onClick={closeAddModal} disabled={isSaving}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSaving}>
                {isSaving ? "Creating..." : "Create Register"}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
