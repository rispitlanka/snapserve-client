export type LoyaltyProgramSettings = {
  loyaltyEnabled: boolean;
  loyaltyMargin: number;
  loyaltyPercentage: number;
};

/** Points earned on a bill when loyalty is enabled and total meets the margin threshold. */
export const computeLoyaltyEarnedPoints = (
  orderTotal: number,
  settings: LoyaltyProgramSettings,
): number => {
  if (!settings.loyaltyEnabled) return 0;

  const total = Math.max(0, orderTotal);
  const margin = Math.max(0, settings.loyaltyMargin);
  const percentage = Math.max(0, settings.loyaltyPercentage);

  if (percentage <= 0 || total < margin) return 0;

  return Math.floor((total * percentage) / 100);
};

export type BillLoyaltyContext = {
  loyaltyEnabled: boolean;
  earnedPoints: number;
  totalLoyaltyPoints: number;
  showLoyaltyPoints: boolean;
};

export const buildBillLoyaltyContext = (args: {
  settings: LoyaltyProgramSettings;
  orderTotal: number;
  customerId?: string;
  customerLoyaltyPoints?: number;
  earnedPointsOverride?: number;
  totalLoyaltyPointsOverride?: number;
}): BillLoyaltyContext => {
  const earnedPoints =
    args.earnedPointsOverride ??
    computeLoyaltyEarnedPoints(args.orderTotal, args.settings);
  const currentBalance = Math.max(0, args.customerLoyaltyPoints ?? 0);
  const totalLoyaltyPoints =
    args.totalLoyaltyPointsOverride ??
    currentBalance + (args.earnedPointsOverride == null ? earnedPoints : 0);

  const hasCustomer = Boolean(args.customerId?.trim());
  const showLoyaltyPoints =
    args.settings.loyaltyEnabled &&
    hasCustomer &&
    (earnedPoints > 0 || totalLoyaltyPoints > 0);

  return {
    loyaltyEnabled: args.settings.loyaltyEnabled,
    earnedPoints,
    totalLoyaltyPoints,
    showLoyaltyPoints,
  };
};
