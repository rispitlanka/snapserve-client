export type PrintChannel = "receipt" | "kot";
export type PrintTemplateType = "KOT" | "BILL";
export type PrintPaperSize = "58mm" | "80mm";
export type PrintAlignment = "left" | "center" | "right";
export type BorderStyle = "solid" | "dashed" | "dotted";
export type PrinterConnectionType = "usb" | "network" | "bluetooth" | "browser";
export type PrinterPurpose = "receipt" | "kot" | "bar" | "kitchen" | "dessert" | "general";
export type KitchenOrderStatus = "pending" | "preparing" | "ready" | "served" | "cancelled";
export type OrderType = "dine-in" | "takeaway" | "delivery" | "online";

export interface ReceiptDisplayOptions {
  showLogo: boolean;
  showStoreInfo: boolean;
  showCustomerInfo: boolean;
  showItemDetails: boolean;
  showTaxBreakdown: boolean;
  includeBarcode: boolean;
  includeQRCode: boolean;
  showCashierName: boolean;
  showTableDetails: boolean;
  showTokenNumber: boolean;
  showTimestamp: boolean;
}

export interface GeneralPrintSettings {
  autoPrintAfterPayment: boolean;
  askBeforePrinting: boolean;
  defaultPaperSize: PrintPaperSize;
  defaultCopies: number;
  allowReprint: boolean;
}

export interface ReceiptPrintSettings {
  headerText: string;
  footerText: string;
  logoUrl?: string;
  logoSize?: number;
  paperSize: PrintPaperSize;
  fontSize: "small" | "medium" | "large";
  alignment: PrintAlignment;
  borderStyle: BorderStyle;
  customCss: string;
  displayOptions: ReceiptDisplayOptions;
}

export interface KOTPrintSettings {
  autoPrintOnOrderCreate: boolean;
  autoPrintOnOrderUpdate: boolean;
  mergeSameItems: boolean;
  includeModifierDetails: boolean;
  includeOrderNotes: boolean;
  duplicateCopies: number;
  groupItemsByCategory: boolean;
}

export interface PrinterDevice {
  id: string;
  name: string;
  connectionType: PrinterConnectionType;
  paperSize: PrintPaperSize;
  purpose: PrinterPurpose;
  ipAddress?: string;
  port?: number;
  usbIdentifier?: string;
  bluetoothIdentifier?: string;
  isOnline: boolean;
}

export interface PrinterRoute {
  id: string;
  categoryName: string;
  printerId: string;
  fallbackPrinterId?: string;
}

export interface RestaurantPrintSettings {
  restaurantId: string;
  general: GeneralPrintSettings;
  receipt: ReceiptPrintSettings;
  kot: KOTPrintSettings;
  printers: PrinterDevice[];
  routes: PrinterRoute[];
}

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
  addons?: ReceiptItemAddon[];
}

export interface ReceiptItemAddon {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  totalPrice: number;
}

export interface ReceiptPreviewData {
  invoiceNumber: string;
  cashierName: string;
  orderType: OrderType;
  tableName?: string;
  tokenNumber?: string;
  createdAt: string;
  customerName?: string;
  items: ReceiptItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}

export interface PrintTemplateResponse {
  type: PrintTemplateType;
  templateHtml: string;
}
