export {
  createAdjustment,
  deleteAdjustment,
  deleteDraftRun,
  finalizePayrollRun,
  generatePayrollRun,
  getPayrollRun,
  getPayrollSettings,
  listAdjustments,
  listPayrollRuns,
  markEpfEtfPaid,
  payPayslips,
  updateDraftPayslip,
  updatePayrollSettings,
} from './api';
export { printPayslips } from './print';
export type * from './types';

import type { PayrollRunStatus } from './types';

export const RUN_STATUS_LABELS: Record<PayrollRunStatus, string> = {
  DRAFT: 'Draft',
  FINALIZED: 'Finalized',
  PAID: 'Paid',
};

export const RUN_STATUS_BADGE: Record<
  PayrollRunStatus,
  'warning' | 'info' | 'success'
> = {
  DRAFT: 'warning',
  FINALIZED: 'info',
  PAID: 'success',
};
