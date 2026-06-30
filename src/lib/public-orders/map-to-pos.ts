import type { OrderType } from '@/components/cashier/pos/state/pos.types';
import type { OrderItem } from '@/components/cashier/pos/types';
import type { PublicOrder } from './types';

export const resolvePublicOrderType = (saleType: string): OrderType => {
  const raw = saleType.trim().toUpperCase();
  if (raw.includes('DINE')) return 'DINEIN';
  if (raw.includes('DELIVERY') || raw.includes('ONLINE')) return 'DELIVERY';
  return 'TAKEAWAY';
};

export const mapPublicOrderLinesToPosItems = (
  order: PublicOrder,
): OrderItem[] =>
  order.lines.map((line, index) => {
    const addons = line.addons.map((addon) => ({
      id: addon.id,
      name: addon.name,
      price: addon.price,
    }));
    const addonTotal = addons.reduce((sum, addon) => sum + addon.price, 0);

    return {
      id: line.menuItemId,
      menuItemId: line.menuItemId,
      lineId: `public-${order.id}-${line.id || index + 1}`,
      name: line.menuItemName,
      category: 'General',
      price: Math.max(0, line.unitPrice + addonTotal),
      quantity: line.quantity,
      variantId: line.variantId || undefined,
      variantName: line.variantName || undefined,
      addons,
      kotEnabled: true,
      kotPrinted: false,
    } satisfies OrderItem;
  });

export type PublicOrderPosImport = {
  publicOrderId: string;
  orderType: OrderType;
  customerName: string;
  customerMobile: string;
  deliveryAddress: string;
  remarks: string;
  orderItems: OrderItem[];
  label: string;
};

export const buildPublicOrderPosImport = (
  order: PublicOrder,
): PublicOrderPosImport => ({
  publicOrderId: order.id,
  orderType: resolvePublicOrderType(order.saleType),
  customerName: order.customerName,
  customerMobile: order.customerMobile.replace(/\D/g, ''),
  deliveryAddress: order.deliveryAddress?.trim() ?? '',
  remarks: order.remarks?.trim() ?? '',
  orderItems: mapPublicOrderLinesToPosItems(order),
  label: `Public ${order.customerName || order.id.slice(-4)}`,
});
