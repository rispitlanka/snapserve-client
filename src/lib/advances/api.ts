import { formatMoney } from '@/lib/format';
import { request } from '../staff/request';
import type {
  Advance,
  AdvanceRecoveryMode,
  AdvanceSource,
  CreateAdvancePayload,
  OpenRegister,
} from './types';

type Json = Record<string, unknown>;

const num = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : 0;
};

const mapAdvance = (raw: Json): Advance => {
  const employee = (raw.employee ?? {}) as Json;
  return {
    id: String(raw.id),
    employee: {
      id: String(employee.id ?? raw.employeeId ?? ''),
      employeeCode: String(employee.employeeCode ?? ''),
      fullName: String(employee.fullName ?? ''),
      designation: String(employee.designation ?? ''),
    },
    date: String(raw.date ?? '').slice(0, 10),
    amount: num(raw.amount),
    recoveredAmount: num(raw.recoveredAmount),
    balance: num(raw.balance),
    reason: typeof raw.reason === 'string' && raw.reason ? raw.reason : null,
    source: raw.source as AdvanceSource,
    registerId: typeof raw.registerId === 'string' ? raw.registerId : null,
    registerName:
      typeof raw.registerName === 'string' ? raw.registerName : null,
    recoveryMode: raw.recoveryMode as AdvanceRecoveryMode,
    installmentAmount:
      raw.installmentAmount == null ? null : num(raw.installmentAmount),
    isSettled: Boolean(raw.isSettled),
    createdAt: String(raw.createdAt ?? ''),
  };
};

export const listAdvances = async (
  accessToken: string,
  filters: { employeeId?: string; open?: boolean } = {},
): Promise<Advance[]> => {
  const params = new URLSearchParams();
  if (filters.employeeId) params.set('employeeId', filters.employeeId);
  if (filters.open !== undefined) params.set('open', String(filters.open));
  const qs = params.toString();
  const rows = await request<Json[]>(
    accessToken,
    `/advances${qs ? `?${qs}` : ''}`,
    { method: 'GET' },
    'Failed to load advances.',
  );
  return rows.map(mapAdvance);
};

export const createAdvance = async (
  accessToken: string,
  payload: CreateAdvancePayload,
): Promise<Advance> =>
  mapAdvance(
    await request<Json>(
      accessToken,
      '/advances',
      { method: 'POST', body: JSON.stringify(payload) },
      'Failed to record the advance.',
    ),
  );

export const voidAdvance = (accessToken: string, id: string) =>
  request<{ id: string; voided: true }>(
    accessToken,
    `/advances/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Failed to void the advance.',
  );

export const listOpenRegisters = async (
  accessToken: string,
): Promise<OpenRegister[]> =>
  (
    await request<Json[]>(
      accessToken,
      '/advances/open-registers',
      { method: 'GET' },
      'Failed to load open registers.',
    )
  ).map((r) => ({
    registerId: String(r.registerId),
    name: String(r.name ?? ''),
    openedAt: String(r.openedAt ?? ''),
    openedBy: String(r.openedBy ?? ''),
    cashInDrawer: num(r.cashInDrawer),
  }));

/** "Front counter · Rs. 3,000.00 in drawer" */
export const describeRegister = (r: OpenRegister) =>
  `${r.name} · Rs. ${formatMoney(r.cashInDrawer)} in drawer (opened by ${r.openedBy})`;

/** Message when a register can't cover a cash payment; null when it can. */
export const drawerShortfall = (r: OpenRegister | undefined, amount: number) =>
  r && amount > r.cashInDrawer
    ? `${r.name} has only Rs. ${formatMoney(r.cashInDrawer)} in the drawer, not enough for Rs. ${formatMoney(amount)}. Pay by bank, or record a cash-in on the register first.`
    : null;

/** Random key for one advance form; reused on retry so it can't pay twice. */
export const newIdempotencyKey = (): string => {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string };
  // randomUUID needs a secure context (https or localhost); fall back to
  // 16 random bytes elsewhere.
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const bytes = new Uint8Array(16);
  c.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};
