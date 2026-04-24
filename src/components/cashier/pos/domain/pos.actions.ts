import type { MenuItem, MenuItemAddon, MenuItemVariant, OrderItem } from "../types";
import { createIdempotencyKey, type ActiveDraftOrder } from "../state/pos.types";

const getSignature = (menuItemId: string, variantId: string, addonIds: string[]) =>
  `${menuItemId}::${variantId}::${addonIds.sort().join(",")}`;

export const addItemToOrder = (
  prev: OrderItem[],
  item: MenuItem,
  variant: MenuItemVariant | null,
  addons: MenuItemAddon[]
): OrderItem[] => {
  const variantId = variant?.id || "";
  const sortedAddonIds = addons.map((addon) => addon.id).sort();
  const signature = getSignature(item.id, variantId, sortedAddonIds);
  const existing = prev.find(
    (row) => getSignature(row.menuItemId, row.variantId || "", (row.addons ?? []).map((addon) => addon.id)) === signature
  );
  const unitPrice = (variant?.price ?? item.price) + addons.reduce((sum, addon) => sum + addon.price, 0);

  return existing
    ? prev.map((row) => (row.lineId === existing.lineId ? { ...row, quantity: row.quantity + 1 } : row))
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
          quantity: 1,
        },
      ];
};

export const updateOrderQty = (prev: OrderItem[], lineId: string, delta: number): OrderItem[] =>
  prev
    .map((row) => (row.lineId === lineId ? { ...row, quantity: Math.max(0, row.quantity + delta) } : row))
    .filter((row) => row.quantity > 0);

export const updateOrderItemPrice = (prev: OrderItem[], lineId: string, nextPrice: number): OrderItem[] => {
  const safePrice = Number.isFinite(nextPrice) ? Math.max(0, nextPrice) : 0;
  return prev.map((row) => (row.lineId === lineId ? { ...row, price: safePrice } : row));
};

export const createFreshDraft = (label: string): ActiveDraftOrder => ({
  id: `draft-${Date.now()}`,
  idempotencyKey: createIdempotencyKey(),
  label,
  orderType: "DINEIN",
  selectedTable: "",
  selectedWaiterId: "",
  selectedCustomer: null,
  orderItems: [],
  discountType: "PERCENT",
  discountPercent: 0,
  discountFixedAmount: 0,
  discountInput: "",
});
