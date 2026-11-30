'use client';

import {
  AdminTableFrame,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/admin/AdminTable';
import Badge from '@/components/ui/badge/Badge';
import {
  ADVANCE_SOURCE_LABELS,
  voidAdvance,
  type Advance,
} from '@/lib/advances';
import { formatDayLabel } from '@/lib/attendance';
import { getAuthSession } from '@/lib/auth';
import { formatMoney } from '@/lib/format';
import Link from 'next/link';
import { useState } from 'react';
import toast from 'react-hot-toast';

type Props = {
  advances: Advance[];
  /** Hide the employee column on a single employee's profile. */
  showEmployee?: boolean;
  emptyMessage: string;
  onChanged: () => void;
};

const recoveryText = (a: Advance) =>
  a.recoveryMode === 'MONTHLY_INSTALLMENT' && a.installmentAmount
    ? `Rs. ${formatMoney(a.installmentAmount)} / month`
    : 'All next salary';

export default function AdvancesTable({
  advances,
  showEmployee = true,
  emptyMessage,
  onChanged,
}: Props) {
  const [voidingId, setVoidingId] = useState('');
  const cols = showEmployee ? 8 : 7;

  const handleVoid = async (a: Advance) => {
    if (
      !window.confirm(
        `Void the Rs. ${formatMoney(a.amount)} advance to ${a.employee.fullName} on ${formatDayLabel(a.date)}? Its expense will be deleted too.`,
      )
    ) {
      return;
    }
    const session = getAuthSession();
    if (!session) return;
    setVoidingId(a.id);
    try {
      await voidAdvance(session.accessToken, a.id);
      toast.success('Advance voided.');
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to void.');
    } finally {
      setVoidingId('');
    }
  };

  return (
    <AdminTableFrame>
      <Table className="divide-y divide-gray-200 dark:divide-gray-700">
        <TableHeader>
          <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
            <TableCell isHeader className="px-3 py-3">
              Date
            </TableCell>
            {showEmployee ? (
              <TableCell isHeader className="px-3 py-3">
                Employee
              </TableCell>
            ) : null}
            <TableCell isHeader className="px-3 py-3 text-right">
              Amount
            </TableCell>
            <TableCell isHeader className="px-3 py-3 text-right">
              Recovered
            </TableCell>
            <TableCell isHeader className="px-3 py-3 text-right">
              Balance
            </TableCell>
            <TableCell isHeader className="px-3 py-3">
              Paid from
            </TableCell>
            <TableCell isHeader className="px-3 py-3">
              Recovery
            </TableCell>
            <TableCell isHeader className="px-3 py-3 text-right">
              <span className="sr-only">Actions</span>
            </TableCell>
          </TableRow>
        </TableHeader>
        <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
          {advances.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={cols}
                className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
              >
                {emptyMessage}
              </TableCell>
            </TableRow>
          ) : (
            advances.map((a) => (
              <TableRow key={a.id}>
                <TableCell className="px-3 py-3 text-sm whitespace-nowrap text-gray-800 dark:text-gray-100">
                  {formatDayLabel(a.date)}
                  {a.reason ? (
                    <div className="max-w-48 truncate text-xs text-gray-500 dark:text-gray-400">
                      {a.reason}
                    </div>
                  ) : null}
                </TableCell>
                {showEmployee ? (
                  <TableCell className="px-3 py-3 text-sm">
                    <Link
                      href={`/manage-employees/${a.employee.id}`}
                      className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90"
                    >
                      {a.employee.fullName}
                    </Link>
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {a.employee.employeeCode}
                    </div>
                  </TableCell>
                ) : null}
                <TableCell className="px-3 py-3 text-right text-sm text-gray-800 tabular-nums dark:text-gray-100">
                  {formatMoney(a.amount)}
                </TableCell>
                <TableCell className="px-3 py-3 text-right text-sm text-gray-600 tabular-nums dark:text-gray-300">
                  {a.recoveredAmount > 0 ? formatMoney(a.recoveredAmount) : '—'}
                </TableCell>
                <TableCell className="px-3 py-3 text-right text-sm font-medium tabular-nums">
                  {a.isSettled ? (
                    <Badge size="sm" color="success">
                      Settled
                    </Badge>
                  ) : (
                    <span className="text-gray-800 dark:text-white/90">
                      {formatMoney(a.balance)}
                    </span>
                  )}
                </TableCell>
                <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                  {ADVANCE_SOURCE_LABELS[a.source]}
                  {a.registerName ? (
                    <div className="text-xs text-gray-500 dark:text-gray-400">
                      {a.registerName}
                    </div>
                  ) : null}
                </TableCell>
                <TableCell className="px-3 py-3 text-sm whitespace-nowrap text-gray-600 dark:text-gray-300">
                  {recoveryText(a)}
                </TableCell>
                <TableCell className="px-3 py-3 text-right">
                  {a.recoveredAmount === 0 ? (
                    <button
                      type="button"
                      onClick={() => void handleVoid(a)}
                      disabled={voidingId === a.id}
                      className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      {voidingId === a.id ? 'Voiding…' : 'Void'}
                    </button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </AdminTableFrame>
  );
}
