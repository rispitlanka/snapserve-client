import type { Register } from '@/lib/auth';
import type {
  CustomerChoice,
  MenuItem,
  MenuItemAddon,
  MenuItemVariant,
  OrderItem,
} from '../types';

export type OrderType = 'DINEIN' | 'TAKEAWAY' | 'DELIVERY';
export type PaymentMethod = 'CASH' | 'CARD' | 'BANK_TRANSFER' | 'CREDIT';
export type SplitPaymentLine = { method: PaymentMethod; amount: number };
export type TableStatus = 'AVAILABLE' | 'OCCUPIED' | 'INACTIVE';
export type DiscountType = 'PERCENT' | 'AMOUNT';
export type DefaultBillPrintType = 'HARDCOPY' | 'SOFTCOPY' | 'ASK_EVERY_TIME';

export type PosTable = { id: string; name: string; status: TableStatus };
export type WaiterOption = { id: string; name: string };

export type ActiveDraftOrder = {
  id: string;
  /** Server order id after KOT / pending bill create; finalize payment with PATCH on this id. */
  backendOrderId?: string;
  idempotencyKey: string;
  label: string;
  orderType: OrderType;
  selectedTable: string;
  selectedWaiterId: string;
  selectedCustomer: CustomerChoice | null;
  deliveryCustomerName: string;
  deliveryCustomerMobile: string;
  deliveryAddress: string;
  /** Selected delivery zone (delivery orders only). */
  deliveryZoneId: string;
  deliveryZoneName: string;
  deliveryChargeAmount: number;
  /** When true, delivery charge is included in sale total/payment. */
  includeDeliveryChargeInSale: boolean;
  orderItems: OrderItem[];
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountInput: string;
  discountReason: string;
  publicOrderId?: string;
  extraCharges: { reason: string; amount: number }[];
  invoiceId?: string;
  /** Cashier note from Submit; stored locally only (see order-descriptions.ts). */
  description?: string;
  netAmount?: number;
  serviceChargeEnabled?: boolean;
  serviceChargeType?: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue?: number;
};

export type POSState = {
  businessId: string;
  restaurantName: string;
  menuItems: MenuItem[];
  customers: CustomerChoice[];
  selectedCategory: string;
  orderType: OrderType;
  selectedTable: string;
  selectedWaiterId: string;
  selectedCustomer: CustomerChoice | null;
  deliveryCustomerName: string;
  deliveryCustomerMobile: string;
  deliveryAddress: string;
  deliveryZoneId: string;
  deliveryZoneName: string;
  deliveryChargeAmount: number;
  includeDeliveryChargeInSale: boolean;
  /** Catalog of restaurant delivery zones for POS selection. */
  deliveryZones: Array<{ id: string; name: string; deliveryAmount: number }>;
  orderItems: OrderItem[];
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountInput: string;
  discountReason: string;
  searchQuery: string;
  customerSearch: string;
  isCustomerModalOpen: boolean;
  isTableModalOpen: boolean;
  isOrdersModalOpen: boolean;
  isDiscountModalOpen: boolean;
  isPaymentModalOpen: boolean;
  isReceiptPreviewModalOpen: boolean;
  receiptPreviewKind: 'bill' | 'kot';
  receiptPreviewHtml: string;
  isItemOptionsModalOpen: boolean;
  selectedMenuItem: MenuItem | null;
  selectedVariantId: string;
  selectedAddonIds: string[];
  editingItemLineId: string;
  editQuantity: number;
  editDiscountType: DiscountType;
  editDiscountPercent: number;
  editDiscountAmount: number;
  isSubmitting: boolean;
  isItemsLoading: boolean;
  itemsError: string;
  tables: PosTable[];
  waiters: WaiterOption[];
  isTablesLoading: boolean;
  tablesError: string;
  isCustomersLoading: boolean;
  customersError: string;
  waitersError: string;
  sessionRegisterName: string;
  sessionRegisterId: string;
  registerCatalog: Register[];
  imagePreviewOnPosScreen: boolean;
  brandColor: string | null;
  serviceChargeEnabled: boolean;
  serviceChargeType: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue: number;
  loyaltyEnabled: boolean;
  loyaltyMargin: number;
  loyaltyPercentage: number;
  defaultBillPrintType: DefaultBillPrintType;
  extraCharges: { reason: string; amount: number }[];
  isExtraChargeModalOpen: boolean;
  isHydrated: boolean;
  finalizeState: 'DRAFT' | 'FINALIZING' | 'FINALIZED' | 'FAILED';
  activeOrders: ActiveDraftOrder[];
  activeOrderId: string;
};

export const createIdempotencyKey = () =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const ORDER_TYPE_TO_API = {
  DINEIN: 'DINEIN',
  TAKEAWAY: 'TAKE_AWAY',
  DELIVERY: 'DELIVERY',
} as const satisfies Record<OrderType, string>;

export const PAYMENT_METHOD_TO_API = {
  CASH: 'CASH',
  CARD: 'CARD',
  BANK_TRANSFER: 'BANK',
  CREDIT: 'CREDIT',
} as const satisfies Record<PaymentMethod, string>;

export const orderTypeLabel: Record<OrderType, string> = {
  DINEIN: 'Dine-In',
  TAKEAWAY: 'Take-Away',
  DELIVERY: 'Delivery',
};

export const tableStatusClass: Record<TableStatus, string> = {
  AVAILABLE:
    'border-status-available/50 bg-feedback-positive-surface text-status-available',
  OCCUPIED:
    'border-status-cancelled/50 bg-feedback-negative-surface text-status-cancelled',
  INACTIVE: 'border-border-default bg-surface-subtle text-content-muted',
};

export const SERVICE_CHARGE_PERCENT = 0; // Temporarily disabled until restaurant admin controls are added
export const VAT_PERCENT = 0; // Temporarily disabled until restaurant admin controls are added

export const createInitialDraft = (): ActiveDraftOrder => ({
  id: 'draft-1',
  idempotencyKey: createIdempotencyKey(),
  label: 'Order 1',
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

export const initialPOSState: POSState = {
  businessId: 'RESTAURANT',
  restaurantName: 'our restaurant',
  menuItems: [],
  customers: [],
  selectedCategory: 'All',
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
  deliveryZones: [],
  orderItems: [],
  discountType: 'PERCENT',
  discountPercent: 0,
  discountFixedAmount: 0,
  discountInput: '',
  discountReason: '',
  searchQuery: '',
  customerSearch: '',
  isCustomerModalOpen: false,
  isTableModalOpen: false,
  isOrdersModalOpen: false,
  isDiscountModalOpen: false,
  isPaymentModalOpen: false,
  isReceiptPreviewModalOpen: false,
  receiptPreviewKind: 'bill',
  receiptPreviewHtml: '',
  isItemOptionsModalOpen: false,
  selectedMenuItem: null,
  selectedVariantId: '',
  selectedAddonIds: [],
  editingItemLineId: '',
  editQuantity: 1,
  editDiscountType: 'PERCENT',
  editDiscountPercent: 0,
  editDiscountAmount: 0,
  isSubmitting: false,
  isItemsLoading: false,
  itemsError: '',
  tables: [],
  waiters: [],
  isTablesLoading: false,
  tablesError: '',
  isCustomersLoading: false,
  customersError: '',
  waitersError: '',
  sessionRegisterName: '',
  sessionRegisterId: '',
  registerCatalog: [],
  imagePreviewOnPosScreen: true,
  brandColor: null,
  serviceChargeEnabled: false,
  serviceChargeType: 'PERCENTAGE',
  serviceChargeValue: 0,
  loyaltyEnabled: false,
  loyaltyMargin: 0,
  loyaltyPercentage: 0,
  defaultBillPrintType: 'HARDCOPY',
  extraCharges: [],
  isExtraChargeModalOpen: false,
  isHydrated: false,
  finalizeState: 'DRAFT',
  activeOrders: [createInitialDraft()],
  activeOrderId: 'draft-1',
};

export type POSCategoryOption = {
  name: string;
  iconUrl?: string;
};

export type POSDerived = {
  categories: POSCategoryOption[];
  selectedTableName: string;
  resolvedRegisterId: string;
  registerDisplayLabel: string;
  activeOrder: ActiveDraftOrder | null;
  deliveryOrders: ActiveDraftOrder[];
  takeawayOrders: ActiveDraftOrder[];
  unassignedDineInOrders: ActiveDraftOrder[];
  filteredItems: MenuItem[];
  filteredCustomers: CustomerChoice[];
  occupiedDineInTableIds: Set<string>;
  dineInOrdersByTableId: Map<string, ActiveDraftOrder>;
  dineInOpenOrdersCount: number;
  deliveryOpenOrdersCount: number;
  takeawayOpenOrdersCount: number;
  subtotal: number;
  discountType: DiscountType;
  discountPercent: number;
  discountFixedAmount: number;
  discountAmount: number;
  taxable: number;
  vatAmount: number;
  serviceChargeAmount: number;
  extraChargesAmount: number;
  /** Delivery charge amount shown on bill (delivery orders with a zone). */
  deliveryChargeAmount: number;
  /** Portion of delivery charge included in payable sale total. */
  deliveryChargeInSaleAmount: number;
  includeDeliveryChargeInSale: boolean;
  total: number;
  earnedLoyaltyPoints: number;
  totalLoyaltyPoints: number;
  showLoyaltyPoints: boolean;
  selectedVariant: MenuItemVariant | null;
  selectedAddons: MenuItemAddon[];
  baseItemPrice: number;
  selectedAddonsTotal: number;
  customizedItemPrice: number;
  canPrintKOT: boolean;
};
