export type MenuRecord = Record<string, unknown>;
export type CustomerRecord = Record<string, unknown>;

export interface MenuItem {
  id: string;
  name: string;
  category: string;
  price: number;
  imageUrl?: string;
}

export interface OrderItem extends MenuItem {
  quantity: number;
}

export interface CustomerChoice {
  id: string;
  name: string;
  mobileNumber: string;
}
