import { AUTH_API_BASE_URL } from '../auth/constants';
import type {
  DeliveryPoint,
  DeliverySettings,
  DeliveryZone,
  UpdateDeliverySettingsPayload,
  UpsertDeliveryZonePayload,
} from './types';

const getAuthHeaders = (accessToken?: string) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
};

const parseErrorText = async (response: Response, fallbackMessage: string) => {
  try {
    const contentType = response.headers.get('Content-Type') || '';
    if (contentType.includes('application/json')) {
      const body = (await response.json()) as Record<string, unknown>;
      const rawMessage = body.message ?? body.error ?? body.detail;
      if (typeof rawMessage === 'string' && rawMessage.trim())
        return rawMessage;
      if (Array.isArray(rawMessage) && rawMessage.length > 0) {
        return rawMessage.join(', ');
      }
    } else {
      const text = (await response.text()).trim();
      if (text) return text;
    }
  } catch {
    // fall through
  }
  return fallbackMessage;
};

const requestJson = async <TResponse>(
  path: string,
  accessToken: string,
  options: RequestInit,
  fallbackMessage: string,
): Promise<TResponse> => {
  const response = await fetch(`${AUTH_API_BASE_URL}${path}`, {
    ...options,
    credentials: 'omit',
    headers: {
      ...getAuthHeaders(accessToken),
      ...(options.headers ?? {}),
    },
  });

  if (!response.ok) {
    throw new Error(await parseErrorText(response, fallbackMessage));
  }

  const contentType = response.headers.get('Content-Type') || '';
  if (!contentType.includes('application/json')) {
    return {} as TResponse;
  }

  return (await response.json()) as TResponse;
};

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;

const asNumber = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
};

const asString = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

const parsePoint = (raw: unknown): DeliveryPoint | null => {
  const record = asRecord(raw);
  if (!record) return null;
  const lat = asNumber(record.lat);
  const lng = asNumber(record.lng);
  if (lat == null || lng == null) return null;
  return { lat, lng };
};

const parseZone = (raw: unknown): DeliveryZone | null => {
  const record = asRecord(raw);
  if (!record) return null;
  const id = asString(record.id);
  const name = asString(record.name);
  const deliveryAmount = asNumber(record.deliveryAmount) ?? 0;
  const points = Array.isArray(record.points)
    ? record.points
        .map(parsePoint)
        .filter((point): point is DeliveryPoint => Boolean(point))
    : [];
  if (!id || !name || points.length < 3) return null;
  return { id, name, deliveryAmount, points };
};

const parseSettings = (raw: unknown): DeliverySettings => {
  const root = asRecord(raw) ?? {};
  const body = asRecord(root.data) ?? root;
  const zonesRaw = Array.isArray(body.zones) ? body.zones : [];
  return {
    restaurantId: asString(body.restaurantId),
    deliveryEnabled: Boolean(body.deliveryEnabled),
    deliveryLat: asNumber(body.deliveryLat),
    deliveryLng: asNumber(body.deliveryLng),
    zones: zonesRaw
      .map(parseZone)
      .filter((zone): zone is DeliveryZone => Boolean(zone)),
  };
};

export const getDeliverySettings = async (
  accessToken: string,
): Promise<DeliverySettings> => {
  const body = await requestJson<unknown>(
    '/restaurants/me/delivery-settings',
    accessToken,
    { method: 'GET' },
    'Failed to load delivery settings.',
  );
  return parseSettings(body);
};

export const updateDeliverySettings = async (
  accessToken: string,
  payload: UpdateDeliverySettingsPayload,
): Promise<
  Pick<DeliverySettings, 'deliveryEnabled' | 'deliveryLat' | 'deliveryLng'>
> => {
  const body = await requestJson<unknown>(
    '/restaurants/me/delivery-settings',
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    'Failed to update delivery settings.',
  );
  const record = asRecord(body) ?? {};
  return {
    deliveryEnabled: Boolean(record.deliveryEnabled),
    deliveryLat: asNumber(record.deliveryLat),
    deliveryLng: asNumber(record.deliveryLng),
  };
};

export const createDeliveryZone = async (
  accessToken: string,
  payload: UpsertDeliveryZonePayload,
): Promise<DeliveryZone> => {
  const body = await requestJson<unknown>(
    '/restaurants/me/delivery-zones',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
    'Failed to create delivery zone.',
  );
  const zone = parseZone(body);
  if (!zone) throw new Error('Invalid delivery zone response.');
  return zone;
};

export const updateDeliveryZone = async (
  accessToken: string,
  zoneId: string,
  payload: Partial<UpsertDeliveryZonePayload>,
): Promise<DeliveryZone> => {
  const body = await requestJson<unknown>(
    `/restaurants/me/delivery-zones/${encodeURIComponent(zoneId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
    'Failed to update delivery zone.',
  );
  const zone = parseZone(body);
  if (!zone) throw new Error('Invalid delivery zone response.');
  return zone;
};

export const deleteDeliveryZone = async (
  accessToken: string,
  zoneId: string,
): Promise<void> => {
  await requestJson(
    `/restaurants/me/delivery-zones/${encodeURIComponent(zoneId)}`,
    accessToken,
    { method: 'DELETE' },
    'Failed to delete delivery zone.',
  );
};
