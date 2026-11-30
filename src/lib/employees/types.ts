export type PayType = 'MONTHLY' | 'DAILY' | 'HOURLY';
export type EmploymentType = 'PERMANENT' | 'CONTRACT' | 'CASUAL';
export type EmployeeStatus = 'ACTIVE' | 'RESIGNED' | 'TERMINATED';
export type AttendanceStatus =
  | 'PRESENT'
  | 'ABSENT'
  | 'HALF_DAY'
  | 'PAID_LEAVE'
  | 'UNPAID_LEAVE'
  | 'DAY_OFF'
  | 'HOLIDAY';

/** A staff record. Employees never log in; this is not a User. */
export type Employee = {
  id: string;
  employeeCode: string;
  fullName: string;
  designation: string;
  employmentType: EmploymentType;
  /** "YYYY-MM-DD" */
  joinDate: string;
  /** "YYYY-MM-DD" or null while employed */
  leaveDate: string | null;
  status: EmployeeStatus;
  payType: PayType;
  basicRate: number;
  epfEnabled: boolean;
  epfNumber: string | null;
  nic: string | null;
  phone: string | null;
  address: string | null;
  photoUrl: string | null;
  bankName: string | null;
  bankAccountNo: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type EmployeeListRow = Employee & { advanceBalance: number };

export type EmployeeWithWarnings = Employee & { warnings: string[] };

/** Body for create; for update every field is optional. */
export type EmployeePayload = {
  fullName: string;
  designation: string;
  employmentType: EmploymentType;
  joinDate: string;
  payType: PayType;
  basicRate: number;
  epfEnabled: boolean;
  epfNumber: string | null;
  nic: string | null;
  phone: string | null;
  address: string | null;
  bankName: string | null;
  bankAccountNo: string | null;
  emergencyName: string | null;
  emergencyPhone: string | null;
  notes: string | null;
};

export type ResignPayload = {
  leaveDate: string;
  status: 'RESIGNED' | 'TERMINATED';
  reason?: string;
};

export type EmployeeAdvanceSummary = {
  id: string;
  date: string;
  amount: number;
  recoveredAmount: number;
  balance: number;
  reason: string | null;
  source: string;
  recoveryMode: string;
};

export type EmployeePayslipSummary = {
  id: string;
  payrollRunId: string;
  periodMonth: string;
  gross: number;
  net: number;
  paidAt: string | null;
  paidSource: string | null;
};

export type EmployeeSummary = {
  employee: Employee;
  warnings: string[];
  attendance: {
    periodMonth: string;
    totals: Record<AttendanceStatus, number>;
    otHours: number;
  };
  advances: EmployeeAdvanceSummary[];
  advanceBalance: number;
  payslips: EmployeePayslipSummary[];
};

export type ListEmployeesFilters = {
  status?: EmployeeStatus | '';
  designation?: string;
  q?: string;
};
