import { getAddonSignaturePart } from './item-configuration';
import {
  createIdempotencyKey,
  type ActiveDraftOrder,
} from '../state/pos.types';
import type {
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  OrderItem,
} from '../types';

const getSignature = (
  menuItemId: string,
  variantId: string,
  addons: MenuItemAddon[],
) => `${menuItemId}::${variantId}::${getAddonSignaturePart(addons)}`;

export const addItemToOrder = (
  prev: OrderItem[],
  item: MenuItem,
  variant: MenuItemVariant | null,
  addons: MenuItemAddon[],
  quantity: number = 1,
  itemDiscountType: 'PERCENT' | 'AMOUNT' = 'PERCENT',
  itemDiscountPercent: number = 0,
  itemDiscountAmount: number = 0,
  notes: string = '',
): OrderItem[] => {
  const variantId = variant?.id || '';
  const signature = getSignature(item.id, variantId, addons);
  const existing = prev.find(
    (row) =>
      getSignature(row.menuItemId, row.variantId || '', row.addons ?? []) ===
      signature,
  );
  const unitPrice =
    (variant?.price ?? item.price) +
    addons.reduce((sum, addon) => sum + addon.price, 0);

  return existing
    ? prev.map((row) =>
        row.lineId === existing.lineId
          ? { ...row, quantity: row.quantity + quantity, kotPrinted: false }
          : row,
      )
    : [
        ...prev,
        {
          ...item,
          lineId: `${signature}::${Date.now()}`,
          menuItemId: item.id,
          variantId: variant?.id,
          variantName: variant?.name,
          addons,
          price: unitPrice,
          quantity,
          itemDiscountType,
          itemDiscountPercent,
          itemDiscountAmount,
          notes: notes.trim() || undefined,
          kotEnabled: item.kotEnabled !== false,
          kotPrinted: false,
        },
      ];
};

export const addItemConfigurationsToOrder = (
  prev: OrderItem[],
  item: MenuItem,
  configs: Array<{
    variant: MenuItemVariant | null;
    addons: MenuItemAddon[];
    quantity: number;
    notes?: string;
  }>,
): OrderItem[] =>
  configs.reduce(
    (rows, config) =>
      addItemToOrder(
        rows,
        item,
        config.variant,
        config.addons,
        config.quantity,
        'PERCENT',
        0,
        0,
        config.notes ?? '',
      ),
    prev,
  );

export const applyItemDiscounts = (
  prev: OrderItem[],
  lineIds: string[],
  discountType: 'PERCENT' | 'AMOUNT',
  value: number,
  discountQuantity = 1,
): OrderItem[] => {
  const targetIds = new Set(lineIds);
  const safePercent = Math.min(Math.max(value, 0), 100);
  const safeAmount = Math.max(value, 0);
  const requestedUnits = Math.max(1, Math.floor(discountQuantity) || 1);
  return prev.map((row) => {
    if (!targetIds.has(row.lineId)) return row;
    if (discountType === 'PERCENT') {
      return {
        ...row,
        itemDiscountType: 'PERCENT' as const,
        itemDiscountPercent: safePercent,
        itemDiscountAmount: 0,
        itemDiscountQuantity: undefined,
      };
    }
    return {
      ...row,
      itemDiscountType: 'AMOUNT' as const,
      itemDiscountPercent: 0,
      itemDiscountAmount: safeAmount,
      itemDiscountQuantity: Math.min(requestedUnits, Math.max(row.quantity, 0)),
    };
  });
};

export const updateOrderQty = (
  prev: OrderItem[],
  lineId: string,
  delta: number,
): OrderItem[] =>
  prev
    .map((row) => {
      if (row.lineId !== lineId) return row;
      const nextQty = Math.max(0, row.quantity + delta);
      const nextDiscountQty =
        row.itemDiscountType === 'AMOUNT' &&
        Number.isFinite(row.itemDiscountQuantity)
          ? Math.min(Math.max(row.itemDiscountQuantity ?? 0, 0), nextQty)
          : row.itemDiscountQuantity;
      return {
        ...row,
        quantity: nextQty,
        itemDiscountQuantity: nextDiscountQty,
        ...(delta > 0 ? { kotPrinted: false } : {}),
      };
    })
    .filter((row) => row.quantity > 0);

export const updateOrderItemPrice = (
  prev: OrderItem[],
  lineId: string,
  nextPrice: number,
): OrderItem[] => {
  const safePrice = Number.isFinite(nextPrice) ? Math.max(0, nextPrice) : 0;
  return prev.map((row) =>
    row.lineId === lineId ? { ...row, price: safePrice } : row,
  );
};

export const updateOrderItemDetails = (
  prev: OrderItem[],
  lineId: string,
  next: {
    quantity: number;
    price: number;
    itemDiscountType: 'PERCENT' | 'AMOUNT';
    itemDiscountPercent: number;
    itemDiscountAmount: number;
    itemDiscountQuantity?: number;
  },
): OrderItem[] => {
  const safeQty = Number.isFinite(next.quantity)
    ? Math.max(1, Math.floor(next.quantity))
    : 1;
  const safePrice = Number.isFinite(next.price) ? Math.max(0, next.price) : 0;
  const safeDiscountPercent = Number.isFinite(next.itemDiscountPercent)
    ? Math.min(Math.max(next.itemDiscountPercent, 0), 100)
    : 0;
  const safeDiscountAmount = Number.isFinite(next.itemDiscountAmount)
    ? Math.max(next.itemDiscountAmount, 0)
    : 0;
  const safeDiscountQuantity =
    next.itemDiscountType === 'AMOUNT'
      ? Math.min(
          Math.max(
            Number.isFinite(next.itemDiscountQuantity)
              ? Math.floor(next.itemDiscountQuantity ?? 1)
              : 1,
            1,
          ),
          safeQty,
        )
      : undefined;
  return prev.map((row) =>
    row.lineId === lineId
      ? {
          ...row,
          quantity: safeQty,
          price: safePrice,
          itemDiscountType: next.itemDiscountType,
          itemDiscountPercent: safeDiscountPercent,
          itemDiscountAmount: safeDiscountAmount,
          itemDiscountQuantity: safeDiscountQuantity,
        }
      : row,
  );
};

export const createFreshDraft = (label: string): ActiveDraftOrder => ({
  id: `draft-${Date.now()}`,
  idempotencyKey: createIdempotencyKey(),
  label,
  orderType: 'DINEIN',
  selectedTable: '',
  selectedWaiterId: '',
  selectedCustomer: null,
  deliveryCustomerName: '',
  deliveryCustomerMobile: '',
  deliveryAddress: '',
  deliveryZoneId: '',
  deliveryZoneName: '',
  deliveryChargeAmount: 0,
  includeDeliveryChargeInSale: true,
  orderItems: [],
  discountType: 'PERCENT',
  discountPercent: 0,
  discountFixedAmount: 0,
  discountInput: '',
  discountReason: '',
  extraCharges: [],
});
