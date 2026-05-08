/**
 * @deprecated Phase 5 — DEAD CODE, safe to delete.
 *
 * This module (`receipt-generator.ts`) contains `generateReceiptHtml` and
 * `generateKOTPreviewHtml`, which were used to produce hard-coded HTML
 * templates for printing. Per the print-workflow-plan.md, all production
 * printing must now go through the backend-sourced template pipeline:
 *
 *   loadPrintTemplate → injectDataIntoTemplate → popup.print()
 *
 * As of Phase 5 there are NO imports of this file anywhere in the codebase.
 * It is kept temporarily to ease review. Delete this file once confirmed.
 */
import type { ReceiptPreviewData, ReceiptPrintSettings } from "./types";

const escapeHtml = (value: string): string =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");

export const generateReceiptHtml = (
  settings: ReceiptPrintSettings,
  data: ReceiptPreviewData,
  currency = "LKR"
): string => {
  const alignment = settings.alignment;
  const width = settings.paperSize === "58mm" ? "220px" : "300px";
  const paperSize = settings.paperSize;
  const fontSize = settings.fontSize === "small" ? "12px" : settings.fontSize === "medium" ? "14px" : "16px";

  const rows = data.items
    .flatMap((item) => {
      const itemRows = [
        `
      <tr>
        <td>${escapeHtml(item.name)} x${item.quantity}</td>
        <td class="right">${currency} ${item.totalPrice.toFixed(2)}</td>
      </tr>
    `,
      ];

      if ((item.addons?.length ?? 0) > 0) {
        itemRows.push(
          ...item.addons!.map(
            (addon) => `
      <tr>
        <td class="muted">&nbsp;&nbsp;+ ${escapeHtml(addon.name)} x${addon.quantity}</td>
        <td class="right muted">${currency} ${addon.totalPrice.toFixed(2)}</td>
      </tr>
    `
          )
        );
      }

      return itemRows;
    })
    .join("");

  const maybe = (enabled: boolean, html: string) => (enabled ? html : "");
  const details: string[] = [];

  if (settings.displayOptions.showStoreInfo) {
    details.push(`<div class="muted">Order Type: ${escapeHtml(data.orderType)}</div>`);
    if (data.tableName) {
      details.push(`<div class="muted">Table: ${escapeHtml(data.tableName)}</div>`);
    }
    if (data.tokenNumber) {
      details.push(`<div class="muted">Token: ${escapeHtml(data.tokenNumber)}</div>`);
    }
  }

  if (settings.displayOptions.showCashierName && data.cashierName) {
    details.push(`<div class="muted">Cashier: ${escapeHtml(data.cashierName)}</div>`);
  }

  if (settings.displayOptions.showCustomerInfo && data.customerName) {
    details.push(`<div class="muted">Customer: ${escapeHtml(data.customerName)}</div>`);
  }

  return `
<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Receipt</title>
    <style>
      @page { size: ${paperSize} auto; margin: 0; }
      html, body { width: ${paperSize}; margin: 0; padding: 0; }
      body {
          background: #f4f4f5;
          font-family: "Courier New", monospace;
          font-size: ${fontSize};
          font-weight: 700;
          color: #000;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .receipt { width: ${width}; margin: 0 auto; background: #fff; border: 1px solid #ddd; padding: 12px; }
      .logo-wrap { text-align: center; margin-bottom: 2px; }
      .logo { width: ${settings.logoSize || 56}px; height: ${settings.logoSize || 56}px; object-fit: contain; display: block; margin: 0 auto; }
      .center { text-align: center; }
      .left { text-align: left; }
      .right { text-align: right; }
      .line { border-bottom: 1px ${settings.borderStyle} #111; margin: 8px 0; }
      .muted { color: #52525b; font-size: 11px; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 2px 0; vertical-align: top; }
      .totals td { font-weight: 700; }
      .item-name { font-weight: 700; }
      .muted { font-weight: 600; }
      @media print {
          html, body { width: ${paperSize}; margin: 0; padding: 0; background: #fff; }
          body { background: #fff; font-weight: 700; color: #000; }
          .receipt { border: none; width: 100%; padding: 0; }
      }
      ${settings.customCss}
    </style>
  </head>
  <body>
    <div class="receipt">
      <!-- Logo temporarily removed from printed bill -->
      ${maybe(
        settings.displayOptions.showStoreInfo && Boolean(settings.headerText),
        `<div class="${alignment}">${escapeHtml(settings.headerText)}</div>`
      )}
      <div class="line"></div>
      <div class="${alignment}">
        <div><strong>${escapeHtml(data.invoiceNumber)}</strong></div>
        ${maybe(
          settings.displayOptions.showTimestamp,
          `<div class="muted">${escapeHtml(new Date(data.createdAt).toLocaleString())}</div>`
        )}
        ${details.join("")}
      </div>
      <div class="line"></div>
      ${maybe(
        settings.displayOptions.showItemDetails,
        `<table>${rows}</table>`
      )}
      <div class="line"></div>
      <table>
        <tr><td>Subtotal</td><td class="right">${currency} ${data.subtotal.toFixed(2)}</td></tr>
        <tr><td>Discount</td><td class="right">-${currency} ${data.discount.toFixed(2)}</td></tr>
        ${maybe(
          settings.displayOptions.showTaxBreakdown,
          `<tr><td>Tax</td><td class="right">${currency} ${data.tax.toFixed(2)}</td></tr>`
        )}
        <tr class="totals"><td>Total</td><td class="right">${currency} ${data.total.toFixed(2)}</td></tr>
      </table>
      <div class="line"></div>
      ${maybe(Boolean(settings.footerText), `<div class="${alignment} muted">${escapeHtml(settings.footerText)}</div>`)}
    </div>
  </body>
</html>
`;
};

export interface KOTPreviewData {
  orderId: string;
  orderType: string;
  tableName?: string;
  items: Array<{
    name: string;
    quantity: number;
    addons?: Array<{ name: string; quantity: number }>;
  }>;
  createdAt: string;
}

export const generateKOTPreviewHtml = (data: KOTPreviewData, paperSize: "58mm" | "80mm" = "80mm"): string => {
  const now = new Date(data.createdAt);
  const dateStr = now.toLocaleDateString();
  const timeStr = now.toLocaleTimeString();
  const previewWidth = paperSize === "58mm" ? "220px" : "300px";

  const itemRows = data.items
    .map(
      (item) => `
    <tr>
      <td class="item-name">${escapeHtml(item.name)}</td>
      <td class="right">${item.quantity}</td>
      <td class="right">${timeStr}</td>
    </tr>
    ${
      (item.addons?.length ?? 0) > 0
        ? item.addons!.map(
            (addon) => `
    <tr>
      <td class="addon-name">&nbsp;&nbsp;+ ${escapeHtml(addon.name)} x${addon.quantity}</td>
      <td></td>
      <td></td>
    </tr>
  `
          ).join("")
        : ""
    }
  `
    )
    .join("");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>KOT - Kitchen Order Ticket</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }

  @page {
    size: ${paperSize} auto;
    margin: 0;
  }

  html, body {
    width: ${paperSize};
    margin: 0;
    padding: 0;
  }

  body {
    font-family: 'Courier New', Courier, monospace;
    background: #f0f0f0;
    display: flex;
    justify-content: center;
    align-items: flex-start;
    padding: 30px;
  }

  .kot {
    width: ${previewWidth};
    background: #fff;
    padding: 16px 18px;
    box-shadow: 0 2px 10px rgba(0,0,0,0.15);
  }

  .header {
    text-align: center;
    margin-bottom: 10px;
  }

  .new-order-label {
    font-size: 20px;
    font-weight: bold;
    letter-spacing: 2px;
    text-transform: uppercase;
  }

  .order-date {
    font-size: 13px;
    font-weight: normal;
    margin-left: 6px;
  }

  .order-no {
    font-size: 14px;
    margin-top: 2px;
  }

  .order-type {
    font-size: 26px;
    font-weight: bold;
    margin-top: 6px;
    letter-spacing: 1px;
  }

  .divider {
    border: none;
    border-top: 1px dashed #555;
    margin: 10px 0;
  }

  table {
    width: 100%;
    font-size: 12px;
    border-collapse: collapse;
  }

  thead tr th {
    font-weight: bold;
    padding: 4px 2px;
    text-align: left;
    border-bottom: 1px solid #000;
  }

  thead tr th.right {
    text-align: right;
  }

  tbody tr td {
    padding: 8px 2px;
    font-size: 13px;
    vertical-align: top;
  }

  tbody tr td.right {
    text-align: right;
  }

  .item-name {
    font-weight: bold;
  }

  .addon-name {
    font-size: 11px;
    color: #666;
  }

  .footer {
    text-align: center;
    font-size: 9px;
    color: #888;
    margin-top: 12px;
    border-top: 1px dashed #ccc;
    padding-top: 6px;
  }

  @media print {
      html, body {
      width: ${paperSize};
      margin: 0;
      padding: 0;
      background: #fff;
    }
    body {
      background: none;
      padding: 0;
    }
      .kot {
      box-shadow: none;
      width: ${paperSize};
    }
  }
</style>
</head>
<body>
<div class="kot">
  <div class="header">
    <div class="new-order-label">
      NEW ORDER <span class="order-date">${escapeHtml(dateStr)}</span>
    </div>
    <div class="order-no">Order No: <strong>${escapeHtml(data.orderId)}</strong></div>
    <div class="order-type">${escapeHtml(data.orderType.toUpperCase())}</div>
    ${data.tableName ? `<div style="font-size: 14px; margin-top: 4px;">Table: <strong>${escapeHtml(data.tableName)}</strong></div>` : ""}
  </div>

  <hr class="divider">

  <table>
    <thead>
      <tr>
        <th>Item</th>
        <th class="right">Qty</th>
        <th class="right">Time</th>
      </tr>
    </thead>
    <tbody>
      ${itemRows}
    </tbody>
  </table>

  <hr class="divider">

  <div class="footer">
    Kitchen Order Ticket
  </div>
</div>
</body>
</html>
  `;
};
