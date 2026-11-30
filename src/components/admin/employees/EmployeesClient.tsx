'use client';

import {
  AdminTableFrame,
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from '@/components/admin/AdminTable';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Input from '@/components/form/input/InputField';
import Badge from '@/components/ui/badge/Badge';
import Button from '@/components/ui/button/Button';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import {
  EMPLOYEE_STATUS_BADGE_COLOR,
  EMPLOYEE_STATUS_LABELS,
  formatPayRate,
  listDesignations,
  listEmployees,
  type EmployeeListRow,
  type EmployeeStatus,
  type EmployeeWithWarnings,
} from '@/lib/employees';
import { formatMoney } from '@/lib/format';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import EmployeeFormModal from './EmployeeFormModal';

const selectClass =
  'h-10 rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

export default function EmployeesClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [employees, setEmployees] = useState<EmployeeListRow[]>([]);
  const [designations, setDesignations] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Status filter is applied on the server; search and designation on the
  // loaded list so typing doesn't fire a request per key.
  const [statusFilter, setStatusFilter] = useState<EmployeeStatus | ''>(
    'ACTIVE',
  );
  const [designationFilter, setDesignationFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const load = useCallback(async (status: EmployeeStatus | '') => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoading(true);
    setLoadError('');
    try {
      const [rows, desig] = await Promise.all([
        listEmployees(session.accessToken, { status }),
        listDesignations(session.accessToken),
      ]);
      setEmployees(rows);
      setDesignations(desig);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load employees.',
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
      await load('ACTIVE');
    };
    void init();
  }, [router, load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (designationFilter && e.designation !== designationFilter) {
        return false;
      }
      if (!q) return true;
      return [e.fullName, e.employeeCode, e.phone ?? '', e.nic ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [employees, designationFilter, search]);

  const paged = useClientPagedSlice(filtered, page, pageSize);

  const handleSaved = (saved: EmployeeWithWarnings) => {
    setIsFormOpen(false);
    router.push(`/manage-employees/${saved.id}`);
  };

  if (!sessionReady) return null;

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Employees
          </h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Staff records for attendance and payroll. To give someone a POS
            login, use User accounts.
          </p>
        </div>
        <Button type="button" size="sm" onClick={() => setIsFormOpen(true)}>
          Add employee
        </Button>
      </div>

      <div className="flex flex-col gap-2 md:flex-row md:items-center">
        <Input
          id="employees-search"
          type="search"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search name, code, phone or NIC"
          className="h-10! md:max-w-sm"
        />
        <select
          aria-label="Filter by status"
          className={selectClass}
          value={statusFilter}
          onChange={(e) => {
            const next = e.target.value as EmployeeStatus | '';
            setStatusFilter(next);
            setPage(1);
            void load(next);
          }}
        >
          <option value="ACTIVE">Active</option>
          <option value="RESIGNED">Resigned</option>
          <option value="TERMINATED">Terminated</option>
          <option value="">All statuses</option>
        </select>
        <select
          aria-label="Filter by designation"
          className={selectClass}
          value={designationFilter}
          onChange={(e) => {
            setDesignationFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All designations</option>
          {designations.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      <AdminTableFrame>
        <Table className="divide-y divide-gray-200 dark:divide-gray-700">
          <TableHeader>
            <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
              <TableCell isHeader className="px-3 py-3">
                Code
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Name
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Designation
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Pay
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Advance balance
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Status
              </TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
            {isLoading ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  Loading employees…
                </TableCell>
              </TableRow>
            ) : loadError ? (
              <TableRow>
                <TableCell colSpan={6} className="px-3 py-8 text-sm">
                  <span className="text-error-500">{loadError}</span>{' '}
                  <button
                    type="button"
                    className="text-brand-500 underline"
                    onClick={() => void load(statusFilter)}
                  >
                    Try again
                  </button>
                </TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  {employees.length === 0 && statusFilter === 'ACTIVE'
                    ? 'No employees yet. Add your first employee to start tracking attendance and payroll.'
                    : 'No employees match these filters.'}
                </TableCell>
              </TableRow>
            ) : (
              paged.slice.map((e) => (
                <TableRow
                  key={e.id}
                  className="hover:bg-gray-50 dark:hover:bg-white/5"
                >
                  <TableCell className="px-3 py-3 text-sm whitespace-nowrap text-gray-600 dark:text-gray-300">
                    {e.employeeCode}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-sm">
                    <Link
                      href={`/manage-employees/${e.id}`}
                      className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90"
                    >
                      {e.fullName}
                    </Link>
                  </TableCell>
                  <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                    {e.designation}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-sm whitespace-nowrap text-gray-600 dark:text-gray-300">
                    {formatPayRate(e.basicRate, e.payType)}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-right text-sm whitespace-nowrap text-gray-800 tabular-nums dark:text-gray-100">
                    {e.advanceBalance > 0 ? formatMoney(e.advanceBalance) : '—'}
                  </TableCell>
                  <TableCell className="px-3 py-3 text-sm">
                    <Badge
                      size="sm"
                      color={EMPLOYEE_STATUS_BADGE_COLOR[e.status]}
                    >
                      {EMPLOYEE_STATUS_LABELS[e.status]}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </AdminTableFrame>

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
        <EmployeeFormModal
          isOpen
          employee={null}
          designations={designations}
          onClose={() => setIsFormOpen(false)}
          onSaved={handleSaved}
        />
      ) : null}
    </section>
  );
}
