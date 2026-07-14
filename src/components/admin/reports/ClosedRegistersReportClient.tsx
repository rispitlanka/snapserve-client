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
import FlatpickrDateInput from '@/components/form/FlatpickrDateInput';
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import {
  DocsIcon,
  DollarLineIcon,
  RegisterIcon,
  WalletIcon,
} from '@/icons';
import { downloadCsv } from '@/lib/export/csv';
import { buildReportPrintHtml } from '@/lib/export/reportPrint';
import {
  getAuthSession,
  listRegisters,
  ROLE_DASHBOARD_ROUTE,
  type Register,
} from '@/lib/auth';
import { formatDateTimeForDisplay, formatMoney } from '@/lib/format';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import {
  fetchClosedRegistersReport,
  type ClosedRegisterSummary,
} from '@/lib/reports/api';
import { toDateInputValue } from '@/lib/sales/api';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const filterSelectClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

type DateRangeFilter = {
  startDate: string;
  endDate: string;
};

type CompactSummaryCard = {
  title: string;
  value: string;
  iconClassName: string;
  icon: ReactNode;
};

export default function ClosedRegistersReportClient() {
  const router = useRouter();
  const today = toDateInputValue(new Date());
  const monthStart = toDateInputValue(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );

  const [sessionReady, setSessionReady] = useState(false);
  const [registers, setRegisters] = useState<Register[]>([]);
  const [rows, setRows] = useState<ClosedRegisterSummary[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const [registerId, setRegisterId] = useState('');
  const [dateFilter, setDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [appliedRegisterId, setAppliedRegisterId] = useState('');
  const [appliedDateFilter, setAppliedDateFilter] = useState<DateRangeFilter>({
    startDate: monthStart,
    endDate: today,
  });
  const [filterError, setFilterError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const loadReport = useCallback(
    async (accessToken: string, register: string, range: DateRangeFilter) => {
      setIsLoading(true);
      setError('');
      try {
        const result = await fetchClosedRegistersReport(accessToken, {
          registerId: register || undefined,
          startDate: range.startDate || undefined,
          endDate: range.endDate || undefined,
        });
        setRows(result);
      } catch (loadError) {
        setRows([]);
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load closed register history.',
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
      setIsLoading(true);
      setError('');

      try {
        const registerRows = await listRegisters(
          session.accessToken,
          session.user.restaurantId,
        );
        setRegisters(registerRows);
        await loadReport(session.accessToken, '', {
          startDate: monthStart,
          endDate: today,
        });
      } catch (loadError) {
        setError(
          loadError instanceof Error
            ? loadError.message
            : 'Failed to load closed register history.',
        );
        setIsLoading(false);
      }
    };
    void init();
  }, [router, loadReport, monthStart, today]);

  const applyFilters = async () => {
    if (!dateFilter.startDate || !dateFilter.endDate) {
      setFilterError('Start date and end date are required.');
      return;
    }
    if (dateFilter.startDate > dateFilter.endDate) {
      setFilterError('Start date must be on or before end date.');
      return;
    }

    setFilterError('');
    setAppliedDateFilter({ ...dateFilter });
    setAppliedRegisterId(registerId);
    setPage(1);

    const session = getAuthSession();
    if (!session) return;

    await loadReport(session.accessToken, registerId, dateFilter);
  };

  const filteredSortedRows = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const filtered = !query
      ? rows
      : rows.filter((row) => {
          const haystack = [
            row.registerName,
            row.openedByName,
            row.closedByName,
            row.registerId,
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(query);
        });

    return [...filtered].sort((a, b) => {
      const aTs = Date.parse(a.closedAt);
      const bTs = Date.parse(b.closedAt);
      return (Number.isFinite(bTs) ? bTs : 0) - (Number.isFinite(aTs) ? aTs : 0);
    });
  }, [rows, searchQuery]);

  const paged = useClientPagedSlice(
    filteredSortedRows,
    Math.min(
      Math.max(1, page),
      Math.max(1, Math.ceil(filteredSortedRows.length / pageSize)),
    ),
    pageSize,
  );

  const summaryCards = useMemo<CompactSummaryCard[]>(() => {
    const totalClosing = filteredSortedRows.reduce(
      (sum, row) => sum + row.closingBalance,
      0,
    );
    const totalCashSales = filteredSortedRows.reduce(
      (sum, row) => sum + row.totalCashSales,
      0,
    );
    const totalCashOutflows = filteredSortedRows.reduce(
      (sum, row) =>
        sum +
        row.totalCashPurchases +
        row.totalCashExpenses +
        row.pettyCash +
        row.cashOut,
      0,
    );

    return [
      {
        title: 'Closed sessions',
        value: String(filteredSortedRows.length),
        iconClassName:
          'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400',
        icon: <RegisterIcon className="size-4" />,
      },
      {
        title: 'Total cash sales',
        value: formatMoney(totalCashSales),
        iconClassName:
          'bg-success-50 text-success-600 dark:bg-success-500/10 dark:text-success-400',
        icon: <DollarLineIcon className="size-4" />,
      },
      {
        title: 'Total cash outflows',
        value: formatMoney(totalCashOutflows),
        iconClassName:
          'bg-warning-50 text-warning-600 dark:bg-warning-500/10 dark:text-warning-400',
        icon: <WalletIcon className="size-4" />,
      },
      {
        title: 'Closing balances',
        value: formatMoney(totalClosing),
        iconClassName:
          'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400',
        icon: <DocsIcon className="size-4" />,
      },
    ];
  }, [filteredSortedRows]);

  const exportHeaders = [
    '#',
    'Register',
    'Opened At',
    'Closed At',
    'Opened By',
    'Closed By',
    'Opening Balance',
    'Cash Sales',
    'Credit Settlement Cash',
    'Cash In',
    'Cash Purchases',
    'Cash Expenses',
    'Petty Cash',
    'Cash Out',
    'Closing Balance',
  ];

  const exportRows = useMemo(
    () =>
      filteredSortedRows.map((row, index) => [
        String(index + 1),
        row.registerName,
        formatDateTimeForDisplay(row.openedAt),
        formatDateTimeForDisplay(row.closedAt),
        row.openedByName,
        row.closedByName,
        formatMoney(row.openingBalance),
        formatMoney(row.totalCashSales),
        formatMoney(row.creditSettlementCash),
        formatMoney(row.cashIn),
        formatMoney(row.totalCashPurchases),
        formatMoney(row.totalCashExpenses),
        formatMoney(row.pettyCash),
        formatMoney(row.cashOut),
        formatMoney(row.closingBalance),
      ]),
    [filteredSortedRows],
  );

  const registerLabel =
    registers.find((r) => r.id === appliedRegisterId)?.name ||
    (appliedRegisterId ? 'Register' : 'All registers');

  const handleExportCsv = () => {
    if (exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }
    downloadCsv(
      `closed-registers-${registerLabel.replace(/\s+/g, '-').toLowerCase()}-${appliedDateFilter.startDate}-to-${appliedDateFilter.endDate}`,
      exportHeaders,
      exportRows,
    );
    toast.success('CSV exported.');
  };

  const handleExportPdf = () => {
    if (exportRows.length === 0) {
      toast.error('No data to export.');
      return;
    }

    const html = buildReportPrintHtml({
      title: 'Closed Register History',
      subtitle: `${registerLabel} · ${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`,
      columns: exportHeaders.map((header, index) => ({
        header,
        align: index >= 6 ? 'right' : 'left',
      })),
      rows: exportRows,
      footerNote: `Generated on ${new Date().toLocaleString()}`,
    });

    try {
      openPrintWindow(html, 'Closed Register History');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to open print dialog.',
      );
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading closed register history..." />;
  }

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Closed Register History
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Financial summaries for closed register accounts
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleExportCsv}
            disabled={isLoading || exportRows.length === 0}
          >
            Export CSV
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={handleExportPdf}
            disabled={isLoading || exportRows.length === 0}
          >
            Export PDF
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map((card) => (
          <article
            key={card.title}
            className="rounded-xl border border-gray-200 p-4 dark:border-gray-700"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {card.title}
                </p>
                <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
                  {isLoading ? '…' : card.value}
                </p>
              </div>
              <span
                className={`inline-flex size-9 items-center justify-center rounded-lg ${card.iconClassName}`}
              >
                {card.icon}
              </span>
            </div>
          </article>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div>
          <Label htmlFor="closed-registers-register">Register</Label>
          <select
            id="closed-registers-register"
            value={registerId}
            onChange={(event) => setRegisterId(event.target.value)}
            className={filterSelectClass}
          >
            <option value="">All registers</option>
            {registers.map((register) => (
              <option key={register.id} value={register.id}>
                {register.name}
              </option>
            ))}
          </select>
        </div>
        <FlatpickrDateInput
          label="Start date"
          value={dateFilter.startDate}
          onChange={(startDate) =>
            setDateFilter((prev) => ({ ...prev, startDate }))
          }
          maxDate={dateFilter.endDate || today}
        />
        <FlatpickrDateInput
          label="End date"
          value={dateFilter.endDate}
          onChange={(endDate) =>
            setDateFilter((prev) => ({ ...prev, endDate }))
          }
          minDate={dateFilter.startDate}
          maxDate={today}
        />
        <div className="flex items-end">
          <Button
            type="button"
            className="h-11 w-full"
            onClick={() => void applyFilters()}
            disabled={isLoading}
          >
            {isLoading ? 'Loading…' : 'Apply filters'}
          </Button>
        </div>
      </div>

      {filterError ? (
        <p className="text-sm text-error-600 dark:text-error-400">
          {filterError}
        </p>
      ) : null}
      {error ? (
        <p className="text-sm text-error-600 dark:text-error-400">{error}</p>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-sm">
          <Label htmlFor="closed-registers-search">Search</Label>
          <Input
            id="closed-registers-search"
            type="text"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Search by register or staff name…"
            className="h-11!"
          />
        </div>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Showing {registerLabel} · {appliedDateFilter.startDate} to{' '}
          {appliedDateFilter.endDate}
        </p>
      </div>

      <AdminTableFrame>
        <Table>
          <TableHeader>
            <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
              <TableCell isHeader className="px-3 py-3">
                Register
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Opened
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Closed
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Staff
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Opening
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Cash sales
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Cash outflows
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Closing
              </TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
            {isLoading ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  Loading closed register history...
                </TableCell>
              </TableRow>
            ) : filteredSortedRows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  No closed register sessions found for these filters.
                </TableCell>
              </TableRow>
            ) : (
              paged.slice.map((row) => {
                const cashOutflows =
                  row.totalCashPurchases +
                  row.totalCashExpenses +
                  row.pettyCash +
                  row.cashOut;
                return (
                  <TableRow key={row.id}>
                    <TableCell className="px-3 py-3 text-sm font-medium text-gray-800 dark:text-gray-100">
                      {row.registerName}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {formatDateTimeForDisplay(row.openedAt)}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {formatDateTimeForDisplay(row.closedAt)}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      <div>Opened: {row.openedByName || '—'}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        Closed: {row.closedByName || '—'}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                      {formatMoney(row.openingBalance)}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                      <div>{formatMoney(row.totalCashSales)}</div>
                      {(row.creditSettlementCash > 0 || row.cashIn > 0) && (
                        <div className="text-xs text-gray-500 dark:text-gray-400">
                          + settle {formatMoney(row.creditSettlementCash)} · in{' '}
                          {formatMoney(row.cashIn)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                      <div>{formatMoney(cashOutflows)}</div>
                      <div className="text-xs text-gray-500 dark:text-gray-400">
                        purch {formatMoney(row.totalCashPurchases)} · exp{' '}
                        {formatMoney(row.totalCashExpenses)} · petty{' '}
                        {formatMoney(row.pettyCash)}
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm font-semibold text-gray-900 dark:text-white">
                      {formatMoney(row.closingBalance)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </AdminTableFrame>

      {!isLoading && filteredSortedRows.length > 0 ? (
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
    </section>
  );
}
