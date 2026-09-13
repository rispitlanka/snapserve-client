export type DeliveryPoint = {
  lat: number;
  lng: number;
};

export type DeliveryZone = {
  id: string;
  name: string;
  deliveryAmount: number;
  points: DeliveryPoint[];
};

export type DeliverySettings = {
  restaurantId: string;
  deliveryEnabled: boolean;
  deliveryLat: number | null;
  deliveryLng: number | null;
  zones: DeliveryZone[];
};

export type UpdateDeliverySettingsPayload = {
  deliveryEnabled?: boolean;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
};

export type UpsertDeliveryZonePayload = {
  name: string;
  deliveryAmount: number;
  points: DeliveryPoint[];
};
