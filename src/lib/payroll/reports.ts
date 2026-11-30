import type { AdvanceSource } from '@/lib/advances/types';
import type {
  AttendanceStatus,
  EmployeeStatus,
  PayType,
} from '@/lib/employees/types';
import { request } from '../staff/request';
import type { PayrollRunStatus } from './types';

type Json = Record<string, unknown>;

const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};
const str = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;
const list = (value: unknown): Json[] =>
  Array.isArray(value) ? (value as Json[]) : [];

/** Converts every value of a flat object of decimal strings to numbers. */
const nums = <K extends string>(obj: unknown, keys: readonly K[]) => {
  const o = (obj ?? {}) as Json;
  return Object.fromEntries(keys.map((k) => [k, num(o[k])])) as Record<
    K,
    number
  >;
};

// ── Employee statement ─────────────────────────────────────────────────────

export type EmployeeStatement = {
  from: string;
  to: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    designation: string;
    payType: PayType;
    basicRate: number;
    joinDate: string;
    leaveDate: string | null;
    status: EmployeeStatus;
    epfNumber: string | null;
  };
  attendance: Record<AttendanceStatus, number> & { otHours: number };
  leaveDates: { date: string; status: AttendanceStatus; note: string | null }[];
  advances: {
    id: string;
    date: string;
    amount: number;
    source: AdvanceSource;
    registerName: string | null;
    reason: string | null;
  }[];
  recoveries: { periodMonth: string; amount: number }[];
  adjustments: {
    periodMonth: string;
    kind: 'ADDITION' | 'DEDUCTION';
    label: string;
    amount: number;
    finalized: boolean;
  }[];
  payslips: {
    id: string;
    payrollRunId: string;
    periodMonth: string;
    gross: number;
    deductions: number;
    net: number;
    paidAt: string | null;
    paidSource: AdvanceSource | null;
  }[];
  totals: {
    advancesGiven: number;
    gross: number;
    net: number;
    netPaid: number;
  };
  advanceBalance: {
    opening: number;
    given: number;
    recovered: number;
    closing: number;
  };
};

const ATTENDANCE_KEYS = [
  'PRESENT',
  'ABSENT',
  'HALF_DAY',
  'PAID_LEAVE',
  'UNPAID_LEAVE',
  'DAY_OFF',
  'HOLIDAY',
  'otHours',
] as const;

export const fetchEmployeeStatement = async (
  accessToken: string,
  employeeId: string,
  from: string,
  to: string,
): Promise<EmployeeStatement> => {
  const params = new URLSearchParams({ employeeId, from, to });
  const r = await request<Json>(
    accessToken,
    `/reports/employee-statement?${params.toString()}`,
    { method: 'GET' },
    'Failed to load the statement.',
  );
  const e = (r.employee ?? {}) as Json;
  return {
    from: String(r.from),
    to: String(r.to),
    employee: {
      id: String(e.id),
      employeeCode: String(e.employeeCode ?? ''),
      fullName: String(e.fullName ?? ''),
      designation: String(e.designation ?? ''),
      payType: e.payType as PayType,
      basicRate: num(e.basicRate),
      joinDate: String(e.joinDate ?? ''),
      leaveDate: str(e.leaveDate),
      status: e.status as EmployeeStatus,
      epfNumber: str(e.epfNumber),
    },
    attendance: nums(r.attendance, ATTENDANCE_KEYS),
    leaveDates: list(r.leaveDates).map((x) => ({
      date: String(x.date),
      status: x.status as AttendanceStatus,
      note: str(x.note),
    })),
    advances: list(r.advances).map((x) => ({
      id: String(x.id),
      date: String(x.date),
      amount: num(x.amount),
      source: x.source as AdvanceSource,
      registerName: str(x.registerName),
      reason: str(x.reason),
    })),
    recoveries: list(r.recoveries).map((x) => ({
      periodMonth: String(x.periodMonth),
      amount: num(x.amount),
    })),
    adjustments: list(r.adjustments).map((x) => ({
      periodMonth: String(x.periodMonth),
      kind: x.kind as 'ADDITION' | 'DEDUCTION',
      label: String(x.label ?? ''),
      amount: num(x.amount),
      finalized: Boolean(x.finalized),
    })),
    payslips: list(r.payslips).map((x) => ({
      id: String(x.id),
      payrollRunId: String(x.payrollRunId),
      periodMonth: String(x.periodMonth),
      gross: num(x.gross),
      deductions: num(x.deductions),
      net: num(x.net),
      paidAt: str(x.paidAt),
      paidSource: str(x.paidSource) as AdvanceSource | null,
    })),
    totals: nums(r.totals, ['advancesGiven', 'gross', 'net', 'netPaid']),
    advanceBalance: nums(r.advanceBalance, [
      'opening',
      'given',
      'recovered',
      'closing',
    ]),
  };
};

// ── Payroll summary ────────────────────────────────────────────────────────

const SUMMARY_KEYS = [
  'gross',
  'epfEmployee',
  'otherDeductions',
  'advanceRecovery',
  'net',
  'netPaid',
  'employerEpf',
  'etf',
  'cost',
] as const;

export type PayrollSummaryRow = Record<
  (typeof SUMMARY_KEYS)[number],
  number
> & {
  id: string;
  periodMonth: string;
  status: PayrollRunStatus;
  staff: number;
  epfEtfPaid: boolean;
};

export type PayrollSummary = {
  rows: PayrollSummaryRow[];
  totals: Record<(typeof SUMMARY_KEYS)[number], number>;
};

export const fetchPayrollSummary = async (
  accessToken: string,
  from: string,
  to: string,
): Promise<PayrollSummary> => {
  const r = await request<Json>(
    accessToken,
    `/reports/payroll-summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
    { method: 'GET' },
    'Failed to load the payroll summary.',
  );
  return {
    rows: list(r.rows).map((x) => ({
      ...nums(x, SUMMARY_KEYS),
      id: String(x.id),
      periodMonth: String(x.periodMonth),
      status: x.status as PayrollRunStatus,
      staff: num(x.staff),
      epfEtfPaid: Boolean(x.epfEtfPaid),
    })),
    totals: nums(r.totals, SUMMARY_KEYS),
  };
};

// ── Outstanding advances ───────────────────────────────────────────────────

export type OutstandingAdvanceRow = {
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    designation: string;
    status: EmployeeStatus;
  };
  count: number;
  amount: number;
  recovered: number;
  balance: number;
  oldest: string;
};

export const fetchAdvancesOutstanding = async (
  accessToken: string,
): Promise<{
  rows: OutstandingAdvanceRow[];
  totals: { amount: number; recovered: number; balance: number };
}> => {
  const r = await request<Json>(
    accessToken,
    '/reports/advances-outstanding',
    { method: 'GET' },
    'Failed to load outstanding advances.',
  );
  return {
    rows: list(r.rows).map((x) => {
      const e = (x.employee ?? {}) as Json;
      return {
        employee: {
          id: String(e.id),
          employeeCode: String(e.employeeCode ?? ''),
          fullName: String(e.fullName ?? ''),
          designation: String(e.designation ?? ''),
          status: e.status as EmployeeStatus,
        },
        count: num(x.count),
        amount: num(x.amount),
        recovered: num(x.recovered),
        balance: num(x.balance),
        oldest: String(x.oldest ?? ''),
      };
    }),
    totals: nums(r.totals, ['amount', 'recovered', 'balance']),
  };
};

// ── EPF / ETF ──────────────────────────────────────────────────────────────

const EPF_KEYS = [
  'earnings',
  'epfEmployee',
  'epfEmployer',
  'epfTotal',
  'etf',
] as const;

export type EpfEtfReport = {
  month: string;
  finalized: boolean;
  paidAt: string | null;
  rows: (Record<(typeof EPF_KEYS)[number], number> & {
    employeeCode: string;
    fullName: string;
    nic: string | null;
    epfNumber: string | null;
  })[];
  totals:
    (Record<(typeof EPF_KEYS)[number], number> & { grandTotal: number }) | null;
};

export const fetchEpfEtfReport = async (
  accessToken: string,
  month: string,
): Promise<EpfEtfReport> => {
  const r = await request<Json>(
    accessToken,
    `/reports/epf-etf?month=${encodeURIComponent(month)}`,
    { method: 'GET' },
    'Failed to load the EPF/ETF report.',
  );
  return {
    month: String(r.month),
    finalized: Boolean(r.finalized),
    paidAt: str(r.paidAt),
    rows: list(r.rows).map((x) => ({
      ...nums(x, EPF_KEYS),
      employeeCode: String(x.employeeCode ?? ''),
      fullName: String(x.fullName ?? ''),
      nic: str(x.nic),
      epfNumber: str(x.epfNumber),
    })),
    totals: r.totals
      ? {
          ...nums(r.totals, EPF_KEYS),
          grandTotal: num((r.totals as Json).grandTotal),
        }
      : null,
  };
};
