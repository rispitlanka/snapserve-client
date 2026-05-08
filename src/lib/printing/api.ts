import { cachePrintTemplate, getCachedPrintTemplate } from "./storage";
import type { PrintTemplateResponse, PrintTemplateType } from "./types";

const HTML_LIKE_PATTERN = /<(?:!doctype|html|head|body|div|section|table|style|script)\b/i;

const isHtmlLike = (value: string): boolean => HTML_LIKE_PATTERN.test(value.trim());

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
  void accessToken;
  // Endpoint calls are intentionally disabled for now.
  // Templates are loaded from local cache first, then bundled defaults.
  const cachedTemplateHtml = getCachedPrintTemplate(type);
  if (cachedTemplateHtml.trim()) {
    return { type, templateHtml: cachedTemplateHtml };
  }

  const bundledTemplatePath = type === "BILL" ? "/print-templates/bill_invoice.html" : "/print-templates/kot_ticket.html";
  let templateHtml = "";
  try {
    const response = await fetch(bundledTemplatePath, { method: "GET", credentials: "omit" });
    if (response.ok) {
      const rawText = await response.text();
      let parsed: unknown = rawText;
      try {
        parsed = rawText ? (JSON.parse(rawText) as unknown) : "";
      } catch {
        parsed = rawText;
      }
      templateHtml = extractTemplateHtml(parsed) || (isHtmlLike(rawText) ? rawText : "");
    }
  } catch {
    templateHtml = "";
  }

  if (templateHtml.trim()) {
    cachePrintTemplate(type, templateHtml);
  }
  return {
    type,
    templateHtml,
  };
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
  void accessToken;
  // Endpoint calls are intentionally disabled for now.
  // Persist template locally so admin edits are immediately used for printing.

  const templateHtml = await templateFile.text().catch(() => "");
  if (templateHtml.trim()) {
    cachePrintTemplate(type, templateHtml);
  }
};
