'use client';

import type { ReactNode } from 'react';
import {
  Table as BaseTable,
  TableBody as BaseTableBody,
  TableCell as BaseTableCell,
  TableHeader as BaseTableHeader,
  TableRow as BaseTableRow,
} from '@/components/ui/table';

type ClassNameProps = {
  children: ReactNode;
  className?: string;
};

const cx = (...parts: Array<string | undefined>) =>
  parts.filter(Boolean).join(' ');

/**
 * Shared table section shell aligned with the Manage Suppliers spacing.
 */
export function AdminTableSection({ children, className }: ClassNameProps) {
  return (
    <section
      className={cx(
        'space-y-4 rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800',
        className,
      )}
    >
      {children}
    </section>
  );
}

/**
 * Shared table frame that enforces row/header/cell spacing and separators.
 */
export function AdminTableFrame({ children, className }: ClassNameProps) {
  return (
    <div
      className={cx(
        'admin-table-frame overflow-x-auto',
        '[&_table]:min-w-full [&_table]:divide-y [&_table]:divide-gray-200 dark:[&_table]:divide-gray-700',
        '[&_thead_tr]:text-left [&_thead_tr]:text-xs [&_thead_tr]:uppercase [&_thead_tr]:tracking-wider [&_thead_tr]:text-gray-500 dark:[&_thead_tr]:text-gray-400',
        '[&_tbody]:divide-y [&_tbody]:divide-gray-100 dark:[&_tbody]:divide-gray-800',
        '[&_th]:px-3 [&_th]:py-3 [&_th]:font-medium',
        '[&_td]:px-3 [&_td]:py-3 [&_td]:align-middle',
        '[&_tbody_tr]:transition-colors [&_tbody_tr]:hover:bg-gray-50/70 dark:[&_tbody_tr]:hover:bg-white/5',
        className,
      )}
    >
      {children}
    </div>
  );
}

export const Table = BaseTable;
export const TableHeader = BaseTableHeader;
export const TableBody = BaseTableBody;
export const TableRow = BaseTableRow;
export const TableCell = BaseTableCell;
