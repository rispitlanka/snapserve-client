import {
  isDraftAssignedToTable,
  resolveDraftTableId,
} from '../domain/resolve-pos-table';
import { hasKotPrintDelta } from '../domain/kot-print-storage';
import { hasKotEligibleItems } from '@/lib/print/order-line';
import { isDefaultVariantName } from '@/lib/menu/constants';
import { buildBillLoyaltyContext } from '@/lib/loyalty/compute-loyalty-points';
import type { MenuItem, MenuItemAddon, MenuItemVariant } from '../types';
import {
  VAT_PERCENT,
  type ActiveDraftOrder,
  type DiscountType,
  type POSDerived,
  type POSState,
} from './pos.types';

export const computePosBillBreakdown = (args: {
  subtotal: number;
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  serviceChargeEnabled?: boolean;
  serviceChargeType?: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue?: number;
  extraChargesAmount?: number;
  /** Delivery charge included in payable total (0 when toggle OFF or non-delivery). */
  deliveryChargeInSaleAmount?: number;
}) => {
  const roundMoney = (value: number) =>
    Math.round((value + Number.EPSILON) * 100) / 100;
  const subtotal = roundMoney(args.subtotal);
  const discountAmount = roundMoney(
    args.discountType === 'AMOUNT'
      ? Math.min(Math.max(args.discountFixedAmount, 0), subtotal)
      : (subtotal * args.discountPercent) / 100,
  );
  const taxable = roundMoney(Math.max(subtotal - discountAmount, 0));
  const vatAmount = roundMoney(taxable * (VAT_PERCENT / 100));

  let serviceChargeAmount = 0;
  if (args.serviceChargeEnabled) {
    if (args.serviceChargeType === 'FIXED') {
      serviceChargeAmount = roundMoney(args.serviceChargeValue ?? 0);
    } else {
      serviceChargeAmount = roundMoney(
        taxable * ((args.serviceChargeValue ?? 0) / 100),
      );
    }
  }

  const extraChargesAmount = roundMoney(args.extraChargesAmount ?? 0);
  const deliveryChargeInSaleAmount = roundMoney(
    Math.max(args.deliveryChargeInSaleAmount ?? 0, 0),
  );
  const total = roundMoney(
    taxable +
      vatAmount +
      serviceChargeAmount +
      extraChargesAmount +
      deliveryChargeInSaleAmount,
  );
  return {
    subtotal,
    discountAmount,
    taxable,
    vatAmount,
    serviceChargeAmount,
    extraChargesAmount,
    deliveryChargeInSaleAmount,
    total,
  };
};

export const computeDraftOrderNetTotal = (
  draft: ActiveDraftOrder,
  serviceChargeSettings: {
    serviceChargeEnabled: boolean;
    serviceChargeType: 'PERCENTAGE' | 'FIXED';
    serviceChargeValue: number;
  },
): number => {
  const lineSubtotal = draft.orderItems.reduce(
    (sum, item) => sum + computeOrderItemNetTotal(item),
    0,
  );
  const extraChargesSum = (draft.extraCharges ?? []).reduce(
    (sum, ec) => sum + ec.amount,
    0,
  );
  const deliveryChargeInSaleAmount =
    draft.orderType === 'DELIVERY' &&
    draft.includeDeliveryChargeInSale &&
    draft.deliveryChargeAmount > 0
      ? draft.deliveryChargeAmount
      : 0;
  const computed = computePosBillBreakdown({
    subtotal: lineSubtotal,
    discountType: draft.discountType,
    discountPercent: draft.discountPercent,
    discountFixedAmount: draft.discountFixedAmount,
    extraChargesAmount: extraChargesSum,
    deliveryChargeInSaleAmount,
    serviceChargeEnabled: serviceChargeSettings.serviceChargeEnabled,
    serviceChargeType: serviceChargeSettings.serviceChargeType,
    serviceChargeValue: serviceChargeSettings.serviceChargeValue,
  }).total;

  if (draft.netAmount != null && draft.netAmount > 0) {
    const looksLikeSubtotalOnly =
      Math.abs(draft.netAmount - lineSubtotal) < 0.02 &&
      computed > draft.netAmount + 0.02;
    if (looksLikeSubtotalOnly) return computed;
    return draft.netAmount;
  }

  return computed;
};

export const computeOrderItemDiscountAmount = (item: {
  price: number;
  quantity: number;
  addons?: { price: number }[];
  itemDiscountType?: 'PERCENT' | 'AMOUNT';
  itemDiscountPercent?: number;
  itemDiscountAmount?: number;
  itemDiscountQuantity?: number;
}) => {
  const safeQty = Math.max(item.quantity, 0);
  const addonsTotal = (item.addons ?? []).reduce(
    (sum, addon) => sum + Math.max(addon.price, 0),
    0,
  );
  // Base price is the unit price minus addon costs; discount applies only to the base portion
  const baseUnitPrice = Math.max(Math.max(item.price, 0) - addonsTotal, 0);
  const baseLineGross = baseUnitPrice * safeQty;
  if (baseLineGross <= 0 && item.itemDiscountType !== 'AMOUNT') return 0;
  if (item.itemDiscountType === 'AMOUNT') {
    const fixedPerUnit = Number.isFinite(item.itemDiscountAmount)
      ? Math.max(item.itemDiscountAmount ?? 0, 0)
      : 0;
    // Units that receive the fixed discount (defaults to 1 for legacy / restored lines).
    const discountUnits = Number.isFinite(item.itemDiscountQuantity)
      ? Math.max(Math.floor(item.itemDiscountQuantity ?? 0), 0)
      : 1;
    const cappedUnits = Math.min(discountUnits, safeQty);
    const fixedTotal = fixedPerUnit * cappedUnits;
    // AMOUNT discount is capped at the full line gross (base + addons) to prevent over-discounting
    const fullLineGross = Math.max(item.price, 0) * safeQty;
    return Math.min(fixedTotal, fullLineGross);
  }
  const pct = Number.isFinite(item.itemDiscountPercent)
    ? Math.min(Math.max(item.itemDiscountPercent ?? 0, 0), 100)
    : 0;
  // PERCENT discount applies only on the base line gross (without addons)
  return (baseLineGross * pct) / 100;
};

export const computeOrderItemNetTotal = (item: {
  price: number;
  quantity: number;
  addons?: { price: number }[];
  itemDiscountType?: 'PERCENT' | 'AMOUNT';
  itemDiscountPercent?: number;
  itemDiscountAmount?: number;
  itemDiscountQuantity?: number;
}) => {
  const roundMoney = (value: number) =>
    Math.round((value + Number.EPSILON) * 100) / 100;
  const lineGross = roundMoney(
    Math.max(item.price, 0) * Math.max(item.quantity, 0),
  );
  const discount = roundMoney(computeOrderItemDiscountAmount(item));
  return roundMoney(Math.max(lineGross - discount, 0));
};

export const getSelectedVariant = (
  item: MenuItem,
  variantId?: string,
): MenuItemVariant | null => {
  const variants = item.variants ?? [];
  if (!variants.length) return null;
  if (variantId) {
    const byId = variants.find((variant) => variant.id === variantId);
    if (byId) return byId;
  }
  return (
    variants.find(
      (variant) => variant.isDefault || isDefaultVariantName(variant.name),
    ) ?? variants[0]
  );
};

export const derivePOSState = (state: POSState): POSDerived => {
  const categoryIcons = new Map<string, string | undefined>();
  for (const item of state.menuItems) {
    if (
      !categoryIcons.has(item.category) ||
      !categoryIcons.get(item.category)
    ) {
      categoryIcons.set(item.category, item.categoryIconUrl);
    }
  }
  const categories = [
    { name: 'All' },
    ...Array.from(categoryIcons.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, iconUrl]) => ({ name, iconUrl })),
  ];
  const selectedTableName =
    state.tables.find((table) => table.id === state.selectedTable)?.name ?? '';

  const resolvedRegisterId = (() => {
    const directRegisterId = state.sessionRegisterId.trim();
    if (directRegisterId) return directRegisterId;

    const registerName = state.sessionRegisterName.trim();
    if (registerName) {
      const byTable = state.tables.find((table) => table.name === registerName);
      if (byTable) return byTable.id;
      const byTerminal = state.registerCatalog.find(
        (register) => register.name === registerName,
      );
      if (byTerminal) return byTerminal.id;
    }
    if (state.selectedTable) return state.selectedTable;
    return '';
  })();

  const registerDisplayLabel = (() => {
    const id = resolvedRegisterId.trim();
    if (!id) return '';
    const fromCatalog = state.registerCatalog
      .find((register) => register.id === id)
      ?.name?.trim();
    if (fromCatalog) return fromCatalog;
    const hint = state.sessionRegisterName.trim();
    if (hint && hint !== id) return hint;
    return id;
  })();

  const activeOrder =
    state.activeOrders.find((order) => order.id === state.activeOrderId) ??
    null;
  const hasContent = (order: ActiveDraftOrder) =>
    order.orderItems.length > 0 || Boolean(order.backendOrderId?.trim());

  const isDineInWithContent = (order: ActiveDraftOrder) =>
    order.orderType === 'DINEIN' && hasContent(order);

  const deliveryOrders = state.activeOrders.filter(
    (order) => order.orderType === 'DELIVERY' && hasContent(order),
  );
  const takeawayOrders = state.activeOrders.filter(
    (order) => order.orderType === 'TAKEAWAY' && hasContent(order),
  );
  const unassignedDineInOrders = state.activeOrders.filter(
    (order) =>
      isDineInWithContent(order) &&
      !isDraftAssignedToTable(order, state.tables),
  );
  const q = state.searchQuery.trim().toLowerCase();
  const filteredItems = state.menuItems
    .filter((item) => {
      const categoryMatch =
        state.selectedCategory === 'All' ||
        item.category === state.selectedCategory;
      const searchMatch = !q || item.name.toLowerCase().includes(q);
      return categoryMatch && searchMatch;
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const customerQ = state.customerSearch.trim().toLowerCase();
  const filteredCustomers = !customerQ
    ? state.customers
    : state.customers.filter((c) =>
        `${c.name} ${c.mobileNumber} ${c.address ?? ''}`
          .toLowerCase()
          .includes(customerQ),
      );

  const isDineInActive = (order: ActiveDraftOrder) =>
    isDineInWithContent(order) && isDraftAssignedToTable(order, state.tables);

  const dineInOrdersByTableId = new Map<string, ActiveDraftOrder>();
  for (const order of state.activeOrders) {
    if (!isDineInActive(order)) continue;
    const tableId = resolveDraftTableId(order, state.tables);
    if (!tableId) continue;
    dineInOrdersByTableId.set(tableId, order);
  }

  const occupiedDineInTableIds = new Set(dineInOrdersByTableId.keys());
  const dineInOpenOrdersCount =
    state.activeOrders.filter(isDineInWithContent).length;
  const deliveryOpenOrdersCount = deliveryOrders.length;
  const takeawayOpenOrdersCount = takeawayOrders.length;

  const rawSubtotal = state.orderItems.reduce(
    (sum, item) => sum + computeOrderItemNetTotal(item),
    0,
  );
  const extraChargesSum = (state.extraCharges ?? []).reduce(
    (sum, ec) => sum + ec.amount,
    0,
  );
  const deliveryChargeAmount =
    state.orderType === 'DELIVERY' && state.deliveryChargeAmount > 0
      ? state.deliveryChargeAmount
      : 0;
  const includeDeliveryChargeInSale =
    state.orderType === 'DELIVERY' ? state.includeDeliveryChargeInSale : false;
  const deliveryChargeInSaleAmount =
    includeDeliveryChargeInSale && deliveryChargeAmount > 0
      ? deliveryChargeAmount
      : 0;
  const {
    subtotal,
    discountAmount,
    taxable,
    vatAmount,
    serviceChargeAmount,
    extraChargesAmount,
    total,
  } = computePosBillBreakdown({
    subtotal: rawSubtotal,
    discountType: state.discountType,
    discountPercent: state.discountPercent,
    discountFixedAmount: state.discountFixedAmount,
    serviceChargeEnabled: state.serviceChargeEnabled,
    serviceChargeType: state.serviceChargeType,
    serviceChargeValue: state.serviceChargeValue,
    extraChargesAmount: extraChargesSum,
    deliveryChargeInSaleAmount,
  });

  const selectedVariant = state.selectedMenuItem
    ? getSelectedVariant(state.selectedMenuItem, state.selectedVariantId)
    : null;
  const selectedAddons: MenuItemAddon[] = state.selectedMenuItem
    ? (state.selectedMenuItem.addons ?? []).filter((addon) =>
        state.selectedAddonIds.includes(addon.id),
      )
    : [];
  const baseItemPrice =
    selectedVariant?.price ?? state.selectedMenuItem?.price ?? 0;
  const selectedAddonsTotal = selectedAddons.reduce(
    (sum, addon) => sum + addon.price,
    0,
  );
  const customizedItemPrice = baseItemPrice + selectedAddonsTotal;

  const loyaltyContext = buildBillLoyaltyContext({
    settings: {
      loyaltyEnabled: state.loyaltyEnabled,
      loyaltyMargin: state.loyaltyMargin,
      loyaltyPercentage: state.loyaltyPercentage,
    },
    orderTotal: total,
    customerId: state.selectedCustomer?.id,
    customerLoyaltyPoints: state.selectedCustomer?.loyaltyPoints,
  });

  return {
    categories,
    selectedTableName,
    resolvedRegisterId,
    registerDisplayLabel,
    activeOrder,
    deliveryOrders,
    takeawayOrders,
    unassignedDineInOrders,
    filteredItems,
    filteredCustomers,
    occupiedDineInTableIds,
    dineInOrdersByTableId,
    dineInOpenOrdersCount,
    deliveryOpenOrdersCount,
    takeawayOpenOrdersCount,
    subtotal,
    discountType: state.discountType,
    discountPercent: state.discountPercent,
    discountFixedAmount: state.discountFixedAmount,
    discountAmount,
    taxable,
    vatAmount,
    serviceChargeAmount,
    extraChargesAmount,
    deliveryChargeAmount,
    deliveryChargeInSaleAmount,
    includeDeliveryChargeInSale,
    total,
    earnedLoyaltyPoints: loyaltyContext.earnedPoints,
    totalLoyaltyPoints: loyaltyContext.totalLoyaltyPoints,
    showLoyaltyPoints: loyaltyContext.showLoyaltyPoints,
    selectedVariant,
    selectedAddons,
    baseItemPrice,
    selectedAddonsTotal,
    customizedItemPrice,
    canPrintKOT: (() => {
      if (!hasKotEligibleItems(state.orderItems)) return false;
      const backendOrderId = activeOrder?.backendOrderId?.trim() ?? '';
      if (!backendOrderId) {
        return state.orderItems.some((item) => item.kotEnabled !== false);
      }
      return (
        hasKotPrintDelta(backendOrderId, state.orderItems) ||
        state.orderItems.some(
          (item) =>
            item.kotEnabled !== false && !item.serverOrderLineId?.trim(),
        )
      );
    })(),
  };
};
