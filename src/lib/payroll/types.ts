import type { AdvanceSource } from '@/lib/advances/types';
import type { PayType } from '@/lib/employees/types';

export type PayrollRunStatus = 'DRAFT' | 'FINALIZED' | 'PAID';

export type PayrollRunSummary = {
  id: string;
  periodMonth: string;
  status: PayrollRunStatus;
  totalGross: number;
  totalNet: number;
  totalEmployerEpf: number;
  totalEtf: number;
  employeeCount: number;
  paidCount: number;
  finalizedAt: string | null;
  epfEtfPaidAt: string | null;
};

export type PayslipLine = {
  key: string;
  label: string;
  /** Signed: deductions are negative. */
  amount: number;
  kind: 'earning' | 'deduction' | 'info';
};

export type PayslipBreakdown = {
  lines: PayslipLine[];
  warnings: string[];
  blockers: string[];
  advanceDue: number;
  advanceCarriedForward: number;
  epfBase: number;
  attendance: Record<string, number>;
  employedDays: number;
  daysInMonth: number;
  unmarkedDates: string[];
  /** Admin override of the recovery; null = automatic. */
  recoveryOverride: number | null;
};

export type PayslipEmployee = {
  id: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  payType: PayType;
  epfEnabled: boolean;
  epfNumber: string | null;
  bankName: string | null;
  bankAccountNo: string | null;
};

export type Payslip = {
  id: string;
  employeeId: string;
  employee: PayslipEmployee;
  periodMonth: string;
  payType: PayType;
  basicRate: number;
  daysPresent: number;
  daysAbsent: number;
  otHours: number;
  basicEarned: number;
  noPayDeduction: number;
  otPay: number;
  additions: number;
  gross: number;
  epfEmployee: number;
  epfEmployer: number;
  etf: number;
  advanceRecovery: number;
  otherDeductions: number;
  net: number;
  note: string | null;
  paidAt: string | null;
  paidSource: AdvanceSource | null;
  breakdown: PayslipBreakdown;
};

export type RestaurantHeader = {
  name: string;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  mobileNumber: string | null;
  logoUrl: string | null;
};

export type PayrollRun = {
  id: string;
  periodMonth: string;
  status: PayrollRunStatus;
  totalGross: number;
  totalNet: number;
  totalEmployerEpf: number;
  totalEtf: number;
  totalEmployeeEpf: number;
  epfEtfTotal: number;
  finalizedAt: string | null;
  epfEtfPaidAt: string | null;
  updatedAt: string;
  paidCount: number;
  /** Draft only: data changed since it was generated. */
  stale: boolean;
  monthEnded: boolean;
  /** Reasons finalize is refused right now. */
  blockers: string[];
  canFinalize: boolean;
  payslips: Payslip[];
  restaurant: RestaurantHeader;
};

export type PayrollAdjustment = {
  id: string;
  employee: { id: string; fullName: string; employeeCode: string };
  periodMonth: string;
  kind: 'ADDITION' | 'DEDUCTION';
  label: string;
  amount: number;
  epfLiable: boolean;
  payrollRunId: string | null;
};

export type PayrollSettings = {
  workingDaysPerMonth: number;
  hoursPerDay: number;
  otMultiplier: number;
  otEpfLiable: boolean;
  epfEmployeeRate: number;
  epfEmployerRate: number;
  etfRate: number;
};
