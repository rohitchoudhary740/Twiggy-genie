export const OFFICIAL_CITIES = [
  'Bengaluru',
  'Mumbai',
  'Delhi',
  'Hyderabad',
  'Chennai',
  'Pune',
] as const;

export type OfficialCity = (typeof OFFICIAL_CITIES)[number];

export const DEFAULT_CITY_COORDINATES: Record<
  OfficialCity,
  { latitude: number; longitude: number; defaultAddress: string }
> = {
  Bengaluru: {
    latitude: 12.968,
    longitude: 77.5871,
    defaultAddress: 'MG Road, Bengaluru',
  },
  Mumbai: {
    latitude: 19.059,
    longitude: 72.8782,
    defaultAddress: 'Bandra Kurla Complex, Mumbai',
  },
  Delhi: {
    latitude: 28.6225,
    longitude: 77.2146,
    defaultAddress: 'Connaught Place, New Delhi',
  },
  Hyderabad: {
    latitude: 17.3892,
    longitude: 78.4804,
    defaultAddress: 'Banjara Hills, Hyderabad',
  },
  Chennai: {
    latitude: 13.0689,
    longitude: 80.2747,
    defaultAddress: 'T. Nagar, Chennai',
  },
  Pune: {
    latitude: 18.5116,
    longitude: 73.8745,
    defaultAddress: 'Koregaon Park, Pune',
  },
};

export function resolveCityCoordinates(city: string): {
  city: OfficialCity;
  latitude: number;
  longitude: number;
  defaultAddress: string;
} {
  const matched = OFFICIAL_CITIES.find((c) => c.toLowerCase() === city.trim().toLowerCase());
  if (!matched) {
    throw new Error(`Unsupported city: ${city}. Supported cities: ${OFFICIAL_CITIES.join(', ')}`);
  }
  return { city: matched, ...DEFAULT_CITY_COORDINATES[matched] };
}

export const DIET_VALUES = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type Diet = (typeof DIET_VALUES)[number];

export const VEG_TYPE_VALUES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPE_VALUES)[number];

export const OFFICIAL_ALLERGENS = [
  'peanut',
  'dairy',
  'gluten',
  'soy',
  'egg',
  'shellfish',
  'tree_nut',
] as const;

export type Allergen = (typeof OFFICIAL_ALLERGENS)[number];

export const ORDER_STATUS_VALUES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;

export type OrderStatus = (typeof ORDER_STATUS_VALUES)[number];

export const HIGH_VALUE_THRESHOLD_PAISE = 200_000; // ₹2000
export const DEFAULT_EVAL_BUDGET_RUPEES = 1000;
export const DEFAULT_DELIVERY_SPEED_KMPH = 20;
export const DEFAULT_CONFIRMATION_TTL_SECONDS = 300;
export const MAX_ITEM_QUANTITY = 50;

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  return Number((paise / 100).toFixed(2));
}
