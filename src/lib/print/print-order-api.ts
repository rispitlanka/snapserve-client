import { AUTH_API_BASE_URL } from '@/lib/auth/constants';
import {
  PRINT_API_PATHS,
  type PrintBillRequest,
  type PrintBillResponse,
  type PrintKotRequest,
  type PrintKotResponse,
} from './contracts';
import {
  parsePrintApiError,
  parsePrintBillResponse as parseBill,
  parsePrintKotResponse as parseKot,
} from './parse-response';

const authHeaders = (accessToken: string) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${accessToken}`,
  Accept: 'application/json',
});

export class PrintOrderApiError extends Error {
  readonly status: number;
  readonly code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'PrintOrderApiError';
    this.status = status;
    this.code = code;
  }
}

const throwFromResponse = async (
  response: Response,
  fallback: string,
): Promise<never> => {
  let message = fallback;
  let code: string | undefined;
  const text = (await response.text()).trim();
  if (text) {
    try {
      const parsed = parsePrintApiError(JSON.parse(text) as unknown, fallback);
      message = parsed.message ?? fallback;
      code = parsed.code;
    } catch {
      message = text;
    }
  }
  throw new PrintOrderApiError(message, response.status, code);
};

/**
 * PATCH /orders/{orderId}/kot/print
 * Marks lines as KOT-printed; returns server-rendered kitchen HTML.
 */
export const printOrderKOT = async (
  accessToken: string,
  orderId: string,
  request: PrintKotRequest,
): Promise<PrintKotResponse> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}${PRINT_API_PATHS.orderKotPrint(orderId)}`,
    {
      method: 'PATCH',
      credentials: 'omit',
      headers: authHeaders(accessToken),
      body: JSON.stringify(request),
    },
  );

  if (!response.ok) {
    await throwFromResponse(response, 'Failed to print KOT.');
  }

  const text = (await response.text()).trim();
  if (!text) {
    throw new PrintOrderApiError('Empty KOT print response.', 502);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new PrintOrderApiError('Invalid KOT print response.', 502);
  }

  const parsed = parseKot(raw);
  if (!parsed) {
    throw new PrintOrderApiError(
      'KOT print response missing html or kotData (see docs/print-backend-api.md §3.6).',
      502,
    );
  }
  return parsed;
};

/** Convenience wrapper — only unprinted line IDs, no reprint. */
export const printOrderKOTLines = async (
  accessToken: string,
  orderId: string,
  orderLineIds: string[],
  options?: { reprint?: boolean },
): Promise<PrintKotResponse> =>
  printOrderKOT(accessToken, orderId, {
    orderLineIds,
    reprint: options?.reprint ?? false,
  });

/**
 * POST /orders/{orderId}/bill/print
 * Returns server-rendered customer bill HTML.
 */
export const printOrderBill = async (
  accessToken: string,
  orderId: string,
  request: PrintBillRequest = {},
): Promise<PrintBillResponse> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}${PRINT_API_PATHS.orderBillPrint(orderId)}`,
    {
      method: 'POST',
      credentials: 'omit',
      headers: authHeaders(accessToken),
      body: JSON.stringify(request),
    },
  );

  if (!response.ok) {
    await throwFromResponse(response, 'Failed to print bill.');
  }

  const text = (await response.text()).trim();
  if (!text) {
    throw new PrintOrderApiError('Empty bill print response.', 502);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    throw new PrintOrderApiError('Invalid bill print response.', 502);
  }

  const parsed = parseBill(raw);
  if (!parsed?.html) {
    throw new PrintOrderApiError(
      'Bill print response missing html (see docs/print-backend-api.md §3.7).',
      502,
    );
  }
  return parsed;
};
