const getField = (
  record: Record<string, unknown> | null | undefined,
  keys: string[],
  fallback = '',
): string => {
  if (!record) return fallback;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return fallback;
};

const resolveObject = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

import {
  formatPaymentMethodCode,
  humanizeCodeLabel,
} from '@/lib/format/displayLabel';

/** True for on-account / house credit tenders (not credit cards). */
const isCreditTenderMethod = (raw: string): boolean => {
  const n = raw.trim().toLowerCase();
  if (!n) return false;
  if (n.includes('credit card') || n.includes('debit card')) return false;
  if (
    n.includes('visa') ||
    n.includes('master') ||
    n.includes('amex') ||
    n === 'card' ||
    n.includes('card payment')
  ) {
    return false;
  }
  if (
    n === 'credit' ||
    n.includes('on account') ||
    n.includes('account sale') ||
    n.includes('pay later') ||
    n.includes('due')
  ) {
    return true;
  }
  if (n.includes('credit') && !n.includes('card')) return true;
  return false;
};

const paymentRoots = (
  order: Record<string, unknown>,
): Record<string, unknown>[] => {
  const nested = resolveObject(order.order);
  return nested ? [nested, order] : [order];
};

/** Reads `paymentStatus` from nested `order` first (API list shape), then top-level. */
export const getSalePaymentStatusUpper = (
  row: Record<string, unknown>,
): string => {
  const nested = resolveObject(row.order);
  if (nested) {
    const fromNested = getField(
      nested,
      ['paymentStatus', 'payment_status'],
      '',
    );
    if (fromNested) return fromNested.toUpperCase();
  }
  return getField(row, ['paymentStatus', 'payment_status'], '').toUpperCase();
};

const paymentLineMethods = (order: Record<string, unknown>): string[] => {
  const methods: string[] = [];
  for (const root of paymentRoots(order)) {
    const payments = root.payments;
    if (!Array.isArray(payments)) continue;
    for (const entry of payments) {
      const row = resolveObject(entry);
      if (!row) continue;
      const m = getField(
        row,
        ['method', 'type', 'paymentMethod', 'payment_method'],
        '',
      );
      if (m) methods.push(m);
    }
  }
  return methods;
};

const paymentStatusFromLines = (
  methods: string[],
): 'CREDIT' | 'PARTIAL' | 'PAID' | null => {
  if (methods.length === 0) return null;
  const upper = methods.map((m) => m.trim().toUpperCase());
  const hasCashOrCard = upper.some((m) => m === 'CASH' || m === 'CARD');
  const hasBank = upper.some((m) => m === 'BANK');
  if (hasCashOrCard && hasBank) return 'PARTIAL';

  const credit = methods.filter(isCreditTenderMethod);
  const nonCredit = methods.filter((m) => !isCreditTenderMethod(m));
  if (credit.length > 0 && nonCredit.length > 0) return 'PARTIAL';
  if (credit.length === methods.length && methods.length > 0) return 'CREDIT';
  return 'PAID';
};

export const formatOrderStatusLabel = (
  row: Record<string, unknown>,
): string => {
  const lifecycle = getField(
    row,
    ['status', 'orderStatus', 'order_status'],
    '',
  ).toUpperCase();
  if (lifecycle.includes('VOID') || lifecycle.includes('CANCEL')) return 'Void';
  if (lifecycle.includes('WASTE')) return 'Waste';
  // Cleared after KOT: never paid, so it is neither closed nor pending.
  if (lifecycle.includes('CLEARED')) return 'Cleared';
  if (lifecycle.includes('CLOSE')) return 'Closed';

  const paymentStatus = getSalePaymentStatusUpper(row);
  if (paymentStatus.includes('VOID') || paymentStatus.includes('CANCEL'))
    return 'Void';

  if (
    paymentStatus.includes('PAID') ||
    paymentStatus.includes('SETTLED') ||
    paymentStatus.includes('COMPLETE') ||
    paymentStatus.includes('SUCCESS') ||
    paymentStatus.includes('PARTIAL') ||
    paymentStatus === 'CREDIT'
  ) {
    return 'Closed';
  }

  if (
    paymentStatus.includes('PENDING') ||
    paymentStatus.includes('DRAFT') ||
    paymentStatus.includes('OPEN')
  )
    return 'Pending';

  const inferred = paymentStatusFromLines(paymentLineMethods(row));
  if (inferred === 'PAID' || inferred === 'CREDIT' || inferred === 'PARTIAL')
    return 'Closed';

  if (!lifecycle && !paymentStatus) return '—';
  return humanizeCodeLabel(lifecycle || paymentStatus) || '—';
};

export const formatPaymentStatusLabel = (
  row: Record<string, unknown>,
): string => {
  const nested = resolveObject(row.order);
  const nestedLifecycle = getField(
    nested ?? {},
    ['status', 'orderStatus', 'order_status'],
    '',
  ).toUpperCase();
  const topLifecycle = getField(
    row,
    ['status', 'orderStatus', 'order_status'],
    '',
  ).toUpperCase();
  const lifecycle = topLifecycle || nestedLifecycle;
  if (lifecycle.includes('VOID') || lifecycle.includes('CANCEL')) return 'Void';
  if (lifecycle.includes('WASTE')) return 'Waste';
  if (lifecycle.includes('CLEARED')) return 'Cleared';

  const paymentStatus = getSalePaymentStatusUpper(row);
  if (paymentStatus.includes('PARTIAL')) return 'Cash + Credit';
  if (paymentStatus.includes('CREDIT') && !paymentStatus.includes('PARTIAL'))
    return 'Credit Sale';

  const methods = paymentLineMethods(row);
  const fromLines = paymentStatusFromLines(methods);
  if (fromLines === 'CREDIT') return 'Credit Sale';
  if (fromLines === 'PARTIAL') return 'Cash + Credit';
  if (fromLines === 'PAID') return 'Payment Complete';

  if (
    paymentStatus.includes('PAID') ||
    paymentStatus.includes('SETTLED') ||
    paymentStatus.includes('COMPLETE') ||
    paymentStatus.includes('SUCCESS')
  ) {
    return 'Payment Complete';
  }
  if (
    paymentStatus.includes('PENDING') ||
    paymentStatus.includes('DRAFT') ||
    paymentStatus.includes('OPEN')
  )
    return 'Pending';

  return humanizeCodeLabel(paymentStatus) || '—';
};

/** True when the order was sold fully on account / house credit (not card, not cash+credit partial). */
export const isCreditSaleOrder = (
  row: Record<string, unknown> | null | undefined,
): boolean => {
  if (!row) return false;

  const paymentStatus = getSalePaymentStatusUpper(row);
  if (paymentStatus.includes('PARTIAL')) return false;
  if (paymentStatus.includes('CREDIT')) return true;

  return paymentStatusFromLines(paymentLineMethods(row)) === 'CREDIT';
};

export const formatSaleStatusLabel = (row: Record<string, unknown>): string => {
  const order = formatOrderStatusLabel(row);
  const payment = formatPaymentStatusLabel(row);
  if (order === 'Void' || order === 'Waste' || order === 'Cleared')
    return order;
  if (payment === '—' || !payment) return order;
  if (order === '—' || !order) return payment;
  return `${order} ${payment}`;
};

export const formatSaleTypeEmoji = (row: Record<string, unknown>): string => {
  const type = getField(row, ['type', 'saleType'], '').toUpperCase();
  if (type.includes('DINE')) return '🍽️';
  if (type.includes('TAKE') || type.includes('AWAY') || type.includes('PICK'))
    return '🥡';
  if (type.includes('DELIVER')) return '🛵';
  return '📋';
};

const TENDER_EMOJI_CASH = '💵';
const TENDER_EMOJI_CARD = '💳';
const TENDER_EMOJI_BANK = '🏦';
const TENDER_EMOJI_CREDIT = '🧾';

const isBankCreditLeg = (
  lineIndex: number,
  siblingMethodsUpper: string[],
  paymentStatusUpper: string,
): boolean => {
  if (
    paymentStatusUpper.includes('CREDIT') &&
    !paymentStatusUpper.includes('PARTIAL')
  )
    return true;
  if (paymentStatusUpper.includes('PARTIAL')) {
    return siblingMethodsUpper.some(
      (m, j) => j !== lineIndex && (m === 'CASH' || m === 'CARD'),
    );
  }
  return false;
};

/** Tender emojis for sales summary (💵 💳 🏦 🧾). Skipped for void and waste rows. */
const formatSalesSummaryTenderEmojis = (
  row: Record<string, unknown>,
  paymentStatusText: string,
): string => {
  if (paymentStatusText === 'Void' || paymentStatusText === 'Waste') {
    return '';
  }

  const ps = getSalePaymentStatusUpper(row);
  const seen = new Set<string>();
  const out: string[] = [];

  const push = (emoji: string) => {
    if (seen.has(emoji)) return;
    seen.add(emoji);
    out.push(emoji);
  };

  if (paymentStatusText === 'Credit Sale' || isCreditSaleOrder(row)) {
    push(TENDER_EMOJI_CREDIT);
  }

  for (const root of paymentRoots(row)) {
    const payments = root.payments;
    if (!Array.isArray(payments)) continue;

    const siblingMethodsUpper = payments
      .map((entry) => {
        const pr = resolveObject(entry);
        return pr
          ? getField(
              pr,
              ['method', 'type', 'paymentMethod', 'payment_method'],
              '',
            )
              .trim()
              .toUpperCase()
          : '';
      })
      .filter(Boolean);

    for (let i = 0; i < payments.length; i++) {
      const pr = resolveObject(payments[i]);
      if (!pr) continue;
      const m = getField(
        pr,
        ['method', 'type', 'paymentMethod', 'payment_method'],
        '',
      )
        .trim()
        .toUpperCase();
      if (!m) continue;

      if (m === 'CASH') push(TENDER_EMOJI_CASH);
      else if (m === 'CARD') push(TENDER_EMOJI_CARD);
      else if (m === 'BANK') {
        if (!isBankCreditLeg(i, siblingMethodsUpper, ps)) {
          push(TENDER_EMOJI_BANK);
        } else {
          push(TENDER_EMOJI_CREDIT);
        }
      } else if (isCreditTenderMethod(m)) {
        push(TENDER_EMOJI_CREDIT);
      }
    }

    if (out.length > 0) break;
  }

  return out.join(' ');
};

/** Sales summary: optional tender emojis (cash/card/bank/credit) + payment status. */
export const formatSalesSummaryPaymentStatusCell = (
  row: Record<string, unknown>,
): string => {
  const statusText = formatPaymentStatusLabel(row);
  const parts = [
    formatSalesSummaryTenderEmojis(row, statusText),
    statusText,
  ].filter((p) => p && p.trim().length > 0);
  return parts.join(' ');
};

type PaymentMethodFormatCtx = {
  paymentStatusUpper: string;
  siblingApiMethodsUpper: string[];
  methodIndex: number;
};

export const formatPaymentMethodLabel = (
  order: Record<string, unknown> | null,
): string => {
  if (!order) return '—';

  const paymentStatusUpper = getSalePaymentStatusUpper(order);

  const labels: string[] = [];
  const seen = new Set<string>();
  for (const root of paymentRoots(order)) {
    const payments = root.payments;
    if (!Array.isArray(payments)) continue;
    const siblingApiMethodsUpper = payments
      .map((entry) => {
        const row = resolveObject(entry);
        return row
          ? getField(
              row,
              ['method', 'type', 'paymentMethod', 'payment_method'],
              '',
            )
              .trim()
              .toUpperCase()
          : '';
      })
      .filter(Boolean);

    for (let i = 0; i < payments.length; i++) {
      const row = resolveObject(payments[i]);
      if (!row) continue;
      const m = getField(
        row,
        ['method', 'type', 'paymentMethod', 'payment_method'],
        '',
      );
      if (!m) continue;
      const label = formatPaymentMethodValue(m, {
        paymentStatusUpper,
        siblingApiMethodsUpper,
        methodIndex: i,
      });
      if (label === '—' || seen.has(label)) continue;
      seen.add(label);
      labels.push(label);
    }
  }
  if (labels.length > 0) return labels.join(' + ');

  const direct = getField(order, ['paymentMethod', 'payment_method'], '');
  if (direct) {
    return formatPaymentMethodValue(direct, {
      paymentStatusUpper,
      siblingApiMethodsUpper: [],
      methodIndex: 0,
    });
  }

  for (const root of paymentRoots(order)) {
    const nestedDirect = getField(
      root,
      ['paymentMethod', 'payment_method'],
      '',
    );
    if (nestedDirect) {
      return formatPaymentMethodValue(nestedDirect, {
        paymentStatusUpper,
        siblingApiMethodsUpper: [],
        methodIndex: 0,
      });
    }
  }

  return '—';
};

const formatPaymentMethodValue = (
  raw: string,
  ctx?: PaymentMethodFormatCtx,
): string => {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) return '—';

  const ps = ctx?.paymentStatusUpper ?? '';
  const siblings = ctx?.siblingApiMethodsUpper ?? [];

  const u = raw.trim().toUpperCase();
  if (u === 'BANK') {
    if (ps.includes('CREDIT') && !ps.includes('PARTIAL')) return '🧾 Credit';
    if (ps.includes('PARTIAL')) {
      const hasCashOrCard = siblings.some((m) => m === 'CASH' || m === 'CARD');
      if (hasCashOrCard) return '🧾 Credit';
    }
    return '🏦 Bank Transfer';
  }

  if (normalized.includes('cash')) return '💵 Cash';
  if (
    normalized.includes('bank') ||
    normalized.includes('transfer') ||
    normalized.includes('upi') ||
    normalized.includes('neft') ||
    normalized.includes('imps') ||
    normalized.includes('rtgs')
  ) {
    return '🏦 Bank Transfer';
  }
  if (
    normalized.includes('card') ||
    normalized.includes('debit') ||
    normalized.includes('credit card') ||
    normalized.includes('visa') ||
    normalized.includes('master') ||
    normalized.includes('amex')
  ) {
    return '💳 Card';
  }
  if (
    normalized.includes('credit') ||
    normalized.includes('on account') ||
    normalized.includes('due') ||
    normalized.includes('pay later') ||
    normalized.includes('account sale')
  ) {
    return '🧾 Credit';
  }
  if (
    normalized.includes('mobile') ||
    normalized.includes('wallet') ||
    normalized.includes('paynow') ||
    normalized.includes('qr')
  ) {
    return '📱 Wallet';
  }

  return formatPaymentMethodCode(raw);
};

/** True when the sale includes the given tender (cash / card / bank transfer). */
export const saleRowHasPaymentMethod = (
  row: Record<string, unknown> | null | undefined,
  method: 'cash' | 'card' | 'bank',
): boolean => {
  if (!row) return false;

  const label = formatPaymentMethodLabel(row).toLowerCase();
  if (method === 'cash') return label.includes('cash');
  if (method === 'card') return label.includes('card');
  if (method === 'bank') {
    return label.includes('bank') || label.includes('transfer');
  }
  return false;
};
