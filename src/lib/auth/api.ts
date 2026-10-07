import { normalizeUrlForApi } from '@/lib/restaurant-types';
import { AUTH_API_BASE_URL } from './constants';
import { redirectIfAuthSessionEnded } from './session';
import type {
  ApiActionResult,
  AuthSession,
  ChangePasswordPayload,
  ChangePasswordResult,
  CreateRegisterPayload,
  CreateRestaurantAdminPayload,
  CreateStaffPayload,
  CreateSupplierPayload,
  CreateTablePayload,
  LoyaltySettings,
  Register,
  RestaurantDetails,
  RestaurantTable,
  Staff,
  Supplier,
  UpdateLoyaltySettingsPayload,
  UpdateRegisterPayload,
  UpdateRestaurantAdminPayload,
  UpdateRestaurantPayload,
  UpdateStaffPayload,
  UpdateTablePayload,
  UserRole,
} from './types';

type NormalizedRole = UserRole | 'waiter';

const normalizeRole = (value: unknown): NormalizedRole | null => {
  if (typeof value !== 'string') return null;

  const role = value.toLowerCase().trim();

  // Map backend role names to internal roles
  if (
    role === 'superadmin' ||
    role === 'super_admin' ||
    role === 'super-admin'
  ) {
    return 'superadmin';
  }

  if (
    role === 'admin' ||
    role === 'restaurant_admin' ||
    role === 'restaurant-admin' ||
    role === 'restaurantadmin'
  ) {
    return 'admin';
  }

  if (role === 'cashier') return 'cashier';
  if (role === 'waiter') return 'waiter';
  return null;
};

const getString = (
  obj: Record<string, unknown>,
  keys: string[],
  fallback = '',
) => {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value;
  }

  return fallback;
};

const getBoolean = (
  obj: Record<string, unknown>,
  keys: string[],
  fallback = false,
) => {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'boolean') return value;
  }

  return fallback;
};

const getNumber = (
  obj: Record<string, unknown>,
  keys: string[],
  fallback = 0,
) => {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) return parsed;
    }
  }

  return fallback;
};

const getObject = (obj: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = obj[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  }

  return undefined;
};

const getNestedString = (
  root: Record<string, unknown>,
  nestedKey: string,
  nestedKeys: string[],
) => {
  const nested = getObject(root, [nestedKey]);
  if (!nested) return '';
  return getString(nested, nestedKeys);
};

const decodeBase64Url = (value: string) => {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');

  try {
    if (typeof atob === 'function') {
      return atob(padded);
    }
  } catch {
    // Fallback below.
  }

  try {
    // Node.js fallback when atob is unavailable.
    return Buffer.from(padded, 'base64').toString('utf-8');
  } catch {
    return '';
  }
};

const decodeJwtPayload = (token?: string) => {
  if (!token) return {} as Record<string, unknown>;

  const parts = token.split('.');
  if (parts.length < 2) return {} as Record<string, unknown>;

  const decoded = decodeBase64Url(parts[1]);
  if (!decoded) return {} as Record<string, unknown>;

  try {
    return JSON.parse(decoded) as Record<string, unknown>;
  } catch {
    return {} as Record<string, unknown>;
  }
};

const getAuthHeaders = (accessToken?: string) => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  return headers;
};

const parseApiError = async (response: Response, fallbackMessage: string) => {
  try {
    const contentType = response.headers.get('Content-Type') || '';

    if (contentType.includes('application/json')) {
      const body = (await response.json()) as Record<string, unknown>;
      const message = getString(body, ['message', 'error', 'detail']);
      if (message) return message;
    } else {
      const text = (await response.text()).trim();
      if (text) return text;
    }
  } catch {
    // Fall through to the fallback message.
  }

  return fallbackMessage;
};

const makeRequest = async (
  url: string,
  options: RequestInit & { quiet?: boolean },
): Promise<Response> => {
  const { quiet, ...fetchOptions } = options;
  try {
    const response = await fetch(url, {
      ...fetchOptions,
      // This API currently uses bearer token + JSON payloads, so avoid
      // credentialed CORS requirements unless explicitly needed later.
      credentials: 'omit',
    });

    if (!response.ok) {
      const errorBody = await response.clone().text();
      if (response.status === 401 && !quiet) {
        redirectIfAuthSessionEnded(401, errorBody);
      }
      // 401/403 can happen during role-based flows; avoid noisy console errors.
      if (!quiet && response.status !== 401 && response.status !== 403) {
        console.error(`API Error [${response.status}]:`, {
          url,
          status: response.status,
          statusText: response.statusText,
          headers: {
            'Content-Type': response.headers.get('Content-Type'),
            'Access-Control-Allow-Origin': response.headers.get(
              'Access-Control-Allow-Origin',
            ),
          },
          body: errorBody,
        });
      }
    }

    return response;
  } catch (error) {
    const baseMessage =
      error instanceof Error && error.message
        ? error.message
        : 'Network request failed.';

    if (error instanceof TypeError) {
      throw new Error(
        `Unable to reach the API (${url}). Check NEXT_PUBLIC_API_URL and backend CORS configuration.`,
      );
    }

    throw new Error(baseMessage);
  }
};

export const parseAuthSession = (raw: unknown): AuthSession => {
  const root = (raw ?? {}) as Record<string, unknown>;
  const dataObj = getObject(root, ['data']);
  const userObj =
    getObject(root, ['user']) ??
    getObject(dataObj ?? {}, ['user']) ??
    dataObj ??
    root;

  const accessToken =
    getString(root, ['accessToken', 'access_token', 'token']) ||
    getString(dataObj ?? {}, ['accessToken', 'access_token', 'token']) ||
    getNestedString(root, 'tokens', ['accessToken', 'access_token', 'token']);
  const refreshToken =
    getString(root, ['refreshToken', 'refresh_token']) ||
    getString(dataObj ?? {}, ['refreshToken', 'refresh_token']) ||
    getNestedString(root, 'tokens', ['refreshToken', 'refresh_token']);
  const jwtPayload = decodeJwtPayload(accessToken);
  const restaurantId =
    getString(userObj, [
      'restaurantId',
      'restaurant_id',
      'businessId',
      'business_id',
    ]) ||
    getString(root, [
      'restaurantId',
      'restaurant_id',
      'businessId',
      'business_id',
    ]) ||
    getString(jwtPayload, [
      'restaurantId',
      'restaurant_id',
      'businessId',
      'business_id',
    ]);
  const registerId =
    getString(root, ['registerId', 'register_id']) ||
    getString(userObj, ['registerId', 'register_id']) ||
    getString(jwtPayload, ['registerId', 'register_id']);
  const userId =
    getString(userObj, [
      'id',
      'userId',
      'user_id',
      'staffId',
      'staff_id',
      'cashierId',
      'cashier_id',
    ]) ||
    getString(root, ['id', 'userId', 'user_id', 'staffId', 'staff_id']) ||
    getString(jwtPayload, [
      'sub',
      'id',
      'userId',
      'user_id',
      'staffId',
      'staff_id',
    ]);
  const name =
    getString(userObj, [
      'name',
      'username',
      'userName',
      'fullName',
      'displayName',
    ]) ||
    getString(root, [
      'name',
      'username',
      'userName',
      'fullName',
      'displayName',
    ]) ||
    getString(jwtPayload, [
      'name',
      'username',
      'userName',
      'fullName',
      'displayName',
    ]);
  const rawRole =
    userObj.role ??
    root.role ??
    userObj.userRole ??
    root.userRole ??
    userObj.type ??
    jwtPayload.role;

  const role = normalizeRole(rawRole);
  if (!role) {
    throw new Error(
      'Unsupported account role for this client. Please contact an administrator.',
    );
  }
  if (role === 'waiter') {
    throw new Error(
      'Waiter login is not available in this web dashboard. Please use a cashier account.',
    );
  }
  const register =
    getString(userObj, ['register', 'registerName', 'terminal']) || registerId;
  const requiresRegisterSelection = getBoolean(root, [
    'requiresRegisterSelection',
    'requires_register_selection',
  ]);
  const resolvedName = name;

  if (!accessToken || !refreshToken) {
    throw new Error('Unexpected login response.');
  }

  return {
    accessToken,
    refreshToken,
    requiresRegisterSelection,
    registerId: registerId || null,
    user: {
      id: userId || null,
      restaurantId,
      name: resolvedName,
      role,
      register,
      registerId: registerId || null,
    },
  };
};

export const login = async (payload: {
  restaurantId?: string;
  name?: string;
  password: string;
}) => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/auth/login`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Login failed.'));
  }

  return (await response.json()) as unknown;
};

export const refreshSession = async (refreshToken: string) => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/auth/refresh`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ refreshToken }),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Refresh failed.'));
  }

  return (await response.json()) as unknown;
};

export const logout = async (refreshToken?: string, accessToken?: string) => {
  const trimmedRefresh = refreshToken?.trim();
  if (!trimmedRefresh) return;

  const response = await makeRequest(`${AUTH_API_BASE_URL}/auth/logout`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken?.trim()),
    body: JSON.stringify({ refreshToken: trimmedRefresh }),
    quiet: true,
  });

  if (!response.ok) {
    // Best-effort server invalidation — local session is always cleared by callers.
    if (response.status === 400 || response.status === 401) return;
    throw new Error(await parseApiError(response, 'Logout failed.'));
  }
};

export const selectRegister = async (accessToken: string, register: string) => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/auth/select-register`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify({ registerId: register }),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Register selection failed.'),
    );
  }

  return (await response.json()) as unknown;
};

export const resolveSessionAfterRegisterSelection = (
  raw: unknown,
  fallbackSession: AuthSession,
  registerId: string,
  registerName?: string,
): AuthSession => {
  const root = (raw ?? {}) as Record<string, unknown>;
  const dataObj = getObject(root, ['data']);

  const accessToken =
    getString(root, ['accessToken', 'access_token', 'token']) ||
    getString(dataObj ?? {}, ['accessToken', 'access_token', 'token']) ||
    getNestedString(root, 'tokens', ['accessToken', 'access_token', 'token']);
  const refreshToken =
    getString(root, ['refreshToken', 'refresh_token']) ||
    getString(dataObj ?? {}, ['refreshToken', 'refresh_token']) ||
    getNestedString(root, 'tokens', ['refreshToken', 'refresh_token']) ||
    fallbackSession.refreshToken;

  if (!accessToken) {
    throw new Error('Register selection did not return an access token.');
  }

  return {
    ...fallbackSession,
    accessToken,
    refreshToken,
    registerId,
    requiresRegisterSelection: false,
    user: {
      ...fallbackSession.user,
      registerId,
      register: registerName || fallbackSession.user.register || registerId,
    },
  };
};

export const getCurrentAccount = async (accessToken: string) => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/registers/current-account`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load current account.'),
    );
  }

  return (await response.json()) as unknown;
};

export const closeAccount = async (
  accessToken: string,
  cashOutAtClose?: number,
) => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/registers/close-account`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body:
        cashOutAtClose !== undefined
          ? JSON.stringify({ cashOutAtClose })
          : undefined,
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to close current account.'),
    );
  }

  return (await response.json()) as unknown;
};

export const recordCashMovement = async (
  accessToken: string,
  payload: {
    type: 'CASH_IN' | 'CASH_OUT';
    amount: number;
    method: 'BANK' | 'OWNER';
    note?: string;
  },
) => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/registers/cash-movement`,
    {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to record cash movement.'),
    );
  }

  return (await response.json()) as unknown;
};

export const getCurrentAccountPaymentSummary = async (accessToken: string) => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/registers/current-account-today-payment-summary`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to get payment summary.'),
    );
  }

  return (await response.json()) as unknown;
};

const mapRegister = (raw: unknown): Register | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id']);
  const restaurantId = getString(obj, ['restaurantId', 'restaurant_id']);
  const name = getString(obj, ['name']);

  if (!id || !name) return null;

  return {
    id,
    restaurantId,
    name,
    isActive: getBoolean(obj, ['isActive', 'is_active'], true),
    occupiedBySessionId:
      getString(obj, ['occupiedBySessionId', 'occupied_by_session_id']) || null,
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
    occupiedBySession:
      getObject(obj, ['occupiedBySession', 'occupied_by_session']) ?? null,
    accounts: Array.isArray(obj.accounts)
      ? (obj.accounts as NonNullable<Register['accounts']>)
      : null,
  };
};

const getListData = (body: unknown): unknown[] => {
  if (Array.isArray(body)) return body;
  if (!body || typeof body !== 'object') return [];

  const obj = body as Record<string, unknown>;
  const candidates = [
    obj.data,
    obj.items,
    obj.results,
    obj.staff,
    obj.suppliers,
    obj.users,
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) return candidate;
  }

  return [];
};

const mapStaff = (raw: unknown): Staff | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'userId', 'user_id']);
  const restaurantId = getString(obj, [
    'restaurantId',
    'restaurant_id',
    'businessId',
    'business_id',
  ]);
  const name = getString(obj, ['name', 'userName', 'username', 'fullName']);

  if (!id || !name) return null;

  return {
    id,
    restaurantId,
    name,
    role: getString(obj, ['role', 'userRole', 'type'], 'cashier'),
    isActive: getBoolean(obj, ['isActive', 'is_active'], true),
    email: getString(obj, ['email']) || null,
    phone: getString(obj, ['phone', 'phoneNumber', 'phone_number']) || null,
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
  };
};

const mapSupplier = (raw: unknown): Supplier | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;

  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', '_id', 'supplierId', 'supplier_id']);
  const restaurantId = getString(obj, [
    'restaurantId',
    'restaurant_id',
    'businessId',
    'business_id',
  ]);
  const name = getString(obj, ['name', 'supplierName', 'supplier_name']);

  if (!id || !name) return null;

  return {
    id,
    restaurantId,
    name,
    contactNumber:
      getString(obj, [
        'contactNumber',
        'contact_number',
        'phone',
        'phoneNumber',
        'phone_number',
      ]) || null,
    description: getString(obj, ['description']) || null,
    isActive: getBoolean(obj, ['isActive', 'is_active'], true),
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
  };
};

const mapRestaurantDetails = (raw: unknown): RestaurantDetails | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id', 'restaurantId', 'restaurant_id']);
  if (!id) return null;

  return {
    id,
    displayName: getString(obj, ['displayName', 'name'], id),
    restaurantType: getString(obj, ['restaurantType', 'type'], 'Food Stall'),
    address: getString(obj, ['address']),
    addressLine1: getString(obj, ['addressLine1', 'address_line1']),
    addressLine2: getString(obj, ['addressLine2', 'address_line2']),
    city: getString(obj, ['city']),
    province: getString(obj, ['province', 'state']),
    postalCode: getString(obj, [
      'postalCode',
      'postal_code',
      'zipCode',
      'zip_code',
    ]),
    country: getString(obj, ['country']),
    mobileNumber: getString(obj, ['mobileNumber', 'phone', 'contactNumber']),
    email: getString(obj, ['email']),
    website: getString(obj, ['website']),
    brn: getString(obj, ['brn', 'businessRegistrationNumber']),
    businessRegistrationNumber: getString(obj, [
      'businessRegistrationNumber',
      'brn',
    ]),
    taxId: getString(obj, ['taxId', 'tin', 'taxID']),
    isActive: getBoolean(obj, ['isActive', 'status'], true),
    logoUrl: getString(obj, ['logoUrl', 'logo', 'image', 'photo']) || null,
    brandColor: getString(obj, ['brandColor', 'brand_color']) || null,
    imagePreviewOnPosScreen: getBoolean(
      obj,
      ['imagePreviewOnPosScreen', 'image_preview_on_pos_screen'],
      true,
    ),
    serviceChargeEnabled: getBoolean(
      obj,
      ['serviceChargeEnabled', 'service_charge_enabled'],
      false,
    ),
    serviceChargeType: (getString(obj, [
      'serviceChargeType',
      'service_charge_type',
    ]) || 'PERCENTAGE') as 'PERCENTAGE' | 'FIXED',
    serviceChargeValue: getNumber(
      obj,
      ['serviceChargeValue', 'service_charge_value'],
      0,
    ),
    deliveryEnabled: getBoolean(
      obj,
      ['deliveryEnabled', 'delivery_enabled'],
      false,
    ),
    deliveryLat: (() => {
      const value = getNumber(obj, ['deliveryLat', 'delivery_lat'], Number.NaN);
      return Number.isFinite(value) ? value : null;
    })(),
    deliveryLng: (() => {
      const value = getNumber(obj, ['deliveryLng', 'delivery_lng'], Number.NaN);
      return Number.isFinite(value) ? value : null;
    })(),
    loyaltyEnabled: getBoolean(
      obj,
      ['loyaltyEnabled', 'loyalty_enabled'],
      false,
    ),
    loyaltyMargin: getNumber(
      obj,
      ['loyaltyMargin', 'loyalty_margin', 'margin'],
      0,
    ),
    loyaltyPercentage: getNumber(
      obj,
      ['loyaltyPercentage', 'loyalty_percentage', 'percentage'],
      0,
    ),
    defaultBillPrintType: (() => {
      const rawType = getString(obj, [
        'defaultBillPrintType',
        'default_bill_print_type',
        'billPrintType',
        'bill_print_type',
      ]).toUpperCase();
      if (rawType === 'SOFTCOPY' || rawType === 'ASK_EVERY_TIME') {
        return rawType;
      }
      return 'HARDCOPY';
    })(),
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
  };
};

export const listRegisters = async (
  accessToken: string,
  restaurantId?: string,
) => {
  let response = await makeRequest(`${AUTH_API_BASE_URL}/registers`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok && response.status === 403 && restaurantId) {
    const scopedUrl = `${AUTH_API_BASE_URL}/registers?restaurantId=${encodeURIComponent(
      restaurantId,
    )}`;
    response = await makeRequest(scopedUrl, {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    });
  }

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to load registers.'));
  }

  const body = (await response.json()) as unknown;
  const data = Array.isArray(body)
    ? body
    : ((body as { data?: unknown; registers?: unknown })?.data ??
      (body as { data?: unknown; registers?: unknown })?.registers);

  if (!Array.isArray(data)) return [];

  return data
    .map(mapRegister)
    .filter((item): item is Register => item !== null);
};

export const createRegister = async (
  accessToken: string,
  payload: CreateRegisterPayload,
): Promise<Register> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/registers`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify({ name: payload.name.trim() }),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create register.'),
    );
  }

  const body = (await response.json()) as unknown;
  const raw = (body as { data?: unknown })?.data ?? body;
  const mapped = mapRegister(raw);
  if (!mapped) throw new Error('Unexpected create register response.');
  return mapped;
};

export const updateRegister = async (
  accessToken: string,
  registerId: string,
  payload: UpdateRegisterPayload,
): Promise<Register> => {
  const body: Record<string, unknown> = {};
  if (typeof payload.name === 'string' && payload.name.trim()) {
    body.name = payload.name.trim();
  }
  if (typeof payload.isActive === 'boolean') {
    body.isActive = payload.isActive;
  }

  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/registers/${encodeURIComponent(registerId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(body),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update register.'),
    );
  }

  const responseBody = (await response.json()) as unknown;
  const raw = (responseBody as { data?: unknown })?.data ?? responseBody;
  const mapped = mapRegister(raw);
  if (!mapped) throw new Error('Unexpected update register response.');
  return mapped;
};

const mapTable = (raw: unknown): RestaurantTable | null => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const id = getString(obj, ['id']);
  const name = getString(obj, ['name']);
  if (!id || !name) return null;
  return {
    id,
    restaurantId: getString(obj, ['restaurantId', 'restaurant_id']),
    name,
    isActive: getBoolean(obj, ['isActive', 'is_active'], true),
    createdAt: getString(obj, ['createdAt', 'created_at']),
    updatedAt: getString(obj, ['updatedAt', 'updated_at']),
  };
};

export const listTables = async (
  accessToken: string,
  restaurantId?: string,
): Promise<RestaurantTable[]> => {
  let response = await makeRequest(`${AUTH_API_BASE_URL}/tables`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok && response.status === 403 && restaurantId) {
    response = await makeRequest(
      `${AUTH_API_BASE_URL}/tables?restaurantId=${encodeURIComponent(restaurantId)}`,
      { method: 'GET', headers: getAuthHeaders(accessToken) },
    );
  }

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to load tables.'));
  }

  const body = (await response.json()) as unknown;
  const data = Array.isArray(body)
    ? body
    : ((body as { data?: unknown; tables?: unknown })?.data ??
      (body as { data?: unknown; tables?: unknown })?.tables);

  if (!Array.isArray(data)) return [];
  return data.map(mapTable).filter((t): t is RestaurantTable => t !== null);
};

export const createTable = async (
  accessToken: string,
  payload: CreateTablePayload,
): Promise<RestaurantTable> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/tables`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify({ name: payload.name.trim() }),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create table.'));
  }

  const body = (await response.json()) as unknown;
  const raw = (body as { data?: unknown })?.data ?? body;
  const mapped = mapTable(raw);
  if (!mapped) throw new Error('Unexpected create table response.');
  return mapped;
};

export const updateTable = async (
  accessToken: string,
  tableId: string,
  payload: UpdateTablePayload,
): Promise<RestaurantTable> => {
  const body: Record<string, unknown> = {};
  if (typeof payload.name === 'string' && payload.name.trim())
    body.name = payload.name.trim();
  if (typeof payload.isActive === 'boolean') body.isActive = payload.isActive;

  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/tables/${encodeURIComponent(tableId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(body),
    },
  );

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update table.'));
  }

  const responseBody = (await response.json()) as unknown;
  const raw = (responseBody as { data?: unknown })?.data ?? responseBody;
  const mapped = mapTable(raw);
  if (!mapped) throw new Error('Unexpected update table response.');
  return mapped;
};

export const listRestaurants = async (accessToken: string) => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/restaurants`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load restaurants.'),
    );
  }

  return (await response.json()) as unknown;
};

export const getRestaurantDetails = async (
  accessToken: string,
): Promise<RestaurantDetails | null> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/restaurants/me`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load restaurant details.'),
    );
  }

  const body = (await response.json()) as unknown;
  const candidate = (body as { data?: unknown })?.data ?? body;
  return mapRestaurantDetails(candidate);
};

export const createRestaurant = async (
  accessToken: string,
  payload: {
    id: string;
    displayName: string;
    restaurantType: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    province?: string;
    postalCode?: string;
    country?: string;
    mobileNumber: string;
    email?: string;
    website?: string;
    businessRegistrationNumber?: string;
    taxId?: string;
    isActive: boolean;
    brandColor?: string | null;
    imagePreviewOnPosScreen?: boolean;
    serviceChargeEnabled?: boolean;
    serviceChargeType?: 'PERCENTAGE' | 'FIXED';
    serviceChargeValue?: number;
  },
  logoFile?: File,
) => {
  const body = new FormData();
  body.append('data', JSON.stringify(payload));
  if (logoFile) body.append('logo', logoFile);

  const headers: Record<string, string> = {};
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  const response = await makeRequest(`${AUTH_API_BASE_URL}/restaurants`, {
    method: 'POST',
    headers,
    body,
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create restaurant.'),
    );
  }

  return (await response.json()) as unknown;
};

const parseLoyaltySettings = (raw: unknown): LoyaltySettings => {
  const root = (raw ?? {}) as Record<string, unknown>;
  const body = getObject(root, ['data', 'settings', 'loyaltySettings']) ?? root;

  return {
    enabled: getBoolean(body, [
      'enabled',
      'isEnabled',
      'is_enabled',
      'loyaltyEnabled',
      'loyalty_enabled',
    ]),
    margin: getNumber(body, ['margin', 'loyaltyMargin', 'loyalty_margin'], 0),
    percentage: getNumber(
      body,
      ['percentage', 'loyaltyPercentage', 'loyalty_percentage'],
      0,
    ),
    updatedAt: getString(body, ['updatedAt', 'updated_at']) || null,
  };
};

export const getLoyaltySettings = async (
  accessToken: string,
): Promise<LoyaltySettings> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/restaurants/me/loyalty-settings`,
    {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load loyalty settings.'),
    );
  }

  const body = (await response.json()) as unknown;
  return parseLoyaltySettings(body);
};

export const updateLoyaltySettings = async (
  accessToken: string,
  payload: UpdateLoyaltySettingsPayload,
): Promise<LoyaltySettings> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/restaurants/me/loyalty-settings`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update loyalty settings.'),
    );
  }

  const body = (await response.json()) as unknown;
  return parseLoyaltySettings(body);
};

/** Never send `""` for optional @IsUrl() fields; normalize non-empty values. */
const prepareRestaurantUpdatePayload = (
  payload: UpdateRestaurantPayload,
): UpdateRestaurantPayload => {
  const next = { ...payload };

  // Superadmin create/update may send either field; persist both when present.
  const resolvedName =
    (typeof next.displayName === 'string' && next.displayName.trim()) ||
    (typeof next.name === 'string' && next.name.trim()) ||
    '';
  if (resolvedName) {
    next.name = resolvedName;
    next.displayName = resolvedName;
  }

  if ('brandColor' in next) {
    const raw = next.brandColor;
    if (raw === null) {
      next.brandColor = null;
    } else if (typeof raw === 'string') {
      const trimmed = raw.trim();
      next.brandColor = trimmed || null;
    }
  }

  for (const key of ['website', 'logoUrl'] as const) {
    if (!(key in next)) continue;
    const raw = next[key];
    if (raw === null) continue;
    if (typeof raw !== 'string') continue;

    const trimmed = raw.trim();
    if (!trimmed) {
      delete next[key];
      continue;
    }

    next[key] = normalizeUrlForApi(trimmed);
  }

  return next;
};

/** Exact `PATCH /restaurants/me/profile` JSON/`data` body fields. */
export type MyRestaurantProfilePayload = {
  displayName: string;
  /** Backend also accepts `name`; kept in sync with displayName. */
  name?: string;
  logoUrl?: string | null;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  province?: string;
  postalCode?: string;
  country?: string;
  mobileNumber: string;
  email: string;
  website: string | null;
  brandColor: string | null;
  imagePreviewOnPosScreen: boolean;
  serviceChargeEnabled: boolean;
  serviceChargeType: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue: number;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  defaultBillPrintType?: 'HARDCOPY' | 'SOFTCOPY' | 'ASK_EVERY_TIME';
};

const prepareMyRestaurantProfilePayload = (
  payload: MyRestaurantProfilePayload,
): Record<string, unknown> => {
  const displayName = payload.displayName.trim();
  const name =
    (typeof payload.name === 'string' && payload.name.trim()) || displayName;

  const body: Record<string, unknown> = {
    displayName,
    name,
    addressLine1: payload.addressLine1.trim(),
    addressLine2: (payload.addressLine2 ?? '').trim(),
    city: payload.city.trim(),
    province: (payload.province ?? '').trim(),
    postalCode: (payload.postalCode ?? '').trim(),
    country: (payload.country ?? '').trim(),
    mobileNumber: payload.mobileNumber.trim(),
    email: payload.email.trim(),
    website:
      typeof payload.website === 'string' && payload.website.trim()
        ? normalizeUrlForApi(payload.website.trim())
        : null,
    brandColor:
      typeof payload.brandColor === 'string' && payload.brandColor.trim()
        ? payload.brandColor.trim()
        : null,
    imagePreviewOnPosScreen: Boolean(payload.imagePreviewOnPosScreen),
    serviceChargeEnabled: Boolean(payload.serviceChargeEnabled),
    serviceChargeType:
      payload.serviceChargeType === 'FIXED' ? 'FIXED' : 'PERCENTAGE',
    serviceChargeValue: Number(payload.serviceChargeValue) || 0,
  };

  if ('logoUrl' in payload) {
    const raw = payload.logoUrl;
    if (raw === null) {
      body.logoUrl = null;
    } else if (typeof raw === 'string' && raw.trim()) {
      body.logoUrl = normalizeUrlForApi(raw.trim());
    } else {
      body.logoUrl = null;
    }
  }

  if ('deliveryLat' in payload) {
    body.deliveryLat =
      typeof payload.deliveryLat === 'number' &&
      Number.isFinite(payload.deliveryLat)
        ? payload.deliveryLat
        : null;
  }
  if ('deliveryLng' in payload) {
    body.deliveryLng =
      typeof payload.deliveryLng === 'number' &&
      Number.isFinite(payload.deliveryLng)
        ? payload.deliveryLng
        : null;
  }

  if ('defaultBillPrintType' in payload && payload.defaultBillPrintType) {
    const rawType = payload.defaultBillPrintType;
    body.defaultBillPrintType =
      rawType === 'SOFTCOPY' || rawType === 'ASK_EVERY_TIME'
        ? rawType
        : 'HARDCOPY';
  }

  return body;
};

/**
 * Updates a restaurant. `PATCH /restaurants/{id}` — body matches backend DTO.
 */
export const updateRestaurant = async (
  accessToken: string,
  restaurantId: string,
  payload: UpdateRestaurantPayload,
) => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/restaurants/${encodeURIComponent(restaurantId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(prepareRestaurantUpdatePayload(payload)),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update restaurant.'),
    );
  }

  return (await response.json()) as unknown;
};

/**
 * Updates a restaurant. `PATCH /restaurants/{id}`.
 * - Without logo file: JSON body (`Content-Type: application/json`)
 * - With logo file: multipart (`data` JSON part + `logo` file), same as create
 */
export const updateRestaurantDetails = async (
  accessToken: string,
  restaurantId: string,
  payload: UpdateRestaurantPayload,
  logoFile?: File,
): Promise<RestaurantDetails | null> => {
  const preparedPayload = prepareRestaurantUpdatePayload({ ...payload });
  if (logoFile && 'logoUrl' in preparedPayload) {
    delete preparedPayload.logoUrl;
  }

  const url = `${AUTH_API_BASE_URL}/restaurants/${encodeURIComponent(restaurantId)}`;

  let response: Response;
  if (logoFile) {
    const body = new FormData();
    body.append('data', JSON.stringify(preparedPayload));
    body.append('logo', logoFile);
    const headers: Record<string, string> = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    response = await makeRequest(url, { method: 'PATCH', headers, body });
  } else {
    response = await makeRequest(url, {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(preparedPayload),
    });
  }

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update restaurant details.'),
    );
  }

  const result = (await response.json()) as unknown;
  const candidate = (result as { data?: unknown })?.data ?? result;
  const mapped = mapRestaurantDetails(candidate);
  if (mapped) return mapped;
  return null;
};

const RESTAURANT_PROFILE_KEYS = [
  'displayName',
  'name',
  'logoUrl',
  'addressLine1',
  'addressLine2',
  'city',
  'province',
  'postalCode',
  'country',
  'mobileNumber',
  'email',
  'website',
  'brandColor',
  'imagePreviewOnPosScreen',
  'serviceChargeEnabled',
  'serviceChargeType',
  'serviceChargeValue',
  'deliveryLat',
  'deliveryLng',
  'defaultBillPrintType',
] as const;

/**
 * Updates current admin's restaurant profile. `PATCH /restaurants/me/profile`.
 * - Without logo file: JSON body
 * - With logo file: multipart (`data` JSON part + `logo` file)
 */
export const updateMyRestaurantProfile = async (
  accessToken: string,
  payload: Pick<
    UpdateRestaurantPayload,
    | 'displayName'
    | 'logoUrl'
    | 'addressLine1'
    | 'addressLine2'
    | 'city'
    | 'province'
    | 'postalCode'
    | 'country'
    | 'mobileNumber'
    | 'email'
    | 'website'
    | 'brandColor'
    | 'imagePreviewOnPosScreen'
    | 'serviceChargeEnabled'
    | 'serviceChargeType'
    | 'serviceChargeValue'
    | 'defaultBillPrintType'
  >,
  logoFile?: File,
): Promise<RestaurantDetails | null> => {
  const profileOnly = Object.fromEntries(
    Object.entries(payload).filter(([key]) =>
      (RESTAURANT_PROFILE_KEYS as readonly string[]).includes(key),
    ),
  ) as MyRestaurantProfilePayload;
  const preparedPayload = prepareMyRestaurantProfilePayload(profileOnly);
  const url = `${AUTH_API_BASE_URL}/restaurants/me/profile`;

  let response: Response;
  if (logoFile) {
    const body = new FormData();
    body.append('data', JSON.stringify(preparedPayload));
    body.append('logo', logoFile);
    const headers: Record<string, string> = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
    response = await makeRequest(url, { method: 'PATCH', headers, body });
  } else {
    response = await makeRequest(url, {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(preparedPayload),
    });
  }

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update restaurant profile.'),
    );
  }

  const result = (await response.json()) as unknown;
  const candidate = (result as { data?: unknown })?.data ?? result;
  const mapped = mapRestaurantDetails(candidate);
  if (mapped) return mapped;

  // Some profile responses are ack-only; reload authoritative GET /restaurants/me.
  return getRestaurantDetails(accessToken);
};

/**
 * Creates a restaurant admin. `POST /users/admins` — body must match the DTO
 * (only `restaurantId`, `name`, `password`; min password length enforced by API).
 */
export const createRestaurantAdmin = async (
  accessToken: string,
  payload: CreateRestaurantAdminPayload,
) => {
  const body = {
    restaurantId: payload.restaurantId.trim(),
    name: payload.name.trim(),
    password: payload.password,
  };

  const response = await makeRequest(`${AUTH_API_BASE_URL}/users/admins`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create restaurant admin.'),
    );
  }

  return (await response.json()) as unknown;
};

export const listRestaurantAdmins = async (accessToken: string) => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/users/admins`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to load restaurant admins.'),
    );
  }

  return (await response.json()) as unknown;
};

export const updateRestaurantAdmin = async (
  accessToken: string,
  adminId: string,
  payload: UpdateRestaurantAdminPayload,
) => {
  const body: Record<string, unknown> = {};
  if (typeof payload.name === 'string' && payload.name.trim()) {
    body.name = payload.name.trim();
  }
  if (typeof payload.password === 'string' && payload.password) {
    body.password = payload.password;
  }

  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/users/admins/${encodeURIComponent(adminId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(body),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to update restaurant admin.'),
    );
  }

  return (await response.json()) as unknown;
};

export const deleteRestaurantAdmin = async (
  accessToken: string,
  adminId: string,
) => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/users/admins/${encodeURIComponent(adminId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to delete restaurant admin.'),
    );
  }

  const contentType = response.headers.get('Content-Type') || '';
  if (contentType.includes('application/json')) {
    return (await response.json()) as unknown;
  }

  return { success: true };
};

export const changePassword = async (
  accessToken: string,
  payload: ChangePasswordPayload,
): Promise<ChangePasswordResult> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/auth/change-password`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to change password.'),
    );
  }

  const body = (await response.json()) as Record<string, unknown>;
  return {
    success: getBoolean(body, ['success'], true),
    message: getString(
      body,
      ['message', 'detail'],
      'Password changed successfully.',
    ),
  };
};

export const listStaff = async (
  accessToken: string,
  restaurantId?: string,
): Promise<Staff[]> => {
  let response = await makeRequest(`${AUTH_API_BASE_URL}/users/staff/`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  if (
    !response.ok &&
    restaurantId &&
    (response.status === 403 || response.status === 400)
  ) {
    response = await makeRequest(
      `${AUTH_API_BASE_URL}/users/staff/?restaurantId=${encodeURIComponent(restaurantId)}`,
      {
        method: 'GET',
        headers: getAuthHeaders(accessToken),
      },
    );
  }

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to load staff.'));
  }

  const body = (await response.json()) as unknown;
  return getListData(body)
    .map(mapStaff)
    .filter((item): item is Staff => item !== null);
};

export const createStaff = async (
  accessToken: string,
  payload: CreateStaffPayload,
): Promise<Staff> => {
  const response = await makeRequest(`${AUTH_API_BASE_URL}/users/staff/`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to create staff.'));
  }

  const body = (await response.json()) as unknown;
  const mapped = mapStaff((body as { data?: unknown })?.data ?? body);
  if (!mapped) {
    throw new Error('Unexpected create staff response.');
  }

  return mapped;
};

export const updateStaff = async (
  accessToken: string,
  staffId: string,
  payload: UpdateStaffPayload,
): Promise<Staff> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/users/staff/${encodeURIComponent(staffId)}`,
    {
      method: 'PATCH',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to update staff.'));
  }

  const body = (await response.json()) as unknown;
  const mapped = mapStaff((body as { data?: unknown })?.data ?? body);
  if (!mapped) {
    throw new Error('Unexpected update staff response.');
  }

  return mapped;
};

export const deleteStaff = async (
  accessToken: string,
  staffId: string,
): Promise<ApiActionResult> => {
  const response = await makeRequest(
    `${AUTH_API_BASE_URL}/users/staff/${encodeURIComponent(staffId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(accessToken),
    },
  );

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to delete staff.'));
  }

  const contentType = response.headers.get('Content-Type') || '';
  if (contentType.includes('application/json')) {
    const body = (await response.json()) as Record<string, unknown>;
    return {
      success: getBoolean(body, ['success'], true),
      message: getString(
        body,
        ['message', 'detail'],
        'Staff deleted successfully.',
      ),
    };
  }

  return {
    success: true,
    message: 'Staff deleted successfully.',
  };
};

export const listSuppliers = async (
  accessToken: string,
): Promise<Supplier[]> => {
  let response = await makeRequest(`${AUTH_API_BASE_URL}/suppliers`, {
    method: 'GET',
    headers: getAuthHeaders(accessToken),
  });

  // Backward compatibility for APIs that still expose singular route.
  if (!response.ok && (response.status === 404 || response.status === 405)) {
    response = await makeRequest(`${AUTH_API_BASE_URL}/supplier/`, {
      method: 'GET',
      headers: getAuthHeaders(accessToken),
    });
  }

  if (!response.ok) {
    throw new Error(await parseApiError(response, 'Failed to load suppliers.'));
  }

  const body = (await response.json()) as unknown;
  return getListData(body)
    .map(mapSupplier)
    .filter((item): item is Supplier => item !== null);
};

export const createSupplier = async (
  accessToken: string,
  payload: CreateSupplierPayload,
): Promise<Supplier> => {
  let response = await makeRequest(`${AUTH_API_BASE_URL}/suppliers`, {
    method: 'POST',
    headers: getAuthHeaders(accessToken),
    body: JSON.stringify(payload),
  });

  // Backward compatibility for APIs that still expose singular route.
  if (!response.ok && (response.status === 404 || response.status === 405)) {
    response = await makeRequest(`${AUTH_API_BASE_URL}/supplier/`, {
      method: 'POST',
      headers: getAuthHeaders(accessToken),
      body: JSON.stringify(payload),
    });
  }

  if (!response.ok) {
    throw new Error(
      await parseApiError(response, 'Failed to create supplier.'),
    );
  }

  const body = (await response.json()) as unknown;
  const mapped = mapSupplier((body as { data?: unknown })?.data ?? body);
  if (!mapped) {
    throw new Error('Unexpected create supplier response.');
  }

  return mapped;
};
