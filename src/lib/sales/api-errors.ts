export const parseApiErrorMessage = (
  raw: string,
  fallback: string,
  status?: number,
): string => {
  const trimmed = raw.trim();
  if (!trimmed) {
    return status ? `${fallback} (${status})` : fallback;
  }

  try {
    const body = JSON.parse(trimmed) as Record<string, unknown>;
    const message =
      typeof body.message === 'string'
        ? body.message.trim()
        : typeof body.error === 'string'
          ? body.error.trim()
          : '';
    if (message) return message;
  } catch {
    /* not JSON */
  }

  return trimmed;
};

export class SaleApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'SaleApiError';
    this.status = status;
  }
}

export const getSaleApiErrorStatus = (error: unknown): number =>
  error instanceof SaleApiError ? error.status : 0;

export const isRegisterAccountClosedError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    getSaleApiErrorStatus(error) === 403 ||
    message.includes('register account is closed') ||
    message.includes('new account must be opened')
  );
};

export const isInvoiceIdConflictError = (error: unknown): boolean => {
  if (!(error instanceof Error)) return false;
  const message = error.message.toLowerCase();
  return (
    message.includes('unique invoice id') ||
    message.includes('could not assign a unique invoice')
  );
};

/** Errors where KOT preview/print can continue locally without server order sync. */
export const isKotLocalPrintFallbackError = (error: unknown): boolean =>
  isRegisterAccountClosedError(error) || isInvoiceIdConflictError(error);
