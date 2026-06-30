const getField = (record: Record<string, unknown>, keys: string[]): string => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return '';
};

const resolveObject = (value: unknown): Record<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
};

export const getSaleRowTimestampMs = (
  row: Record<string, unknown>,
): number | null => {
  const raw =
    row.invoiceDate ??
    row.createdAt ??
    row.created_at ??
    row.orderDate ??
    row.date ??
    resolveObject(row.order)?.invoiceDate ??
    resolveObject(row.order)?.createdAt;
  if (typeof raw === 'string' && raw.trim()) {
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};

export const getSaleRowRegisterId = (row: Record<string, unknown>): string => {
  const nestedRegister = resolveObject(row.register);
  return (
    getField(row, ['registerId', 'register_id']) ||
    getField(nestedRegister ?? {}, ['id', 'registerId', 'register_id'])
  );
};

export const isDateInRange = (
  dateStr: string,
  startDate: string,
  endDate: string,
): boolean => {
  if (!dateStr) return false;
  const ts = Date.parse(`${dateStr.slice(0, 10)}T12:00:00`);
  const startTs = Date.parse(`${startDate}T00:00:00`);
  const endTs = Date.parse(`${endDate}T23:59:59.999`);
  if (
    !Number.isFinite(ts) ||
    !Number.isFinite(startTs) ||
    !Number.isFinite(endTs)
  )
    return false;
  return ts >= startTs && ts <= endTs;
};

export const filterSalesByDateRange = (
  rows: Array<Record<string, unknown>>,
  startDate: string,
  endDate: string,
): Array<Record<string, unknown>> => {
  if (!startDate || !endDate) return rows;
  return rows.filter((row) => {
    const ts = getSaleRowTimestampMs(row);
    if (ts === null) return false;
    const dateStr = new Date(ts).toISOString().slice(0, 10);
    return isDateInRange(dateStr, startDate, endDate);
  });
};

export const filterSalesByRegister = (
  rows: Array<Record<string, unknown>>,
  registerId: string,
): Array<Record<string, unknown>> => {
  if (!registerId.trim()) return rows;
  const target = registerId.trim();
  return rows.filter((row) => getSaleRowRegisterId(row) === target);
};
