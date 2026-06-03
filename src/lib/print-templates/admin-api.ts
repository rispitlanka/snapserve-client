import { AUTH_API_BASE_URL } from "@/lib/auth/constants";

export type GlobalTemplateType = "KOT" | "BILL";

export interface GlobalTemplateResult {
  type: GlobalTemplateType;
  htmlContent: string;
}

// ─── GET /admin/templates/{type} ────────────────────────────────────────────

export const fetchGlobalTemplate = async (
  accessToken: string,
  type: GlobalTemplateType
): Promise<GlobalTemplateResult | null> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}/admin/templates/${type}`,
    {
      method: "GET",
      credentials: "omit",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
    }
  );

  if (response.status === 404) return null;

  if (!response.ok) {
    let message = `Failed to load ${type} template.`;
    try {
      const body = (await response.json()) as Record<string, unknown>;
      const msg =
        typeof body.message === "string"
          ? body.message
          : typeof body.error === "string"
            ? body.error
            : null;
      if (msg) message = msg;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }

  const body = (await response.json()) as Record<string, unknown>;

  // Handle { htmlContent: "..." }, { data: { htmlContent: "..." } }, or plain string body
  const candidate =
    typeof body.data === "object" && body.data !== null
      ? (body.data as Record<string, unknown>)
      : body;

  const htmlContent =
    typeof candidate.htmlContent === "string"
      ? candidate.htmlContent
      : typeof candidate.html === "string"
        ? candidate.html
        : typeof candidate.template === "string"
          ? candidate.template
          : "";

  return {
    type,
    htmlContent,
  };
};

// ─── POST /admin/templates ───────────────────────────────────────────────────

export const uploadGlobalTemplate = async (
  accessToken: string,
  type: GlobalTemplateType,
  htmlContent: string
): Promise<void> => {
  const blob = new Blob([htmlContent], { type: "text/html" });
  const file = new File([blob], `${type.toLowerCase()}-template.html`, {
    type: "text/html",
  });

  const form = new FormData();
  form.append("type", type);
  form.append("template", file);

  const response = await fetch(`${AUTH_API_BASE_URL}/admin/templates`, {
    method: "POST",
    credentials: "omit",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: form,
  });

  if (!response.ok) {
    let message = `Failed to upload ${type} template.`;
    try {
      const body = (await response.json()) as Record<string, unknown>;
      const msg =
        typeof body.message === "string"
          ? body.message
          : typeof body.error === "string"
            ? body.error
            : null;
      if (msg) message = msg;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
};
