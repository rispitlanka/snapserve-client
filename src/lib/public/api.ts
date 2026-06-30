import { AUTH_API_BASE_URL } from '@/lib/auth/constants';

export const fetchPublicBill = async (
  invoiceId: string,
  restaurantId: string,
): Promise<Record<string, unknown> | null> => {
  try {
    const response = await fetch(
      `${AUTH_API_BASE_URL}/public/orders/${encodeURIComponent(invoiceId)}/bill?restaurantId=${encodeURIComponent(restaurantId)}`,
      { method: 'GET' },
    );
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
};
