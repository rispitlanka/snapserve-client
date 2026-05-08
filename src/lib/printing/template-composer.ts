import { injectDataIntoTemplate } from "./template-helpers";
import type { KOTPrintSettings, ReceiptPreviewData, ReceiptPrintSettings } from "./types";

// ---------------------------------------------------------------------------
// Phase 3: Validation
// ---------------------------------------------------------------------------

export interface TemplateValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates that a generated HTML string is complete and safe to upload.
 * Checks for a doctype, head/body structure, and the snapserve overlay div
 * which is injected by applyBillTemplateSnippets / applyKotTemplateSnippets.
 */
export const validatePrintTemplate = (
  html: string,
  type: "BILL" | "KOT"
): TemplateValidationResult => {
  const errors: string[] = [];
  const warnings: string[] = [];
  const trimmed = html.trim();

  if (!trimmed) {
    return { valid: false, errors: ["Template HTML is empty."], warnings };
  }

  if (trimmed.length < 200) {
    errors.push("Template HTML is too short to be a valid print document.");
  }

  if (!/<html[\s>]/i.test(trimmed)) {
    errors.push("Template is missing an <html> root element.");
  }

  if (!/<head[\s>]/i.test(trimmed)) {
    errors.push("Template is missing a <head> section.");
  }

  if (!/<body[\s>]/i.test(trimmed)) {
    errors.push("Template is missing a <body> section.");
  }

  if (!/<\/body>/i.test(trimmed)) {
    warnings.push("Template may be missing a closing </body> tag.");
  }

  if (!/<\/html>/i.test(trimmed)) {
    warnings.push("Template may be missing a closing </html> tag.");
  }

  const overlayAttr = type === "BILL" ? 'data-snapserve-overlay="bill"' : 'data-snapserve-overlay="kot"';
  if (!trimmed.includes(overlayAttr)) {
    warnings.push(
      `Template is missing optional snapserve snippet overlay (${overlayAttr}). ` +
      "This is fine for clean base templates and production printing."
    );
  }

  if (!trimmed.includes("data-snapserve-settings")) {
    warnings.push("Template is missing embedded settings metadata. Branding configuration may not be persisted.");
  }

  return { valid: errors.length === 0, errors, warnings };
};

// ---------------------------------------------------------------------------
// Phase 3: Settings metadata embedding
// ---------------------------------------------------------------------------

/**
 * Injects a <meta name="snapserve-settings"> tag carrying a JSON snapshot of
 * the settings that produced this template. This makes the saved HTML
 * self-describing and allows future tooling to reconstruct the admin intent.
 */
const embedSettingsMeta = (
  templateHtml: string,
  type: "BILL" | "KOT",
  settings: ReceiptPrintSettings | KOTPrintSettings,
  extra?: Record<string, unknown>
): string => {
  // Omit large binary blobs (data: URLs) from the metadata to keep it lean.
  const sanitized = JSON.parse(JSON.stringify(settings)) as Record<string, unknown>;
  if ("logoUrl" in sanitized && typeof sanitized.logoUrl === "string" && sanitized.logoUrl.startsWith("data:")) {
    sanitized.logoUrl = "[embedded-data-url]";
  }

  const payload = JSON.stringify({
    type,
    savedAt: new Date().toISOString(),
    settings: sanitized,
    ...extra,
  });

  const metaTag = `<meta name="snapserve-settings" data-snapserve-settings="${payload.replace(/"/g, "&quot;")}" />`;

  if (/<\/head>/i.test(templateHtml)) {
    return templateHtml.replace(/<\/head>/i, `  ${metaTag}\n</head>`);
  }
  if (/<head[\s>]/i.test(templateHtml)) {
    return templateHtml.replace(/<head([\s>])/i, `<head$1\n  ${metaTag}`);
  }
  // No <head> found — prepend meta tag at the top.
  return `${metaTag}\n${templateHtml}`;
};

export interface KOTPreviewData {
  orderId: string;
  orderType: string;
  tableName?: string;
  createdAt: string;
  items: Array<{
    name: string;
    quantity: number;
    time: string;
  }>;
}

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

const insertAfterBodyOpen = (templateHtml: string, snippet: string): string => {
  const bodyOpenPattern = /<body([^>]*)>/i;
  if (bodyOpenPattern.test(templateHtml)) {
    return templateHtml.replace(bodyOpenPattern, (match) => `${match}\n${snippet}`);
  }

  return `${snippet}\n${templateHtml}`;
};

const stampReceiptLogoSlot = (templateHtml: string, logoUrl: string, logoSize: number): string => {
  const receiptLogoPattern = /<img\b([^>]*\bid=["']receipt-logo["'][^>]*)>/i;
  if (!receiptLogoPattern.test(templateHtml)) return templateHtml;

  return templateHtml.replace(receiptLogoPattern, (_match, attributes: string) => {
    const withoutRuntimeAttrs = String(attributes)
      .replace(/\s+src=(["']).*?\1/gi, "")
      .replace(/\s+style=(["']).*?\1/gi, "");
    return `<img${withoutRuntimeAttrs} src="${escapeHtml(logoUrl)}" style="display:block;width:${logoSize}px;height:${logoSize}px;object-fit:contain;margin:0 auto 8px;">`;
  });
};

const applyBillLogoPreview = (templateHtml: string, settings: ReceiptPrintSettings): string => {
  const withoutOldPreviewLogo = templateHtml
    .replace(/<style\s+id="snapserve-bill-preview-logo-style">[\s\S]*?<\/style>\s*/gi, "")
    .replace(/<div\s+data-snapserve-preview="bill-logo">[\s\S]*?<\/div>\s*/gi, "");

  if (!settings.displayOptions.showLogo || !settings.logoUrl) return withoutOldPreviewLogo;

  const logoSize = settings.logoSize || 56;
  if (/\bid=["']receipt-logo["']/i.test(withoutOldPreviewLogo)) {
    return stampReceiptLogoSlot(withoutOldPreviewLogo, settings.logoUrl, logoSize);
  }

  const logoStyle = `
<style id="snapserve-bill-preview-logo-style">
  [data-snapserve-preview="bill-logo"] {
    text-align: center;
    margin: 0 0 8px;
  }
  [data-snapserve-preview="bill-logo"] img {
    width: ${logoSize}px;
    height: ${logoSize}px;
    object-fit: contain;
    display: inline-block;
  }
</style>`;
  const logoNode = `<div data-snapserve-preview="bill-logo"><img src="${escapeHtml(settings.logoUrl)}" alt="Restaurant logo" /></div>`;

  // Keep logo inside the actual receipt/header, not as a separate block above body.
  let withLogo = withoutOldPreviewLogo;
  if (/<div[^>]*class=["'][^"']*\bheader\b[^"']*["'][^>]*>/i.test(withLogo)) {
    withLogo = withLogo.replace(
      /(<div[^>]*class=["'][^"']*\bheader\b[^"']*["'][^>]*>)/i,
      `$1\n  ${logoNode}`
    );
  } else if (/<div[^>]*class=["'][^"']*\breceipt\b[^"']*["'][^>]*>/i.test(withLogo)) {
    withLogo = withLogo.replace(
      /(<div[^>]*class=["'][^"']*\breceipt\b[^"']*["'][^>]*>)/i,
      `$1\n  ${logoNode}`
    );
  } else {
    withLogo = insertAfterBodyOpen(withLogo, logoNode);
  }

  if (/<\/head>/i.test(withLogo)) {
    return withLogo.replace(/<\/head>/i, `${logoStyle}\n</head>`);
  }
  if (/<head[\s>]/i.test(withLogo)) {
    return withLogo.replace(/<head([\s>])/i, `<head$1\n${logoStyle}`);
  }
  return `${logoStyle}\n${withLogo}`;
};

export const stripInjectedSnippetArtifacts = (
  templateHtml: string,
  type: "BILL" | "KOT"
): string => {
  const overlay = type === "BILL" ? "bill" : "kot";
  const styleId = type === "BILL" ? "snapserve-bill-snippet-style" : "snapserve-kot-snippet-style";
  let nextHtml = templateHtml;

  // Remove previous snippet styles.
  nextHtml = nextHtml.replace(
    new RegExp(`<style\\s+id="${styleId}">[\\s\\S]*?<\\/style>\\s*`, "gi"),
    ""
  );

  // Remove previously embedded settings metadata.
  nextHtml = nextHtml.replace(
    /<meta\s+name="snapserve-settings"[^>]*data-snapserve-settings="[^"]*"[^>]*>\s*/gi,
    ""
  );

  // Remove previous overlay + companion script block(s), if present.
  // This tolerates both single/double quotes and minor markup differences.
  nextHtml = nextHtml.replace(
    new RegExp(
      `<div[^>]*data-snapserve-overlay=["']${overlay}["'][^>]*>[\\s\\S]*?<script[^>]*>[\\s\\S]*?<\\/script>\\s*`,
      "gi"
    ),
    ""
  );

  // Fallback: if script got removed separately, remove remaining overlay root.
  nextHtml = nextHtml.replace(
    new RegExp(`<div[^>]*data-snapserve-overlay=["']${overlay}["'][^>]*>[\\s\\S]*?<\\/div>\\s*`, "gi"),
    ""
  );

  return nextHtml;
};

const buildBillSnippet = (settings: ReceiptPrintSettings): string => `
<style id="snapserve-bill-snippet-style">
  [data-snapserve-overlay="bill"] {
    margin: 0 auto;
    padding: 12px;
    max-width: ${settings.paperSize === "58mm" ? "220px" : "300px"};
    font-family: "Courier New", monospace;
    color: #111;
  }
  [data-snapserve-overlay="bill"] .snapserve-snippet-card {
    margin-bottom: 10px;
    border: 1px dashed rgba(17, 24, 39, 0.25);
    border-radius: 12px;
    padding: 10px 12px;
    background: #fff;
  }
  [data-snapserve-overlay="bill"] .snapserve-snippet-title {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #6b7280;
    margin-bottom: 6px;
  }
  [data-snapserve-overlay="bill"] .snapserve-snippet-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px 12px;
  }
  [data-snapserve-overlay="bill"] .snapserve-snippet-label {
    font-size: 10px;
    color: #6b7280;
    margin-bottom: 2px;
  }
  [data-snapserve-overlay="bill"] .snapserve-snippet-value {
    font-size: 12px;
    font-weight: 700;
  }
  [data-snapserve-overlay="bill"] .snapserve-snippet-center {
    text-align: center;
  }
  [data-snapserve-overlay="bill"] .snapserve-snippet-logo {
    width: ${settings.logoSize || 56}px;
    height: ${settings.logoSize || 56}px;
    object-fit: contain;
    display: block;
    margin: 0 auto 8px;
  }
  [data-snapserve-overlay="bill"] table {
    width: 100%;
    border-collapse: collapse;
  }
  [data-snapserve-overlay="bill"] td {
    padding: 3px 0;
    vertical-align: top;
    font-size: 11px;
  }
  [data-snapserve-overlay="bill"] .snapserve-right {
    text-align: right;
  }
  [data-snapserve-overlay="bill"] .snapserve-total-row td {
    border-top: 1px solid rgba(17, 24, 39, 0.18);
    padding-top: 6px;
    font-weight: 700;
  }
</style>

<div data-snapserve-overlay="bill">
  ${
    settings.displayOptions.showLogo && settings.logoUrl
      ? `
        <div class="snapserve-snippet-card snapserve-snippet-center">
          <img class="snapserve-snippet-logo" src="${escapeHtml(settings.logoUrl)}" alt="Restaurant logo" />
        </div>
      `
      : ""
  }
  ${
    settings.displayOptions.showStoreInfo
      ? `
        <div class="snapserve-snippet-card">
          <div class="snapserve-snippet-title">Store Info</div>
          <div class="snapserve-snippet-center">
            <div class="snapserve-snippet-value">${escapeHtml(settings.headerText || "Restaurant")}</div>
            <div class="snapserve-snippet-label">${escapeHtml(settings.footerText || "Prepared for printing")}</div>
          </div>
        </div>
      `
      : ""
  }
  ${
    settings.displayOptions.showCustomerInfo
      ? `
        <div class="snapserve-snippet-card">
          <div class="snapserve-snippet-title">Customer Info</div>
          <div class="snapserve-snippet-grid">
            <div><div class="snapserve-snippet-label">Customer</div><div class="snapserve-snippet-value" data-snaps-field="customer-name"></div></div>
            <div><div class="snapserve-snippet-label">Order Type</div><div class="snapserve-snippet-value" data-snaps-field="order-type"></div></div>
            <div><div class="snapserve-snippet-label">Table</div><div class="snapserve-snippet-value" data-snaps-field="table-name"></div></div>
            <div><div class="snapserve-snippet-label">Token</div><div class="snapserve-snippet-value" data-snaps-field="token-number"></div></div>
          </div>
        </div>
      `
      : ""
  }
  ${
    settings.displayOptions.showCashierName
      ? `
        <div class="snapserve-snippet-card">
          <div class="snapserve-snippet-title">Cashier</div>
          <div class="snapserve-snippet-value" data-snaps-field="cashier-name"></div>
        </div>
      `
      : ""
  }
  ${
    settings.displayOptions.showTimestamp
      ? `
        <div class="snapserve-snippet-card">
          <div class="snapserve-snippet-title">Timestamp</div>
          <div class="snapserve-snippet-value" data-snaps-field="timestamp"></div>
        </div>
      `
      : ""
  }
  ${
    settings.displayOptions.showItemDetails
      ? `
        <div class="snapserve-snippet-card">
          <div class="snapserve-snippet-title">Item Details</div>
          <table><tbody data-snaps-field="items-body"></tbody></table>
        </div>
      `
      : ""
  }
  ${
    settings.displayOptions.showTaxBreakdown
      ? `
        <div class="snapserve-snippet-card">
          <div class="snapserve-snippet-title">Tax Breakdown</div>
          <table>
            <tbody>
              <tr><td>Subtotal</td><td class="snapserve-right" data-snaps-field="subtotal"></td></tr>
              <tr><td>Discount</td><td class="snapserve-right" data-snaps-field="discount"></td></tr>
              <tr><td>Tax</td><td class="snapserve-right" data-snaps-field="tax"></td></tr>
              <tr class="snapserve-total-row"><td>Total</td><td class="snapserve-right" data-snaps-field="total"></td></tr>
            </tbody>
          </table>
        </div>
      `
      : ""
  }
</div>

<script>
(function () {
  const root = document.currentScript && document.currentScript.previousElementSibling;
  if (!root || !(root instanceof HTMLElement)) return;
  const data = window.__SNAPSERVE_BILL_DATA__ || {};
  const setText = function (selector, value) {
    const element = root.querySelector(selector);
    if (element) element.textContent = value || "";
  };
  setText('[data-snaps-field="customer-name"]', data.customerName || "Walk-in Guest");
  setText('[data-snaps-field="order-type"]', data.orderType || "");
  setText('[data-snaps-field="table-name"]', data.tableName || "-");
  setText('[data-snaps-field="token-number"]', data.tokenNumber || "-");
  setText('[data-snaps-field="cashier-name"]', data.cashierName || "");
  setText('[data-snaps-field="timestamp"]', data.createdAt ? new Date(data.createdAt).toLocaleString() : "");
  setText('[data-snaps-field="subtotal"]', data.subtotal != null ? Number(data.subtotal).toFixed(2) : "0.00");
  setText('[data-snaps-field="discount"]', data.discount != null ? Number(data.discount).toFixed(2) : "0.00");
  setText('[data-snaps-field="tax"]', data.tax != null ? Number(data.tax).toFixed(2) : "0.00");
  setText('[data-snaps-field="total"]', data.total != null ? Number(data.total).toFixed(2) : "0.00");
  const itemsBody = root.querySelector('[data-snaps-field="items-body"]');
  if (itemsBody) {
    const items = Array.isArray(data.items) ? data.items : [];
    itemsBody.innerHTML = items.map(function (item) {
      const name = String(item.name || "Item").replace(/[&<>"']/g, function (char) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char] || char);
      });
      const quantity = item.quantity != null ? item.quantity : 1;
      const totalPrice = item.totalPrice != null ? Number(item.totalPrice).toFixed(2) : "0.00";
      return '<tr><td>' + name + ' x' + quantity + '</td><td class="snapserve-right">' + totalPrice + '</td></tr>';
    }).join('');
  }
}());
</script>`;

const buildKotSnippet = (settings: KOTPrintSettings, paperSize: "58mm" | "80mm" = "80mm"): string => `
<style id="snapserve-kot-snippet-style">
  [data-snapserve-overlay="kot"] {
    margin: 0 auto;
    padding: 12px;
    max-width: ${paperSize === "58mm" ? "220px" : "300px"};
    font-family: "Courier New", monospace;
    color: #111;
  }
  [data-snapserve-overlay="kot"] .snapserve-snippet-card {
    margin-bottom: 10px;
    border: 1px dashed rgba(17, 24, 39, 0.25);
    border-radius: 12px;
    padding: 10px 12px;
    background: #fff;
  }
  [data-snapserve-overlay="kot"] .snapserve-snippet-title {
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: #6b7280;
    margin-bottom: 6px;
  }
  [data-snapserve-overlay="kot"] .snapserve-snippet-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px 12px;
  }
  [data-snapserve-overlay="kot"] .snapserve-snippet-label {
    font-size: 10px;
    color: #6b7280;
    margin-bottom: 2px;
  }
  [data-snapserve-overlay="kot"] .snapserve-snippet-value {
    font-size: 12px;
    font-weight: 700;
  }
  [data-snapserve-overlay="kot"] table {
    width: 100%;
    border-collapse: collapse;
  }
  [data-snapserve-overlay="kot"] td {
    padding: 3px 0;
    vertical-align: top;
    font-size: 11px;
  }
  [data-snapserve-overlay="kot"] .snapserve-right {
    text-align: right;
  }
</style>

<div data-snapserve-overlay="kot">
  <div class="snapserve-snippet-card">
    <div class="snapserve-snippet-title">Order Header</div>
    <div class="snapserve-snippet-grid">
      <div><div class="snapserve-snippet-label">Order No</div><div class="snapserve-snippet-value" data-snaps-field="order-no"></div></div>
      <div><div class="snapserve-snippet-label">Order Type</div><div class="snapserve-snippet-value" data-snaps-field="order-type"></div></div>
      <div><div class="snapserve-snippet-label">Table</div><div class="snapserve-snippet-value" data-snaps-field="table-name"></div></div>
      <div><div class="snapserve-snippet-label">Date</div><div class="snapserve-snippet-value" data-snaps-field="order-date"></div></div>
    </div>
  </div>
  ${
    settings.includeOrderNotes
      ? `
        <div class="snapserve-snippet-card">
          <div class="snapserve-snippet-title">Order Notes</div>
          <div class="snapserve-snippet-value">Order notes enabled</div>
        </div>
      `
      : ""
  }
  ${
    settings.includeModifierDetails
      ? `
        <div class="snapserve-snippet-card">
          <div class="snapserve-snippet-title">Modifiers</div>
          <div class="snapserve-snippet-value">Modifier details enabled</div>
        </div>
      `
      : ""
  }
  <div class="snapserve-snippet-card">
    <div class="snapserve-snippet-title">Items</div>
    <table><tbody data-snaps-field="items-body"></tbody></table>
  </div>
  <div class="snapserve-snippet-card">
    <div class="snapserve-snippet-title">Copies</div>
    <div class="snapserve-snippet-value" data-snaps-field="duplicate-copies"></div>
  </div>
</div>

<script>
(function () {
  const root = document.currentScript && document.currentScript.previousElementSibling;
  if (!root || !(root instanceof HTMLElement)) return;
  const data = window.__SNAPSERVE_KOT_DATA__ || {};
  const setText = function (selector, value) {
    const element = root.querySelector(selector);
    if (element) element.textContent = value || "";
  };
  setText('[data-snaps-field="order-no"]', data.orderNo || data.orderId || "");
  setText('[data-snaps-field="order-type"]', data.orderType || "");
  setText('[data-snaps-field="table-name"]', data.tableName || "-");
  setText('[data-snaps-field="order-date"]', data.createdAt ? new Date(data.createdAt).toLocaleDateString() : "");
  setText('[data-snaps-field="duplicate-copies"]', String(${settings.duplicateCopies}));
  const itemsBody = root.querySelector('[data-snaps-field="items-body"]');
  if (itemsBody) {
    const items = Array.isArray(data.items) ? data.items : [];
    itemsBody.innerHTML = items.map(function (item) {
      const name = String(item.name || "Item").replace(/[&<>"']/g, function (char) {
        return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[char] || char);
      });
      const quantity = item.quantity != null ? item.quantity : 1;
      const time = item.time || "--:--";
      return '<tr><td>' + name + '</td><td class="snapserve-right">' + quantity + '</td><td class="snapserve-right">' + time + '</td></tr>';
    }).join('');
  }
}());
</script>`;

export const applyBillTemplateSnippets = (
  templateHtml: string,
  settings: ReceiptPrintSettings,
  paperSize?: "58mm" | "80mm"
): string => {
  const sanitizedTemplate = stripInjectedSnippetArtifacts(templateHtml, "BILL");
  const withSnippet = insertAfterBodyOpen(sanitizedTemplate, buildBillSnippet(settings));
  return embedSettingsMeta(withSnippet, "BILL", settings, { paperSize: paperSize ?? settings.paperSize });
};

export const applyKotTemplateSnippets = (
  templateHtml: string,
  settings: KOTPrintSettings,
  paperSize: "58mm" | "80mm" = "80mm"
): string => {
  const sanitizedTemplate = stripInjectedSnippetArtifacts(templateHtml, "KOT");
  const withSnippet = insertAfterBodyOpen(sanitizedTemplate, buildKotSnippet(settings, paperSize));
  return embedSettingsMeta(withSnippet, "KOT", settings, { paperSize });
};

export const renderBillTemplatePreview = (
  templateHtml: string,
  settings: ReceiptPrintSettings,
  data: ReceiptPreviewData
): string => {
  const sanitizedTemplate = stripInjectedSnippetArtifacts(templateHtml, "BILL");
  const withPreviewLogo = applyBillLogoPreview(sanitizedTemplate, settings);
  return injectDataIntoTemplate(withPreviewLogo, "BILL", data);
};

export const renderKotTemplatePreview = (
  templateHtml: string,
  settings: KOTPrintSettings,
  data: KOTPreviewData,
  paperSize: "58mm" | "80mm" = "80mm"
): string => {
  // Map KOTPreviewData → KotTemplateData (the shape injectDataIntoTemplate expects).
  const kotTemplateData = {
    orderNo: data.orderId,
    orderDate: data.createdAt ? new Date(data.createdAt).toLocaleDateString() : "",
    orderType: data.orderType,
    tableName: data.tableName,
    items: data.items.map((item) => ({
      name: item.name,
      qty: item.quantity,
      time: item.time,
    })),
    paperSize,
  };
  const sanitizedTemplate = stripInjectedSnippetArtifacts(templateHtml, "KOT");
  return injectDataIntoTemplate(sanitizedTemplate, "KOT", kotTemplateData);
};
