import { AUTH_API_BASE_URL } from "../auth/constants";
import type { PrintTemplateType } from "./types";

const RESTAURANT_TEMPLATE_API_BASE_URL = `${AUTH_API_BASE_URL}/restaurants/me/templates`;

const HTML_LIKE_PATTERN = /<(?:!doctype|html|head|body|div|section|table|style|script)\b/i;

const isHtmlLike = (value: string): boolean => HTML_LIKE_PATTERN.test(value.trim());

const parseApiError = async (response: Response, fallbackMessage: string): Promise<string> => {
  try {
    const contentType = response.headers.get("Content-Type") || "";
    if (contentType.includes("application/json")) {
      const body = (await response.json()) as Record<string, unknown>;
      const rawMessage = body.message ?? body.error ?? body.detail;
      if (typeof rawMessage === "string" && rawMessage.trim()) return rawMessage;
      if (Array.isArray(rawMessage) && rawMessage.length > 0) {
        const joined = rawMessage.filter((value): value is string => typeof value === "string").join(", ");
        if (joined) return joined;
      }
    } else {
      const text = (await response.text()).trim();
      if (text) return text;
    }
  } catch {
    // Fall back to the generic message below.
  }

  return fallbackMessage;
};

const extractTemplateHtml = (payload: unknown): string => {
  if (typeof payload === "string") {
    return isHtmlLike(payload) ? payload : payload.trim();
  }

  if (!payload || typeof payload !== "object") return "";

  const obj = payload as Record<string, unknown>;
  const directCandidates = ["htmlContent", "templateHtml", "template", "html", "content", "body", "data", "result", "payload"];

  for (const key of directCandidates) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value;
  }

  for (const wrapperKey of ["data", "result", "payload"]) {
    const nested = obj[wrapperKey];
    if (!nested || typeof nested !== "object" || Array.isArray(nested)) continue;
    const nestedObj = nested as Record<string, unknown>;
    for (const key of ["templateHtml", "template", "html", "content", "body"]) {
      const value = nestedObj[key];
      if (typeof value === "string" && value.trim()) return value;
    }
  }

  return "";
};

export const getRestaurantTemplate = async (accessToken: string, type: PrintTemplateType): Promise<string> => {
  const url = `${RESTAURANT_TEMPLATE_API_BASE_URL}/${encodeURIComponent(type)}`;

  const response = await fetch(url, {
    method: "GET",
    cache: "no-store",
    credentials: "omit",
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });

  if (response.status === 404 || response.status === 204) {
    return "";
  }

  if (!response.ok) {
    throw new Error(await parseApiError(response, `Failed to load ${type} restaurant template.`));
  }

  const rawText = await response.text();
  let parsed: unknown = rawText;
  try {
    parsed = rawText ? (JSON.parse(rawText) as unknown) : "";
  } catch {
    parsed = rawText;
  }

  return extractTemplateHtml(parsed) || (isHtmlLike(rawText) ? rawText : rawText.trim());
};
