export type UserRole = 'superadmin' | 'admin' | 'cashier';

export type AuthUser = {
  id?: string | null;
  restaurantId: string;
  name: string;
  role: UserRole;
  register?: string;
  registerId?: string | null;
};

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
  requiresRegisterSelection?: boolean;
  registerId?: string | null;
  user: AuthUser;
};

export type Restaurant = {
  id?: string;
  restaurantId?: string;
  name: string;
  isActive: boolean;
};

export type RestaurantDetails = {
  id: string;
  displayName: string;
  restaurantType: string;
  address: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  province?: string;
  postalCode?: string;
  country?: string;
  mobileNumber: string;
  email: string;
  website: string;
  brn: string;
  businessRegistrationNumber?: string;
  taxId: string;
  isActive: boolean;
  logoUrl?: string | null;
  brandColor?: string | null;
  imagePreviewOnPosScreen?: boolean;
  serviceChargeEnabled?: boolean;
  serviceChargeType?: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue?: number;
  deliveryEnabled?: boolean;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  loyaltyEnabled?: boolean;
  loyaltyMargin?: number;
  loyaltyPercentage?: number;
  defaultBillPrintType?: 'HARDCOPY' | 'SOFTCOPY' | 'ASK_EVERY_TIME';
  createdAt?: string;
  updatedAt?: string;
};

export type OccupiedBySession = {
  cashierUserId?: string | null;
  cashier?: { name?: string | null } | null;
  [key: string]: unknown;
};

export type Register = {
  id: string;
  restaurantId: string;
  name: string;
  isActive: boolean;
  occupiedBySessionId: string | null;
  createdAt: string;
  updatedAt: string;
  occupiedBySession?: OccupiedBySession | null;
  accounts?: Array<{
    openedByUserId: string;
    openedBy?: { name: string } | null;
  }> | null;
};

export type DashboardSummary = {
  totalRestaurants: number;
  totalRestaurantAdmins: number;
  activeRestaurants: number;
  totalUsers: number;
  newRestaurants: number;
  monthlyRevenue: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  pendingSubscriptions: number;
};

export type ChangePasswordPayload = {
  currentPassword: string;
  newPassword: string;
};

export type ApiActionResult = {
  success: boolean;
  message: string;
};

export type ChangePasswordResult = ApiActionResult;

export type Staff = {
  id: string;
  restaurantId: string;
  name: string;
  role: string;
  isActive: boolean;
  email: string | null;
  phone: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateStaffPayload = {
  name: string;
  password: string;
  role?: 'SUPER_ADMIN' | 'RESTAURANT_ADMIN' | 'CASHIER' | 'WAITER';
};

export type UpdateStaffPayload = {
  name?: string;
  password?: string;
  role?: 'SUPER_ADMIN' | 'RESTAURANT_ADMIN' | 'CASHIER' | 'WAITER';
  isActive?: boolean;
};

export type Supplier = {
  id: string;
  restaurantId: string;
  name: string;
  contactNumber: string | null;
  description: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CreateSupplierPayload = {
  restaurantId?: string;
  name: string;
  contactNumber: string;
  description: string;
};

export const REGISTER_OPTIONS = [
  'Terminal 1',
  'Terminal 2',
  'Terminal 3',
] as const;

export type RegisterOption = (typeof REGISTER_OPTIONS)[number];

export type RestaurantTable = {
  id: string;
  restaurantId: string;
  name: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
};

/** `POST /tables` */
export type CreateTablePayload = {
  name: string;
};

/** `PATCH /tables/{id}` */
export type UpdateTablePayload = {
  name?: string;
  isActive?: boolean;
};

/** `POST /register` */
export type CreateRegisterPayload = {
  name: string;
};

/** `PATCH /registers/{id}` */
export type UpdateRegisterPayload = {
  name?: string;
  isActive?: boolean;
};

/** `PATCH /restaurants/{id}` and `PATCH /restaurants/me/profile` */
export type UpdateRestaurantPayload = {
  name?: string;
  displayName?: string;
  restaurantType?: string;
  address?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  province?: string;
  postalCode?: string;
  country?: string;
  mobileNumber?: string;
  email?: string;
  website?: string | null;
  brn?: string;
  businessRegistrationNumber?: string;
  taxId?: string;
  logoUrl?: string | null;
  brandColor?: string | null;
  imagePreviewOnPosScreen?: boolean;
  serviceChargeEnabled?: boolean;
  serviceChargeType?: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue?: number;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  defaultBillPrintType?: 'HARDCOPY' | 'SOFTCOPY' | 'ASK_EVERY_TIME';
  isActive?: boolean;
};

/** `POST /users/admins` */
export type CreateRestaurantAdminPayload = {
  restaurantId: string;
  name: string;
  password: string;
};

/** `PATCH /users/admins/{id}` */
export type UpdateRestaurantAdminPayload = {
  name?: string;
  password?: string;
};

export type LoyaltySettings = {
  enabled: boolean;
  margin: number;
  percentage: number;
  updatedAt?: string | null;
};

export type UpdateLoyaltySettingsPayload = {
  loyaltyEnabled: boolean;
  loyaltyMargin: number;
  loyaltyPercentage: number;
};
