import { AUTH_API_BASE_URL } from '../auth/constants';
import type {
  AttendanceStatus,
  Employee,
  EmployeeListRow,
  EmployeePayload,
  EmployeeSummary,
  EmployeeWithWarnings,
  ListEmployeesFilters,
  ResignPayload,
} from './types';

/** Staff & Payroll: employee directory (restaurant admin only). */

type Json = Record<string, unknown>;

const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};

/** DATE columns arrive as "2026-12-01T00:00:00.000Z"; keep the day only. */
const day = (value: unknown): string =>
  typeof value === 'string' ? value.slice(0, 10) : '';

const dayOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value ? value.slice(0, 10) : null;

const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value : null;

const mapEmployee = (raw: Json): Employee => ({
  id: String(raw.id),
  employeeCode: String(raw.employeeCode ?? ''),
  fullName: String(raw.fullName ?? ''),
  designation: String(raw.designation ?? ''),
  employmentType:
    (raw.employmentType as Employee['employmentType']) ?? 'PERMANENT',
  joinDate: day(raw.joinDate),
  leaveDate: dayOrNull(raw.leaveDate),
  status: (raw.status as Employee['status']) ?? 'ACTIVE',
  payType: (raw.payType as Employee['payType']) ?? 'MONTHLY',
  basicRate: num(raw.basicRate),
  epfEnabled: Boolean(raw.epfEnabled),
  epfNumber: strOrNull(raw.epfNumber),
  nic: strOrNull(raw.nic),
  phone: strOrNull(raw.phone),
  address: strOrNull(raw.address),
  photoUrl: strOrNull(raw.photoUrl),
  bankName: strOrNull(raw.bankName),
  bankAccountNo: strOrNull(raw.bankAccountNo),
  emergencyName: strOrNull(raw.emergencyName),
  emergencyPhone: strOrNull(raw.emergencyPhone),
  notes: strOrNull(raw.notes),
  createdAt: String(raw.createdAt ?? ''),
  updatedAt: String(raw.updatedAt ?? ''),
});

const warningsOf = (raw: Json): string[] =>
  Array.isArray(raw.warnings)
    ? raw.warnings.filter((w): w is string => typeof w === 'string')
    : [];

const errorMessage = async (response: Response, fallback: string) => {
  try {
    const body = (await response.json()) as Json;
    const message = body.message;
    if (Array.isArray(message)) {
      const parts = message.filter((m): m is string => typeof m === 'string');
      if (parts.length) return parts.join(', ');
    }
    if (typeof message === 'string' && message.trim()) return message;
  } catch {
    // fall through
  }
  if (response.status === 403) {
    return 'Only the restaurant admin can manage staff.';
  }
  return fallback;
};

const request = async <T>(
  accessToken: string,
  path: string,
  init: RequestInit,
  fallbackError: string,
): Promise<T> => {
  let response: Response;
  try {
    response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
      ...init,
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
  } catch {
    throw new Error('Unable to reach the server. Check your connection.');
  }
  if (!response.ok) {
    throw new Error(await errorMessage(response, fallbackError));
  }
  return (await response.json()) as T;
};

export const listEmployees = async (
  accessToken: string,
  filters: ListEmployeesFilters = {},
): Promise<EmployeeListRow[]> => {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.designation?.trim()) {
    params.set('designation', filters.designation.trim());
  }
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  const qs = params.toString();
  const rows = await request<Json[]>(
    accessToken,
    `/employees${qs ? `?${qs}` : ''}`,
    { method: 'GET' },
    'Failed to load employees.',
  );
  return rows.map((row) => ({
    ...mapEmployee(row),
    advanceBalance: num(row.advanceBalance),
  }));
};

export const listDesignations = (accessToken: string): Promise<string[]> =>
  request<string[]>(
    accessToken,
    '/employees/designations',
    { method: 'GET' },
    'Failed to load designations.',
  );

export const createEmployee = async (
  accessToken: string,
  payload: EmployeePayload,
): Promise<EmployeeWithWarnings> => {
  const raw = await request<Json>(
    accessToken,
    '/employees',
    { method: 'POST', body: JSON.stringify(payload) },
    'Failed to add employee.',
  );
  return { ...mapEmployee(raw), warnings: warningsOf(raw) };
};

export const updateEmployee = async (
  accessToken: string,
  id: string,
  payload: Partial<EmployeePayload>,
): Promise<EmployeeWithWarnings> => {
  const raw = await request<Json>(
    accessToken,
    `/employees/${encodeURIComponent(id)}`,
    { method: 'PATCH', body: JSON.stringify(payload) },
    'Failed to save employee.',
  );
  return { ...mapEmployee(raw), warnings: warningsOf(raw) };
};

export const resignEmployee = async (
  accessToken: string,
  id: string,
  payload: ResignPayload,
): Promise<{ employee: Employee; outstandingAdvance: number }> => {
  const raw = await request<Json>(
    accessToken,
    `/employees/${encodeURIComponent(id)}/resign`,
    { method: 'POST', body: JSON.stringify(payload) },
    'Failed to record the resignation.',
  );
  return {
    employee: mapEmployee(raw),
    outstandingAdvance: num(raw.outstandingAdvance),
  };
};

export const reinstateEmployee = async (
  accessToken: string,
  id: string,
): Promise<Employee> =>
  mapEmployee(
    await request<Json>(
      accessToken,
      `/employees/${encodeURIComponent(id)}/reinstate`,
      { method: 'POST' },
      'Failed to reinstate employee.',
    ),
  );

export const getEmployeeSummary = async (
  accessToken: string,
  id: string,
): Promise<EmployeeSummary> => {
  const raw = await request<Json>(
    accessToken,
    `/employees/${encodeURIComponent(id)}/summary`,
    { method: 'GET' },
    'Failed to load employee.',
  );
  const attendance = (raw.attendance ?? {}) as Json;
  const totalsRaw = (attendance.totals ?? {}) as Json;
  const totals = Object.fromEntries(
    Object.entries(totalsRaw).map(([k, v]) => [k, num(v)]),
  ) as Record<AttendanceStatus, number>;
  const advances = Array.isArray(raw.advances) ? (raw.advances as Json[]) : [];
  const payslips = Array.isArray(raw.payslips) ? (raw.payslips as Json[]) : [];

  return {
    employee: mapEmployee((raw.employee ?? {}) as Json),
    warnings: warningsOf(raw),
    attendance: {
      periodMonth: String(attendance.periodMonth ?? ''),
      totals,
      otHours: num(attendance.otHours),
    },
    advances: advances.map((a) => ({
      id: String(a.id),
      date: day(a.date),
      amount: num(a.amount),
      recoveredAmount: num(a.recoveredAmount),
      balance: num(a.balance),
      reason: strOrNull(a.reason),
      source: String(a.source ?? ''),
      recoveryMode: String(a.recoveryMode ?? ''),
    })),
    advanceBalance: num(raw.advanceBalance),
    payslips: payslips.map((p) => ({
      id: String(p.id),
      payrollRunId: String(p.payrollRunId ?? ''),
      periodMonth: String(p.periodMonth ?? ''),
      gross: num(p.gross),
      net: num(p.net),
      paidAt: strOrNull(p.paidAt),
      paidSource: strOrNull(p.paidSource),
    })),
  };
};
