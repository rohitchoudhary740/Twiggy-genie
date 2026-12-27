export interface UserDto {
  id: string;
  name: string;
  email: string;
  isEvalUser: boolean;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  defaultBudget: number;
  city: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
}

export interface EtaDto {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  estimatedDeliveryMinutes: number;
}

export interface RestaurantDto {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  minDishPrice?: number;
  dishCount?: number;
  eta?: EtaDto;
}

export interface DishDto {
  id: string;
  restaurantId: string;
  name: string;
  vegType: 'veg' | 'egg' | 'nonveg';
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  eta?: EtaDto;
}

export interface CartDto {
  id: string;
  version: number;
  restaurant: RestaurantDto | null;
  items: Array<{
    dishId: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    dish: DishDto;
  }>;
  itemCount: number;
  subtotal: number;
  total: number;
  defaultBudget: number;
  eta: EtaDto | null;
}

export interface OrderPreviewDto {
  confirmationId: string;
  expiresAt: string;
  ttlSeconds: number;
  restaurant: RestaurantDto;
  items: CartDto['items'];
  subtotal: number;
  deliveryFee: number;
  total: number;
  eta: EtaDto;
  requiresAdditionalConfirmation: boolean;
  additionalConfirmationReason: string | null;
  validation: {
    dietaryValid: boolean;
    effectiveDiet: string;
    allergenValid: boolean;
    checkedAllergens: string[];
  };
  budgetStatus: {
    withinBudget: boolean;
    budgetSource: string;
    effectiveBudget: number;
    total: number;
  };
}

export interface OrderDto {
  id: string;
  restaurantName: string;
  restaurantCity: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  subtotal: number;
  total: number;
  eta: EtaDto;
  placedAt: string;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  statusHistory: Array<{ status: string; note: string | null; at: string }>;
}

const TOKEN_KEY = 'twiggy_genie_token';

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
    public readonly suggestions?: string[],
  ) {
    super(message);
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) ?? {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; recoverySuggestions?: string[] } }).error;
    throw new ApiError(err?.message ?? `Request failed (${res.status})`, err?.code, err?.recoverySuggestions);
  }
  return data as T;
}
