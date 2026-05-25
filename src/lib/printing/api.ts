import { AUTH_API_BASE_URL } from "../auth/constants";
import { cachePrintTemplate, getCachedPrintTemplate } from "./storage";
import type { PrintTemplateResponse, PrintTemplateType } from "./types";

const HTML_LIKE_PATTERN = /<(?:!doctype|html|head|body|div|section|table|style|script)\b/i;

const TEMPLATE_API_BASE_URL = `${AUTH_API_BASE_URL}/restaurants/me/templates`;

const getTemplateUrl = (type: PrintTemplateType): string =>
  `${TEMPLATE_API_BASE_URL}/${encodeURIComponent(type)}`;

const getAuthHeaders = (accessToken?: string): Record<string, string> => {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  return headers;
};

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

const requestTemplateHtml = async (
  url: string,
  accessToken: string,
  fallbackMessage: string
): Promise<string> => {
  try {
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      credentials: "omit",
      headers: getAuthHeaders(accessToken),
    });

    if (response.status === 404 || response.status === 204) {
      return "";
    }

    if (!response.ok) {
      throw new Error(await parseApiError(response, fallbackMessage));
    }

    const rawText = await response.text();
    let parsed: unknown = rawText;
    try {
      parsed = rawText ? (JSON.parse(rawText) as unknown) : "";
    } catch {
      parsed = rawText;
    }

    return extractTemplateHtml(parsed) || (isHtmlLike(rawText) ? rawText : rawText.trim());
  } catch (error) {
    if (error instanceof Error) {
      throw error;
    }

    throw new Error(fallbackMessage);
  }
};

const extractTemplateHtml = (payload: unknown): string => {
  if (typeof payload === "string") {
    return isHtmlLike(payload) ? payload : "";
  }

  if (!payload || typeof payload !== "object") return "";

  const obj = payload as Record<string, unknown>;
  const directCandidates = ["templateHtml", "template", "html", "content", "data", "result", "payload"];

  // 1) Direct keys on the top-level response.
  for (const key of directCandidates) {
    const value = obj[key];
    if (typeof value === "string" && isHtmlLike(value)) return value;
  }

  // 2) Common nested wrappers (e.g. { data: { templateHtml: "..." } }).
  for (const wrapperKey of ["data", "result", "payload"]) {
    const nested = obj[wrapperKey];
    if (!nested || typeof nested !== "object" || Array.isArray(nested)) continue;
    const nestedObj = nested as Record<string, unknown>;
    for (const key of ["templateHtml", "template", "html", "content", "body"]) {
      const value = nestedObj[key];
      if (typeof value === "string" && isHtmlLike(value)) return value;
    }
  }

  // 3) Fallback: scan one level deep for any HTML-like string.
  for (const value of Object.values(obj)) {
    if (typeof value === "string" && isHtmlLike(value)) return value;
    if (value && typeof value === "object" && !Array.isArray(value)) {
      for (const nestedValue of Object.values(value as Record<string, unknown>)) {
        if (typeof nestedValue === "string" && isHtmlLike(nestedValue)) return nestedValue;
      }
    }
  }

  return "";
};

export const getPrintTemplate = async (
  accessToken: string,
  type: PrintTemplateType
): Promise<PrintTemplateResponse> => {
  const templateHtml = await requestTemplateHtml(
    getTemplateUrl(type),
    accessToken,
    `Failed to load ${type} print template.`
  );

  if (templateHtml.trim()) {
    cachePrintTemplate(type, templateHtml);
  }

  return { type, templateHtml };
};

export const loadPrintTemplate = async (
  accessToken: string,
  type: PrintTemplateType
): Promise<PrintTemplateResponse> => {
  const cachedTemplateHtml = getCachedPrintTemplate(type);
  if (cachedTemplateHtml.trim()) {
    return { type, templateHtml: cachedTemplateHtml };
  }

  return getPrintTemplate(accessToken, type);
};

export const uploadPrintTemplate = async (
  accessToken: string,
  type: PrintTemplateType,
  templateFile: File
): Promise<void> => {
  const templateHtml = await templateFile.text().catch(() => "");
  if (!templateHtml.trim()) {
    throw new Error(`Cannot save an empty ${type} print template.`);
  }

  const response = await fetch(TEMPLATE_API_BASE_URL, {
    method: "POST",
    cache: "no-store",
    credentials: "omit",
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify({
      type,
      templateHtml,
    }),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, `Failed to save ${type} print template.`));
  }

  cachePrintTemplate(type, templateHtml);
};
