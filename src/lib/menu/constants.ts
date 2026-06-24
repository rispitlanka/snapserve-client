/** Canonical name for the single-price / base menu variant. */
export const DEFAULT_VARIANT_NAME = "default";

export const isDefaultVariantName = (name: string): boolean =>
  name.trim().toLowerCase() === DEFAULT_VARIANT_NAME;
