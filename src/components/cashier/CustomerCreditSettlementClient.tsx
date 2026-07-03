'use client';

import {
  AdminTableFrame,
  AdminTableSection,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  getAuthSession,
  ROLE_DASHBOARD_ROUTE,
  type UserRole,
} from '@/lib/auth';
import {
  listCustomerCredits,
  listCustomers,
  type Customer,
  type CustomerCredit,
} from '@/lib/customers';
import {
  formatDateTimeForDisplay,
  formatPaymentMethodCode,
} from '@/lib/format';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { bulkSettleOrderCredit } from '@/lib/sales/api';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const SETTLEMENT_METHODS = ['CASH', 'CARD', 'BANK'] as const;

const selectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

const getValue = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return '';
};

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const getCreditOutstanding = (
  credit: CustomerCredit | Record<string, unknown>,
): number =>
  toNumber(
    (credit as Record<string, unknown>).creditOutstanding ??
      (credit as Record<string, unknown>).outstanding ??
      (credit as Record<string, unknown>).outstandingAmount ??
      (credit as Record<string, unknown>).remainingBalance ??
      (credit as Record<string, unknown>).balance,
  );

const resolveCreditOrderId = (
  credit: CustomerCredit | Record<string, unknown>,
): string =>
  getValue(credit as Record<string, unknown>, [
    'orderId',
    'order_id',
    'saleOrderId',
    'sale_order_id',
    'id',
    'invoiceId',
    'invoice_id',
  ]);

const getInvoiceLabel = (credit: CustomerCredit | Record<string, unknown>) =>
  getValue(credit as Record<string, unknown>, [
    'invoiceId',
    'invoiceNo',
    'invoice',
    'refNo',
  ]) || '-';

const summarizeCredits = (rows: ReadonlyArray<CustomerCredit>) => {
  let outstandingTotal = 0;
  let invoiceCount = 0;
  for (const credit of rows) {
    const outstanding = getCreditOutstanding(credit);
    if (outstanding <= 0) continue;
    outstandingTotal += outstanding;
    invoiceCount += 1;
  }
  return {
    invoiceCount,
    outstandingTotal,
  };
};

export default function CustomerCreditSettlementClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerCredits, setCustomerCredits] = useState<
    Record<string, CustomerCredit[]>
  >({});
  const [customerCreditSummary, setCustomerCreditSummary] = useState<
    Record<string, { invoiceCount: number; outstandingTotal: number }>
  >({});
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'customer'>('recent');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [isSettleModalOpen, setIsSettleModalOpen] = useState(false);
  const [settlingCustomer, setSettlingCustomer] = useState<Customer | null>(
    null,
  );
  const [settlementAmounts, setSettlementAmounts] = useState<
    Record<string, string>
  >({});
  const [settlementMethod, setSettlementMethod] = useState<string>('CASH');
  const [submittingSettlement, setSubmittingSettlement] = useState(false);

  const loadData = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;

    setIsLoading(true);
    try {
      const list = await listCustomers(session.accessToken);
      setCustomers(list);

      const creditsMap: Record<string, CustomerCredit[]> = {};
      const summaryMap: Record<
        string,
        { invoiceCount: number; outstandingTotal: number }
      > = {};

      await Promise.all(
        list.map(async (customer) => {
          try {
            const rows = await listCustomerCredits(
              session.accessToken,
              customer.id,
            );
            creditsMap[customer.id] = rows;
            summaryMap[customer.id] = summarizeCredits(rows);
          } catch {
            creditsMap[customer.id] = [];
            summaryMap[customer.id] = summarizeCredits([]);
          }
        }),
      );

      setCustomerCredits(creditsMap);
      setCustomerCreditSummary(summaryMap);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to load customers.',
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
      if (session.user.role !== 'cashier' && session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }
      setUserRole(session.user.role);
      setSessionReady(true);
      await loadData();
    };

    void initialize();
  }, [loadData, router]);

  const resetSettlementForm = useCallback(() => {
    setSettlingCustomer(null);
    setSettlementAmounts({});
    setSettlementMethod('CASH');
  }, []);

  const closeSettleModal = useCallback(() => {
    setIsSettleModalOpen(false);
    resetSettlementForm();
  }, [resetSettlementForm]);

  const openSettleModal = useCallback((customer: Customer) => {
    setSettlingCustomer(customer);
    setSettlementAmounts({});
    setSettlementMethod('CASH');
    setIsSettleModalOpen(true);
  }, []);

  const handleAmountChange = (creditId: string, value: string) => {
    setSettlementAmounts((prev) => ({
      ...prev,
      [creditId]: value,
    }));
  };

  const filteredSortedCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const rows = customers.filter((customer) => {
      const summary = customerCreditSummary[customer.id];
      if ((summary?.outstandingTotal ?? 0) <= 0) return false;

      const row = customer as Record<string, unknown>;
      const name = getValue(row, ['name', 'customerName']);
      const mobile = getValue(row, ['mobileNumber', 'phone', 'contactNumber']);
      const searchable =
        `${name} ${mobile} ${summary?.outstandingTotal ?? 0}`.toLowerCase();
      return !q || searchable.includes(q);
    });

    const sorted = [...rows];
    if (sortBy === 'customer') {
      sorted.sort((a, b) => {
        const aName = getValue(a as Record<string, unknown>, [
          'name',
          'customerName',
        ]);
        const bName = getValue(b as Record<string, unknown>, [
          'name',
          'customerName',
        ]);
        return aName.localeCompare(bName);
      });
    } else {
      sorted.sort((a, b) => {
        const aDate = new Date(
          getValue(a as Record<string, unknown>, ['updatedAt', 'createdAt']) ||
            0,
        ).getTime();
        const bDate = new Date(
          getValue(b as Record<string, unknown>, ['updatedAt', 'createdAt']) ||
            0,
        ).getTime();
        return bDate - aDate;
      });
    }

    return sorted;
  }, [customerCreditSummary, customers, searchQuery, sortBy]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredSortedCustomers.length / pageSize),
  );
  const effectivePage = Math.min(Math.max(1, page), totalPages);
  const pagedCustomers = useClientPagedSlice(
    filteredSortedCustomers,
    effectivePage,
    pageSize,
  );

  const activeCredits = settlingCustomer
    ? customerCredits[settlingCustomer.id] || []
    : [];
  const canSettleCredits = userRole === 'cashier';

  const totalDeducted = useMemo(() => {
    return Object.values(settlementAmounts).reduce((sum, val) => {
      const num = Number(val);
      return sum + (Number.isFinite(num) ? num : 0);
    }, 0);
  }, [settlementAmounts]);

  const handleSettlement = async (event: React.FormEvent) => {
    event.preventDefault();

    const session = getAuthSession();
    if (!session || !settlingCustomer) {
      toast.error('Select a customer to settle.');
      return;
    }

    const payloadSettlements: { orderId: string; amount: number }[] = [];

    for (const credit of activeCredits) {
      const valStr = settlementAmounts[credit.id];
      if (!valStr) continue;

      const amount = Number(valStr);
      if (amount <= 0) continue;

      const outstanding = getCreditOutstanding(credit);
      if (amount > outstanding) {
        toast.error(
          `Amount exceeds outstanding balance for invoice ${getInvoiceLabel(credit)}.`,
        );
        return;
      }

      const orderId = resolveCreditOrderId(credit);
      if (!orderId) {
        toast.error(`Missing order id for invoice ${getInvoiceLabel(credit)}.`);
        return;
      }

      payloadSettlements.push({ orderId, amount });
    }

    if (payloadSettlements.length === 0) {
      toast.error('Enter at least one settlement amount.');
      return;
    }

    setSubmittingSettlement(true);
    try {
      await bulkSettleOrderCredit(session.accessToken, {
        method: settlementMethod.trim() || 'CASH',
        settlements: payloadSettlements,
      });
      toast.success('Bulk credit settlement recorded.');
      closeSettleModal();
      await loadData();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to settle credits.',
      );
    } finally {
      setSubmittingSettlement(false);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading credit settlement..." />;
  }

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Customer Credit Settlement
          </h1>
          {userRole === 'admin' ? (
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              View-only for restaurant admin.
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2 sm:justify-end">
          <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
            Sort
          </span>
          <select
            id="credit-sort"
            value={sortBy}
            onChange={(e) => {
              setSortBy(e.target.value as 'recent' | 'customer');
              setPage(1);
            }}
            className="h-11 min-w-44 rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
          >
            <option value="recent">Recent</option>
            <option value="customer">Customer</option>
          </select>
        </div>
      </div>

      <AdminTableSection>
        <Input
          type="text"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setPage(1);
          }}
          placeholder="Search customer name, mobile..."
          className="h-10! md:max-w-sm"
        />

        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Customer</th>
                <th className="px-3 py-3">Mobile</th>
                <th className="px-3 py-3">Outstanding Invoices</th>
                <th className="px-3 py-3">Total Outstanding</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {isLoading ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    Loading customers...
                  </td>
                </tr>
              ) : filteredSortedCustomers.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    No customers with outstanding credit found.
                  </td>
                </tr>
              ) : (
                pagedCustomers.slice.map((customer) => {
                  const row = customer as Record<string, unknown>;
                  const summary = customerCreditSummary[customer.id] ?? {
                    invoiceCount: 0,
                    outstandingTotal: 0,
                  };
                  return (
                    <tr
                      key={customer.id}
                      className="hover:bg-gray-50 dark:hover:bg-gray-800/50"
                    >
                      <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                        {getValue(row, ['name', 'customerName']) || '-'}
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                        {getValue(row, [
                          'mobileNumber',
                          'phone',
                          'contactNumber',
                        ]) || '-'}
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                        {summary.invoiceCount}
                      </td>
                      <td className="px-3 py-3 text-sm font-medium text-amber-700 dark:text-amber-300">
                        {summary.outstandingTotal.toLocaleString(undefined, {
                          maximumFractionDigits: 2,
                        })}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openSettleModal(customer)}
                          disabled={summary.outstandingTotal <= 0}
                          className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                        >
                          {canSettleCredits ? 'Settle' : 'View'}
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
            page={pagedCustomers.safePage}
            totalPages={pagedCustomers.totalPages}
            totalItems={pagedCustomers.total}
            pageSize={pageSize}
            rangeFrom={pagedCustomers.rangeFrom}
            rangeTo={pagedCustomers.rangeTo}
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
        isOpen={isSettleModalOpen && settlingCustomer !== null}
        onClose={closeSettleModal}
        className="max-w-3xl p-4 sm:p-6"
      >
        {canSettleCredits ? (
          <form
            className="space-y-5 flex flex-col max-h-[85vh]"
            onSubmit={handleSettlement}
          >
            <div>
              <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
                Bulk Credit Settlement
              </h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {settlingCustomer
                  ? getValue(settlingCustomer as Record<string, unknown>, [
                      'name',
                      'customerName',
                    ])
                  : '-'}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0 border border-gray-200 dark:border-gray-700 rounded-lg">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800/50 sticky top-0 z-10">
                  <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <th className="px-3 py-3">Invoice</th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3 text-right">Outstanding</th>
                    <th className="px-3 py-3 text-right w-40">Settle Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 bg-white dark:bg-transparent">
                  {activeCredits.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-6 text-center text-sm text-gray-500 dark:text-gray-400"
                      >
                        No outstanding credits found.
                      </td>
                    </tr>
                  ) : (
                    activeCredits.map((credit) => {
                      const row = credit as Record<string, unknown>;
                      const outstanding = getCreditOutstanding(credit);
                      if (outstanding <= 0) return null;

                      return (
                        <tr key={credit.id}>
                          <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-200">
                            {getInvoiceLabel(credit)}
                          </td>
                          <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-400">
                            {formatDateTimeForDisplay(
                              getValue(row, ['createdAt', 'invoiceDate']),
                            )}
                          </td>
                          <td className="px-3 py-3 text-sm text-right font-medium text-amber-700 dark:text-amber-300">
                            {outstanding.toLocaleString(undefined, {
                              maximumFractionDigits: 2,
                            })}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <Input
                              type="number"
                              min="0"
                              max={String(outstanding)}
                              step={0.01}
                              placeholder="0"
                              value={settlementAmounts[credit.id] || ''}
                              onChange={(e) =>
                                handleAmountChange(credit.id, e.target.value)
                              }
                              className="h-9! w-full text-right"
                            />
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 pt-2">
              <div className="flex flex-col gap-1.5">
                <Label>Method</Label>
                <select
                  value={settlementMethod}
                  onChange={(event) => setSettlementMethod(event.target.value)}
                  className={selectClass}
                >
                  {SETTLEMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {formatPaymentMethodCode(method)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label>Total Deducted</Label>
                <Input
                  type="text"
                  readOnly
                  value={totalDeducted.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                  className="h-11! border-brand-300 bg-brand-50 font-semibold text-brand-700 text-right dark:border-brand-700 dark:bg-brand-500/10 dark:text-brand-300"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeSettleModal}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submittingSettlement || totalDeducted <= 0}
              >
                {submittingSettlement ? 'Saving...' : 'Record Bulk Settlement'}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-5 flex flex-col max-h-[85vh]">
            <div>
              <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
                Credit Details
              </h3>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {settlingCustomer
                  ? getValue(settlingCustomer as Record<string, unknown>, [
                      'name',
                      'customerName',
                    ])
                  : '-'}
              </p>
            </div>

            <div className="flex-1 overflow-y-auto min-h-0 border border-gray-200 dark:border-gray-700 rounded-lg">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead className="bg-gray-50 dark:bg-gray-800/50 sticky top-0 z-10">
                  <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <th className="px-3 py-3">Invoice</th>
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3">Method</th>
                    <th className="px-3 py-3 text-right">Outstanding</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800 bg-white dark:bg-transparent">
                  {activeCredits.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-3 py-6 text-center text-sm text-gray-500 dark:text-gray-400"
                      >
                        No outstanding credits found.
                      </td>
                    </tr>
                  ) : (
                    activeCredits.map((credit) => {
                      const row = credit as Record<string, unknown>;
                      const outstanding = getCreditOutstanding(credit);
                      if (outstanding <= 0) return null;

                      return (
                        <tr key={credit.id}>
                          <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-200">
                            {getInvoiceLabel(credit)}
                          </td>
                          <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-400">
                            {formatDateTimeForDisplay(
                              getValue(row, ['createdAt', 'invoiceDate']),
                            )}
                          </td>
                          <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-400">
                            {formatPaymentMethodCode(
                              getValue(row, ['method', 'paymentMethod']),
                            ) || '-'}
                          </td>
                          <td className="px-3 py-3 text-sm text-right font-medium text-amber-700 dark:text-amber-300">
                            {outstanding.toLocaleString(undefined, {
                              maximumFractionDigits: 2,
                            })}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-gray-100 dark:border-gray-800">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={closeSettleModal}
              >
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
