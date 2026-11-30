import { ADVANCE_SOURCE_LABELS } from '@/lib/advances';
import { formatMonthLabel } from '@/lib/attendance';
import { formatPayRate } from '@/lib/employees';
import { openPrintWindow } from '@/lib/print/openPrintWindow';
import { renderPrintTemplate } from '@/lib/print-templates/engine';
import { formatPrintDateTime } from '@/lib/print-templates/format-print-datetime';
import type { Payslip, RestaurantHeader } from './types';

const TEMPLATE_URL = '/templates/payslip_temp.html';
let templateCache: string | null = null;

const loadTemplate = async (): Promise<string> => {
  if (templateCache) return templateCache;
  const response = await fetch(TEMPLATE_URL, { cache: 'no-cache' });
  if (!response.ok)
    throw new Error('The payslip template could not be loaded.');
  templateCache = await response.text();
  return templateCache;
};

/**
 * Lines that reduce basic pay. They sit in the Earnings column (as negative
 * amounts) so that column adds up to gross; everything else marked as a
 * deduction (EPF, fines, advance recovery) goes under Deductions.
 */
const REDUCES_BASIC = new Set(['noPay', 'notEmployed']);

const payslipContext = (p: Payslip) => {
  const lines = p.breakdown.lines;
  const earnings = lines
    .filter((l) => l.kind === 'earning' || REDUCES_BASIC.has(l.key))
    .map((l) => ({ label: l.label, amount: l.amount }));
  const deductions = lines
    .filter((l) => l.kind === 'deduction' && !REDUCES_BASIC.has(l.key))
    .map((l) => ({ label: l.label, amount: Math.abs(l.amount) }));
  const employerLines = lines
    .filter((l) => l.key === 'epfEmployer' || l.key === 'etf')
    .map((l) => ({ label: l.label, amount: l.amount }));

  return {
    employeeName: p.employee.fullName,
    employeeCode: p.employee.employeeCode,
    designation: p.employee.designation,
    rateLabel: formatPayRate(p.basicRate, p.payType),
    epfNumber: p.employee.epfEnabled ? p.employee.epfNumber : null,
    bank: [p.employee.bankName, p.employee.bankAccountNo]
      .filter(Boolean)
      .join(' · '),
    daysPresent: p.daysPresent,
    daysAbsent: p.daysAbsent,
    otHours: p.otHours || null,
    paidLeave: p.breakdown.attendance.PAID_LEAVE || null,
    earnings,
    gross: p.gross,
    deductions,
    totalDeductions: p.epfEmployee + p.otherDeductions + p.advanceRecovery,
    net: p.net,
    employerLines,
    carriedForward: p.breakdown.advanceCarriedForward || null,
    note: p.note,
    paidLabel: p.paidAt
      ? `Paid ${formatPrintDateTime(p.paidAt)}${p.paidSource ? ` · ${ADVANCE_SOURCE_LABELS[p.paidSource]}` : ''}`
      : 'Not paid yet',
  };
};

/** Prints one or more payslips, one page each, in the sandboxed print frame. */
export const printPayslips = async (
  payslips: Payslip[],
  restaurant: RestaurantHeader,
  periodMonth: string,
): Promise<void> => {
  if (payslips.length === 0) throw new Error('Nothing to print.');
  const template = await loadTemplate();
  const html = renderPrintTemplate(template, {
    periodLabel: formatMonthLabel(periodMonth),
    generatedAt: formatPrintDateTime(new Date().toISOString()),
    restaurant: {
      name: restaurant.name,
      logoUrl: restaurant.logoUrl,
      phone: restaurant.mobileNumber,
      address: [
        restaurant.addressLine1,
        restaurant.addressLine2,
        restaurant.city,
      ]
        .filter(Boolean)
        .join(', '),
    },
    payslips: payslips.map(payslipContext),
  });
  openPrintWindow(
    html,
    payslips.length === 1
      ? `Payslip ${payslips[0].employee.fullName}`
      : `Payslips ${periodMonth}`,
  );
};
