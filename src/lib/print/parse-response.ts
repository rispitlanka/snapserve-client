import type {
  GlobalPrintTemplateResponse,
  KotPrintDataPayload,
  PrintApiErrorBody,
  PrintBillResponse,
  PrintKotResponse,
  PrintPreviewResponse,
  PrintTemplateType,
  RestaurantPrintSettingsResponse,
} from './contracts';
import { normalizeBillPrintSettings } from './normalize-bill-print-settings';

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

export const unwrapApiData = (raw: unknown): Record<string, unknown> | null => {
  const root = asRecord(raw);
  if (!root) return null;
  const data = asRecord(root.data);
  return data ?? root;
};

const pickString = (obj: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
};

const pickStringArray = (
  obj: Record<string, unknown>,
  keys: string[],
): string[] => {
  for (const key of keys) {
    const v = obj[key];
    if (!Array.isArray(v)) continue;
    const out = v.filter(
      (item): item is string =>
        typeof item === 'string' && item.trim().length > 0,
    );
    if (out.length > 0) return out;
  }
  return [];
};

const pickNumber = (
  obj: Record<string, unknown>,
  keys: string[],
): number | undefined => {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return undefined;
};

const pickBool = (
  obj: Record<string, unknown>,
  keys: string[],
): boolean | undefined => {
  for (const key of keys) {
    const v = obj[key];
    if (typeof v === 'boolean') return v;
  }
  return undefined;
};

export const parsePrintApiError = (
  raw: unknown,
  fallbackMessage: string,
): PrintApiErrorBody => {
  const body = unwrapApiData(raw) ?? asRecord(raw);
  if (!body) return { message: fallbackMessage };
  return {
    message: pickString(body, ['message', 'error']) || fallbackMessage,
    code: pickString(body, ['code']) || undefined,
    details: asRecord(body.details) ?? undefined,
  };
};

export const parsePrintKotResponse = (
  raw: unknown,
): PrintKotResponse | null => {
  const body = unwrapApiData(raw);
  if (!body) return null;

  const orderId = pickString(body, ['orderId', 'order_id', 'id']);
  const html = pickString(body, ['html', 'htmlContent', 'kotHtml']);
  const printedLineIds = pickStringArray(body, [
    'printedLineIds',
    'printed_line_ids',
    'orderLineIds',
  ]);

  if (!orderId) return null;

  let kotData: KotPrintDataPayload | undefined;
  const kotNode =
    asRecord(body.kotData) ?? asRecord(body.kot_data) ?? asRecord(body.data);
  if (kotNode) {
    const linesRaw = kotNode.lines ?? kotNode.orderLines;
    const lines = Array.isArray(linesRaw)
      ? linesRaw
          .map((row) => {
            const line = asRecord(row);
            if (!line) return null;
            const orderLineId = pickString(line, [
              'orderLineId',
              'order_line_id',
              'id',
            ]);
            const name = pickString(line, ['name', 'menuItemName', 'itemName']);
            if (!orderLineId || !name) return null;
            return {
              orderLineId,
              name,
              quantity: Math.max(1, pickNumber(line, ['quantity', 'qty']) ?? 1),
              variantName:
                pickString(line, ['variantName', 'variant_name']) || undefined,
              notes: pickString(line, ['notes', 'remarks']) || undefined,
            };
          })
          .filter((line): line is NonNullable<typeof line> => Boolean(line))
      : [];

    kotData = {
      invoiceNumber:
        pickString(kotNode, ['invoiceNumber', 'invoice_number']) || undefined,
      tableName: pickString(kotNode, ['tableName', 'table_name']) || undefined,
      orderType:
        pickString(kotNode, ['orderType', 'order_type', 'saleType']) ||
        undefined,
      tokenNumber:
        pickString(kotNode, ['tokenNumber', 'token_number']) || undefined,
      createdAt: pickString(kotNode, ['createdAt', 'created_at']) || undefined,
      lines,
    };
  }

  if (!html && !kotData?.lines?.length) return null;

  return {
    orderId,
    printedLineIds,
    html: html || '',
    templateVersion: pickNumber(body, ['templateVersion', 'template_version']),
    printedAt: pickString(body, ['printedAt', 'printed_at']) || undefined,
    alreadyPrinted: pickBool(body, ['alreadyPrinted', 'already_printed']),
    kotData,
  };
};

export const parsePrintBillResponse = (
  raw: unknown,
): PrintBillResponse | null => {
  const body = unwrapApiData(raw);
  if (!body) return null;

  const orderId = pickString(body, ['orderId', 'order_id', 'id']);
  const html = pickString(body, ['html', 'htmlContent', 'billHtml']);
  if (!orderId || !html) return null;

  return {
    orderId,
    html,
    templateVersion: pickNumber(body, ['templateVersion', 'template_version']),
  };
};

export const parseRestaurantPrintSettings = <T extends PrintTemplateType>(
  raw: unknown,
  type: T,
): RestaurantPrintSettingsResponse<T> | null => {
  const body = unwrapApiData(raw);
  if (!body) return null;

  const settingsRaw = body.settings ?? body;
  if (
    !settingsRaw ||
    typeof settingsRaw !== 'object' ||
    Array.isArray(settingsRaw)
  ) {
    return null;
  }

  return {
    type,
    settings:
      type === 'BILL'
        ? normalizeBillPrintSettings(settingsRaw)
        : (settingsRaw as RestaurantPrintSettingsResponse<T>['settings']),
    updatedAt: pickString(body, ['updatedAt', 'updated_at']) || undefined,
  };
};

export const parseGlobalPrintTemplate = (
  raw: unknown,
  type: PrintTemplateType,
): GlobalPrintTemplateResponse | null => {
  const body = unwrapApiData(raw);
  if (!body) return null;

  const html =
    pickString(body, ['html', 'htmlContent', 'template']) ||
    (typeof raw === 'string' ? raw.trim() : '');
  if (!html) return null;

  const engineRaw = pickString(body, ['engine']);
  const engine = engineRaw === 'handlebars' ? engineRaw : undefined;

  return {
    type,
    html,
    engine,
    version: pickNumber(body, ['version']),
    updatedAt: pickString(body, ['updatedAt', 'updated_at']) || undefined,
  };
};

export const parsePrintPreviewResponse = (
  raw: unknown,
): PrintPreviewResponse | null => {
  const body = unwrapApiData(raw);
  if (!body) return null;
  const html = pickString(body, ['html', 'htmlContent']);
  return html ? { html } : null;
};
