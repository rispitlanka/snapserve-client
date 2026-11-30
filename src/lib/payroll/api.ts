import type { AdvanceSource } from '@/lib/advances/types';
import { request } from '../staff/request';
import type {
  PayrollAdjustment,
  PayrollRun,
  PayrollRunSummary,
  PayrollSettings,
  Payslip,
  PayslipBreakdown,
} from './types';

/**
 * Payroll API (restaurant admin only). The backend sends money as decimal
 * strings; everything is converted to numbers here for display only. All
 * calculation happens on the server.
 */

type Json = Record<string, unknown>;

const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};
const str = (value: unknown): string | null =>
  typeof value === 'string' && value ? value : null;

const mapBreakdown = (raw: unknown): PayslipBreakdown => {
  const b = (raw && typeof raw === 'object' ? raw : {}) as Json;
  const lines = Array.isArray(b.lines) ? (b.lines as Json[]) : [];
  const strings = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  return {
    lines: lines.map((l) => ({
      key: String(l.key ?? ''),
      label: String(l.label ?? ''),
      amount: num(l.amount),
      kind: (l.kind as PayslipBreakdown['lines'][number]['kind']) ?? 'info',
    })),
    warnings: strings(b.warnings),
    blockers: strings(b.blockers),
    advanceDue: num(b.advanceDue),
    advanceCarriedForward: num(b.advanceCarriedForward),
    epfBase: num(b.epfBase),
    attendance: (b.attendance as Record<string, number>) ?? {},
    employedDays: num(b.employedDays),
    daysInMonth: num(b.daysInMonth),
    unmarkedDates: strings(b.unmarkedDates),
    recoveryOverride:
      b.recoveryOverride == null ? null : num(b.recoveryOverride),
  };
};

const mapPayslip = (p: Json): Payslip => {
  const e = (p.employee ?? {}) as Json;
  return {
    id: String(p.id),
    employeeId: String(p.employeeId),
    employee: {
      id: String(e.id ?? p.employeeId),
      employeeCode: String(e.employeeCode ?? ''),
      fullName: String(e.fullName ?? ''),
      designation: String(e.designation ?? ''),
      payType: e.payType as Payslip['payType'],
      epfEnabled: Boolean(e.epfEnabled),
      epfNumber: str(e.epfNumber),
      bankName: str(e.bankName),
      bankAccountNo: str(e.bankAccountNo),
    },
    periodMonth: String(p.periodMonth),
    payType: p.payType as Payslip['payType'],
    basicRate: num(p.basicRate),
    daysPresent: num(p.daysPresent),
    daysAbsent: num(p.daysAbsent),
    otHours: num(p.otHours),
    basicEarned: num(p.basicEarned),
    noPayDeduction: num(p.noPayDeduction),
    otPay: num(p.otPay),
    additions: num(p.additions),
    gross: num(p.gross),
    epfEmployee: num(p.epfEmployee),
    epfEmployer: num(p.epfEmployer),
    etf: num(p.etf),
    advanceRecovery: num(p.advanceRecovery),
    otherDeductions: num(p.otherDeductions),
    net: num(p.net),
    note: str(p.note),
    paidAt: str(p.paidAt),
    paidSource: (str(p.paidSource) as AdvanceSource | null) ?? null,
    breakdown: mapBreakdown(p.breakdown),
  };
};

const mapRun = (r: Json): PayrollRun => {
  const restaurant = (r.restaurant ?? {}) as Json;
  return {
    id: String(r.id),
    periodMonth: String(r.periodMonth),
    status: r.status as PayrollRun['status'],
    totalGross: num(r.totalGross),
    totalNet: num(r.totalNet),
    totalEmployerEpf: num(r.totalEmployerEpf),
    totalEtf: num(r.totalEtf),
    totalEmployeeEpf: num(r.totalEmployeeEpf),
    epfEtfTotal: num(r.epfEtfTotal),
    finalizedAt: str(r.finalizedAt),
    epfEtfPaidAt: str(r.epfEtfPaidAt),
    updatedAt: String(r.updatedAt ?? ''),
    paidCount: num(r.paidCount),
    stale: Boolean(r.stale),
    monthEnded: Boolean(r.monthEnded),
    blockers: Array.isArray(r.blockers)
      ? r.blockers.filter((b): b is string => typeof b === 'string')
      : [],
    canFinalize: Boolean(r.canFinalize),
    payslips: Array.isArray(r.payslips)
      ? (r.payslips as Json[]).map(mapPayslip)
      : [],
    restaurant: {
      name: String(restaurant.name ?? ''),
      addressLine1: str(restaurant.addressLine1),
      addressLine2: str(restaurant.addressLine2),
      city: str(restaurant.city),
      mobileNumber: str(restaurant.mobileNumber),
      logoUrl: str(restaurant.logoUrl),
    },
  };
};

const run = async (
  accessToken: string,
  path: string,
  init: RequestInit,
  error: string,
) => mapRun(await request<Json>(accessToken, path, init, error));

export const listPayrollRuns = async (
  accessToken: string,
): Promise<PayrollRunSummary[]> => {
  const rows = await request<Json[]>(
    accessToken,
    '/payroll/runs',
    { method: 'GET' },
    'Failed to load payroll runs.',
  );
  return rows.map((r) => ({
    id: String(r.id),
    periodMonth: String(r.periodMonth),
    status: r.status as PayrollRunSummary['status'],
    totalGross: num(r.totalGross),
    totalNet: num(r.totalNet),
    totalEmployerEpf: num(r.totalEmployerEpf),
    totalEtf: num(r.totalEtf),
    employeeCount: num(r.employeeCount),
    paidCount: num(r.paidCount),
    finalizedAt: str(r.finalizedAt),
    epfEtfPaidAt: str(r.epfEtfPaidAt),
  }));
};

/** Create the month's draft, or regenerate it from current data. */
export const generatePayrollRun = (accessToken: string, month: string) =>
  run(
    accessToken,
    '/payroll/runs',
    { method: 'POST', body: JSON.stringify({ month }) },
    'Failed to run payroll.',
  );

export const getPayrollRun = (accessToken: string, id: string) =>
  run(
    accessToken,
    `/payroll/runs/${encodeURIComponent(id)}`,
    { method: 'GET' },
    'Failed to load payroll.',
  );

export const deleteDraftRun = (accessToken: string, id: string) =>
  request<{ id: string }>(
    accessToken,
    `/payroll/runs/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Failed to delete the draft.',
  );

export const updateDraftPayslip = (
  accessToken: string,
  runId: string,
  payslipId: string,
  body: { advanceRecovery?: number | null; note?: string | null },
) =>
  run(
    accessToken,
    `/payroll/runs/${encodeURIComponent(runId)}/payslips/${encodeURIComponent(payslipId)}`,
    { method: 'PATCH', body: JSON.stringify(body) },
    'Failed to update the payslip.',
  );

export const finalizePayrollRun = (accessToken: string, id: string) =>
  run(
    accessToken,
    `/payroll/runs/${encodeURIComponent(id)}/finalize`,
    { method: 'POST' },
    'Failed to finalize payroll.',
  );

export const payPayslips = (
  accessToken: string,
  id: string,
  body: { payslipIds: string[]; source: AdvanceSource; registerId?: string },
) =>
  run(
    accessToken,
    `/payroll/runs/${encodeURIComponent(id)}/pay`,
    { method: 'POST', body: JSON.stringify(body) },
    'Failed to record the payment.',
  );

export const markEpfEtfPaid = (
  accessToken: string,
  id: string,
  body: { source: AdvanceSource; registerId?: string },
) =>
  run(
    accessToken,
    `/payroll/runs/${encodeURIComponent(id)}/epf-etf-paid`,
    { method: 'POST', body: JSON.stringify(body) },
    'Failed to record the EPF/ETF payment.',
  );

const mapAdjustment = (a: Json): PayrollAdjustment => {
  const e = (a.employee ?? {}) as Json;
  return {
    id: String(a.id),
    employee: {
      id: String(e.id ?? a.employeeId),
      fullName: String(e.fullName ?? ''),
      employeeCode: String(e.employeeCode ?? ''),
    },
    periodMonth: String(a.periodMonth),
    kind: a.kind as PayrollAdjustment['kind'],
    label: String(a.label ?? ''),
    amount: num(a.amount),
    epfLiable: Boolean(a.epfLiable),
    payrollRunId: str(a.payrollRunId),
  };
};

export const listAdjustments = async (
  accessToken: string,
  month: string,
): Promise<PayrollAdjustment[]> =>
  (
    await request<Json[]>(
      accessToken,
      `/payroll/adjustments?month=${encodeURIComponent(month)}`,
      { method: 'GET' },
      'Failed to load additions and deductions.',
    )
  ).map(mapAdjustment);

export const createAdjustment = async (
  accessToken: string,
  body: {
    employeeId: string;
    periodMonth: string;
    kind: 'ADDITION' | 'DEDUCTION';
    label: string;
    amount: number;
    epfLiable: boolean;
  },
): Promise<PayrollAdjustment> =>
  mapAdjustment(
    await request<Json>(
      accessToken,
      '/payroll/adjustments',
      { method: 'POST', body: JSON.stringify(body) },
      'Failed to add.',
    ),
  );

export const deleteAdjustment = (accessToken: string, id: string) =>
  request<{ id: string }>(
    accessToken,
    `/payroll/adjustments/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Failed to remove.',
  );

export const getPayrollSettings = (accessToken: string) =>
  request<PayrollSettings>(
    accessToken,
    '/payroll/settings',
    { method: 'GET' },
    'Failed to load payroll settings.',
  );

export const updatePayrollSettings = (
  accessToken: string,
  body: Partial<PayrollSettings>,
) =>
  request<PayrollSettings>(
    accessToken,
    '/payroll/settings',
    { method: 'PATCH', body: JSON.stringify(body) },
    'Failed to save payroll settings.',
  );
