"use client";

import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import { CheckCircleIcon, TableIcon, UserIcon } from "@/icons";
import {
  clearAuthSession,
  createRegister,
  createStaff,
  getAuthSession,
  listRegisters,
  listStaff,
  logout,
  Register,
  Staff,
} from "@/lib/auth";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

const isCashierStaff = (record: Staff) => record.role.trim().toUpperCase() === "CASHIER";

export default function RestaurantAdminSetupGate() {
  const router = useRouter();
  const [isInitializing, setIsInitializing] = useState(true);
  const [registers, setRegisters] = useState<Register[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);

  const [registerName, setRegisterName] = useState("");
  const [registerError, setRegisterError] = useState("");
  const [isCreatingRegister, setIsCreatingRegister] = useState(false);

  const [cashierName, setCashierName] = useState("");
  const [cashierPassword, setCashierPassword] = useState("");
  const [cashierError, setCashierError] = useState("");
  const [isCreatingCashier, setIsCreatingCashier] = useState(false);

  const cashiers = useMemo(() => staff.filter(isCashierStaff), [staff]);
  const hasRegister = registers.length > 0;
  const hasCashier = cashiers.length > 0;
  const setupComplete = hasRegister && hasCashier;
  const showSetupModal = !isInitializing && !setupComplete;

  const loadSetupData = useCallback(async () => {
    const session = getAuthSession();
    if (!session || session.user.role !== "admin") {
      return;
    }

    const [registerRows, staffRows] = await Promise.all([
      listRegisters(session.accessToken, session.user.restaurantId),
      listStaff(session.accessToken, session.user.restaurantId),
    ]);

    return { registerRows, staffRows };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      await Promise.resolve();
      if (cancelled) return;

      try {
        const result = await loadSetupData();
        if (cancelled) return;

        if (result) {
          setRegisters(result.registerRows);
          setStaff(result.staffRows);
        }
      } catch (error) {
        if (!cancelled) {
          toast.error(error instanceof Error ? error.message : "Failed to load restaurant setup.");
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadSetupData]);

  const handleCreateRegister = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = registerName.trim();
    if (!trimmed) {
      setRegisterError("Register name is required.");
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error("Session expired. Please sign in again.");
      return;
    }

    setIsCreatingRegister(true);
    setRegisterError("");
    try {
      const created = await createRegister(session.accessToken, { name: trimmed });
      setRegisters((prev) => [...prev, created]);
      setRegisterName("");
      toast.success(`Register "${created.name}" created.`);
    } catch (error) {
      setRegisterError(error instanceof Error ? error.message : "Failed to create register.");
    } finally {
      setIsCreatingRegister(false);
    }
  };

  const handleCreateCashier = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = cashierName.trim();
    const trimmedPassword = cashierPassword.trim();

    if (!trimmedName) {
      setCashierError("Cashier name is required.");
      return;
    }

    if (trimmedPassword.length < 8) {
      setCashierError("Password must be at least 8 characters.");
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error("Session expired. Please sign in again.");
      return;
    }

    setIsCreatingCashier(true);
    setCashierError("");
    try {
      const created = await createStaff(session.accessToken, {
        name: trimmedName,
        password: trimmedPassword,
        role: "CASHIER",
      });
      setStaff((prev) => [created, ...prev]);
      setCashierName("");
      setCashierPassword("");
      toast.success(`Cashier "${created.name}" created.`);
    } catch (error) {
      setCashierError(error instanceof Error ? error.message : "Failed to create cashier.");
    } finally {
      setIsCreatingCashier(false);
    }
  };

  const handleLogout = useCallback(async () => {
    const session = getAuthSession();
    try {
      if (session?.refreshToken) {
        await logout(session.refreshToken);
      }
    } catch {
      // Local sign-out still proceeds.
    } finally {
      clearAuthSession();
      router.replace("/signin");
    }
  }, [router]);

  if (!showSetupModal) {
    return null;
  }

  return (
    <Modal
      isOpen={showSetupModal}
      onClose={() => {}}
      showCloseButton={false}
      allowDismiss={false}
      className="max-w-lg m-4 p-6 sm:p-8"
    >
      <div className="pr-0 sm:pr-2">
        <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
          Set up registers and cashiers
        </h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          Create at least one POS register and one cashier account before using SnapServe.
        </p>

        <div className="mt-5 space-y-5">
          <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-lg bg-brand-500/12 p-2 text-brand-600 dark:text-brand-400">
                <TableIcon fontSize="small" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">Registers</h3>
                  {hasRegister ? (
                    <CheckCircleIcon fontSize="small" className="text-brand-500 dark:text-brand-400" />
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Cashiers pick a register when they sign in.
                </p>

                {registers.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {registers.map((register) => (
                      <li
                        key={register.id}
                        className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 dark:border-gray-700 dark:text-white/90"
                      >
                        {register.name}
                      </li>
                    ))}
                  </ul>
                ) : null}

                {!hasRegister ? (
                  <form className="mt-3 space-y-3" onSubmit={handleCreateRegister}>
                    <div>
                      <Label>Register name</Label>
                      <Input
                        type="text"
                        value={registerName}
                        onChange={(event) => {
                          setRegisterName(event.target.value);
                          setRegisterError("");
                        }}
                        placeholder="e.g. Counter 1"
                        disabled={isCreatingRegister}
                      />
                      {registerError ? (
                        <p className="mt-1 text-sm text-error-600 dark:text-error-400">{registerError}</p>
                      ) : null}
                    </div>
                    <Button type="submit" size="sm" disabled={isCreatingRegister}>
                      {isCreatingRegister ? "Creating..." : "Create register"}
                    </Button>
                  </form>
                ) : null}
              </div>
            </div>
          </section>

          <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 rounded-lg bg-brand-500/12 p-2 text-brand-600 dark:text-brand-400">
                <UserIcon fontSize="small" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">Cashiers</h3>
                  {hasCashier ? (
                    <CheckCircleIcon fontSize="small" className="text-brand-500 dark:text-brand-400" />
                  ) : null}
                </div>
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  Cashier accounts handle billing and daily sales.
                </p>

                {cashiers.length > 0 ? (
                  <ul className="mt-3 space-y-2">
                    {cashiers.map((cashier) => (
                      <li
                        key={cashier.id}
                        className="rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-800 dark:border-gray-700 dark:text-white/90"
                      >
                        {cashier.name}
                      </li>
                    ))}
                  </ul>
                ) : null}

                {!hasCashier ? (
                  <form className="mt-3 space-y-3" onSubmit={handleCreateCashier}>
                    <div>
                      <Label>Cashier name</Label>
                      <Input
                        type="text"
                        value={cashierName}
                        onChange={(event) => {
                          setCashierName(event.target.value);
                          setCashierError("");
                        }}
                        placeholder="Cashier name"
                        disabled={isCreatingCashier}
                      />
                    </div>
                    <div>
                      <Label>Password</Label>
                      <Input
                        type="password"
                        value={cashierPassword}
                        onChange={(event) => {
                          setCashierPassword(event.target.value);
                          setCashierError("");
                        }}
                        placeholder="Minimum 8 characters"
                        disabled={isCreatingCashier}
                      />
                      {cashierError ? (
                        <p className="mt-1 text-sm text-error-600 dark:text-error-400">{cashierError}</p>
                      ) : null}
                    </div>
                    <Button type="submit" size="sm" disabled={isCreatingCashier}>
                      {isCreatingCashier ? "Creating..." : "Create cashier"}
                    </Button>
                  </form>
                ) : null}
              </div>
            </div>
          </section>
        </div>

        <div className="mt-6 flex justify-end">
          <Button type="button" size="sm" variant="outline" className="w-full sm:w-auto" onClick={handleLogout}>
            Log out
          </Button>
        </div>
      </div>
    </Modal>
  );
}
