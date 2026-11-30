'use client';

import Button from '@/components/ui/button/Button';
import { listAdvances, type Advance } from '@/lib/advances';
import { getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import { useCallback, useEffect, useState } from 'react';
import AdvanceFormModal from './AdvanceFormModal';
import AdvancesTable from './AdvancesTable';

/** Advances tab on the employee profile: full history and balance. */
export default function EmployeeAdvancesPanel({
  employee,
  canGiveAdvance,
  onChanged,
}: {
  employee: { id: string; fullName: string };
  canGiveAdvance: boolean;
  /** Lets the profile refresh its balance line after a change. */
  onChanged: () => void;
}) {
  const [advances, setAdvances] = useState<Advance[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isFormOpen, setIsFormOpen] = useState(false);

  const load = useCallback(async () => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoading(true);
    setLoadError('');
    try {
      setAdvances(
        await listAdvances(session.accessToken, { employeeId: employee.id }),
      );
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load advances.',
      );
    } finally {
      setIsLoading(false);
    }
  }, [employee.id]);

  useEffect(() => {
    const init = async () => {
      await load();
    };
    void init();
  }, [load]);

  const balance = advances.reduce(
    (sum, a) => (a.isSettled ? sum : sum + a.balance),
    0,
  );
  const given = advances.reduce((sum, a) => sum + a.amount, 0);

  const refresh = () => {
    void load();
    onChanged();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <dl className="flex gap-6 text-sm">
          <div>
            <dt className="text-gray-500 dark:text-gray-400">Balance owed</dt>
            <dd className="text-lg font-semibold text-gray-800 tabular-nums dark:text-white/90">
              Rs. {formatMoney(balance)}
            </dd>
          </div>
          <div>
            <dt className="text-gray-500 dark:text-gray-400">Total given</dt>
            <dd className="text-lg font-semibold text-gray-800 tabular-nums dark:text-white/90">
              Rs. {formatMoney(given)}
            </dd>
          </div>
        </dl>
        {canGiveAdvance ? (
          <Button size="sm" onClick={() => setIsFormOpen(true)}>
            Give advance
          </Button>
        ) : null}
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>
      ) : loadError ? (
        <p className="text-sm text-error-500">{loadError}</p>
      ) : (
        <AdvancesTable
          advances={advances}
          showEmployee={false}
          emptyMessage={`${employee.fullName} hasn’t taken an advance.`}
          onChanged={refresh}
        />
      )}

      {isFormOpen ? (
        <AdvanceFormModal
          employee={employee}
          onClose={() => setIsFormOpen(false)}
          onSaved={() => {
            setIsFormOpen(false);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}
