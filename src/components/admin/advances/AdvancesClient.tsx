'use client';

import ClientTablePagination from '@/components/common/ClientTablePagination';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { listAdvances, type Advance } from '@/lib/advances';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import AdvanceFormModal from './AdvanceFormModal';
import AdvancesTable from './AdvancesTable';

type Filter = 'open' | 'settled' | 'all';

const selectClass =
  'h-10 rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

export default function AdvancesClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [filter, setFilter] = useState<Filter>('open');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);

  const load = useCallback(async (f: Filter) => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoading(true);
    setLoadError('');
    try {
      setAdvances(
        await listAdvances(session.accessToken, {
          open: f === 'all' ? undefined : f === 'open',
        }),
      );
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load advances.',
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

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
      await load('open');
    };
    void init();
  }, [router, load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return advances;
    return advances.filter((a) =>
      [a.employee.fullName, a.employee.employeeCode, a.reason ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [advances, search]);

  const paged = useClientPagedSlice(filtered, page, pageSize);
  const outstanding = filtered.reduce(
    (sum, a) => (a.isSettled ? sum : sum + a.balance),
    0,
  );

  if (!sessionReady) return null;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Salary advances
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Each advance is also saved as an expense and recovered from salary
            in payroll.
          </p>
        </div>
        <Button size="sm" onClick={() => setIsFormOpen(true)}>
          Give advance
        </Button>
      </div>

      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-col gap-2 md:flex-row md:items-center">
          <Input
            id="advances-search"
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search employee or reason"
            className="h-10! md:max-w-sm"
          />
          <select
            aria-label="Filter advances"
            className={selectClass}
            value={filter}
            onChange={(e) => {
              const next = e.target.value as Filter;
              setFilter(next);
              setPage(1);
              void load(next);
            }}
          >
            <option value="open">Open (still owed)</option>
            <option value="settled">Settled</option>
            <option value="all">All</option>
          </select>
        </div>
        {filter !== 'settled' && !isLoading ? (
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Outstanding:{' '}
            <span className="font-semibold text-gray-800 tabular-nums dark:text-white/90">
              Rs. {formatMoney(outstanding)}
            </span>
          </p>
        ) : null}
      </div>

      {isLoading ? (
        <p className="py-8 text-sm text-gray-500 dark:text-gray-400">
          Loading advances…
        </p>
      ) : loadError ? (
        <p className="py-8 text-sm">
          <span className="text-error-500">{loadError}</span>{' '}
          <button
            type="button"
            className="text-brand-500 underline"
            onClick={() => void load(filter)}
          >
            Try again
          </button>
        </p>
      ) : (
        <AdvancesTable
          advances={paged.slice}
          emptyMessage={
            advances.length === 0
              ? filter === 'open'
                ? 'No one owes an advance right now.'
                : 'No advances yet.'
              : 'No advances match your search.'
          }
          onChanged={() => void load(filter)}
        />
      )}

      {!isLoading && filtered.length > 0 ? (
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

      {isFormOpen ? (
        <AdvanceFormModal
          onClose={() => setIsFormOpen(false)}
          onSaved={() => {
            setIsFormOpen(false);
            void load(filter);
          }}
        />
      ) : null}
    </section>
  );
}
