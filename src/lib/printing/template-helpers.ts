import type { PrintTemplateType, ReceiptPreviewData } from "./types";

type KotTemplateData = {
  orderDate: string;
  orderNo: string;
  orderType: string;
  items: Array<{ name: string; qty: number; time: string }>;
};

const WINDOW_DATA_KEY: Record<PrintTemplateType, string> = {
  BILL: "__SNAPSERVE_BILL_DATA__",
  KOT: "__SNAPSERVE_KOT_DATA__",
};

const stripInjectedWindowDataScript = (templateHtml: string, type: PrintTemplateType): string => {
  const windowKey = WINDOW_DATA_KEY[type];
  const legacyKeys = type === "BILL" ? ["billData"] : ["kotData", "kotPreviewData"];
  const keys = [windowKey, ...legacyKeys];

  let sanitized = templateHtml;
  // Remove any previously injected/legacy window data assignment scripts so
  // stale/sample payloads never override live order payload at print time.
  for (const key of keys) {
    sanitized = sanitized.replace(
      new RegExp(`<script[^>]*>\\s*window\\.${key}\\s*=\\s*[\\s\\S]*?<\\/script>\\s*`, "gi"),
      ""
    );
  }

  return sanitized;
};

const injectScriptIntoTemplate = (templateHtml: string, script: string): string => {
  if (templateHtml.includes("</head>")) {
    return templateHtml.replace("</head>", `${script}\n</head>`);
  }

  if (templateHtml.includes("<head>")) {
    return templateHtml.replace("<head>", `<head>\n${script}`);
  }

  return `${script}\n${templateHtml}`;
};

export const injectDataIntoTemplate = <T extends ReceiptPreviewData | KotTemplateData>(
  templateHtml: string,
  type: PrintTemplateType,
  data: T
): string => {
  const sanitizedTemplateHtml = stripInjectedWindowDataScript(templateHtml, type);
  const script = `<script>window.${WINDOW_DATA_KEY[type]} = ${JSON.stringify(data)};</script>`;
  return injectScriptIntoTemplate(sanitizedTemplateHtml, script);
};