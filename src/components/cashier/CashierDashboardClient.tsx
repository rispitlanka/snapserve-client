'use client';

import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { CheckCircleIcon, InfoIcon, ReceiptIcon, TableIcon } from '@/icons';
import {
  AuthSession,
  clearAuthSession,
  closeAccount,
  getAuthSession,
  getCurrentAccount,
  getCurrentAccountPaymentSummary,
  listRegisters,
  logout,
  recordCashMovement,
  Register,
  ROLE_DASHBOARD_ROUTE,
  saveAuthSession,
  selectRegister,
  UserRole,
} from '@/lib/auth';
import { fetchAndCacheRestaurantPosSettings } from '@/lib/restaurant/restaurant-pos-settings-storage';
import { applyRegisterSelection } from '@/lib/print';
import { clearPosPrintCache } from '@/components/cashier/pos/domain/pos.print';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

type CurrentAccountSummary = {
  id: string;
  registerId: string;
  registerName: string;
  openedByUserId: string;
  closedByUserId: string | null;
  openedByName: string;
  openedAt: string;
  closedAt: string | null;
  closedByName: string | null;
  totalOrders: number;
  paidOrders: number;
  totalSales: number;
  totalRefunds: number;
};

type PaymentSummary = {
  openingBalance: number;
  cashInTotal: number;
  cashOutTotal: number;
  totalExpenses: number;
  totalPurchases: number;
  pettyCashReimbursement: number;
  cashPayment: number;
  creditSettlement: number;
  creditSettlementCash?: number;
  expectedClosingBalance: number;
};

const getOccupiedCashierName = (register: Register): string | null => {
  if (
    !register.occupiedBySession ||
    typeof register.occupiedBySession !== 'object'
  ) {
    return null;
  }
  const session = register.occupiedBySession as Record<string, unknown>;
  const cashier = session.cashier as Record<string, unknown> | null;
  const name = cashier?.name;
  return typeof name === 'string' ? name : null;
};

const isOwnedByCurrentCashier = (
  register: Register,
  currentCashierId: string | null | undefined,
): boolean => {
  if (
    !currentCashierId ||
    !register.occupiedBySessionId ||
    !register.occupiedBySession
  ) {
    return false;
  }
  const session = register.occupiedBySession as Record<string, unknown>;
  const occupiedCashierId = session.cashierUserId;
  return (
    typeof occupiedCashierId === 'string' &&
    occupiedCashierId === currentCashierId
  );
};

const toRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const readString = (
  source: Record<string, unknown> | null,
  keys: string[],
): string => {
  if (!source) return '';
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) return value;
  }
  return '';
};

const readNumber = (
  source: Record<string, unknown> | null,
  keys: string[],
): number => {
  if (!source) return 0;
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return 0;
};

const formatAmount = (value: number): string =>
  `Rs. ${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDateTime = (value: string): string => {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
};

const normalizeCurrentAccount = (
  raw: unknown,
): CurrentAccountSummary | null => {
  const root = toRecord(raw);
  if (!root) return null;

  const data =
    toRecord(root.data) ??
    toRecord(root.account) ??
    toRecord(root.currentAccount) ??
    root;
  const register = toRecord(data.register);
  const openedBy = toRecord(data.openedBy) ?? toRecord(data.opened_by);
  const closedBy = toRecord(data.closedBy) ?? toRecord(data.closed_by);

  const id = readString(data, ['id']);
  const registerId = readString(data, ['registerId', 'register_id']);
  const registerName = readString(register ?? data, [
    'name',
    'registerName',
    'register_name',
    'terminal',
  ]);
  const openedByUserId = readString(data, [
    'openedByUserId',
    'opened_by_user_id',
  ]);
  const closedByUserId =
    readString(data, ['closedByUserId', 'closed_by_user_id']) || null;
  const openedByName = readString(openedBy ?? data, [
    'name',
    'openedByName',
    'cashierName',
    'cashier_name',
  ]);
  const closedByName = readString(closedBy ?? data, [
    'name',
    'closedByName',
    'closed_by_name',
  ]);
  const openedAt = readString(data, [
    'openedAt',
    'opened_at',
    'createdAt',
    'created_at',
  ]);
  const closedAt = readString(data, ['closedAt', 'closed_at']) || null;
  const totalOrders = readNumber(data, ['totalOrders', 'total_orders']);
  const paidOrders = readNumber(data, ['paidOrders', 'paid_orders']);
  const totalSales = readNumber(data, ['totalSales', 'total_sales']);
  const totalRefunds = readNumber(data, ['totalRefunds', 'total_refunds']);

  if (
    !registerName &&
    !openedByName &&
    !openedAt &&
    totalOrders === 0 &&
    paidOrders === 0 &&
    totalSales === 0 &&
    totalRefunds === 0
  ) {
    return null;
  }

  return {
    id,
    registerId,
    registerName,
    openedByUserId,
    closedByUserId,
    openedByName,
    openedAt,
    closedAt,
    closedByName: closedByName || null,
    totalOrders,
    paidOrders,
    totalSales,
    totalRefunds,
  };
};

export default function CashierDashboardClient() {
  const router = useRouter();

  // Read session synchronously on first render so `needsRegisterSelection`
  // is correct immediately — prevents the "Choose Terminal" modal from
  // flashing every time the dashboard mounts or the page is refreshed.
  const [authSession, setAuthSession] = useState<AuthSession | null>(() =>
    getAuthSession(),
  );
  const [selectedRegister, setSelectedRegister] = useState<string>(
    () => getAuthSession()?.user?.registerId ?? '',
  );

  const [registers, setRegisters] = useState<Register[]>([]);
  const [currentAccount, setCurrentAccount] =
    useState<CurrentAccountSummary | null>(null);
  const [isLoadingRegisters, setIsLoadingRegisters] = useState(false);
  const [isSavingRegister, setIsSavingRegister] = useState(false);
  const [isLoadingCurrentAccount, setIsLoadingCurrentAccount] = useState(false);
  const [isClosingAccount, setIsClosingAccount] = useState(false);
  const [currentAccountError, setCurrentAccountError] = useState<string | null>(
    null,
  );
  // True while we haven't yet finished the initial session + registers load.
  // The modal is suppressed during this window to avoid a flash.
  const [isInitializing, setIsInitializing] = useState(true);

  const [paymentSummary, setPaymentSummary] = useState<PaymentSummary | null>(
    null,
  );
  const [isCashMovementModalOpen, setIsCashMovementModalOpen] = useState(false);
  const [cashMovementType, setCashMovementType] = useState<
    'CASH_IN' | 'CASH_OUT'
  >('CASH_IN');
  const [cashMovementAmount, setCashMovementAmount] = useState('');
  const [cashMovementMethod, setCashMovementMethod] = useState<
    'BANK' | 'OWNER'
  >('BANK');
  const [cashMovementNote, setCashMovementNote] = useState('');
  const [isSubmittingCashMovement, setIsSubmittingCashMovement] =
    useState(false);

  const syncSelectedRegisterSession = useCallback(
    async (session: AuthSession, registerId: string) => {
      const selectedRegisterObj = registers.find(
        (register) => register.id === registerId,
      );
      const selectionResponse = await selectRegister(
        session.accessToken,
        registerId,
      );

      clearPosPrintCache();
      const updatedSession = applyRegisterSelection(
        selectionResponse,
        session,
        registerId,
        selectedRegisterObj?.name,
      );
      saveAuthSession(updatedSession);
      setAuthSession(updatedSession);

      return updatedSession;
    },
    [registers],
  );

  useEffect(() => {
    const loadSessionAndRegisters = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }

      if (session.user.role !== 'cashier') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role as UserRole]);
        return;
      }

      // Sync state in case it drifted (e.g. session refreshed externally).
      setAuthSession(session);
      if (session.user.registerId && !selectedRegister) {
        setSelectedRegister(session.user.registerId);
      }

      void fetchAndCacheRestaurantPosSettings(
        session.accessToken,
        session.user.restaurantId,
      ).catch(() => {
        /* keep cached settings from login if refresh fails */
      });

      setIsLoadingRegisters(true);
      try {
        const availableRegisters = await listRegisters(
          session.accessToken,
          session.user.restaurantId,
        );
        setRegisters(availableRegisters);

        if (session.user.registerId) {
          setSelectedRegister(session.user.registerId);
        }
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Failed to load registers. Please try again.',
        );
      } finally {
        setIsLoadingRegisters(false);
        // Initialization is complete; modal can now open if truly needed.
        setIsInitializing(false);
      }
    };

    void loadSessionAndRegisters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router]);

  useEffect(() => {
    const loadCurrentAccount = async () => {
      if (!authSession || !selectedRegister) {
        setCurrentAccount(null);
        setPaymentSummary(null);
        setCurrentAccountError(null);
        return;
      }

      setIsLoadingCurrentAccount(true);
      setCurrentAccount(null);
      setPaymentSummary(null);
      setCurrentAccountError(null);

      try {
        const account = normalizeCurrentAccount(
          await getCurrentAccount(authSession.accessToken),
        );
        if (!account) {
          setCurrentAccountError('No active cashier account');
          return;
        }
        setCurrentAccount(account);

        try {
          const summary = await getCurrentAccountPaymentSummary(
            authSession.accessToken,
          );
          if (summary) setPaymentSummary(summary as PaymentSummary);
        } catch (err) {
          console.error('Failed to load payment summary', err);
        }
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to load current account.';
        if (
          message.toLowerCase().includes('cashier has not selected a register')
        ) {
          try {
            const refreshedSession = await syncSelectedRegisterSession(
              authSession,
              selectedRegister,
            );
            const refreshedAccount = normalizeCurrentAccount(
              await getCurrentAccount(refreshedSession.accessToken),
            );
            if (refreshedAccount) {
              setCurrentAccount(refreshedAccount);
              setCurrentAccountError(null);

              try {
                const summary = await getCurrentAccountPaymentSummary(
                  refreshedSession.accessToken,
                );
                if (summary) setPaymentSummary(summary as PaymentSummary);
              } catch (err) {
                console.error('Failed to load payment summary', err);
              }
              return;
            }
          } catch {
            // Fall through to the user-facing error below.
          }
          setCurrentAccountError('Cashier has not selected a register');
        } else if (
          message.toLowerCase().includes('no open account on this register')
        ) {
          setCurrentAccountError('No active cashier account');
        } else {
          setCurrentAccountError(message);
        }
      } finally {
        setIsLoadingCurrentAccount(false);
      }
    };

    void loadCurrentAccount();
  }, [authSession, selectedRegister, syncSelectedRegisterSession]);

  const handleSelectRegister = async () => {
    if (!authSession || !selectedRegister) return;
    setIsSavingRegister(true);

    try {
      await syncSelectedRegisterSession(authSession, selectedRegister);
      setSelectedRegister(selectedRegister);
      setCurrentAccountError(null);
      toast.success('Register selected successfully.');
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to select register. Please try again.';
      toast.error(message);
    } finally {
      setIsSavingRegister(false);
    }
  };

  const handleLogout = useCallback(async () => {
    if (!authSession) return;
    try {
      await logout(authSession.refreshToken, authSession.accessToken);
      toast.success('Signed out successfully.');
    } catch {
      toast.error('Sign-out request failed. Clearing local session.');
    } finally {
      clearAuthSession();
      router.replace('/signin');
    }
  }, [authSession, router]);

  const handleCloseAccount = useCallback(async () => {
    if (!authSession) return;
    if (!currentAccount || currentAccount.closedAt) {
      toast.error('No open account is available to close.');
      return;
    }

    try {
      setIsClosingAccount(true);
      const response = await closeAccount(authSession.accessToken, 0);
      const closedAccount = normalizeCurrentAccount(response);

      if (closedAccount) {
        setCurrentAccount(closedAccount);
        setCurrentAccountError(null);
      }

      toast.success(
        `Closed successfully${closedAccount?.closedByName ? ` by ${closedAccount.closedByName}` : ''}.`,
      );

      // Automatically log out after closing the shift
      await handleLogout();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to close current account.';
      toast.error(message);
      setIsClosingAccount(false);
    }
  }, [authSession, currentAccount, handleLogout]);

  const handleRecordCashMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authSession) return;

    const amount = Number(cashMovementAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Please enter a valid amount greater than 0');
      return;
    }

    try {
      setIsSubmittingCashMovement(true);
      await recordCashMovement(authSession.accessToken, {
        type: cashMovementType,
        amount,
        method: cashMovementMethod,
        note: cashMovementNote.trim(),
      });
      toast.success('Cash movement recorded successfully');
      setIsCashMovementModalOpen(false);
      setCashMovementAmount('');
      setCashMovementNote('');

      // Refresh summary
      const summary = await getCurrentAccountPaymentSummary(
        authSession.accessToken,
      );
      if (summary) setPaymentSummary(summary as PaymentSummary);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to record cash movement',
      );
    } finally {
      setIsSubmittingCashMovement(false);
    }
  };

  if (!authSession) return null;

  // Only show the modal after we've finished loading registers so the user
  // never sees it flash on a refresh when they already have a register saved.
  const needsRegisterSelection =
    !isInitializing &&
    (authSession.requiresRegisterSelection || !selectedRegister);
  const currentCashierActiveRegister = registers.find(
    (r) => r.accounts?.[0]?.openedByUserId === authSession.user.id,
  );
  const availableRegisters = registers.filter((register) => {
    if (!register.isActive) return false;
    if (currentCashierActiveRegister) {
      return register.id === currentCashierActiveRegister.id;
    }
    const openAccount = register.accounts?.[0];
    const isOccupiedByOtherCashier =
      openAccount && openAccount.openedByUserId !== authSession.user.id;
    const occupiedByCurrentCashier = isOwnedByCurrentCashier(
      register,
      authSession.user.id,
    );
    return (
      (!register.occupiedBySessionId || occupiedByCurrentCashier) &&
      !isOccupiedByOtherCashier
    );
  });

  return (
    <>
      <div className="space-y-6">
        <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-center gap-2">
              <ReceiptIcon className="text-gray-500" fontSize="small" />
              <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
                Current Account Summary
              </h2>
            </div>
            {!needsRegisterSelection ? (
              <div className="flex flex-wrap items-center gap-2">
                {currentAccount && !currentAccount.closedAt ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsCashMovementModalOpen(true)}
                  >
                    Cash Movement
                  </Button>
                ) : null}
                <div className="flex items-center gap-2">
                  {currentAccount && !currentAccount.closedAt ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/40 dark:text-red-400 dark:hover:bg-red-500/10"
                      onClick={handleCloseAccount}
                      disabled={isClosingAccount}
                    >
                      {isClosingAccount ? 'Closing...' : 'Close Shift'}
                    </Button>
                  ) : null}
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleLogout}
                  >
                    Log out
                  </Button>
                </div>
              </div>
            ) : null}
          </div>

          <div className="mt-5 space-y-5">
            {needsRegisterSelection ? (
              <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <p className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
                  <InfoIcon className="mt-0.5 shrink-0" fontSize="small" />
                  <span>
                    Select a terminal to view current account details.
                  </span>
                </p>
              </div>
            ) : isLoadingCurrentAccount ? (
              <div className="rounded-xl border border-gray-200 p-4 text-sm text-gray-600 dark:border-gray-700 dark:text-gray-400">
                Loading current account...
              </div>
            ) : currentAccountError ? (
              <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                  {currentAccountError}
                </p>
              </div>
            ) : currentAccount ? (
              <>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
                  <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Register
                    </p>
                    <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
                      {currentAccount.registerName || '-'}
                    </p>
                  </article>
                  <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Cashier
                    </p>
                    <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
                      {currentAccount.openedByName || '-'}
                    </p>
                  </article>
                  <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Opened At
                    </p>
                    <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
                      {formatDateTime(currentAccount.openedAt)}
                    </p>
                  </article>
                  <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Total Sales
                    </p>
                    <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
                      {formatAmount(currentAccount.totalSales)}
                    </p>
                  </article>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Total Orders
                    </p>
                    <p className="mt-1 text-xl font-semibold text-gray-900 dark:text-white">
                      {currentAccount.totalOrders}
                    </p>
                  </article>
                  <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Paid Orders
                    </p>
                    <p className="mt-1 text-xl font-semibold text-gray-900 dark:text-white">
                      {currentAccount.paidOrders}
                    </p>
                  </article>
                  <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Total Refunds
                    </p>
                    <p className="mt-1 text-xl font-semibold text-gray-900 dark:text-white">
                      {formatAmount(currentAccount.totalRefunds)}
                    </p>
                  </article>
                  <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Account Status
                    </p>
                    <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
                      {currentAccount.closedAt ? `Closed` : `Open`}
                    </p>
                  </article>
                </div>

                {paymentSummary && (
                  <div className="rounded-xl border border-gray-200 bg-gray-50/50 p-4 dark:border-gray-700 dark:bg-gray-900/20">
                    <h3 className="mb-4 text-lg font-semibold text-gray-800 dark:text-white/90">
                      Drawer Summary
                    </h3>
                    <div className="space-y-2 text-sm text-gray-700 dark:text-gray-300">
                      <div className="flex justify-between">
                        <span>Opening Balance:</span>
                        <span className="font-medium text-gray-900 dark:text-white">
                          {formatAmount(paymentSummary.openingBalance)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Total Cash Sales (+):</span>
                        <span className="font-medium text-green-600">
                          {formatAmount(paymentSummary.cashPayment)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Credit Settlement Cash (+):</span>
                        <span className="font-medium text-green-600">
                          {formatAmount(
                            paymentSummary.creditSettlementCash ?? 0,
                          )}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Cash In (+):</span>
                        <span className="font-medium text-green-600">
                          {formatAmount(paymentSummary.cashInTotal)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Total Cash Purchases (-):</span>
                        <span className="font-medium text-red-600">
                          {formatAmount(paymentSummary.totalPurchases)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Total Cash Expenses (-):</span>
                        <span className="font-medium text-red-600">
                          {formatAmount(paymentSummary.totalExpenses)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Petty Cash (-):</span>
                        <span className="font-medium text-red-600">
                          {formatAmount(paymentSummary.pettyCashReimbursement)}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Cash Out (-):</span>
                        <span className="font-medium text-red-600">
                          {formatAmount(paymentSummary.cashOutTotal)}
                        </span>
                      </div>
                      <div className="mt-2 flex justify-between border-t border-gray-200 pt-2 font-semibold text-gray-900 dark:border-gray-700 dark:text-white">
                        <span>Expected Closing Balance:</span>
                        <span>
                          {formatAmount(paymentSummary.expectedClosingBalance)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {currentAccount.closedAt ? (
                  <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                    <p className="text-sm text-gray-600 dark:text-gray-400">
                      Closed At
                    </p>
                    <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
                      {formatDateTime(currentAccount.closedAt)}
                    </p>
                    {currentAccount.closedByName ? (
                      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
                        Closed By: {currentAccount.closedByName}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : (
              <div className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
                <p className="flex items-start gap-2 text-sm text-gray-600 dark:text-gray-400">
                  <InfoIcon className="mt-0.5 shrink-0" fontSize="small" />
                  <span>No active cashier account</span>
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      <Modal
        isOpen={needsRegisterSelection}
        onClose={() => {}}
        showCloseButton={false}
        allowDismiss={false}
        className="max-w-md m-4 p-6 sm:p-8"
      >
        <div className="pr-0 sm:pr-2">
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Choose terminal
          </h2>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Pick an available register for this session, or sign out.
          </p>
          <div className="mt-5">
            <Label>Available terminals</Label>
            {isLoadingRegisters ? (
              <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
                Loading registers...
              </p>
            ) : null}
            {!isLoadingRegisters && registers.length === 0 ? (
              <p className="mt-3 text-sm text-gray-500 dark:text-gray-400">
                No registers available for this account.
              </p>
            ) : null}
            {!isLoadingRegisters && registers.length > 0 ? (
              <div className="mt-2 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {registers.map((register) => {
                  const openAccount = register.accounts?.[0];
                  const isOccupiedByOtherCashier =
                    openAccount &&
                    openAccount.openedByUserId !== authSession.user.id;
                  const occupiedByCurrentCashier = isOwnedByCurrentCashier(
                    register,
                    authSession.user.id,
                  );
                  let isDisabled = !register.isActive;
                  if (!isDisabled) {
                    if (currentCashierActiveRegister) {
                      isDisabled =
                        register.id !== currentCashierActiveRegister.id;
                    } else {
                      isDisabled =
                        (Boolean(register.occupiedBySessionId) &&
                          !occupiedByCurrentCashier) ||
                        Boolean(isOccupiedByOtherCashier);
                    }
                  }
                  const isSelected = selectedRegister === register.id;
                  const occupiedCashierName = getOccupiedCashierName(register);
                  return (
                    <button
                      key={register.id}
                      type="button"
                      disabled={isDisabled}
                      onClick={() => setSelectedRegister(register.id)}
                      className={`group rounded-xl border p-3 text-left transition ${
                        isSelected
                          ? 'border-brand-400 bg-brand-50/70 dark:border-brand-500 dark:bg-brand-500/10'
                          : 'border-gray-200 bg-white hover:border-brand-300 hover:bg-brand-50/40 dark:border-gray-700 dark:bg-gray-900 dark:hover:border-brand-500/60 dark:hover:bg-brand-500/5'
                      } ${isDisabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
                      aria-pressed={isSelected}
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 rounded-lg bg-brand-500/12 p-2 text-brand-600 dark:text-brand-400">
                          <TableIcon fontSize="small" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="truncate text-sm font-semibold text-gray-800 dark:text-white/90">
                              {register.name}
                            </p>
                            {isSelected ? (
                              <CheckCircleIcon
                                fontSize="small"
                                className="text-brand-500 dark:text-brand-400"
                              />
                            ) : null}
                          </div>
                          <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                            {!register.isActive
                              ? 'Inactive terminal'
                              : register.occupiedBySessionId &&
                                  !occupiedByCurrentCashier
                                ? `In use by ${occupiedCashierName || 'someone'}`
                                : register.occupiedBySessionId &&
                                    occupiedByCurrentCashier
                                  ? 'In use by you on another device'
                                  : isOccupiedByOtherCashier
                                    ? `Shift opened by ${openAccount.openedBy?.name || 'another cashier'}`
                                    : 'Available'}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
            {!isLoadingRegisters && registers.length > 0 ? (
              <p className="mt-3 text-xs text-gray-500 dark:text-gray-400">
                {availableRegisters.length} of {registers.length} terminal(s)
                available.
              </p>
            ) : null}
          </div>

          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="w-full sm:w-auto"
              onClick={handleLogout}
            >
              Log out
            </Button>
            <Button
              type="button"
              size="sm"
              className="w-full sm:w-auto"
              onClick={handleSelectRegister}
              disabled={
                !selectedRegister || isSavingRegister || isLoadingRegisters
              }
            >
              {isSavingRegister ? 'Saving...' : 'Continue'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={isCashMovementModalOpen}
        onClose={() => setIsCashMovementModalOpen(false)}
        className="max-w-md m-4 p-6"
      >
        <form onSubmit={handleRecordCashMovement} className="space-y-4">
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Cash Movement
          </h2>
          <div className="flex gap-4">
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="type"
                value="CASH_IN"
                checked={cashMovementType === 'CASH_IN'}
                onChange={() => setCashMovementType('CASH_IN')}
                className="text-brand-500 focus:ring-brand-500"
              />
              <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                Cash In
              </span>
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="type"
                value="CASH_OUT"
                checked={cashMovementType === 'CASH_OUT'}
                onChange={() => setCashMovementType('CASH_OUT')}
                className="text-brand-500 focus:ring-brand-500"
              />
              <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                Cash Out
              </span>
            </label>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="movement-amount">Amount</Label>
            <input
              id="movement-amount"
              type="number"
              min="0"
              step="0.01"
              required
              value={cashMovementAmount}
              onChange={(e) => setCashMovementAmount(e.target.value)}
              className="h-10 w-full rounded-lg border border-gray-300 px-3 text-sm text-gray-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="movement-method">Method / Source</Label>
            <select
              id="movement-method"
              value={cashMovementMethod}
              onChange={(e) =>
                setCashMovementMethod(e.target.value as 'BANK' | 'OWNER')
              }
              className="h-10 w-full rounded-lg border border-gray-300 px-3 text-sm text-gray-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            >
              <option value="BANK">Bank</option>
              <option value="OWNER">Owner</option>
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="movement-note">Note</Label>
            <input
              id="movement-note"
              type="text"
              value={cashMovementNote}
              onChange={(e) => setCashMovementNote(e.target.value)}
              className="h-10 w-full rounded-lg border border-gray-300 px-3 text-sm text-gray-900 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 dark:border-gray-700 dark:bg-gray-900 dark:text-white"
            />
          </div>
          <div className="flex justify-end gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCashMovementModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmittingCashMovement}>
              {isSubmittingCashMovement ? 'Saving...' : 'Save'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
