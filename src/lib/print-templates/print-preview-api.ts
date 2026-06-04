import { AUTH_API_BASE_URL } from "@/lib/auth/constants";
import { parsePrintPreviewResponse, PRINT_API_PATHS, type PrintTemplateType } from "@/lib/print";

const authHeaders = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
  Accept: "application/json",
});

/** Optional server-rendered preview (Phase 3.10) — 404 returns null. */
export const fetchRestaurantPrintPreview = async (
  accessToken: string,
  type: PrintTemplateType
): Promise<string | null> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}${PRINT_API_PATHS.restaurantPrintPreview(type)}`,
    {
      method: "GET",
      credentials: "omit",
      headers: authHeaders(accessToken),
    }
  );

  if (response.status === 404) return null;

  if (!response.ok) {
    return null;
  }

  const raw = (await response.json()) as unknown;
  const parsed = parsePrintPreviewResponse(raw);
  return parsed?.html?.trim() ?? null;
};
