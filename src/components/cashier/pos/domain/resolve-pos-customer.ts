import { createCustomer, listCustomers } from '@/lib/customers';
import type { CustomerChoice } from '../types';
import type { OrderType } from '../state/pos.types';
import { normalizePosCustomers } from './pos.normalizers';

const normalizeMobile = (mobile: string): string => mobile.replace(/\D/g, '');

export type EnsurePosCustomerInput = {
  orderType: OrderType;
  selectedCustomer: CustomerChoice | null;
  deliveryCustomerName: string;
  deliveryCustomerMobile: string;
  deliveryAddress: string;
  customers: CustomerChoice[];
};

export type EnsurePosCustomerSuccess = {
  ok: true;
  selectedCustomer: CustomerChoice;
  customers: CustomerChoice[];
  deliveryCustomerName: string;
  deliveryCustomerMobile: string;
  deliveryAddress: string;
};

export type EnsurePosCustomerFailure = {
  ok: false;
  message: string;
};

export type EnsurePosCustomerResult =
  EnsurePosCustomerSuccess | EnsurePosCustomerFailure;

export const validateTakeawayDeliveryCustomerFields = (
  input: EnsurePosCustomerInput,
): string | null => {
  if (input.orderType === 'DINEIN') return null;

  const name = input.deliveryCustomerName.trim();
  const mobile = input.deliveryCustomerMobile.trim().replace(/\D/g, '');

  if (input.orderType === 'DELIVERY') {
    const address = input.deliveryAddress.trim();
    if (!name) return 'Customer name is required for delivery orders.';
    if (!/^[0-9]{10,15}$/.test(mobile)) {
      return 'Customer mobile number must be 10-15 digits for delivery orders.';
    }
    if (!address) return 'Delivery address is required for delivery orders.';
    return null;
  }

  if (!name) return 'Customer name is required for take-away orders.';
  if (!/^[0-9]{10,15}$/.test(mobile)) {
    return 'Customer mobile number must be 10-15 digits for take-away orders.';
  }
  return null;
};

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

/**
 * Validates takeaway/delivery customer fields, then resolves by mobile
 * (local list → server search → create) before submit, print, or pay.
 */
export const ensurePosCustomerForOrder = async (
  accessToken: string,
  input: EnsurePosCustomerInput,
): Promise<EnsurePosCustomerResult> => {
  if (input.orderType === 'DINEIN') {
    return {
      ok: false,
      message: 'Customer resolution is not required for dine-in orders.',
    };
  }

  const validationError = validateTakeawayDeliveryCustomerFields(input);
  if (validationError) return { ok: false, message: validationError };

  const name = input.deliveryCustomerName.trim();
  const mobile = input.deliveryCustomerMobile.trim();
  const normalizedMobile = normalizeMobile(mobile);
  const address = input.deliveryAddress.trim();

  if (
    input.selectedCustomer &&
    normalizeMobile(input.selectedCustomer.mobileNumber) === normalizedMobile
  ) {
    return {
      ok: true,
      selectedCustomer: input.selectedCustomer,
      customers: input.customers,
      deliveryCustomerName: name || input.selectedCustomer.name,
      deliveryCustomerMobile: input.selectedCustomer.mobileNumber,
      deliveryAddress: address || input.selectedCustomer.address || '',
    };
  }

  const localMatch = findPosCustomerByMobile(input.customers, normalizedMobile);
  if (localMatch) {
    return {
      ok: true,
      selectedCustomer: localMatch,
      customers: input.customers,
      deliveryCustomerName: localMatch.name,
      deliveryCustomerMobile: localMatch.mobileNumber,
      deliveryAddress: address || localMatch.address || '',
    };
  }

  const resolved = await resolvePosCustomerByMobile(
    accessToken,
    input.customers,
    name,
    mobile,
  );

  if (!resolved.selectedCustomer) {
    return { ok: false, message: 'Failed to resolve customer.' };
  }

  return {
    ok: true,
    selectedCustomer: resolved.selectedCustomer,
    customers: resolved.customers,
    deliveryCustomerName: resolved.selectedCustomer.name,
    deliveryCustomerMobile: resolved.selectedCustomer.mobileNumber,
    deliveryAddress: address || resolved.selectedCustomer.address || '',
  };
};
