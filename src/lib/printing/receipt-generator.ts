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
  const logoUrl = settings.logoUrl?.trim() || "/images/logo/logo-icon.svg";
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
      body { margin: 0; padding: 12px; background: #f4f4f5; font-family: "Courier New", monospace; font-size: ${fontSize}; }
      .receipt { width: ${width}; margin: 0 auto; background: #fff; border: 1px solid #ddd; padding: 12px; }
      .logo-wrap { text-align: center; margin-bottom: 8px; }
      .logo { width: 56px; height: 56px; object-fit: contain; }
      .center { text-align: center; }
      .left { text-align: left; }
      .right { text-align: right; }
      .line { border-bottom: 1px ${settings.borderStyle} #111; margin: 8px 0; }
      .muted { color: #52525b; font-size: 11px; }
      table { width: 100%; border-collapse: collapse; }
      td { padding: 2px 0; vertical-align: top; }
      .totals td { font-weight: 700; }
      @media print {
        body { margin: 0; padding: 0; background: #fff; }
        .receipt { border: none; width: 100%; padding: 0; }
      }
      ${settings.customCss}
    </style>
  </head>
  <body>
    <div class="receipt">
      ${maybe(
        settings.displayOptions.showLogo,
        `<div class="logo-wrap"><img class="logo" src="${escapeHtml(logoUrl)}" alt="Restaurant logo" /></div>`
      )}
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
