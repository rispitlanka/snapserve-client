import type { ReceiptPreviewData, RestaurantPrintSettings } from "./types";

export const DEFAULT_PRINT_SETTINGS: RestaurantPrintSettings = {
  restaurantId: "",
  general: {
    autoPrintAfterPayment: true,
    askBeforePrinting: false,
    defaultPaperSize: "80mm",
    defaultCopies: 1,
    allowReprint: true,
  },
  receipt: {
    headerText: "Thank you for dining with us.",
    footerText: "Visit us again soon.",
    logoUrl: "/images/logo/logo-icon.svg",
    paperSize: "80mm",
    fontSize: "small",
    alignment: "center",
    borderStyle: "dashed",
    customCss: "",
    displayOptions: {
      showLogo: true,
      showStoreInfo: true,
      showCustomerInfo: true,
      showItemDetails: true,
      showTaxBreakdown: true,
      includeBarcode: false,
      includeQRCode: true,
      showCashierName: true,
      showTableDetails: true,
      showTokenNumber: true,
      showTimestamp: true,
    },
  },
  kot: {
    autoPrintOnOrderCreate: true,
    autoPrintOnOrderUpdate: false,
    mergeSameItems: true,
    includeModifierDetails: true,
    includeOrderNotes: true,
    duplicateCopies: 1,
    groupItemsByCategory: true,
  },
  printers: [],
  routes: [],
};

export const SAMPLE_RECEIPT_DATA: ReceiptPreviewData = {
  invoiceNumber: "INV-20260430-001",
  cashierName: "Cashier 01",
  orderType: "dine-in",
  tableName: "T-04",
  tokenNumber: "A16",
  createdAt: new Date().toISOString(),
  customerName: "Walk-in Guest",
  items: [
    { id: "1", name: "Chicken Kottu", quantity: 1, unitPrice: 1250, totalPrice: 1250 },
    { id: "2", name: "Lime Juice", quantity: 2, unitPrice: 450, totalPrice: 900 },
  ],
  subtotal: 2150,
  discount: 100,
  tax: 205,
  total: 2255,
};
