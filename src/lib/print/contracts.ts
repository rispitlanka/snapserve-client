/**
 * Print system API contracts (Phase 0).
 * Source of truth: docs/print-backend-spec.md
 */

export type PrintTemplateType = "KOT" | "BILL";

export type PrintEngine = "handlebars";

/** POST /orders body field — persist cart before payment or KOT. */
export type SaleOrderIntent = "DRAFT" | "FINAL";

export const SALE_ORDER_INTENT = {
  DRAFT: "DRAFT",
  FINAL: "FINAL",
} as const satisfies Record<string, SaleOrderIntent>;

// ─── Settings (restaurant_print_settings) ───────────────────────────────────

export interface BillPrintSettings {
  showLogo: boolean;
  logoSize: number;
  billHeaderText: string;
  billFooterText: string;
  showStoreInfo: boolean;
  showCustomerInfo: boolean;
  showItemDetails: boolean;
  showTaxBreakdown: boolean;
  showTimestamp: boolean;
  showCashierName: boolean;
}

export interface KotPrintSettings {
  showTableName?: boolean;
  showOrderType?: boolean;
  showToken?: boolean;
  showTimestamp?: boolean;
  copies?: number;
}

export type PrintSettingsByType = {
  KOT: KotPrintSettings;
  BILL: BillPrintSettings;
};

export interface RestaurantPrintSettingsResponse<T extends PrintTemplateType = PrintTemplateType> {
  type: T;
  settings: PrintSettingsByType[T];
  updatedAt?: string;
}

export interface PutRestaurantPrintSettingsBody<T extends PrintTemplateType = PrintTemplateType> {
  settings: PrintSettingsByType[T];
}

// ─── Global template (super admin) ──────────────────────────────────────────

export interface GlobalPrintTemplateResponse {
  type: PrintTemplateType;
  html: string;
  engine?: PrintEngine;
  version?: number;
  updatedAt?: string;
}

// ─── Preview ────────────────────────────────────────────────────────────────

export interface PrintPreviewResponse {
  html: string;
}

// ─── KOT print: PATCH /orders/{orderId}/kot/print ───────────────────────────

export interface PrintKotRequest {
  orderLineIds: string[];
  reprint?: boolean;
}

export interface KotPrintLineData {
  orderLineId: string;
  name: string;
  quantity: number;
  variantName?: string;
  notes?: string;
  addons?: Array<{ name: string; quantity: number }>;
}

/** Primary response — server-rendered HTML (Phase 0 decision). */
export interface PrintKotResponse {
  orderId: string;
  printedLineIds: string[];
  html: string;
  templateVersion?: number;
  printedAt?: string;
  /** When true, request was a no-op retry for already-printed lines. */
  alreadyPrinted?: boolean;
  /** Fallback if backend returns data-only; client may render in a later phase. */
  kotData?: KotPrintDataPayload;
}

export interface KotPrintDataPayload {
  invoiceNumber?: string;
  tableName?: string;
  orderType?: string;
  tokenNumber?: string;
  createdAt?: string;
  lines: KotPrintLineData[];
}

// ─── Bill print: POST /orders/{orderId}/bill/print ──────────────────────────

export interface PrintBillRequest {
  /** Reserved for reprint / copy count. */
  copies?: number;
}

export interface PrintBillResponse {
  orderId: string;
  html: string;
  templateVersion?: number;
}

// ─── Order lines (sync + KOT state) ─────────────────────────────────────────

/**
 * Normalized order line fields from API (`orderLines`, `lines`, etc.).
 * See mapApiOrderLineToCart() in order-line.ts.
 */
export interface ApiOrderLineShape {
  id: string;
  menuItemId: string;
  kotPrinted: boolean;
  kotPrintedAt: string | null;
  kotEnabled: boolean;
}

// ─── API paths (relative to AUTH_API_BASE_URL) ──────────────────────────────

export const PRINT_API_PATHS = {
  adminTemplate: (type: PrintTemplateType) => `/admin/templates/${type}`,
  adminTemplates: "/admin/templates",
  restaurantPrintSettings: (type: PrintTemplateType) =>
    `/restaurants/me/print-settings/${type}`,
  restaurantPrintTemplate: (type: PrintTemplateType) =>
    `/restaurants/me/print-template/${type}`,
  restaurantPrintPreview: (type: PrintTemplateType) =>
    `/restaurants/me/print-preview/${type}`,
  orderKotPrint: (orderId: string) =>
    `/orders/${encodeURIComponent(orderId)}/kot/print`,
  orderBillPrint: (orderId: string) =>
    `/orders/${encodeURIComponent(orderId)}/bill/print`,
  orders: "/orders",
} as const;

// ─── Error codes (backend JSON `code` field) ────────────────────────────────

export const PRINT_ERROR_CODES = {
  ORDER_NOT_FOUND: "ORDER_NOT_FOUND",
  ORDER_CLOSED: "ORDER_CLOSED",
  KOT_ALREADY_PRINTED: "KOT_ALREADY_PRINTED",
  INVALID_ORDER_LINE: "INVALID_ORDER_LINE",
  NO_KOT_LINES: "NO_KOT_LINES",
  TEMPLATE_NOT_CONFIGURED: "TEMPLATE_NOT_CONFIGURED",
  SETTINGS_INVALID: "SETTINGS_INVALID",
} as const;

export type PrintErrorCode = (typeof PRINT_ERROR_CODES)[keyof typeof PRINT_ERROR_CODES];

export interface PrintApiErrorBody {
  message?: string;
  code?: PrintErrorCode | string;
  details?: Record<string, unknown>;
}

/**
 * Phase 0 locked decisions (frontend defaults until backend amends).
 * Documented in docs/print-phase0-decisions.md
 */
export const PHASE0_PRINT_DECISIONS = {
  kotResponseIncludesHtml: true,
  kotIdempotentRetryReturns200: true,
  billPrintEndpoint: "POST /orders/{orderId}/bill/print",
  billPrintSeparateFromKot: true,
  posUsesServerRenderedHtml: true,
  draftOrderCreation: "POST /orders with intent: DRAFT",
  draftOrderCreationFallback: "PATCH /orders/{id} with orderLines upsert",
  kotEnabledFilterAuthoritative: "server",
  featureFlagEnv: "NEXT_PUBLIC_PRINT_ENGINE",
  featureFlagValues: ["handlebars"] as const,
} as const;
