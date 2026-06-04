import { AUTH_API_BASE_URL } from "@/lib/auth/constants";
import { parseGlobalPrintTemplate, PRINT_API_PATHS, type PrintTemplateType } from "@/lib/print";

const authHeaders = (accessToken: string) => ({
  Authorization: `Bearer ${accessToken}`,
  Accept: "application/json",
});

export const fetchRestaurantPrintTemplate = async (
  accessToken: string,
  type: PrintTemplateType
): Promise<string | null> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}${PRINT_API_PATHS.restaurantPrintTemplate(type)}`,
    {
      method: "GET",
      credentials: "omit",
      headers: authHeaders(accessToken),
    }
  );

  if (response.status === 404) return null;

  if (!response.ok) {
    let message = `Failed to load ${type} print template.`;
    try {
      const body = (await response.json()) as Record<string, unknown>;
      if (typeof body.message === "string") message = body.message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }

  const raw = (await response.json()) as unknown;
  const parsed = parseGlobalPrintTemplate(raw, type);
  return parsed?.html?.trim() ?? null;
};
