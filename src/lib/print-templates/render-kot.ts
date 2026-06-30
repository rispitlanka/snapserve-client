import type { KotPrintSettings } from '@/lib/print';
import { formatPrintTime } from '@/lib/print-templates/format-print-datetime';
import {
  buildKotItemsHtml,
  buildLegacyKotTbodyRows,
  hydrateLegacyKotTemplate,
  mapKotLinesToContext,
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
    variantName: 'Regular',
    addons: [{ id: 'a1', name: 'Extra egg', price: 50 }],
  },
  {
    id: '2',
    name: 'Lime Juice',
    category: 'Drinks',
    price: 450,
    lineId: 'line-2',
    menuItemId: '2',
    quantity: 2,
    variantName: '',
    addons: [],
  },
]);

const SAMPLE_ORDER_TIME = formatPrintTime(new Date());

export const SAMPLE_KOT_PREVIEW_DATA = {
  invoiceNumber: 'INV-20260430-001',
  invoiceId: 'INV-20260430-001',
  orderNo: 'INV-20260430-001',
  tableName: 'T-04',
  table: 'T-04',
  orderType: 'DINEIN',
  orderTypeLabel: 'Dine-In',
  saleType: 'DINEIN',
  tokenNumber: 'A16',
  createdAt: new Date().toISOString(),
  orderDate: new Date().toLocaleDateString(),
  orderTime: SAMPLE_ORDER_TIME,
  cashierName: 'Cashier 01',
  customerName: 'Walk-in Guest',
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
    time: SAMPLE_ORDER_TIME,
    variantName: line.variantName,
    notes: line.notes,
    addons: line.addons,
  })),
  itemsHtml: buildKotItemsHtml(SAMPLE_KOT_LINES),
  itemsTbodyHtml: buildLegacyKotTbodyRows(SAMPLE_KOT_LINES, SAMPLE_ORDER_TIME),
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

  const context = mergePrintContext(
    kotSettingsToContext(settings),
    data as Record<string, unknown>,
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
