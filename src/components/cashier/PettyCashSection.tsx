'use client';

import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import FlatpickrDateInput from '@/components/form/FlatpickrDateInput';
import Button from '@/components/ui/button/Button';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import { Modal } from '@/components/ui/modal';
import {
  formatLkr,
  formatLkrOrDash,
  formatPettyCashTypeLabel,
} from '@/lib/format';
import {
  createPettyCashEntry,
  deletePettyCashEntry,
  getPettyCashSummary,
  listPettyCashEntries,
  setPettyCashOpeningBalance,
  updatePettyCashEntry,
} from '@/lib/petty-cash/api';
import type {
  PettyCashEntry,
  PettyCashReimbursementSource,
  PettyCashSummary,
} from '@/lib/petty-cash/types';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { PosIcon } from '@/icons';
import AccountBalanceRoundedIcon from '@mui/icons-material/AccountBalanceRounded';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const toDateInputValue = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const defaultReimbursementRange = () => {
  const today = new Date();
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
  return {
    startDate: toDateInputValue(monthStart),
    endDate: toDateInputValue(today),
  };
};

const toIsoDate = (dateInput: string) => {
  if (!dateInput) return new Date().toISOString();
  const d = new Date(`${dateInput}T12:00:00`);
  if (Number.isNaN(d.getTime())) return new Date().toISOString();
  return d.toISOString();
};

const entryDateKey = (entry: PettyCashEntry): string => {
  if (typeof entry.date === 'string' && entry.date) {
    const slice = entry.date.slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(slice)) return slice;
  }
  return '';
};

const isReimbursementEntry = (entry: PettyCashEntry) =>
  String(entry.type ?? '').toUpperCase() === 'REIMBURSEMENT';

const isEntryInDateRange = (
  entry: PettyCashEntry,
  startDate: string,
  endDate: string,
) => {
  const dateKey = entryDateKey(entry);
  if (!dateKey) return false;
  if (startDate && dateKey < startDate) return false;
  if (endDate && dateKey > endDate) return false;
  return true;
};

const entryAmount = (entry: PettyCashEntry) => {
  const raw = entry.amount;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const n = Number(raw);
    if (!Number.isNaN(n)) return n;
  }
  return 0;
};

/** Assumes API stores positive magnitudes; signs reflect petty cash movement. */
const formatSignedEntryAmount = (entry: PettyCashEntry) => {
  const n = entryAmount(entry);
  const t = String(entry.type ?? '').toUpperCase();
  if (t === 'REIMBURSEMENT') return `+${formatLkr(n)}`;
  if (t === 'EXPENSE') return `−${formatLkr(n)}`;
  return formatLkr(n);
};

const PettyCashSourceIcon = ({
  source,
}: {
  source?: PettyCashReimbursementSource | string;
}) => {
  if (source === 'REGISTER') {
    return (
      <PosIcon
        fontSize="small"
        className="shrink-0 text-gray-500 dark:text-gray-400"
        titleAccess="Register"
        aria-label="Register"
      />
    );
  }
  if (source === 'BANK') {
    return (
      <AccountBalanceRoundedIcon
        fontSize="small"
        className="shrink-0 text-gray-500 dark:text-gray-400"
        titleAccess="Bank"
        aria-label="Bank"
      />
    );
  }
  return null;
};

const isEntryRegisterClosed = (entry: PettyCashEntry): boolean => {
  const value = entry.isRegisterClosed ?? entry.is_register_closed;
  return value === true || value === 'true' || value === 1 || value === '1';
};

const defaultForm = () => ({
  type: 'EXPENSE' as string,
  date: new Date().toISOString().slice(0, 10),
  amount: '',
  receiptNumber: '',
  payeeName: '',
  description: '',
  reimbursementSource: 'REGISTER',
});

type EntryFormState = ReturnType<typeof defaultForm>;

type PettyCashSectionProps = {
  accessToken: string;
  registerId: string | undefined;
  /** Shown on the parent dashboard card when summary loads. */
  onRunningBalanceText?: (text: string) => void;
};

export default function PettyCashSection({
  accessToken,
  registerId,
  onRunningBalanceText,
}: PettyCashSectionProps) {
  const [summary, setSummary] = useState<PettyCashSummary | null>(null);
  const [entries, setEntries] = useState<PettyCashEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [openingAmountInput, setOpeningAmountInput] = useState('');
  const [isSavingOpening, setIsSavingOpening] = useState(false);

  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<PettyCashEntry | null>(null);
  const [entryForm, setEntryForm] = useState<EntryFormState>(() =>
    defaultForm(),
  );
  const [isSavingEntry, setIsSavingEntry] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState(defaultReimbursementRange);
  const [appliedDateFilter, setAppliedDateFilter] = useState(
    defaultReimbursementRange,
  );
  const [filterError, setFilterError] = useState('');

  const dateFilteredEntries = useMemo(
    () =>
      entries.filter((entry) =>
        isEntryInDateRange(
          entry,
          appliedDateFilter.startDate,
          appliedDateFilter.endDate,
        ),
      ),
    [entries, appliedDateFilter],
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return dateFilteredEntries;
    return dateFilteredEntries.filter((entry) => {
      const dateStr =
        typeof entry.date === 'string'
          ? entry.date.slice(0, 10).toLowerCase()
          : '';
      const typeStr = formatPettyCashTypeLabel(
        String(entry.type ?? ''),
      ).toLowerCase();
      const payeeStr = String(entry.payeeName ?? '').toLowerCase();
      const descStr = String(entry.description ?? '').toLowerCase();
      const amountStr = String(entry.amount ?? '').toLowerCase();
      const receiptStr = String(entry.receiptNumber ?? '').toLowerCase();

      return (
        dateStr.includes(q) ||
        typeStr.includes(q) ||
        payeeStr.includes(q) ||
        descStr.includes(q) ||
        amountStr.includes(q) ||
        receiptStr.includes(q)
      );
    });
  }, [dateFilteredEntries, searchQuery]);

  const totalReimbursement = useMemo(
    () =>
      dateFilteredEntries.reduce((sum, entry) => {
        if (!isReimbursementEntry(entry)) return sum;
        return sum + entryAmount(entry);
      }, 0),
    [dateFilteredEntries],
  );

  const reimbursementRangeLabel =
    appliedDateFilter.startDate && appliedDateFilter.endDate
      ? `${appliedDateFilter.startDate} to ${appliedDateFilter.endDate}`
      : 'All dates';

  const pagedEntries = useClientPagedSlice(filteredEntries, page, pageSize);

  const applyDateFilter = () => {
    if (!dateFilter.startDate || !dateFilter.endDate) {
      setFilterError('Select both from and to dates.');
      return;
    }
    if (dateFilter.startDate > dateFilter.endDate) {
      setFilterError('From date cannot be after to date.');
      return;
    }
    setFilterError('');
    setAppliedDateFilter({ ...dateFilter });
    setPage(1);
  };

  const resetDateFilter = () => {
    const resetRange = defaultReimbursementRange();
    setFilterError('');
    setDateFilter(resetRange);
    setAppliedDateFilter(resetRange);
    setPage(1);
  };

  const refresh = useCallback(async () => {
    if (!registerId) return;
    setIsLoading(true);
    try {
      const [sum, list] = await Promise.all([
        getPettyCashSummary(accessToken, registerId),
        listPettyCashEntries(accessToken, registerId, 'all'),
      ]);
      setSummary(sum);
      setEntries(list);
      const running = sum?.runningBalance;
      if (
        running !== null &&
        running !== undefined &&
        !Number.isNaN(Number(running))
      ) {
        onRunningBalanceText?.(formatLkr(Number(running)));
      } else {
        onRunningBalanceText?.('—');
      }
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to load petty cash.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [accessToken, registerId, onRunningBalanceText]);

  useEffect(() => {
    if (!registerId) {
      // Clear state asynchronously to avoid calling setState synchronously inside an effect.
      Promise.resolve().then(() => {
        setSummary(null);
        setEntries([]);
        setPage(1);
      });
      return;
    }

    // Run refresh asynchronously to avoid synchronous setState in effect body.
    Promise.resolve().then(() => {
      setPage(1);
      void refresh();
    });
  }, [registerId, refresh]);

  const needsOpeningBalance = useMemo(() => {
    if (!summary) return false;
    return summary.hasOpeningBalance === false;
  }, [summary]);

  const openCreateModal = (type: 'EXPENSE' | 'REIMBURSEMENT' = 'EXPENSE') => {
    if (!registerId) return;
    setEditingEntry(null);
    setEntryForm({ ...defaultForm(), type });
    setIsEntryModalOpen(true);
  };

  const openEditModal = (entry: PettyCashEntry) => {
    if (!registerId) return;
    setEditingEntry(entry);
    const rawDate = entry.date;
    let dateStr = new Date().toISOString().slice(0, 10);
    if (typeof rawDate === 'string' && rawDate) {
      const slice = rawDate.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(slice)) dateStr = slice;
    }
    setEntryForm({
      type: (entry.type as string) || 'EXPENSE',
      date: dateStr,
      amount: String(entryAmount(entry) || ''),
      receiptNumber: (entry.receiptNumber as string) || '',
      payeeName: (entry.payeeName as string) || '',
      description: (entry.description as string) || '',
      reimbursementSource:
        entry.reimbursementSource === 'REGISTER' ? 'REGISTER' : 'BANK',
    });
    setIsEntryModalOpen(true);
  };

  const closeEntryModal = () => {
    setIsEntryModalOpen(false);
    setEditingEntry(null);
  };

  const handleOpeningSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registerId) return;
    const amount = Number(openingAmountInput);
    if (!Number.isFinite(amount) || amount < 0) {
      toast.error('Enter a valid opening amount.');
      return;
    }
    setIsSavingOpening(true);
    try {
      await setPettyCashOpeningBalance(accessToken, { registerId, amount });
      toast.success('Opening balance saved.');
      setOpeningAmountInput('');
      await refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not save opening balance.',
      );
    } finally {
      setIsSavingOpening(false);
    }
  };

  const buildPayload = ():
    Parameters<typeof createPettyCashEntry>[1] | null => {
    if (!registerId) return null;
    const amount = Number(entryForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid amount greater than zero.');
      return null;
    }
    const isReimbursement = entryForm.type === 'REIMBURSEMENT';
    const reimbursementSource: PettyCashReimbursementSource =
      isReimbursement && entryForm.reimbursementSource === 'REGISTER'
        ? 'REGISTER'
        : 'BANK';

    const reimbursementRegisterId =
      isReimbursement && reimbursementSource === 'REGISTER' ? registerId : '';

    return {
      registerId,
      type: entryForm.type,
      date: toIsoDate(entryForm.date),
      amount,
      receiptNumber: entryForm.receiptNumber.trim(),
      payeeName: entryForm.payeeName.trim(),
      description: entryForm.description.trim(),
      reimbursementSource,
      reimbursementRegisterId,
    };
  };

  const handleEntrySave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!registerId) return;
    const payload = buildPayload();
    if (!payload) return;

    setIsSavingEntry(true);
    try {
      if (editingEntry) {
        await updatePettyCashEntry(accessToken, editingEntry.id, payload);
        toast.success('Entry updated.');
      } else {
        await createPettyCashEntry(accessToken, payload);
        toast.success('Entry added.');
      }
      closeEntryModal();
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setIsSavingEntry(false);
    }
  };

  const handleDelete = async (entry: PettyCashEntry) => {
    if (!window.confirm('Delete this petty cash entry?')) return;
    try {
      await deletePettyCashEntry(accessToken, entry.id);
      toast.success('Entry deleted.');
      await refresh();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Could not delete entry.',
      );
    }
  };

  if (!registerId) {
    return (
      <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
        <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
          Petty cash
        </h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          Select a terminal to record petty cash.
        </p>
      </section>
    );
  }

  return (
    <>
      <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
            Petty cash
          </h2>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void refresh()}
              disabled={isLoading}
            >
              {isLoading ? 'Refreshing…' : 'Refresh'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => openCreateModal('EXPENSE')}
              disabled={needsOpeningBalance || isLoading}
            >
              Record expense
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => openCreateModal('REIMBURSEMENT')}
              disabled={needsOpeningBalance || isLoading}
            >
              Reimburse
            </Button>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <FlatpickrDateInput
            label="From date"
            value={dateFilter.startDate}
            onChange={(startDate) =>
              setDateFilter((prev) => ({ ...prev, startDate }))
            }
            maxDate={dateFilter.endDate}
          />
          <FlatpickrDateInput
            label="To date"
            value={dateFilter.endDate}
            onChange={(endDate) =>
              setDateFilter((prev) => ({ ...prev, endDate }))
            }
            minDate={dateFilter.startDate}
          />
          <div className="flex gap-2">
            <Button
              type="button"
              className="h-11"
              onClick={applyDateFilter}
              disabled={isLoading}
            >
              Apply
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={resetDateFilter}
              disabled={isLoading}
            >
              Reset
            </Button>
          </div>
        </div>
        {filterError ? (
          <p className="mt-2 text-sm text-error-600 dark:text-error-400">
            {filterError}
          </p>
        ) : null}

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Opening amount
            </p>
            <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
              {formatLkrOrDash(
                summary?.openingAmount !== undefined &&
                  summary?.openingAmount !== null
                  ? Number(summary.openingAmount)
                  : null,
              )}
            </p>
          </article>
          <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Running balance
            </p>
            <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
              {formatLkrOrDash(
                summary?.runningBalance !== undefined &&
                  summary?.runningBalance !== null
                  ? Number(summary.runningBalance)
                  : null,
              )}
            </p>
          </article>
          <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              Total Reimbursement
            </p>
            <p className="mt-1 text-lg font-semibold text-success-600 dark:text-success-400">
              {formatLkr(totalReimbursement)}
            </p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {reimbursementRangeLabel}
            </p>
          </article>
          <article className="rounded-xl border border-gray-200 p-4 dark:border-gray-700">
            <p className="text-sm text-gray-600 dark:text-gray-400">Entries</p>
            <p className="mt-1 text-lg font-semibold text-gray-900 dark:text-white">
              {dateFilteredEntries.length}
            </p>
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              {reimbursementRangeLabel}
            </p>
          </article>
        </div>

        {needsOpeningBalance ? (
          <form
            className="mt-6 space-y-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/20"
            onSubmit={handleOpeningSubmit}
          >
            <div>
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Starting petty cash (one-time)
              </h3>
              <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">
                How much cash is in the petty drawer at the start. Set once per
                register; then use expenses and reimbursements.
              </p>
            </div>
            <div className="max-w-xs">
              <Label htmlFor="petty-opening-amount">
                Starting amount (LKR)
              </Label>
              <Input
                id="petty-opening-amount"
                type="number"
                min="0"
                step={0.01}
                value={openingAmountInput}
                onChange={(ev) => setOpeningAmountInput(ev.target.value)}
                placeholder="0.00"
              />
            </div>
            <Button type="submit" size="sm" disabled={isSavingOpening}>
              {isSavingOpening ? 'Saving…' : 'Save opening balance'}
            </Button>
          </form>
        ) : null}

        <div className="mt-8">
          <div className="mb-4">
            <Input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search by date, type, payee, description, or amount..."
              className="h-11! md:max-w-sm"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead>
                <tr className="border-b border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-400">
                  <th className="py-2 pr-4 font-medium">Date</th>
                  <th className="py-2 pr-4 font-medium">Type</th>
                  <th className="py-2 pr-4 font-medium">Amount (petty cash)</th>
                  <th className="py-2 pr-4 font-medium">Payee</th>
                  <th className="py-2 pr-4 font-medium">Description</th>
                  <th className="py-2 pr-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredEntries.length === 0 && !isLoading ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="py-6 text-center text-gray-500 dark:text-gray-400"
                    >
                      {searchQuery
                        ? 'No matching petty cash entries found.'
                        : 'No petty cash entries in this date range.'}
                    </td>
                  </tr>
                ) : null}
                {pagedEntries.slice.map((row) => {
                  const registerClosed = isEntryRegisterClosed(row);
                  return (
                    <tr
                      key={row.id}
                      className={
                        registerClosed
                          ? 'border-b border-gray-100 bg-gray-50 dark:border-gray-800 dark:bg-white/5'
                          : 'border-b border-gray-100 dark:border-gray-800'
                      }
                    >
                      <td className="py-2.5 pr-4 text-gray-800 dark:text-gray-200">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>
                            {typeof row.date === 'string'
                              ? row.date.slice(0, 10)
                              : '—'}
                          </span>
                          {registerClosed ? (
                            <span className="rounded bg-gray-200 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-gray-600 dark:bg-gray-700 dark:text-gray-300">
                              Closed
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 text-gray-800 dark:text-gray-200">
                        {formatPettyCashTypeLabel(String(row.type ?? '')) ||
                          '—'}
                      </td>
                      <td className="py-2.5 pr-4 font-medium text-gray-900 dark:text-white">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={
                              String(row.type).toUpperCase() === 'REIMBURSEMENT'
                                ? 'text-success-600 dark:text-success-400'
                                : String(row.type).toUpperCase() === 'EXPENSE'
                                  ? 'text-error-600 dark:text-error-400'
                                  : ''
                            }
                          >
                            {formatSignedEntryAmount(row)}
                          </span>
                          <PettyCashSourceIcon
                            source={row.reimbursementSource}
                          />
                        </div>
                      </td>
                      <td className="py-2.5 pr-4 text-gray-700 dark:text-gray-300">
                        {(row.payeeName as string) || '—'}
                      </td>
                      <td className="max-w-50 truncate py-2.5 pr-4 text-gray-700 dark:text-gray-300">
                        {(row.description as string) || '—'}
                      </td>
                      <td className="py-2.5 pr-0 text-right">
                        {registerClosed ? (
                          <span className="text-xs text-gray-400 dark:text-gray-500">
                            —
                          </span>
                        ) : (
                          <div className="flex justify-end gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openEditModal(row)}
                            >
                              Edit
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => void handleDelete(row)}
                            >
                              Delete
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {filteredEntries.length > 0 ? (
          <ClientTablePagination
            page={pagedEntries.safePage}
            totalPages={pagedEntries.totalPages}
            totalItems={pagedEntries.total}
            pageSize={pageSize}
            rangeFrom={pagedEntries.rangeFrom}
            rangeTo={pagedEntries.rangeTo}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            disabled={isLoading}
          />
        ) : null}
      </section>

      <Modal
        isOpen={isEntryModalOpen}
        onClose={closeEntryModal}
        className="max-w-lg p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {editingEntry
                ? 'Edit entry'
                : entryForm.type === 'REIMBURSEMENT'
                  ? 'Reimburse petty cash'
                  : 'Record petty expense'}
            </h3>
            {!editingEntry ? (
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                {entryForm.type === 'REIMBURSEMENT'
                  ? 'Record cash you add back into the petty drawer (for example from the bank or register).'
                  : 'Takes cash out of petty cash. Running balance goes down.'}
              </p>
            ) : null}
          </div>

          <form className="space-y-4" onSubmit={handleEntrySave}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="petty-type">Entry type</Label>
                <select
                  id="petty-type"
                  className="h-11 w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:focus:border-brand-800"
                  value={entryForm.type}
                  onChange={(ev) =>
                    setEntryForm((p) => ({ ...p, type: ev.target.value }))
                  }
                >
                  <option value="EXPENSE">Expense (reduces petty cash)</option>
                  <option value="REIMBURSEMENT">
                    Reimbursement (adds back)
                  </option>
                </select>
              </div>
              <div>
                <Label htmlFor="petty-date">Date</Label>
                <Input
                  id="petty-date"
                  type="date"
                  value={entryForm.date}
                  onChange={(ev) =>
                    setEntryForm((p) => ({ ...p, date: ev.target.value }))
                  }
                />
              </div>
            </div>

            <div>
              <Label htmlFor="petty-amount">
                {entryForm.type === 'REIMBURSEMENT'
                  ? 'Amount to add back (LKR)'
                  : 'Amount spent (LKR)'}
              </Label>
              <Input
                id="petty-amount"
                type="number"
                min="0.01"
                step={0.01}
                value={entryForm.amount}
                onChange={(ev) =>
                  setEntryForm((p) => ({ ...p, amount: ev.target.value }))
                }
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="petty-receipt">Receipt number (optional)</Label>
                <Input
                  id="petty-receipt"
                  type="text"
                  value={entryForm.receiptNumber}
                  onChange={(ev) =>
                    setEntryForm((p) => ({
                      ...p,
                      receiptNumber: ev.target.value,
                    }))
                  }
                  placeholder="If you have one"
                />
              </div>
              <div>
                <Label htmlFor="petty-payee">Payee name (optional)</Label>
                <Input
                  id="petty-payee"
                  type="text"
                  value={entryForm.payeeName}
                  onChange={(ev) =>
                    setEntryForm((p) => ({ ...p, payeeName: ev.target.value }))
                  }
                  placeholder="Who was paid, if known"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="petty-desc">Description (optional)</Label>
              <Input
                id="petty-desc"
                type="text"
                value={entryForm.description}
                onChange={(ev) =>
                  setEntryForm((p) => ({ ...p, description: ev.target.value }))
                }
                placeholder={
                  entryForm.type === 'REIMBURSEMENT'
                    ? 'e.g. Bank top-up'
                    : 'e.g. Stationery, taxi'
                }
              />
            </div>

            {entryForm.type === 'REIMBURSEMENT' ? (
              <div>
                <Label htmlFor="petty-reim-src">Top-up source</Label>
                <select
                  id="petty-reim-src"
                  className="h-11 w-full rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:focus:border-brand-800"
                  value={entryForm.reimbursementSource}
                  onChange={(ev) =>
                    setEntryForm((p) => ({
                      ...p,
                      reimbursementSource: ev.target.value,
                    }))
                  }
                >
                  <option value="BANK">Bank</option>
                  <option value="REGISTER">Register (this terminal)</option>
                </select>
                <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">
                  Where the top-up came from. Register uses this terminal.
                </p>
              </div>
            ) : null}

            <div className="flex justify-end gap-3 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeEntryModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSavingEntry}>
                {isSavingEntry
                  ? 'Saving…'
                  : editingEntry
                    ? 'Save changes'
                    : entryForm.type === 'REIMBURSEMENT'
                      ? 'Save reimbursement'
                      : 'Save expense'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </>
  );
}
