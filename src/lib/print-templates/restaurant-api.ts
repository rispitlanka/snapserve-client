import { AUTH_API_BASE_URL } from '@/lib/auth/constants';
import type { GlobalTemplateType } from './admin-api';

export type RestaurantTemplateType = GlobalTemplateType;

export interface RestaurantTemplateResult {
  type: RestaurantTemplateType;
  htmlContent: string;
}

const extractHtmlContent = (body: Record<string, unknown>): string => {
  const candidate =
    typeof body.data === 'object' && body.data !== null
      ? (body.data as Record<string, unknown>)
      : body;

  if (typeof candidate.htmlContent === 'string') return candidate.htmlContent;
  if (typeof candidate.templateHtml === 'string') return candidate.templateHtml;
  if (typeof candidate.html === 'string') return candidate.html;
  if (typeof candidate.template === 'string') return candidate.template;
  return '';
};

export const fetchRestaurantTemplate = async (
  accessToken: string,
  type: RestaurantTemplateType,
): Promise<RestaurantTemplateResult | null> => {
  const response = await fetch(
    `${AUTH_API_BASE_URL}/restaurants/me/templates/${type}`,
    {
      method: 'GET',
      credentials: 'omit',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
    },
  );

  if (response.status === 404) return null;

  if (!response.ok) {
    let message = `Failed to load ${type} template.`;
    try {
      const body = (await response.json()) as Record<string, unknown>;
      const msg =
        typeof body.message === 'string'
          ? body.message
          : typeof body.error === 'string'
            ? body.error
            : null;
      if (msg) message = msg;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }

  const body = (await response.json()) as Record<string, unknown>;
  const htmlContent = extractHtmlContent(body);

  return { type, htmlContent };
};

/**
 * @deprecated Phase 8 — restaurant settings are saved via PUT /restaurants/me/print-settings/BILL.
 * Kept only for emergency manual migration; not used by PrintSettingsClient.
 */
export const uploadRestaurantTemplate = async (
  accessToken: string,
  type: RestaurantTemplateType,
  htmlContent: string,
): Promise<void> => {
  const blob = new Blob([htmlContent], { type: 'text/html' });
  const file = new File([blob], `${type.toLowerCase()}-template.html`, {
    type: 'text/html',
  });

  const form = new FormData();
  form.append('type', type);
  form.append('template', file);

  const response = await fetch(
    `${AUTH_API_BASE_URL}/restaurants/me/templates`,
    {
      method: 'POST',
      credentials: 'omit',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    },
  );

  if (!response.ok) {
    let message = `Failed to save ${type} template.`;
    try {
      const body = (await response.json()) as Record<string, unknown>;
      const msg =
        typeof body.message === 'string'
          ? body.message
          : typeof body.error === 'string'
            ? body.error
            : null;
      if (msg) message = msg;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
};
