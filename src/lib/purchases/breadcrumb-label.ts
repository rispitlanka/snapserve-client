export const PURCHASE_BREADCRUMB_EVENT =
  'app:purchase-breadcrumb-label-updated';

export const setPurchaseBreadcrumbReference = (
  purchaseId: string,
  referenceNo: string,
): void => {
  if (typeof window === 'undefined') return;

  const id = decodeURIComponent(purchaseId).trim();
  const label = referenceNo.trim();
  if (!id || !label || label === '—') return;

  try {
    window.sessionStorage.setItem(`purchase-breadcrumb:${id}`, label);
    window.dispatchEvent(new Event(PURCHASE_BREADCRUMB_EVENT));
  } catch {
    /* ignore */
  }
};
