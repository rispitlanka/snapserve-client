import { getAuthSession } from "@/lib/auth";
import type { BillPrintSettings, KotPrintSettings } from "@/lib/print";
import { loadRegisterPrintCache } from "@/lib/print/register-print-cache";
import {
  PREVIEW_LOGO_URL,
  type BillPreviewStoreInfo,
} from "@/lib/print-templates/bill-preview-data";
import { loadBillPrintConfig } from "@/lib/print-templates/load-bill-print-config";
import { renderBillHtml } from "@/lib/print-templates/render-bill";
import { renderKotHtml } from "@/lib/print-templates/render-kot";
import { fetchRestaurantTemplate } from "@/lib/print-templates/restaurant-api";
import type { POSDerived, POSState } from "../state/pos.types";
import { computeOrderItemNetTotal } from "../state/pos.selectors";
import type { OrderItem } from "../types";
import { orderTypeLabel } from "../state/pos.types";

let cachedBillTemplate: string | null = null;
let cachedBillSettings: BillPrintSettings | null = null;

const storeFromSession = (): BillPreviewStoreInfo | undefined => {
  const name = getAuthSession()?.user?.name?.trim();
  if (!name) return undefined;
  return { displayName: name };
};

const loadRegisterCachedBillResources = (): {
  template: string;
  settings: BillPrintSettings;
} | null => {
  const restaurantId = getAuthSession()?.user.restaurantId?.trim();
  if (!restaurantId) return null;
  const registerCache = loadRegisterPrintCache(restaurantId);
  if (!registerCache?.bill.html.trim()) return null;
  return {
    template: registerCache.bill.html.trim(),
    settings: registerCache.billSettings,
  };
};

export const loadPosBillPrintResources = async (
  accessToken: string
): Promise<{ template: string; settings: BillPrintSettings }> => {
  if (cachedBillTemplate && cachedBillSettings) {
    return { template: cachedBillTemplate, settings: cachedBillSettings };
  }

  const fromRegister = loadRegisterCachedBillResources();
  if (fromRegister) {
    cachedBillTemplate = fromRegister.template;
    cachedBillSettings = fromRegister.settings;
    return fromRegister;
  }

  const loaded = await loadBillPrintConfig(accessToken);
  cachedBillTemplate = loaded.baseTemplate;
  cachedBillSettings = loaded.settings;
  return { template: loaded.baseTemplate, settings: loaded.settings };
};

export const clearPosBillPrintCache = (): void => {
  cachedBillTemplate = null;
  cachedBillSettings = null;
};

export type PosBillPaymentLine = { method: string; amount: number };

export const buildBillDataFromPos = (
  state: POSState,
  derived: POSDerived,
  options?: {
    invoiceNumber?: string;
    cashierName?: string;
    logoUrl?: string;
    payments?: PosBillPaymentLine[];
  }
) => ({
  invoiceNumber: options?.invoiceNumber ?? `POS-${Date.now()}`,
  cashierName: options?.cashierName ?? "Cashier",
  orderType: orderTypeLabel[state.orderType].toLowerCase(),
  tableName: derived.selectedTableName || "",
  tokenNumber: "",
  createdAt: new Date().toISOString(),
  customerName:
    (state.selectedCustomer?.name ?? state.deliveryCustomerName.trim()) || "Walk-in Guest",
  items: state.orderItems.map((item) => ({
    id: item.menuItemId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.price,
    totalPrice: computeOrderItemNetTotal(item),
    variantName: item.variantName ?? "",
    addons: (item.addons ?? []).map((a) => ({ name: a.name, quantity: 1 })),
  })),
  subtotal: derived.subtotal,
  discount: derived.discountAmount,
  tax: derived.vatAmount,
  total: derived.total,
  currency: "LKR",
  payments: options?.payments ?? [],
  logoUrl: options?.logoUrl ?? "",
});

export const buildKotDataFromPos = (
  state: POSState,
  derived: POSDerived,
  lines: OrderItem[],
  options?: { invoiceNumber?: string; cashierName?: string }
) => ({
  invoiceNumber: options?.invoiceNumber ?? `POS-${Date.now()}`,
  tableName: derived.selectedTableName || "",
  orderType: state.orderType,
  tokenNumber: "",
  createdAt: new Date().toISOString(),
  cashierName: options?.cashierName ?? "Cashier",
  lines: lines.map((item) => ({
    orderLineId: item.serverOrderLineId ?? item.lineId,
    name: item.name,
    quantity: item.quantity,
    variantName: item.variantName ?? "",
    notes: "",
    addons: (item.addons ?? []).map((a) => ({ name: a.name, quantity: 1 })),
  })),
});

export const renderPosBillHtml = async (
  accessToken: string,
  state: POSState,
  derived: POSDerived,
  options?: {
    logoUrl?: string;
    cashierName?: string;
    invoiceNumber?: string;
    payments?: PosBillPaymentLine[];
  }
): Promise<string> => {
  const { template, settings } = await loadPosBillPrintResources(accessToken);
  if (!template.trim()) {
    throw new Error("BILL template is not configured.");
  }

  const logoUrl = options?.logoUrl ?? PREVIEW_LOGO_URL;
  const data = buildBillDataFromPos(state, derived, { ...options, logoUrl });

  return renderBillHtml(template, settings, data, {
    logoUrl,
    store: storeFromSession(),
  });
};

const loadPosKotPrintResources = async (
  accessToken: string
): Promise<{ template: string; settings: KotPrintSettings }> => {
  const restaurantId = getAuthSession()?.user.restaurantId?.trim();
  if (restaurantId) {
    const registerCache = loadRegisterPrintCache(restaurantId);
    if (registerCache?.kot.html.trim()) {
      return { template: registerCache.kot.html.trim(), settings: {} };
    }
  }

  try {
    const legacy = await fetchRestaurantTemplate(accessToken, "KOT");
    const template = legacy?.htmlContent?.trim() ?? "";
    if (template) return { template, settings: {} };
  } catch {
    /* ignore */
  }

  return { template: "", settings: {} };
};

export const renderPosKotHtmlClient = async (
  accessToken: string,
  state: POSState,
  derived: POSDerived,
  lines: OrderItem[],
  options?: { invoiceNumber?: string; cashierName?: string }
): Promise<string> => {
  const { template, settings } = await loadPosKotPrintResources(accessToken);
  if (!template.trim()) {
    throw new Error("KOT template is not configured.");
  }

  const data = buildKotDataFromPos(state, derived, lines, options);
  return renderKotHtml(template, settings, data);
};

/** True when BILL/KOT HTML was cached from POST /auth/select-register. */
export const hasRegisterPrintTemplatesCached = (): boolean => {
  const restaurantId = getAuthSession()?.user.restaurantId?.trim();
  if (!restaurantId) return false;
  const cache = loadRegisterPrintCache(restaurantId);
  return Boolean(cache?.bill.html.trim() || cache?.kot.html.trim());
};
