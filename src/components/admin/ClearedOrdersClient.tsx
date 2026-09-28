'use client';

import {
  AdminTableFrame,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Input from '@/components/form/input/InputField';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import {
  formatDateTimeForDisplay,
  formatMoney,
  formatSaleTypeLabel,
} from '@/lib/format';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { fetchClearedOrders, type ClearedOrder } from '@/lib/sales/api';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import toast from 'react-hot-toast';

const searchFieldClass =
  'h-10! w-full rounded-lg border border-border-default bg-transparent px-4 py-2 text-sm text-content-primary shadow-theme-xs focus:border-border-focus focus:outline-hidden focus:ring-3 focus:ring-brand-primary/10 min-[700px]:max-w-sm';

const formatInvoiceDisplay = (value: string) => value.trim() || '—';

const formatClearedItems = (order: ClearedOrder): string => {
  if (order.lines.length === 0) return '—';
  return order.lines
    .map((line) => {
      const qty = Number.isInteger(line.quantity)
        ? String(line.quantity)
        : line.quantity.toString();
      const name = [line.menuItemName, line.variantName]
        .filter((part) => part && part.trim())
        .join(' ');
      const addons = line.addonSummary ? ` (${line.addonSummary})` : '';
      return `${qty}× ${name || 'Item'}${addons}`;
    })
    .join(', ');
};

const subscribeToSession = () => () => {};

export default function ClearedOrdersClient() {
  const router = useRouter();
  const sessionReady = useSyncExternalStore(
    subscribeToSession,
    () => getAuthSession()?.user.role === 'admin',
    () => false,
  );
  const [orders, setOrders] = useState<ClearedOrder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    const session = getAuthSession();
    if (!session) {
      router.replace('/signin');
      return;
    }
    if (session.user.role !== 'admin') {
      router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
      return;
    }

    let cancelled = false;
    void fetchClearedOrders(session.accessToken)
      .then((rows) => {
        if (!cancelled) setOrders(rows);
      })
      .catch((error) => {
        if (!cancelled) {
          toast.error(
            error instanceof Error
              ? error.message
              : 'Failed to load cleared orders.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [router]);

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return orders;
    return orders.filter((order) => {
      const items = formatClearedItems(order).toLowerCase();
      const haystack = [
        order.invoiceId ?? '',
        order.saleType,
        formatSaleTypeLabel(order.saleType),
        order.tableName ?? '',
        order.waiterName ?? '',
        order.cashierName,
        order.customerName ?? '',
        items,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [orders, searchQuery]);

  const paged = useClientPagedSlice(filtered, page, pageSize);

  if (!sessionReady) {
    return <AppLoader />;
  }

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-xl border border-border-default">
        <div className="border-b border-border-default p-4 max-[699px]:p-3">
          <div className="flex min-w-0 flex-wrap items-baseline gap-2">
            <h2 className="text-lg font-semibold text-content-primary max-[699px]:text-base">
              Cleared Orders
            </h2>
            <span className="text-sm font-medium text-content-tertiary">
              ({filtered.length})
            </span>
          </div>
          <div className="mt-3">
            <Input
              id="cleared-orders-search"
              type="text"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
                setPage(1);
              }}
              placeholder="Invoice, table, waiter, cashier, items..."
              className={searchFieldClass}
            />
          </div>
        </div>

        <div className="p-4 max-[699px]:p-3">
          <AdminTableFrame>
            <Table className="min-w-0 divide-y divide-border-default min-[700px]:min-w-300">
              <TableHeader>
                <TableRow className="text-left text-xs uppercase tracking-wider text-content-tertiary">
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    #
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Cleared
                  </TableCell>
                  <TableCell isHeader className="whitespace-nowrap px-3 py-3">
                    Invoice
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    Type
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    Table
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    Waiter
                  </TableCell>
                  <TableCell
                    isHeader
                    className="hidden whitespace-nowrap px-3 py-3 min-[700px]:table-cell"
                  >
                    Cashier
                  </TableCell>
                  <TableCell isHeader className="px-3 py-3">
                    Items
                  </TableCell>
                  <TableCell
                    isHeader
                    className="whitespace-nowrap px-3 py-3 text-right"
                  >
                    Total
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border-subtle">
                {isLoading ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="px-3 py-8 text-sm text-content-tertiary"
                    >
                      Loading cleared orders...
                    </TableCell>
                  </TableRow>
                ) : orders.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="px-3 py-8 text-sm text-content-tertiary"
                    >
                      No cleared orders yet.
                    </TableCell>
                  </TableRow>
                ) : filtered.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="px-3 py-8 text-sm text-content-tertiary"
                    >
                      No cleared orders match your search.
                    </TableCell>
                  </TableRow>
                ) : (
                  paged.slice.map((order, idx) => {
                    const rowNum = (paged.safePage - 1) * pageSize + idx + 1;
                    return (
                      <TableRow
                        key={order.id}
                        className="hover:bg-surface-subtle"
                      >
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          {rowNum}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm text-content-secondary">
                          {formatDateTimeForDisplay(order.clearedAt)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-sm font-medium text-brand-primary">
                          {formatInvoiceDisplay(order.invoiceId ?? '')}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          {formatSaleTypeLabel(order.saleType) || '—'}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          {order.tableName || '—'}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          {order.waiterName || '—'}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap px-3 py-3 text-sm text-content-secondary min-[700px]:table-cell">
                          {order.cashierName || '—'}
                        </TableCell>
                        <TableCell className="max-w-72 px-3 py-3 text-sm text-content-primary">
                          {formatClearedItems(order)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap px-3 py-3 text-right text-sm text-content-primary">
                          {formatMoney(order.totalAmount)}
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </AdminTableFrame>
        </div>
      </div>

      {!isLoading && filtered.length > 0 ? (
        <ClientTablePagination
          page={paged.safePage}
          totalPages={paged.totalPages}
          totalItems={paged.total}
          pageSize={pageSize}
          rangeFrom={paged.rangeFrom}
          rangeTo={paged.rangeTo}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />
      ) : null}
    </div>
  );
}
