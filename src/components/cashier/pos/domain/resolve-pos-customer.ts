import { createCustomer, listCustomers } from '@/lib/customers';
import type { CustomerChoice } from '../types';
import { normalizePosCustomers } from './pos.normalizers';

const normalizeMobile = (mobile: string): string => mobile.replace(/\D/g, '');

export const findPosCustomerByMobile = (
  customers: CustomerChoice[],
  mobile: string,
): CustomerChoice | null => {
  const normalizedMobile = normalizeMobile(mobile);
  if (!normalizedMobile) return null;

  return (
    customers.find(
      (customer) => normalizeMobile(customer.mobileNumber) === normalizedMobile,
    ) ?? null
  );
};

const isDuplicateCustomerError = (error: unknown): boolean => {
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  return message.includes('already exist') || message.includes('duplicate');
};

const mergeCustomerIntoList = (
  customers: CustomerChoice[],
  customer: CustomerChoice,
): CustomerChoice[] =>
  customers.some((row) => row.id === customer.id)
    ? customers
    : [customer, ...customers];

const lookupCustomerOnServer = async (
  accessToken: string,
  mobile: string,
): Promise<CustomerChoice | null> => {
  const normalizedMobile = normalizeMobile(mobile);
  if (!normalizedMobile) return null;

  const rows = await listCustomers(accessToken, { search: normalizedMobile });
  return findPosCustomerByMobile(normalizePosCustomers(rows), normalizedMobile);
};

export type ResolvePosCustomerResult = {
  selectedCustomer: CustomerChoice | null;
  customers: CustomerChoice[];
};

/**
 * Resolves a POS customer by mobile: local list → server search → create.
 * If the server reports a duplicate mobile, fetches the existing customer silently.
 */
export const resolvePosCustomerByMobile = async (
  accessToken: string,
  customers: CustomerChoice[],
  name: string,
  mobile: string,
): Promise<ResolvePosCustomerResult> => {
  const normalizedMobile = normalizeMobile(mobile);
  const trimmedName = name.trim();

  const localMatch = findPosCustomerByMobile(customers, normalizedMobile);
  if (localMatch) {
    return { selectedCustomer: localMatch, customers };
  }

  try {
    const serverMatch = await lookupCustomerOnServer(
      accessToken,
      normalizedMobile,
    );
    if (serverMatch) {
      return {
        selectedCustomer: serverMatch,
        customers: mergeCustomerIntoList(customers, serverMatch),
      };
    }
  } catch {
    // Continue to create when lookup fails.
  }

  if (!trimmedName || !normalizedMobile) {
    return { selectedCustomer: null, customers };
  }

  try {
    const created = await createCustomer(accessToken, {
      name: trimmedName,
      mobileNumber: normalizedMobile,
    });
    const normalized = normalizePosCustomers([created])[0] ?? null;
    if (!normalized) return { selectedCustomer: null, customers };

    return {
      selectedCustomer: normalized,
      customers: mergeCustomerIntoList(customers, normalized),
    };
  } catch (error) {
    if (isDuplicateCustomerError(error)) {
      try {
        const existing = await lookupCustomerOnServer(
          accessToken,
          normalizedMobile,
        );
        if (existing) {
          return {
            selectedCustomer: existing,
            customers: mergeCustomerIntoList(customers, existing),
          };
        }
      } catch {
        // Fall through without surfacing duplicate-customer noise.
      }
      return { selectedCustomer: null, customers };
    }

    throw error;
  }
};
