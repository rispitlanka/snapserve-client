import type { PrintTemplateType, ReceiptPreviewData, RestaurantPrintSettings } from "./types";

export type TemplateFieldKind = "text" | "textarea" | "boolean" | "number" | "html" | "list";

export type TemplateFieldCategory =
  | "Branding"
  | "Restaurant"
  | "Customer"
  | "Order"
  | "KOT"
  | "Bill"
  | "Footer"
  | "Custom";

export interface TemplateFieldDefinition {
  key: string;
  label: string;
  category: TemplateFieldCategory;
  kind: TemplateFieldKind;
  source: "mustache" | "dom";
}

export type TemplateBindingValue = string | boolean | number | Array<Record<string, unknown>>;
export type TemplateBindings = Record<string, TemplateBindingValue>;

export interface RestaurantIdentity {
  id: string;
  displayName: string;
  logoUrl?: string | null;
  addressLine1?: string | null;
  city?: string | null;
}

const BOOLEAN_FIELDS = new Set([
  "showLogo",
  "showStoreInfo",
  "showCustomerInfo",
  "showItemDetails",
  "showTaxBreakdown",
  "showTimestamp",
  "showCashierName",
  "showTableDetails",
  "showTokenNumber",
  "includeBarcode",
  "includeQRCode",
  "autoPrintOnOrderCreate",
  "autoPrintOnOrderUpdate",
  "mergeSameItems",
  "includeModifierDetails",
  "includeOrderNotes",
  "groupItemsByCategory",
]);

const LIST_FIELDS = new Set(["items", "addons", "modifiers", "taxBreakdown"]);

const CATEGORY_LABELS: Array<{ match: RegExp; category: TemplateFieldCategory; labelPrefix?: string }> = [
  { match: /^(logo|brand|identity)/i, category: "Branding" },
  { match: /^(restaurant|branch|store)/i, category: "Restaurant" },
  { match: /^(customer|guest)/i, category: "Customer" },
  { match: /^(order|table|token|invoice|subtotal|discount|tax|total|item)/i, category: "Order" },
  { match: /^(kot|kitchen|duplicateCopies|orderNo|orderDate|orderType)/i, category: "KOT" },
  { match: /^(bill|receipt|cashier|timestamp|payment)/i, category: "Bill" },
  { match: /^(footer|note|customNotes)/i, category: "Footer" },
];

const LABEL_OVERRIDES: Record<string, string> = {
  logoUrl: "Restaurant Logo",
  logoSize: "Logo Size",
  restaurantName: "Restaurant Name",
  branchName: "Branch Name",
  headerText: "Header Text",
  footerText: "Footer Text",
  customNotes: "Custom Notes",
  customerName: "Customer Name",
  orderNumber: "Order Number",
  orderNo: "Order Number",
  orderDate: "Order Date",
  orderType: "Order Type",
  tableName: "Table Name",
  tokenNumber: "Token Number",
  cashierName: "Cashier Name",
  invoiceNumber: "Bill Number",
  subtotal: "Subtotal",
  discount: "Discount",
  tax: "Tax",
  total: "Total",
  duplicateCopies: "Duplicate Copies",
  items: "Items",
  showLogo: "Show Logo",
  showStoreInfo: "Show Store Info",
  showCustomerInfo: "Show Customer Info",
  showItemDetails: "Show Item Details",
  showTaxBreakdown: "Show Tax Breakdown",
  showTimestamp: "Show Timestamp",
  showCashierName: "Show Cashier Name",
  showTableDetails: "Show Table Details",
  showTokenNumber: "Show Token Number",
  includeBarcode: "Include Barcode",
  includeQRCode: "Include QR Code",
  autoPrintOnOrderCreate: "Auto Print On Create",
  autoPrintOnOrderUpdate: "Auto Print On Update",
  mergeSameItems: "Merge Same Items",
  includeModifierDetails: "Include Modifier Details",
  includeOrderNotes: "Include Order Notes",
  groupItemsByCategory: "Group Items By Category",
};

const mustachePattern = /{{{?\s*([#/^!]?)\s*([A-Za-z0-9_.-]+)\s*}?}}/g;

const capitalize = (value: string): string => value.replace(/(^|[_\-.\s]+)([a-z])/gi, (_, __, letter: string) => letter.toUpperCase());

const buildLabel = (key: string): string => LABEL_OVERRIDES[key] ?? capitalize(key.replace(/[-_.]/g, " "));

const buildCategory = (key: string, type: PrintTemplateType): TemplateFieldCategory => {
  if (key === "headerText" || key === "logoUrl" || key === "logoSize" || key === "restaurantName" || key === "branchName") {
    return "Branding";
  }

  if (key.startsWith("show") || key === "footerText" || key === "cashierName" || key === "timestamp") {
    return type === "KOT" ? "KOT" : "Bill";
  }

  if (key === "customNotes") return "Footer";

  for (const entry of CATEGORY_LABELS) {
    if (entry.match.test(key)) return entry.category;
  }

  return "Custom";
};

const buildKind = (key: string): TemplateFieldKind => {
  if (BOOLEAN_FIELDS.has(key)) return "boolean";
  if (LIST_FIELDS.has(key)) return "list";
  if (/css|html|content|notes|footer|header/i.test(key)) return "textarea";
  if (/size|copies|qty|quantity|number|subtotal|discount|tax|total/i.test(key)) return "number";
  return "text";
};

const uniqueByKey = (fields: TemplateFieldDefinition[]): TemplateFieldDefinition[] => {
  const seen = new Set<string>();
  return fields.filter((field) => {
    if (seen.has(field.key)) return false;
    seen.add(field.key);
    return true;
  });
};

export const detectTemplateFields = (templateHtml: string, type: PrintTemplateType): TemplateFieldDefinition[] => {
  const fields: TemplateFieldDefinition[] = [];
  mustachePattern.lastIndex = 0;

  let match: RegExpExecArray | null;
  while ((match = mustachePattern.exec(templateHtml)) !== null) {
    const control = match[1];
    const key = match[2];
    if (!key || key.startsWith(".") || key === "else") continue;

    const kind = control === "#" ? (BOOLEAN_FIELDS.has(key) ? "boolean" : LIST_FIELDS.has(key) ? "list" : buildKind(key)) : buildKind(key);
    fields.push({
      key,
      label: buildLabel(key),
      category: buildCategory(key, type),
      kind,
      source: "mustache",
    });
  }

  const dom = new DOMParser().parseFromString(templateHtml || "<div></div>", "text/html");
  dom.querySelectorAll("[data-snaps-field],[data-snapserve-field]").forEach((element) => {
    const key = element.getAttribute("data-snaps-field") || element.getAttribute("data-snapserve-field") || "";
    if (!key) return;
    fields.push({
      key,
      label: buildLabel(key),
      category: buildCategory(key, type),
      kind: element.tagName === "TBODY" || key === "items-body" ? "list" : buildKind(key),
      source: "dom",
    });
  });

  return uniqueByKey(fields);
};

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const renderArraySection = (template: string, key: string, items: Array<Record<string, unknown>>): string => {
  const sectionPattern = new RegExp(`{{#${key}}}([\\s\\S]*?){{\\/${key}}}`, "g");
  return template.replace(sectionPattern, (_match, inner: string) => {
    return items
      .map((item) =>
        inner.replace(/{{{?\s*([A-Za-z0-9_.-]+)\s*}?}}/g, (_token, tokenKey: string) => {
          const value = item[tokenKey];
          if (value == null) return "";
          return typeof value === "string" ? escapeHtml(value) : escapeHtml(String(value));
        })
      )
      .join("");
  });
};

export const applyTemplateBindings = (templateHtml: string, bindings: TemplateBindings): string => {
  let nextHtml = templateHtml;

  for (const [key, value] of Object.entries(bindings)) {
    if (Array.isArray(value)) {
      nextHtml = renderArraySection(nextHtml, key, value);
      continue;
    }

    const sectionPattern = new RegExp(`{{#${key}}}([\\s\\S]*?){{\\/${key}}}`, "g");
    if (typeof value === "boolean") {
      nextHtml = nextHtml.replace(sectionPattern, value ? "$1" : "");
      continue;
    }

    if (typeof value === "number") {
      nextHtml = nextHtml.replace(sectionPattern, value ? "$1" : "");
    }

    const stringValue = String(value ?? "");
    nextHtml = nextHtml.replace(new RegExp(`{{{\\s*${key}\\s*}}}`, "g"), stringValue);
    nextHtml = nextHtml.replace(new RegExp(`{{\\s*${key}\\s*}}`, "g"), escapeHtml(stringValue));
  }

  nextHtml = nextHtml.replace(/{{#([A-Za-z0-9_.-]+)}}([\s\S]*?){{\/\1}}/g, (match, key: string, inner: string) => {
    const value = bindings[key];
    if (typeof value === "boolean") return value ? inner : "";
    if (Array.isArray(value)) return renderArraySection(match, key, value);
    if (typeof value === "string" && value.trim()) return inner;
    if (typeof value === "number" && value !== 0) return inner;
    return "";
  });

  return nextHtml;
};

export const buildPreviewBindings = (
  settings: RestaurantPrintSettings,
  type: PrintTemplateType,
  restaurant: RestaurantIdentity | null,
  sampleData: ReceiptPreviewData
): TemplateBindings => {
  const commonBindings: TemplateBindings = {
    restaurantId: restaurant?.id ?? settings.restaurantId,
    restaurantName: restaurant?.displayName ?? settings.restaurantId,
    branchName: restaurant?.addressLine1 ?? restaurant?.city ?? "",
    logoUrl: settings.receipt.logoUrl ?? restaurant?.logoUrl ?? "",
    logoSize: settings.receipt.logoSize ?? 56,
    headerText: settings.receipt.headerText,
    footerText: settings.receipt.footerText,
    customNotes: settings.receipt.footerText,
    customerName: sampleData.customerName ?? "Walk-in Guest",
    orderNumber: sampleData.invoiceNumber,
    invoiceNumber: sampleData.invoiceNumber,
    orderType: sampleData.orderType,
    tableName: sampleData.tableName ?? "-",
    tokenNumber: sampleData.tokenNumber ?? "-",
    cashierName: sampleData.cashierName,
    createdAt: sampleData.createdAt,
    timestamp: sampleData.createdAt,
    subtotal: sampleData.subtotal,
    discount: sampleData.discount,
    tax: sampleData.tax,
    total: sampleData.total,
    showLogo: settings.receipt.displayOptions.showLogo,
    showStoreInfo: settings.receipt.displayOptions.showStoreInfo,
    showCustomerInfo: settings.receipt.displayOptions.showCustomerInfo,
    showItemDetails: settings.receipt.displayOptions.showItemDetails,
    showTaxBreakdown: settings.receipt.displayOptions.showTaxBreakdown,
    showTimestamp: settings.receipt.displayOptions.showTimestamp,
    showCashierName: settings.receipt.displayOptions.showCashierName,
    showTableDetails: settings.receipt.displayOptions.showTableDetails,
    showTokenNumber: settings.receipt.displayOptions.showTokenNumber,
    includeBarcode: settings.receipt.displayOptions.includeBarcode,
    includeQRCode: settings.receipt.displayOptions.includeQRCode,
    autoPrintOnOrderCreate: settings.kot.autoPrintOnOrderCreate,
    autoPrintOnOrderUpdate: settings.kot.autoPrintOnOrderUpdate,
    mergeSameItems: settings.kot.mergeSameItems,
    includeModifierDetails: settings.kot.includeModifierDetails,
    includeOrderNotes: settings.kot.includeOrderNotes,
    groupItemsByCategory: settings.kot.groupItemsByCategory,
    duplicateCopies: settings.kot.duplicateCopies,
    items: sampleData.items.map((item) => ({
      name: item.name,
      qty: item.quantity,
      quantity: item.quantity,
      totalPrice: item.totalPrice,
      unitPrice: item.unitPrice,
    })),
  };

  if (type === "KOT") {
    commonBindings.orderNo = sampleData.invoiceNumber;
    commonBindings.orderDate = sampleData.createdAt;
  }

  return commonBindings;
};
