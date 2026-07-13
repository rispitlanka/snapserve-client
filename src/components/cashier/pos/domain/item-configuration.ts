import { isDefaultVariantName } from '@/lib/menu/constants';
import type { MenuItem, MenuItemAddon, MenuItemVariant } from '../types';

export type ItemConfigurationSubmit = {
  variantId: string;
  addonIds: string[];
  quantity: number;
  notes: string;
  /** Cashier-overridden unit price when editing a cart line. */
  unitPrice?: number;
};

export type ItemConfigurationDraft = {
  id: string;
  variantId: string;
  addonIds: string[];
  quantity: number;
  notes: string;
};

export const createConfigurationId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `cfg-${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const resolveSelectedAddons = (
  menuItem: MenuItem | null,
  addonIds: string[],
): MenuItemAddon[] => {
  const catalog = menuItem?.addons ?? [];
  return catalog.filter((addon) => addonIds.includes(addon.id));
};

export const getVariantById = (
  menuItem: MenuItem | null,
  variantId: string,
): MenuItemVariant | null => {
  if (!menuItem || !variantId) return null;
  return menuItem.variants?.find((variant) => variant.id === variantId) ?? null;
};

export const getBaseMenuPrice = (menuItem: MenuItem | null): number =>
  menuItem?.price ?? 0;

export const getVariantAdjustment = (
  menuItem: MenuItem | null,
  variant: MenuItemVariant | null,
): number => {
  if (!variant || !menuItem) return 0;
  return Math.max(variant.price - menuItem.price, 0);
};

export const getAddonsUnitTotal = (addons: MenuItemAddon[]): number =>
  addons.reduce((sum, addon) => sum + addon.price, 0);

export const getConfigurationUnitPrice = (
  menuItem: MenuItem | null,
  variant: MenuItemVariant | null,
  addons: MenuItemAddon[],
): number =>
  (variant?.price ?? menuItem?.price ?? 0) + getAddonsUnitTotal(addons);

export const getConfigurationLineTotal = (
  menuItem: MenuItem | null,
  variant: MenuItemVariant | null,
  addons: MenuItemAddon[],
  quantity: number,
): number =>
  getConfigurationUnitPrice(menuItem, variant, addons) * Math.max(quantity, 1);

export const formatAddonSummary = (addons: MenuItemAddon[]): string =>
  addons.map((addon) => addon.name).join(', ');

export const addonsToIds = (addons: MenuItemAddon[]): string[] =>
  addons.map((addon) => addon.id);

export const getAddonSignaturePart = (addons: MenuItemAddon[]): string =>
  addons
    .map((addon) => addon.id)
    .sort()
    .join(',');

export const getAutoSelectedVariant = (
  menuItem: MenuItem | null,
): MenuItemVariant | null => {
  const variants = menuItem?.variants ?? [];
  if (!variants.length) return null;
  return (
    variants.find(
      (variant) => variant.isDefault || isDefaultVariantName(variant.name),
    ) ?? variants[0]
  );
};

/** POS customize modal is only needed when the cashier must pick a variant and/or add-ons. */
export const requiresItemConfigurationModal = (menuItem: MenuItem): boolean => {
  const variants = menuItem.variants ?? [];
  const addons = menuItem.addons ?? [];
  return variants.length > 1 || addons.length > 0;
};
