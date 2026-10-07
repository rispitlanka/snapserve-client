'use client';

import { AdminTableFrame } from '@/components/admin/AdminTable';
import CustomerEventsPanel from '@/components/cashier/CustomerEventsPanel';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Button from '@/components/ui/button/Button';
import { getAuthSession, ROLE_DASHBOARD_ROUTE } from '@/lib/auth';
import {
  getCustomerLoyaltyPoints,
  listCustomerCredits,
  listCustomers,
  listCustomerSales,
} from '@/lib/customers';
import {
  formatDateTimeForDisplay,
  formatMoney,
  humanizeCodeLabel,
} from '@/lib/format';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';

type CustomerDetailsClientProps = {
  customerId: string;
};

const CUSTOMER_BREADCRUMB_EVENT = 'app:customer-breadcrumb-label-updated';
const setCustomerBreadcrumbName = (id: string, name: string) => {
  if (typeof window === 'undefined') return;
  const trimmedId = id.trim();
  const trimmedName = name.trim();
  if (!trimmedId || !trimmedName) return;
  try {
    window.sessionStorage.setItem(
      `customer-breadcrumb:${trimmedId}`,
      trimmedName,
    );
    window.dispatchEvent(new Event(CUSTOMER_BREADCRUMB_EVENT));
  } catch {
    // ignore cache write failures
  }
};

const getValue = (
  record: Record<string, unknown>,
  keys: string[],
  fallback = '—',
) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return fallback;
};

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
};

const toRecord = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

const getList = (
  record: Record<string, unknown>,
  keys: string[],
): Record<string, unknown>[] => {
  for (const key of keys) {
    const value = record[key];
    if (!Array.isArray(value)) continue;
    return value
      .map((entry) => toRecord(entry))
      .filter((entry): entry is Record<string, unknown> => entry !== null);
  }
  return [];
};

const getSaleTimestamp = (sale: Record<string, unknown>): number => {
  const raw = getValue(
    sale,
    ['invoiceDate', 'invoice_date', 'date', 'createdAt'],
    '',
  );
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
};

const hasValueKey = (record: Record<string, unknown>, keys: string[]) =>
  keys.some((key) => {
    const value = record[key];
    if (typeof value === 'number') return Number.isFinite(value);
    if (typeof value === 'string') return value.trim().length > 0;
    return false;
  });

export default function CustomerDetailsClient({
  customerId,
}: CustomerDetailsClientProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [accessToken, setAccessToken] = useState('');
  const [customerName, setCustomerName] = useState('Customer');
  const [customerPhone, setCustomerPhone] = useState('—');
  const [customerAddress, setCustomerAddress] = useState('');
  const [salesRows, setSalesRows] = useState<Array<Record<string, unknown>>>(
    [],
  );
  const [salesPage, setSalesPage] = useState(1);
  const [salesPageSize, setSalesPageSize] = useState(10);
  const [creditRows, setCreditRows] = useState<Array<Record<string, unknown>>>(
    [],
  );
  const [loyaltyBalance, setLoyaltyBalance] = useState(0);
  const [loyaltyRows, setLoyaltyRows] = useState<
    Array<Record<string, unknown>>
  >([]);

  useEffect(() => {
    const loadCustomerDetails = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (session.user.role !== 'admin' && session.user.role !== 'cashier') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setIsLoading(true);
      setError('');
      setAccessToken(session.accessToken);
      try {
        const decodedId = decodeURIComponent(customerId);
        const [customers, sales, credits, loyalty] = await Promise.all([
          listCustomers(session.accessToken),
          listCustomerSales(session.accessToken, decodedId),
          listCustomerCredits(session.accessToken, decodedId),
          getCustomerLoyaltyPoints(session.accessToken, decodedId),
        ]);

        const selected = customers.find((customer) => {
          const mobile = getValue(customer as Record<string, unknown>, [
            'mobileNumber',
            'phone',
            'contactNumber',
            'mobile',
          ]);
          return customer.id === decodedId || mobile === decodedId;
        });
        if (selected) {
          const row = selected as Record<string, unknown>;
          const resolvedName = getValue(
            row,
            ['name', 'customerName'],
            'Customer',
          );
          setCustomerName(resolvedName);
          setCustomerPhone(
            getValue(
              row,
              ['mobileNumber', 'phone', 'contactNumber', 'mobile'],
              '—',
            ),
          );
          setCustomerAddress(
            getValue(
              row,
              ['address', 'deliveryAddress', 'streetAddress', 'location'],
              '',
            ),
          );
          setCustomerBreadcrumbName(decodedId, resolvedName);
        } else {
          setCustomerName('Customer');
          setCustomerPhone('—');
          setCustomerAddress('');
        }

        setSalesRows(sales as Array<Record<string, unknown>>);
        setCreditRows(credits as Array<Record<string, unknown>>);
        setLoyaltyBalance(
          toNumber(loyalty.pointsBalance ?? loyalty.balance ?? loyalty.points),
        );
        setLoyaltyRows(
          (loyalty.recentTransactions ?? []) as Array<Record<string, unknown>>,
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Failed to load customer details.',
        );
      } finally {
        setIsLoading(false);
      }
    };

    void loadCustomerDetails();
  }, [customerId, router]);

  const salesTotal = useMemo(
    () =>
      salesRows.reduce(
        (sum, row) =>
          sum +
          toNumber(
            row.invoiceAmount ??
              row.total ??
              row.totalAmount ??
              row.invoice_total ??
              row.grandTotal,
          ),
        0,
      ),
    [salesRows],
  );

  const sortedSalesRows = useMemo(
    () =>
      [...salesRows].sort((a, b) => getSaleTimestamp(b) - getSaleTimestamp(a)),
    [salesRows],
  );
  const pagedSales = useClientPagedSlice(
    sortedSalesRows,
    salesPage,
    salesPageSize,
  );

  const totalOutstanding = useMemo(
    () =>
      creditRows.reduce(
        (sum, credit) =>
          sum +
          toNumber(
            credit.outstanding ??
              credit.outstandingAmount ??
              credit.outstanding_amount ??
              credit.remainingBalance ??
              credit.remaining_balance ??
              credit.dueAmount ??
              credit.due_amount ??
              credit.creditOutstanding ??
              credit.credit_outstanding,
          ),
        0,
      ),
    [creditRows],
  );

  const settledRows = useMemo(() => {
    const settlementDateKeys = [
      'settledAt',
      'settled_at',
      'paymentDate',
      'updatedAt',
      'createdAt',
    ];
    const rows: Array<Record<string, unknown>> = [];
    const sources = [...creditRows, ...salesRows];

    for (const source of sources) {
      const row = source as Record<string, unknown>;
      const method = getValue(
        row,
        ['paymentMethod', 'payment_method'],
        '',
      ).toUpperCase();
      const status = getValue(
        row,
        ['status', 'paymentStatus', 'payment_status'],
        '',
      ).toUpperCase();
      const invoiceType = getValue(
        row,
        ['invoiceType', 'type'],
        '',
      ).toUpperCase();
      const looksLikeCredit =
        method.includes('CREDIT') ||
        invoiceType.includes('CREDIT') ||
        status.includes('CREDIT') ||
        status.includes('PARTIAL') ||
        hasValueKey(row, [
          'outstanding',
          'outstandingAmount',
          'remainingBalance',
          'dueAmount',
        ]);

      if (!looksLikeCredit) continue;

      const nestedEntries = getList(row, [
        'settlements',
        'settlementHistory',
        'settlement_history',
        'creditSettlements',
        'credit_settlements',
        'payments',
        'paymentHistory',
        'payment_history',
        'transactions',
      ]);

      if (nestedEntries.length > 0) {
        for (const entry of nestedEntries) {
          const amount = toNumber(
            entry.settledAmount ??
              entry.settled_amount ??
              entry.paidAmount ??
              entry.paid_amount ??
              entry.amount ??
              entry.paymentAmount ??
              entry.payment_amount,
          );
          if (amount <= 0) continue;
          rows.push({
            ...row,
            ...entry,
            settledAmount: amount,
            settledAt:
              entry.settledAt ??
              entry.settled_at ??
              entry.paymentDate ??
              getValue(entry, ['createdAt', 'updatedAt'], '') ??
              getValue(row, settlementDateKeys, ''),
          });
        }
      } else {
        const directAmount = toNumber(
          row.settledAmount ??
            row.settled_amount ??
            row.paidAmount ??
            row.paid_amount ??
            row.paidTotal ??
            row.paid_total ??
            row.totalSettled ??
            row.total_settled,
        );
        if (directAmount > 0) {
          rows.push(row);
        }
      }
    }

    const unique = new Map<string, Record<string, unknown>>();
    for (const row of rows) {
      const invoiceNo = getValue(
        row,
        ['invoiceNo', 'invoice_no', 'invoiceId', 'id'],
        '',
      );
      const settledAt = getValue(row, settlementDateKeys, '');
      const settledAmount = toNumber(
        row.settledAmount ??
          row.settled_amount ??
          row.paidAmount ??
          row.paid_amount ??
          row.paidTotal ??
          row.paid_total ??
          row.totalSettled,
      );
      const key = `${invoiceNo}|${settledAt}|${settledAmount}`;
      if (!unique.has(key)) unique.set(key, row);
    }

    return Array.from(unique.values()).sort((a, b) => {
      const ta = Date.parse(getValue(a, settlementDateKeys, '')) || 0;
      const tb = Date.parse(getValue(b, settlementDateKeys, '')) || 0;
      return tb - ta;
    });
  }, [creditRows, salesRows]);

  const totalCreditSettledAmount = useMemo(
    () =>
      settledRows.reduce((sum, credit) => {
        const method = getValue(
          credit,
          ['paymentMethod', 'payment_method'],
          '',
        ).toUpperCase();
        const invoiceType = getValue(
          credit,
          ['invoiceType', 'type'],
          '',
        ).toUpperCase();
        const isCredit =
          method === 'CREDIT' ||
          invoiceType.includes('CREDIT') ||
          (!method && !invoiceType);
        if (!isCredit) return sum;
        return (
          sum +
          toNumber(
            credit.settledAmount ??
              credit.settled_amount ??
              credit.paidAmount ??
              credit.paid_amount ??
              credit.paidTotal ??
              credit.paid_total ??
              credit.totalSettled ??
              credit.total_settled,
          )
        );
      }, 0),
    [settledRows],
  );

  const settlementByDate = useMemo(() => {
    const grouped = new Map<string, number>();
    for (const row of settledRows) {
      const dateRaw = getValue(
        row,
        ['settledAt', 'settled_at', 'paymentDate', 'updatedAt', 'createdAt'],
        '',
      );
      const date = new Date(dateRaw);
      const key = Number.isNaN(date.getTime())
        ? 'Unknown'
        : date.toISOString().slice(0, 10);
      const current = grouped.get(key) ?? 0;
      const amount = toNumber(
        row.settledAmount ??
          row.settled_amount ??
          row.paidAmount ??
          row.paid_amount ??
          row.paidTotal ??
          row.paid_total ??
          row.totalSettled ??
          row.total_settled,
      );
      grouped.set(key, current + amount);
    }
    return Array.from(grouped.entries())
      .map(([date, amount]) => ({ date, amount }))
      .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  }, [settledRows]);

  if (isLoading) {
    return <AppLoader message="Loading customer details..." />;
  }

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Customer Details
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {customerName} ({customerPhone})
          </p>
          {customerAddress ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Address: {customerAddress}
            </p>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => router.push('/manage-customers')}
        >
          Back
        </Button>
      </div>

      {error ? (
        <div className="rounded-xl border border-error-200 bg-error-50 px-4 py-3 text-sm text-error-600 dark:border-error-500/30 dark:bg-error-500/10 dark:text-error-400">
          {error}
        </div>
      ) : null}

      {accessToken ? (
        <section className="rounded-xl border border-gray-200 p-4 dark:border-gray-800">
          <CustomerEventsPanel
            key={decodeURIComponent(customerId)}
            customerId={decodeURIComponent(customerId)}
            accessToken={accessToken}
          />
        </section>
      ) : null}

      <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
          Sales
        </h2>
        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Invoice No</th>
                <th className="px-3 py-3">Invoice Date</th>
                <th className="px-3 py-3 text-right">Invoice Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {salesRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    No sales history found for this customer.
                  </td>
                </tr>
              ) : (
                pagedSales.slice.map((sale, idx) => {
                  const orderId = getValue(
                    sale,
                    ['invoiceId', 'saleOrderId', 'id'],
                    '',
                  );
                  return (
                    <tr
                      key={`${orderId || `sale-${idx + 1}`}-${idx}`}
                      className={
                        orderId
                          ? 'cursor-pointer hover:bg-gray-50/70 dark:hover:bg-white/5'
                          : ''
                      }
                      onClick={
                        orderId
                          ? () =>
                              router.push(
                                `/manage-sales/${encodeURIComponent(orderId)}`,
                              )
                          : undefined
                      }
                    >
                      <td className="px-3 py-3 text-sm text-brand-600 dark:text-brand-400">
                        {getValue(sale, [
                          'invoiceNo',
                          'invoice_no',
                          'invoiceId',
                          'id',
                          'saleOrderId',
                        ])}
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                        {formatDateTimeForDisplay(
                          getValue(
                            sale,
                            [
                              'invoiceDate',
                              'invoice_date',
                              'date',
                              'createdAt',
                            ],
                            '',
                          ),
                        )}
                      </td>
                      <td className="px-3 py-3 text-right text-sm text-gray-700 dark:text-gray-200">
                        {formatMoney(
                          sale.invoiceAmount ??
                            sale.total ??
                            sale.totalAmount ??
                            sale.invoice_total ??
                            sale.grandTotal,
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </AdminTableFrame>
        {salesRows.length > 0 ? (
          <ClientTablePagination
            page={pagedSales.safePage}
            totalPages={pagedSales.totalPages}
            totalItems={pagedSales.total}
            pageSize={salesPageSize}
            rangeFrom={pagedSales.rangeFrom}
            rangeTo={pagedSales.rangeTo}
            onPageChange={setSalesPage}
            onPageSizeChange={(size) => {
              setSalesPageSize(size);
              setSalesPage(1);
            }}
          />
        ) : null}
        {salesRows.length > 0 ? (
          <div className="flex justify-end">
            <p className="text-sm font-semibold text-gray-800 dark:text-white/90">
              Total Sales: {formatMoney(salesTotal)}
            </p>
          </div>
        ) : null}
      </section>

      <section className="space-y-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Loyalty Details
          </h2>
          <span className="rounded-full bg-brand-50 px-3 py-1 text-sm font-semibold text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">
            Current Points: {formatMoney(loyaltyBalance)}
          </span>
        </div>
        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Date</th>
                <th className="px-3 py-3">Reference</th>
                <th className="px-3 py-3 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {loyaltyRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={3}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    No loyalty transactions available.
                  </td>
                </tr>
              ) : (
                loyaltyRows.map((row, idx) => (
                  <tr
                    key={`${getValue(row, ['id'], `loyalty-${idx + 1}`)}-${idx}`}
                  >
                    <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {formatDateTimeForDisplay(
                        getValue(row, ['createdAt', 'created_at', 'date'], ''),
                      )}
                    </td>
                    <td className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                      {getValue(
                        row,
                        ['invoiceNo', 'invoice_id', 'reference', 'description'],
                        '',
                      ) || humanizeCodeLabel(getValue(row, ['type'], ''))}
                    </td>
                    <td className="px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                      {formatMoney(
                        row.points ??
                          row.pointsAdded ??
                          row.pointsDelta ??
                          row.amount,
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </AdminTableFrame>
      </section>

      <section className="space-y-4 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
          Credit Settlements
        </h2>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Outstanding Balance
            </p>
            <p className="mt-2 text-lg font-semibold text-gray-800 dark:text-gray-100">
              {formatMoney(totalOutstanding)}
            </p>
          </div>
          <div className="rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">
              Credit Amount Settled
            </p>
            <p className="mt-2 text-lg font-semibold text-brand-700 dark:text-brand-400">
              {formatMoney(totalCreditSettledAmount)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <section className="space-y-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              Settled Invoices
            </h3>
            <AdminTableFrame>
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <th className="px-3 py-3">Invoice No</th>
                    <th className="px-3 py-3">Settled At</th>
                    <th className="px-3 py-3 text-right">Settled Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {settledRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3}
                        className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                      >
                        No settled invoices available for this customer.
                      </td>
                    </tr>
                  ) : (
                    settledRows.map((credit, idx) => (
                      <tr
                        key={`${getValue(credit, ['id', 'invoiceId'], `credit-${idx + 1}`)}-${idx}`}
                      >
                        <td className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                          {getValue(credit, [
                            'invoiceNo',
                            'invoice_no',
                            'invoiceId',
                            'id',
                          ])}
                        </td>
                        <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {formatDateTimeForDisplay(
                            getValue(
                              credit,
                              [
                                'settledAt',
                                'settled_at',
                                'paymentDate',
                                'updatedAt',
                                'createdAt',
                              ],
                              '',
                            ),
                          )}
                        </td>
                        <td className="px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                          {formatMoney(
                            credit.settledAmount ??
                              credit.settled_amount ??
                              credit.paidAmount ??
                              credit.paid_amount ??
                              credit.paidTotal ??
                              credit.paid_total ??
                              credit.totalSettled ??
                              credit.total_settled,
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </AdminTableFrame>
          </section>

          <section className="space-y-3 rounded-xl border border-gray-200 p-3 dark:border-gray-700">
            <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">
              Settlement Totals by Date
            </h3>
            <AdminTableFrame>
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <th className="px-3 py-3">Date</th>
                    <th className="px-3 py-3 text-right">
                      Total Settlement Amount
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {settlementByDate.length === 0 ? (
                    <tr>
                      <td
                        colSpan={2}
                        className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                      >
                        No settlement totals available.
                      </td>
                    </tr>
                  ) : (
                    settlementByDate.map((entry) => (
                      <tr key={entry.date}>
                        <td className="px-3 py-3 text-sm text-gray-700 dark:text-gray-200">
                          {entry.date === 'Unknown'
                            ? 'Unknown'
                            : formatDateTimeForDisplay(entry.date)}
                        </td>
                        <td className="px-3 py-3 text-right text-sm font-medium text-gray-800 dark:text-gray-100">
                          {formatMoney(entry.amount)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </AdminTableFrame>
          </section>
        </div>
      </section>
    </div>
  );
}
