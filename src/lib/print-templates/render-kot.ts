import type { KotPrintSettings } from '@/lib/print';
import {
  formatPrintDate,
  formatPrintTime,
} from '@/lib/print-templates/format-print-datetime';
import {
  buildKotItemsHtml,
  buildLegacyKotTbodyRows,
  hydrateLegacyKotTemplate,
  mapKotLinesToContext,
  resolveKotOrderStatusLabel,
  resolveKotOrderTypeDisplay,
  resolveKotShowCustomerName,
  sanitizeKotRenderContext,
  type KotLineContext,
} from './kot-preview-data';
import {
  kotSettingsToContext,
  mergePrintContext,
  renderPrintTemplate,
} from './engine';

const SAMPLE_KOT_LINES: KotLineContext[] = mapKotLinesToContext([
  {
    id: '1',
    name: 'Chicken Kottu',
    category: 'Mains',
    price: 1250,
    lineId: 'line-1',
    menuItemId: '1',
    quantity: 1,
    variantName: 'Large',
    addons: [{ id: 'a1', name: 'Extra egg', price: 50 }],
  },
  {
    id: '2',
    name: 'Fried Rice',
    category: 'Mains',
    price: 950,
    lineId: 'line-2',
    menuItemId: '2',
    quantity: 1,
    variantName: 'default',
    addons: [],
  },
  {
    id: '3',
    name: 'Lime Juice',
    category: 'Drinks',
    price: 450,
    lineId: 'line-3',
    menuItemId: '3',
    quantity: 2,
    variantName: '',
    addons: [],
  },
]);

const SAMPLE_ORDER_DATE = formatPrintDate(new Date());
const SAMPLE_ORDER_TIME = formatPrintTime(new Date());

export const SAMPLE_KOT_PREVIEW_DATA = {
  invoiceNumber: 'INV-20260430-001',
  invoiceId: 'INV-20260430-001',
  orderNo: 'INV-20260430-001',
  tableName: 'T-04',
  table: 'T-04',
  orderType: 'DINEIN',
  orderTypeLabel: 'Dine-In',
  orderTypeDisplay: resolveKotOrderTypeDisplay('DINEIN', 'T-04'),
  saleType: 'DINEIN',
  tokenNumber: 'A16',
  createdAt: new Date().toISOString(),
  orderDate: SAMPLE_ORDER_DATE,
  orderTime: SAMPLE_ORDER_TIME,
  orderDateTimeLine: `${SAMPLE_ORDER_DATE} - ${SAMPLE_ORDER_TIME}`,
  orderStatusLabel: resolveKotOrderStatusLabel(false),
  isRunningOrder: false,
  cashierName: 'Cashier 01',
  customerName: 'John Smith',
  showCustomerName: resolveKotShowCustomerName('John Smith'),
  showItemDetails: true,
  lines: SAMPLE_KOT_LINES,
  orderLines: SAMPLE_KOT_LINES,
  items: SAMPLE_KOT_LINES.map((line) => ({
    id: line.orderLineId,
    name: line.name,
    itemName: line.name,
    menuItemName: line.name,
    quantity: line.quantity,
    qty: line.quantity,
    variantName: line.variantName,
    notes: line.notes,
    addons: line.addons,
  })),
  itemsHtml: buildKotItemsHtml(SAMPLE_KOT_LINES),
  itemsTbodyHtml: buildLegacyKotTbodyRows(SAMPLE_KOT_LINES),
} as const;

export type KotRenderData =
  typeof SAMPLE_KOT_PREVIEW_DATA | Record<string, unknown>;

export const renderKotHtml = (
  templateHtml: string,
  settings: KotPrintSettings,
  data: KotRenderData,
): string => {
  const trimmed = templateHtml.trim();
  if (!trimmed) return '';

  const context = sanitizeKotRenderContext(
    mergePrintContext(
      kotSettingsToContext(settings),
      data as Record<string, unknown>,
    ),
  );

  try {
    const rendered = renderPrintTemplate(trimmed, context);
    return hydrateLegacyKotTemplate(rendered, context);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Template render failed.';
    throw new Error(`KOT template error: ${message}`);
  }
};

export const renderKotPreviewHtml = (
  templateHtml: string,
  settings: KotPrintSettings = {},
): string =>
  renderKotHtml(templateHtml, settings, {
    ...SAMPLE_KOT_PREVIEW_DATA,
    createdAt: new Date().toISOString(),
  });
