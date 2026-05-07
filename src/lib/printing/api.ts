import { AUTH_API_BASE_URL } from "@/lib/auth";
import { DEFAULT_PRINT_SETTINGS } from "./defaults";
import type { PrintTemplateResponse, PrintTemplateType, RestaurantPrintSettings } from "./types";

const getAuthHeaders = (accessToken?: string): HeadersInit => {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return headers;
};

export const getPrintSettings = async (
  accessToken: string,
  restaurantId?: string
): Promise<RestaurantPrintSettings> => {
  const url = new URL(`${AUTH_API_BASE_URL}/settings/printing`);
  if (restaurantId) url.searchParams.set("restaurantId", restaurantId);

  const response = await fetch(url.toString(), {
    method: "GET",
    headers: getAuthHeaders(accessToken),
    credentials: "omit",
  });

  if (!response.ok) {
    return { ...DEFAULT_PRINT_SETTINGS, restaurantId: restaurantId || "" };
  }

  const body = (await response.json()) as { data?: RestaurantPrintSettings };
  return body.data ?? { ...DEFAULT_PRINT_SETTINGS, restaurantId: restaurantId || "" };
};

export const updatePrintSettings = async (
  accessToken: string,
  payload: RestaurantPrintSettings
): Promise<RestaurantPrintSettings> => {
  const response = await fetch(`${AUTH_API_BASE_URL}/settings/printing`, {
    method: "PUT",
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify(payload),
    credentials: "omit",
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => "");
    throw new Error(errorText || "Failed to update print settings.");
  }

  const body = (await response.json()) as { data?: RestaurantPrintSettings };
  return body.data ?? payload;
};

const extractTemplateHtml = (payload: unknown): string => {
  if (typeof payload === "string") return payload;
  if (!payload || typeof payload !== "object") return "";
  const obj = payload as Record<string, unknown>;
  const data = (obj.data && typeof obj.data === "object" ? obj.data : obj) as Record<string, unknown>;
  const candidates = ["templateHtml", "template", "html", "content"];
  for (const key of candidates) {
    const value = data[key];
    if (typeof value === "string") return value;
  }
  return "";
};

export const getPrintTemplate = async (
  accessToken: string,
  type: PrintTemplateType
): Promise<PrintTemplateResponse> => {
  const response = await fetch(`${AUTH_API_BASE_URL}/restaurants/me/templates/${encodeURIComponent(type)}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    credentials: "omit",
  });

  const rawText = await response.text();
  if (!response.ok) {
    throw new Error(rawText || "Failed to fetch print template.");
  }

  let parsed: unknown = rawText;
  try {
    parsed = rawText ? (JSON.parse(rawText) as unknown) : "";
  } catch {
    parsed = rawText;
  }

  return {
    type,
    templateHtml: extractTemplateHtml(parsed),
  };
};

export const uploadPrintTemplate = async (
  accessToken: string,
  type: PrintTemplateType,
  templateFile: File
): Promise<void> => {
  const formData = new FormData();
  formData.append("type", type);
  formData.append("template", templateFile);

  const response = await fetch(`${AUTH_API_BASE_URL}/restaurants/me/templates`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: formData,
    credentials: "omit",
  });

  if (!response.ok) {
    const text = (await response.text()).trim();
    throw new Error(text || "Failed to upload print template.");
  }
};
