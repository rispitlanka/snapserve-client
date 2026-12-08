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
import StatusToggleControl from '@/components/common/StatusToggleControl';
import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import {
  ROLE_DASHBOARD_ROUTE,
  getAuthSession,
  listRegisters,
  type Register,
} from '@/lib/auth';
import {
  createExpense,
  createExpenseCategory,
  deleteExpenseCategory,
  listExpenseCategories,
  listExpenses,
  updateExpense,
  updateExpenseCategory,
  type Expense,
  type ExpenseCategory,
} from '@/lib/expenses';
import {
  formatDateTimeForDisplay,
  formatExpenseCategoryLabel,
  formatMoney,
  formatMoneyOrDash,
  formatPaymentMethodCode,
} from '@/lib/format';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { suggestNextSku } from '@/lib/sku/suggest-next-sku';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type ExpenseSortOption =
  'ref' | 'recent' | 'oldest' | 'payee' | 'amount_high' | 'amount_low';

type ExpenseFormState = {
  expenseDate: string;
  refNo: string;
  payeeName: string;
  description: string;
  categoryId: string;
  paymentMethod: string;
  amount: string;
  registerId?: string;
};

const emptyExpenseForm: ExpenseFormState = {
  expenseDate: '',
  refNo: '',
  payeeName: '',
  description: '',
  categoryId: '',
  paymentMethod: 'CASH',
  amount: '',
  registerId: '',
};

const PAYMENT_METHODS = ['CASH', 'CARD', 'BANK_TRANSFER'] as const;

const expenseActionClassName =
  'rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800';

const normalizeText = (value: string) => value.trim().toLowerCase();

const getField = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return '';
};

const getExpenseCategoryName = (record: Record<string, unknown>) => {
  const nested = record.category;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const name = (nested as Record<string, unknown>).name;
    if (typeof name === 'string' && name.trim()) return name.trim();
  }
  const raw = getField(record, ['category']);
  return raw ? formatExpenseCategoryLabel(raw) : '';
};

const getExpenseCategoryId = (record: Record<string, unknown>) => {
  const nested = record.category;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    const id = (nested as Record<string, unknown>).id;
    if (typeof id === 'string' && id.trim()) return id.trim();
  }
  return getField(record, ['categoryId', 'category_id']);
};

const getAmount = (record: Record<string, unknown>) => {
  const value = getField(record, ['amount']);
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const getExpenseReferenceNo = (record: Record<string, unknown>) => {
  const ref = getField(record, ['refNo', 'ref_no', 'reference']).trim();
  return ref === '—' ? '' : ref;
};

const getExpenseDate = (expense: Expense) =>
  getField(expense, ['expenseDate', 'expense_date', 'createdAt', 'created_at']);

const getExpensePayee = (expense: Expense) =>
  getField(expense, ['payeeName', 'payee_name', 'vendorName', 'vendor_name']);

const getExpenseRegisterId = (record: Record<string, unknown>) => {
  const direct = getField(record, ['registerId', 'register_id']);
  if (direct) return direct;

  const nested = record.register;
  if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
    return getField(nested as Record<string, unknown>, [
      'id',
      'registerId',
      'register_id',
    ]);
  }

  return '';
};

/** A register is open while it has a current account that has not been closed. */
const isRegisterOpen = (register: Register): boolean => {
  if (!register.isActive) return false;

  if (Array.isArray(register.accounts)) {
    const account = register.accounts[0] as
      { closedAt?: string | null; closed_at?: string | null } | undefined;
    if (!account) return false;
    return !(account.closedAt || account.closed_at);
  }

  return Boolean(register.occupiedBySessionId);
};

type PayrollRef = {
  kind: 'ADVANCE' | 'SALARY' | 'EPF_ETF';
  employeeId?: string;
  employeeName?: string;
  payrollRunId?: string;
  periodMonth?: string;
};

/** Expenses created by Staff & Payroll; they're changed from there, not here. */
const isPayrollExpense = (record: Record<string, unknown>) =>
  record.source === 'PAYROLL';

const getPayrollRef = (record: Record<string, unknown>): PayrollRef | null => {
  const ref = record.payrollRef;
  return ref && typeof ref === 'object' && !Array.isArray(ref)
    ? (ref as PayrollRef)
    : null;
};

const payrollLink = (ref: PayrollRef | null) => {
  if (!ref) return null;
  if (ref.kind === 'ADVANCE' && ref.employeeId) {
    return {
      href: `/manage-employees/${ref.employeeId}`,
      label: `Advance · ${ref.employeeName ?? 'employee'}`,
    };
  }
  if (ref.payrollRunId) {
    return {
      href: `/payroll/${ref.payrollRunId}`,
      label:
        ref.kind === 'EPF_ETF'
          ? `EPF & ETF · ${ref.periodMonth ?? ''}`
          : `Salary · ${ref.employeeName ?? ''} · ${ref.periodMonth ?? ''}`,
    };
  }
  return null;
};

const canEditExpense = (expense: Expense, registers: Register[]) => {
  if (isPayrollExpense(expense) || expense.registerAccount?.closedAt) {
    return false;
  }
  const registerId = getExpenseRegisterId(expense);
  if (!registerId) return false;
  const register = registers.find((item) => item.id === registerId);
  return Boolean(register && isRegisterOpen(register));
};

const expenseRowDateTs = (record: Record<string, unknown>) => {
  const raw = getField(record, [
    'expenseDate',
    'expense_date',
    'createdAt',
    'created_at',
  ]).trim();
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
};

const expenseCreatedAtTs = (record: Record<string, unknown>) => {
  const raw = getField(record, ['createdAt', 'created_at']).trim();
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
};

const expenseRecentSortTs = (record: Record<string, unknown>) =>
  expenseCreatedAtTs(record) || expenseRowDateTs(record);

const toDateInputValue = (raw: string) => {
  if (!raw.trim()) return '';
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return '';
  const year = parsed.getUTCFullYear();
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const toIsoFromDateInput = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const parsed = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return '';
  return parsed.toISOString();
};

function ExpenseDetails({
  expense,
  registers,
}: {
  expense: Expense;
  registers: Register[];
}) {
  const registerId = getExpenseRegisterId(expense);
  const registerName =
    expense.register?.name ||
    registers.find((register) => register.id === registerId)?.name;
  const details = [
    ['Expense Date', formatDateTimeForDisplay(getExpenseDate(expense))],
    ['Reference No.', getExpenseReferenceNo(expense)],
    ['Payee', getExpensePayee(expense)],
    ['Category', getExpenseCategoryName(expense)],
    [
      'Payment Method',
      formatPaymentMethodCode(
        getField(expense, ['paymentMethod', 'payment_method']),
      ),
    ],
    ['Amount', formatMoneyOrDash(getField(expense, ['amount']))],
    ['Register', registerName || (registerId ? 'Unknown Register' : '')],
    ['Recorded By', expense.createdBy?.name],
  ];

  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      {details.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">
            {label}
          </dt>
          <dd className="mt-1 wrap-break-word text-sm text-gray-800 dark:text-gray-100">
            {value || '—'}
          </dd>
        </div>
      ))}
      <div className="min-w-0 sm:col-span-2">
        <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">
          Description
        </dt>
        <dd className="mt-1 wrap-break-word whitespace-pre-wrap text-sm text-gray-800 dark:text-gray-100">
          {getField(expense, ['description']) || '—'}
        </dd>
      </div>
    </dl>
  );
}

export default function ExpensesClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);
  const [isLoadingExpenses, setIsLoadingExpenses] = useState(false);
  const [isSavingExpense, setIsSavingExpense] = useState(false);
  const [registers, setRegisters] = useState<Register[]>([]);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [categoryNameDraft, setCategoryNameDraft] = useState('');
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(
    null,
  );
  const [isSavingCategory, setIsSavingCategory] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [sortOption, setSortOption] = useState<ExpenseSortOption>('recent');
  const [expensePage, setExpensePage] = useState(1);
  const [expensePageSize, setExpensePageSize] = useState(10);

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpenseId, setEditingExpenseId] = useState<string | null>(null);
  const [expenseForm, setExpenseForm] =
    useState<ExpenseFormState>(emptyExpenseForm);
  const [viewingExpense, setViewingExpense] = useState<Expense | null>(null);

  const refreshExpenses = async () => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoadingExpenses(true);
    try {
      const [expenseRows, categoryRows] = await Promise.all([
        listExpenses(session.accessToken),
        listExpenseCategories(session.accessToken),
      ]);
      setExpenses(expenseRows);
      setCategories(categoryRows);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to load expenses.',
      );
    } finally {
      setIsLoadingExpenses(false);
    }
  };

  const refreshCategories = async () => {
    const session = getAuthSession();
    if (!session) return;
    setCategories(await listExpenseCategories(session.accessToken));
  };

  const activeCategories = useMemo(
    () => categories.filter((category) => category.status),
    [categories],
  );

  const defaultCategoryId = activeCategories[0]?.id ?? '';

  useEffect(() => {
    const initialize = async () => {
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
      await Promise.all([
        refreshExpenses(),
        listRegisters(session.accessToken, session.user.restaurantId)
          .then((data: Register[]) => setRegisters(data))
          .catch((err: unknown) =>
            console.error('Failed to load registers', err),
          ),
      ]);
    };

    void initialize();
  }, [router]);

  const filteredExpenses = useMemo(() => {
    const query = normalizeText(searchQuery);
    if (!query) return expenses;

    return expenses.filter((expense) => {
      const row = expense as Record<string, unknown>;
      const dateRaw = getField(row, [
        'expenseDate',
        'expense_date',
        'createdAt',
        'created_at',
      ]);
      const dateDisplay = formatDateTimeForDisplay(dateRaw);
      const searchable = [
        dateRaw,
        dateDisplay,
        getField(row, ['refNo', 'ref_no', 'reference']),
        getField(row, ['payeeName', 'payee_name', 'vendorName', 'vendor_name']),
        getField(row, ['description', 'notes', 'note']),
        getExpenseCategoryName(row),
        getField(row, ['paymentMethod', 'payment_method']),
        formatMoney(getField(row, ['amount'])),
      ]
        .join(' ')
        .toLowerCase();
      return searchable.includes(query);
    });
  }, [expenses, searchQuery]);

  const sortedExpenses = useMemo(() => {
    const list = [...filteredExpenses];

    if (sortOption === 'ref') {
      list.sort((a, b) => {
        const ra = getExpenseReferenceNo(a as Record<string, unknown>);
        const rb = getExpenseReferenceNo(b as Record<string, unknown>);
        if (!ra && !rb) return 0;
        if (!ra) return 1;
        if (!rb) return -1;
        return ra.localeCompare(rb, undefined, {
          numeric: true,
          sensitivity: 'base',
        });
      });
    } else if (sortOption === 'recent') {
      list.sort((a, b) => {
        const rowA = a as Record<string, unknown>;
        const rowB = b as Record<string, unknown>;
        const timestampDifference =
          expenseRecentSortTs(rowB) - expenseRecentSortTs(rowA);
        if (timestampDifference !== 0) return timestampDifference;

        return getExpenseReferenceNo(rowB).localeCompare(
          getExpenseReferenceNo(rowA),
          undefined,
          { numeric: true, sensitivity: 'base' },
        );
      });
    } else if (sortOption === 'oldest') {
      list.sort((a, b) => {
        const ta =
          Date.parse(
            getField(a as Record<string, unknown>, [
              'expenseDate',
              'expense_date',
              'createdAt',
              'created_at',
            ]),
          ) || 0;
        const tb =
          Date.parse(
            getField(b as Record<string, unknown>, [
              'expenseDate',
              'expense_date',
              'createdAt',
              'created_at',
            ]),
          ) || 0;
        return ta - tb;
      });
    } else if (sortOption === 'payee') {
      list.sort((a, b) => {
        const pa = getField(a as Record<string, unknown>, [
          'payeeName',
          'payee_name',
          'vendorName',
          'vendor_name',
        ]);
        const pb = getField(b as Record<string, unknown>, [
          'payeeName',
          'payee_name',
          'vendorName',
          'vendor_name',
        ]);
        return pa.localeCompare(pb, undefined, { sensitivity: 'base' });
      });
    } else if (sortOption === 'amount_high') {
      list.sort(
        (a, b) =>
          getAmount(b as Record<string, unknown>) -
          getAmount(a as Record<string, unknown>),
      );
    } else {
      list.sort(
        (a, b) =>
          getAmount(a as Record<string, unknown>) -
          getAmount(b as Record<string, unknown>),
      );
    }

    return list;
  }, [filteredExpenses, sortOption]);

  const lastExpenseReferenceNo = useMemo(() => {
    const withRef = expenses
      .map((expense) => {
        const row = expense as Record<string, unknown>;
        const refNo = getExpenseReferenceNo(row);
        if (!refNo) return null;
        return { refNo, ts: expenseRowDateTs(row) };
      })
      .filter(
        (entry): entry is { refNo: string; ts: number } => entry !== null,
      );

    if (withRef.length === 0) return '';

    withRef.sort((a, b) => {
      if (a.ts !== b.ts) return a.ts - b.ts;
      return a.refNo.localeCompare(b.refNo, undefined, {
        numeric: true,
        sensitivity: 'base',
      });
    });

    return withRef[withRef.length - 1]?.refNo ?? '';
  }, [expenses]);

  const nextExpenseReferenceNo = useMemo(
    () => suggestNextSku(lastExpenseReferenceNo),
    [lastExpenseReferenceNo],
  );

  const expenseTotalPages = Math.max(
    1,
    Math.ceil(sortedExpenses.length / expensePageSize),
  );
  const effectiveExpensePage = Math.min(
    Math.max(1, expensePage),
    expenseTotalPages,
  );
  const pagedExpenses = useClientPagedSlice(
    sortedExpenses,
    effectiveExpensePage,
    expensePageSize,
  );

  const openAddExpenseModal = () => {
    setEditingExpenseId(null);
    setExpenseForm({
      ...emptyExpenseForm,
      expenseDate: toDateInputValue(new Date().toISOString()),
      refNo: nextExpenseReferenceNo,
      categoryId: defaultCategoryId,
    });
    setIsExpenseModalOpen(true);
  };

  const openEditExpenseModal = (expense: Expense) => {
    if (!canEditExpense(expense, registers)) return;
    const row = expense as Record<string, unknown>;
    setEditingExpenseId(expense.id);
    setExpenseForm({
      expenseDate: toDateInputValue(
        getField(row, [
          'expenseDate',
          'expense_date',
          'createdAt',
          'created_at',
        ]),
      ),
      refNo: getField(row, ['refNo', 'ref_no', 'reference']),
      payeeName: getField(row, [
        'payeeName',
        'payee_name',
        'vendorName',
        'vendor_name',
      ]),
      description: getField(row, ['description', 'notes', 'note']),
      categoryId: getExpenseCategoryId(row),
      paymentMethod: PAYMENT_METHODS.includes(
        (getField(row, ['paymentMethod', 'payment_method']) ||
          'CASH') as (typeof PAYMENT_METHODS)[number],
      )
        ? getField(row, ['paymentMethod', 'payment_method']) || 'CASH'
        : 'CASH',
      amount: getField(row, ['amount']),
      registerId: getField(row, ['registerId']),
    });
    setIsExpenseModalOpen(true);
  };

  const closeExpenseModal = () => {
    setIsExpenseModalOpen(false);
    setEditingExpenseId(null);
    setExpenseForm(emptyExpenseForm);
  };

  const openCategoryModal = () => {
    setCategoryNameDraft('');
    setEditingCategoryId(null);
    setIsCategoryModalOpen(true);
  };

  const closeCategoryModal = () => {
    setIsCategoryModalOpen(false);
    setCategoryNameDraft('');
    setEditingCategoryId(null);
  };

  const handleCategorySave = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const name = categoryNameDraft.trim();
    if (!name) {
      toast.error('Category name is required.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsSavingCategory(true);
    try {
      if (editingCategoryId) {
        await updateExpenseCategory(session.accessToken, editingCategoryId, {
          name,
        });
        toast.success('Category updated.');
      } else {
        await createExpenseCategory(session.accessToken, { name });
        toast.success('Category created.');
      }
      setCategoryNameDraft('');
      setEditingCategoryId(null);
      await refreshCategories();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to save category.',
      );
    } finally {
      setIsSavingCategory(false);
    }
  };

  const handleCategoryStatus = async (
    category: ExpenseCategory,
    status: boolean,
  ) => {
    const session = getAuthSession();
    if (!session) return;
    try {
      await updateExpenseCategory(session.accessToken, category.id, {
        status,
      });
      await refreshCategories();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : 'Failed to update category status.',
      );
    }
  };

  const handleCategoryDelete = async (category: ExpenseCategory) => {
    if ((category._count?.expenses ?? 0) > 0) {
      toast.error('Category is in use by one or more expenses.');
      return;
    }
    const session = getAuthSession();
    if (!session) return;
    try {
      await deleteExpenseCategory(session.accessToken, category.id);
      toast.success('Category deleted.');
      if (editingCategoryId === category.id) {
        setEditingCategoryId(null);
        setCategoryNameDraft('');
      }
      await refreshCategories();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to delete category.',
      );
    }
  };

  const handleExpenseSave = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const expenseDate = toIsoFromDateInput(expenseForm.expenseDate);
    const refNo = expenseForm.refNo.trim();
    const payeeName = expenseForm.payeeName.trim();
    const description = expenseForm.description.trim();
    const categoryId = expenseForm.categoryId.trim();
    const paymentMethod = expenseForm.paymentMethod.trim() || 'CASH';
    const amount = Number(expenseForm.amount);

    if (!expenseDate) {
      toast.error('Expense date is required.');
      return;
    }
    if (!refNo) {
      toast.error('Reference no. is required.');
      return;
    }
    if (!payeeName) {
      toast.error('Payee name is required.');
      return;
    }
    if (!description) {
      toast.error('Description is required.');
      return;
    }
    if (!categoryId) {
      toast.error('Category is required.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Amount must be greater than zero.');
      return;
    }
    if (paymentMethod === 'CASH' && !expenseForm.registerId) {
      toast.error('A register must be selected when payment method is Cash.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsSavingExpense(true);
    try {
      const payload = {
        expenseDate,
        refNo,
        payeeName,
        description,
        categoryId,
        paymentMethod,
        amount,
        ...(paymentMethod === 'CASH' && expenseForm.registerId
          ? { registerId: expenseForm.registerId }
          : {}),
      };

      if (editingExpenseId) {
        await updateExpense(session.accessToken, editingExpenseId, payload);
        toast.success('Expense updated.');
      } else {
        await createExpense(session.accessToken, payload);
        toast.success('Expense created.');
      }

      closeExpenseModal();
      await refreshExpenses();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : 'Failed to save expense.',
      );
    } finally {
      setIsSavingExpense(false);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading expenses..." />;
  }

  const showInitialExpensesLoader = isLoadingExpenses && expenses.length === 0;
  if (showInitialExpensesLoader) {
    return <AppLoader message="Loading expenses..." />;
  }

  const isEditMode = Boolean(editingExpenseId);

  return (
    <section className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
        <h1 className="min-w-0 shrink-0 text-2xl font-semibold text-gray-800 dark:text-white/90">
          View Expenses
        </h1>
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">
          {!isLoadingExpenses && expenses.length > 0 ? (
            <div className="flex min-w-0 items-center gap-2">
              <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                Sort
              </span>
              <select
                id="expenses-sort"
                value={sortOption}
                onChange={(event) => {
                  setSortOption(event.target.value as ExpenseSortOption);
                  setExpensePage(1);
                }}
                className="h-10 min-w-48 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              >
                <option value="ref">Ref no.</option>
                <option value="recent">Date (newest first)</option>
                <option value="oldest">Date (oldest first)</option>
                <option value="payee">Payee (A-Z)</option>
                <option value="amount_high">Amount (high to low)</option>
                <option value="amount_low">Amount (low to high)</option>
              </select>
            </div>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={openCategoryModal}
          >
            Manage Categories
          </Button>
          <Button type="button" size="sm" onClick={openAddExpenseModal}>
            Add Expense
          </Button>
        </div>
      </div>

      {!isLoadingExpenses && expenses.length > 0 ? (
        <Input
          id="expenses-search"
          type="text"
          value={searchQuery}
          onChange={(event) => {
            setSearchQuery(event.target.value);
            setExpensePage(1);
          }}
          placeholder="Search date, ref, payee, description, category, payment, amount..."
          className="h-10! md:max-w-sm"
        />
      ) : null}

      <AdminTableFrame>
        <Table className="divide-y divide-gray-200 dark:divide-gray-700">
          <TableHeader>
            <TableRow className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
              <TableCell isHeader className="px-3 py-3">
                Date
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Ref
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Payee
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Category
              </TableCell>
              <TableCell isHeader className="px-3 py-3">
                Payment
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Amount
              </TableCell>
              <TableCell isHeader className="px-3 py-3 text-right">
                Actions
              </TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className="divide-y divide-gray-100 dark:divide-gray-800">
            {isLoadingExpenses ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  Loading expenses...
                </TableCell>
              </TableRow>
            ) : expenses.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  No expenses yet.
                </TableCell>
              </TableRow>
            ) : sortedExpenses.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="px-3 py-8 text-sm text-gray-500 dark:text-gray-400"
                >
                  No expenses match your search.
                </TableCell>
              </TableRow>
            ) : (
              pagedExpenses.slice.map((expense) => {
                const row = expense as Record<string, unknown>;
                return (
                  <TableRow key={expense.id}>
                    <TableCell className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                      {formatDateTimeForDisplay(getExpenseDate(expense))}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {getField(row, ['refNo', 'ref_no', 'reference']) || '—'}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {getExpensePayee(expense) || '—'}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {getExpenseCategoryName(row) || '—'}
                      {isPayrollExpense(row)
                        ? (() => {
                            const link = payrollLink(getPayrollRef(row));
                            return (
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <span className="rounded bg-brand-50 px-1.5 py-0.5 text-[11px] font-medium text-brand-700 dark:bg-brand-500/15 dark:text-brand-400">
                                  Payroll
                                </span>
                                {link ? (
                                  <Link
                                    href={link.href}
                                    className="text-xs text-brand-500 hover:underline"
                                  >
                                    {link.label}
                                  </Link>
                                ) : null}
                              </div>
                            );
                          })()
                        : null}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                      {formatPaymentMethodCode(
                        getField(row, ['paymentMethod', 'payment_method']),
                      ) || '—'}
                      {getField(row, ['paymentMethod', 'payment_method']) ===
                        'CASH' && getField(row, ['registerId']) ? (
                        <div className="text-xs text-gray-500">
                          {registers.find(
                            (r) => r.id === getField(row, ['registerId']),
                          )?.name || 'Unknown Register'}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="px-3 py-3 text-right text-sm text-gray-800 dark:text-gray-100">
                      {formatMoney(getField(row, ['amount']))}
                    </TableCell>
                    <TableCell className="space-x-2 px-3 py-3 text-right whitespace-nowrap">
                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => setViewingExpense(expense)}
                        className={expenseActionClassName}
                      >
                        View
                      </button>
                      {canEditExpense(expense, registers) ? (
                        <button
                          type="button"
                          onClick={() => openEditExpenseModal(expense)}
                          className={expenseActionClassName}
                        >
                          Edit
                        </button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </AdminTableFrame>

      {!isLoadingExpenses &&
      expenses.length > 0 &&
      sortedExpenses.length > 0 ? (
        <ClientTablePagination
          page={pagedExpenses.safePage}
          totalPages={pagedExpenses.totalPages}
          totalItems={pagedExpenses.total}
          pageSize={expensePageSize}
          rangeFrom={pagedExpenses.rangeFrom}
          rangeTo={pagedExpenses.rangeTo}
          onPageChange={setExpensePage}
          onPageSizeChange={(size) => {
            setExpensePageSize(size);
            setExpensePage(1);
          }}
          disabled={isLoadingExpenses}
        />
      ) : null}

      {viewingExpense ? (
        <Modal
          isOpen
          onClose={() => setViewingExpense(null)}
          aria-labelledby="expense-details-title"
          showCloseButton={false}
          className="max-w-xl p-4 sm:p-6"
        >
          <div className="space-y-5">
            <h3
              id="expense-details-title"
              className="text-xl font-semibold text-gray-800 dark:text-white/90"
            >
              Expense Details
            </h3>
            <ExpenseDetails expense={viewingExpense} registers={registers} />
            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setViewingExpense(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </Modal>
      ) : null}

      <Modal
        isOpen={isExpenseModalOpen}
        onClose={closeExpenseModal}
        className="max-w-2xl p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              {isEditMode ? 'Update Expense' : 'Add Expense'}
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              {isEditMode
                ? 'Update expense details for this record.'
                : 'Create a new expense record for your restaurant.'}
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleExpenseSave}>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="expense-date">Expense Date</Label>
                <Input
                  id="expense-date"
                  type="date"
                  value={expenseForm.expenseDate}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      expenseDate: event.target.value,
                    }))
                  }
                />
              </div>
              <div>
                <Label htmlFor="expense-ref">Reference No.</Label>
                <Input
                  id="expense-ref"
                  type="text"
                  value={expenseForm.refNo}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      refNo: event.target.value,
                    }))
                  }
                  placeholder="EXP-2026-001"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="expense-payee">Payee Name</Label>
                <Input
                  id="expense-payee"
                  type="text"
                  value={expenseForm.payeeName}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      payeeName: event.target.value,
                    }))
                  }
                  placeholder="ABC Supplies"
                />
              </div>
              <div>
                <Label htmlFor="expense-amount">Amount</Label>
                <Input
                  id="expense-amount"
                  type="number"
                  min="0"
                  step={0.01}
                  value={expenseForm.amount}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      amount: event.target.value,
                    }))
                  }
                  placeholder="0.00"
                />
              </div>
            </div>

            <div>
              <Label htmlFor="expense-description">Description</Label>
              <Input
                id="expense-description"
                type="text"
                value={expenseForm.description}
                onChange={(event) =>
                  setExpenseForm((current) => ({
                    ...current,
                    description: event.target.value,
                  }))
                }
                placeholder="Monthly cleaning service"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="expense-category">Category</Label>
                <select
                  id="expense-category"
                  value={expenseForm.categoryId}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      categoryId: event.target.value,
                    }))
                  }
                  className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                >
                  <option value="">-- Select category --</option>
                  {categories
                    .filter(
                      (category) =>
                        category.status ||
                        category.id === expenseForm.categoryId,
                    )
                    .map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                        {category.status ? '' : ' (Inactive)'}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <Label htmlFor="expense-payment">Payment Method</Label>
                <select
                  id="expense-payment"
                  value={expenseForm.paymentMethod}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      paymentMethod: event.target.value,
                    }))
                  }
                  className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                >
                  {PAYMENT_METHODS.map((method) => (
                    <option key={method} value={method}>
                      {formatPaymentMethodCode(method)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {expenseForm.paymentMethod === 'CASH' && (
              <div>
                <Label htmlFor="expense-register">
                  Assign to Register <span className="text-error-500">*</span>
                </Label>
                <select
                  id="expense-register"
                  value={expenseForm.registerId}
                  onChange={(event) =>
                    setExpenseForm((current) => ({
                      ...current,
                      registerId: event.target.value,
                    }))
                  }
                  className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                  required
                >
                  <option value="">-- Select Register --</option>
                  {registers
                    .filter(
                      (reg) =>
                        reg.isActive || reg.id === expenseForm.registerId,
                    )
                    .map((reg) => (
                      <option key={reg.id} value={reg.id}>
                        {reg.name}{' '}
                        {reg.occupiedBySessionId ? '(In Use)' : '(Closed)'}
                        {reg.isActive ? '' : ' (Inactive)'}
                      </option>
                    ))}
                </select>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500 dark:text-gray-400">
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-100 text-[10px] font-bold text-blue-600 dark:bg-blue-500/20 dark:text-blue-400">
                    i
                  </span>
                  This cash expense will be deducted from the selected register.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeExpenseModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSavingExpense}>
                {isSavingExpense
                  ? 'Saving...'
                  : isEditMode
                    ? 'Update Expense'
                    : 'Save Expense'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={isCategoryModalOpen}
        onClose={closeCategoryModal}
        className="max-w-xl p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Expense Categories
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Add, rename, hide, or remove categories used when recording
              expenses.
            </p>
          </div>

          <form className="flex items-end gap-2" onSubmit={handleCategorySave}>
            <div className="min-w-0 flex-1">
              <Label htmlFor="expense-category-name">
                {editingCategoryId ? 'Rename category' : 'New category'}
              </Label>
              <Input
                id="expense-category-name"
                type="text"
                value={categoryNameDraft}
                onChange={(event) => setCategoryNameDraft(event.target.value)}
                placeholder="Kitchen supplies"
              />
            </div>
            <Button type="submit" size="sm" disabled={isSavingCategory}>
              {isSavingCategory
                ? 'Saving...'
                : editingCategoryId
                  ? 'Update'
                  : 'Add'}
            </Button>
            {editingCategoryId ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setEditingCategoryId(null);
                  setCategoryNameDraft('');
                }}
              >
                Cancel
              </Button>
            ) : null}
          </form>

          <div className="max-h-80 space-y-2 overflow-y-auto">
            {categories.length === 0 ? (
              <p className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
                No categories yet.
              </p>
            ) : (
              categories.map((category) => {
                const inUse = (category._count?.expenses ?? 0) > 0;
                return (
                  <div
                    key={category.id}
                    className="flex items-center gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-800 dark:text-white/90">
                        {category.name}
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        {inUse
                          ? `${category._count?.expenses} expense${
                              (category._count?.expenses ?? 0) === 1 ? '' : 's'
                            }`
                          : 'Unused'}
                      </p>
                    </div>
                    <StatusToggleControl
                      checked={category.status}
                      showBadge={false}
                      showOnOffLabel={false}
                      ariaLabel={`Toggle ${category.name}`}
                      onChange={(status) =>
                        void handleCategoryStatus(category, status)
                      }
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCategoryId(category.id);
                        setCategoryNameDraft(category.name);
                      }}
                      className="rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      Rename
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCategoryDelete(category)}
                      disabled={inUse}
                      className="rounded-md border border-gray-300 px-2 py-1 text-xs text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                    >
                      Delete
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </Modal>
    </section>
  );
}
