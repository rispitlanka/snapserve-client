import type { ActiveDraftOrder, PosTable } from '../state/pos.types';

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const pickString = (
  record: Record<string, unknown>,
  keys: string[],
): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

const getOrderRecordRoots = (
  order: Record<string, unknown>,
): Record<string, unknown>[] =>
  [
    order,
    asRecord(order.order),
    asRecord(order.data),
    asRecord(asRecord(order.data)?.order),
  ].filter((node): node is Record<string, unknown> => Boolean(node));

const normalizeTableName = (value: string): string =>
  value
    .trim()
    .toLowerCase()
    .replace(/^table\s*/i, '')
    .trim();

/** Map a raw table id or name to a catalog table id when possible. */
export const resolvePosTableId = (
  rawTableRef: string,
  tables: PosTable[],
): string => {
  const raw = rawTableRef.trim();
  if (!raw) return '';

  const byId = tables.find((table) => table.id === raw);
  if (byId) return byId.id;

  const normalized = normalizeTableName(raw);
  if (!normalized) return raw;

  const byName = tables.find(
    (table) => normalizeTableName(table.name) === normalized,
  );
  if (byName) return byName.id;

  const byLooseName = tables.find((table) => {
    const name = normalizeTableName(table.name);
    return (
      name === normalized ||
      table.name.trim().toLowerCase() === raw.toLowerCase()
    );
  });
  return byLooseName?.id ?? raw;
};

const parseTableNameFromRemarks = (remarks: string): string => {
  const match = remarks.match(/table\s*:?\s*([^\n,;]+)/i);
  return match?.[1]?.trim() ?? '';
};

/** Raw table id from any supported nesting (`table`, `order.table`, etc.). */
export const getTableRefFromOrder = (
  order: Record<string, unknown>,
): string => {
  for (const root of getOrderRecordRoots(order)) {
    const tableNode = asRecord(root.table);
    const directRef =
      pickString(root, ['tableId', 'table_id']) ||
      pickString(tableNode ?? {}, ['id', 'tableId', 'table_id']);
    if (directRef) return directRef;
  }
  return '';
};

/** Resolve catalog table id from a server order payload. */
export const resolveTableIdFromOrder = (
  order: Record<string, unknown>,
  tables: PosTable[],
): string => {
  for (const root of getOrderRecordRoots(order)) {
    const tableNode = asRecord(root.table);
    const directRef =
      pickString(root, ['tableId', 'table_id']) ||
      pickString(tableNode ?? {}, ['id', 'tableId', 'table_id']);

    if (directRef) {
      const resolved = resolvePosTableId(directRef, tables);
      if (tables.some((table) => table.id === resolved)) return resolved;
    }

    const tableName =
      pickString(tableNode ?? {}, [
        'name',
        'tableName',
        'table_name',
        'number',
        'label',
      ]) ||
      pickString(root, [
        'tableName',
        'table_name',
        'tableNumber',
        'table_number',
      ]);

    if (tableName) {
      const resolved = resolvePosTableId(tableName, tables);
      if (tables.some((table) => table.id === resolved)) return resolved;
    }
  }

  for (const root of getOrderRecordRoots(order)) {
    const remarksTable = parseTableNameFromRemarks(
      pickString(root, ['remarks', 'notes', 'remark']),
    );
    if (!remarksTable) continue;
    const resolved = resolvePosTableId(remarksTable, tables);
    if (tables.some((table) => table.id === resolved)) return resolved;
  }

  const fallbackRef = getTableRefFromOrder(order);
  return fallbackRef ? resolvePosTableId(fallbackRef, tables) : '';
};

/** Resolve catalog table id for a local draft (field, label, or name). */
export const resolveDraftTableId = (
  draft: ActiveDraftOrder,
  tables: PosTable[],
): string => {
  const fromField = resolvePosTableId(draft.selectedTable, tables);
  if (fromField && tables.some((table) => table.id === fromField)) {
    return fromField;
  }

  const labelMatch = draft.label
    .trim()
    .match(/^table\s+(.+)$/i)?.[1]
    ?.trim();
  if (labelMatch) {
    const resolved = resolvePosTableId(labelMatch, tables);
    if (tables.some((table) => table.id === resolved)) return resolved;
  }

  return '';
};

export const isDraftAssignedToTable = (
  draft: ActiveDraftOrder,
  tables: PosTable[],
): boolean => Boolean(resolveDraftTableId(draft, tables));
