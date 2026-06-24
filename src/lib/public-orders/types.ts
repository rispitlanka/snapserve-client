export type PublicOrderLineAddon = {
  id: string;
  name: string;
  price: number;
};

export type PublicOrderLine = {
  id: string;
  publicOrderId: string;
  menuItemId: string;
  menuItemName: string;
  variantId: string;
  variantName: string;
  unitPrice: number;
  quantity: number;
  addons: PublicOrderLineAddon[];
};

export type PublicOrder = {
  id: string;
  restaurantId: string;
  saleType: string;
  customerName: string;
  customerMobile: string;
  deliveryAddress: string | null;
  status: string;
  totalAmount: number;
  remarks: string | null;
  createdAt: string;
  updatedAt: string;
  lines: PublicOrderLine[];
};
