import { AUTH_API_BASE_URL } from '@/lib/auth/constants';
import {
  DEFAULT_BILL_PRINT_SETTINGS,
  parsePrintApiError,
  parseRestaurantPrintSettings,
  PRINT_API_PATHS,
  type BillPrintSettings,
  type KotPrintSettings,
  type PrintTemplateType,
  type PutRestaurantPrintSettingsBody,
  type RestaurantPrintSettingsResponse,
} from '@/lib/print';

const authHeaders = (accessToken: string) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${accessToken}`,
  Accept: 'application/json',
});

export class PrintSettingsApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'PrintSettingsApiError';
    this.status = status;
    this.code = code;
  }
}

const parseErrorResponse = async (
  response: Response,
  fallback: string,
): Promise<PrintSettingsApiError> => {
  let message = fallback;
  let code: string | undefined;
  try {
    const raw = (await response.json()) as unknown;
    const parsed = parsePrintApiError(raw, fallback);
    message = parsed.message ?? fallback;
    code = parsed.code;
  } catch {
    /* ignore */
  }
  return new PrintSettingsApiError(message, response.status, code);
};

export const fetchRestaurantPrintSettings = async <T extends PrintTemplateType>(
  accessToken: string,
  type: T,
): Promise<RestaurantPrintSettingsResponse<T> | null> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}${PRINT_API_PATHS.restaurantPrintSettings(type)}`,
    {
      method: 'GET',
      credentials: 'omit',
      headers: authHeaders(accessToken),
    },
  );

  if (response.status === 404) return null;

  if (!response.ok) {
    throw await parseErrorResponse(
      response,
      `Failed to load ${type} print settings.`,
    );
  }

  const raw = (await response.json()) as unknown;
  const parsed = parseRestaurantPrintSettings(raw, type);
  if (!parsed) {
    throw new PrintSettingsApiError(
      `Invalid ${type} print settings response.`,
      502,
    );
  }
  return parsed;
};

export const fetchBillPrintSettings = async (
  accessToken: string,
): Promise<BillPrintSettings> => {
  const result = await fetchRestaurantPrintSettings(accessToken, 'BILL');
  return result?.settings ?? { ...DEFAULT_BILL_PRINT_SETTINGS };
};

export const fetchKotPrintSettings = async (
  accessToken: string,
): Promise<KotPrintSettings> => {
  const result = await fetchRestaurantPrintSettings(accessToken, 'KOT');
  return result?.settings ?? {};
};

export const putRestaurantPrintSettings = async <T extends PrintTemplateType>(
  accessToken: string,
  type: T,
  body: PutRestaurantPrintSettingsBody<T>,
): Promise<RestaurantPrintSettingsResponse<T>> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}${PRINT_API_PATHS.restaurantPrintSettings(type)}`,
    {
      method: 'PUT',
      credentials: 'omit',
      headers: authHeaders(accessToken),
      body: JSON.stringify(body),
    },
  );

  if (!response.ok) {
    throw await parseErrorResponse(
      response,
      `Failed to save ${type} print settings.`,
    );
  }

  const raw = (await response.json()) as unknown;
  const parsed = parseRestaurantPrintSettings(raw, type);
  if (!parsed) {
    throw new PrintSettingsApiError(
      `Invalid ${type} print settings response.`,
      502,
    );
  }
  return parsed;
};

export const putBillPrintSettings = async (
  accessToken: string,
  settings: BillPrintSettings,
): Promise<RestaurantPrintSettingsResponse<'BILL'>> =>
  putRestaurantPrintSettings(accessToken, 'BILL', { settings });

/** Phase 3 aliases — same as `fetchRestaurantPrintSettings` / `putRestaurantPrintSettings`. */
export const fetchPrintSettings = fetchRestaurantPrintSettings;
export const putPrintSettings = putRestaurantPrintSettings;
