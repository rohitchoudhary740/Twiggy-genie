import crypto from 'node:crypto';
import type { Dish, Order, OrderItem, OrderStatusHistory, Restaurant, User, UserProfile } from '@prisma/client';
import {
  DEFAULT_CONFIRMATION_TTL_SECONDS,
  DEFAULT_DELIVERY_SPEED_KMPH,
  DEFAULT_EVAL_BUDGET_RUPEES,
  paiseToRupees,
  type DishDto,
  type OrderStatus,
} from '@twiggy/shared';
import { sanitizeRestaurantForAgent } from '@twiggy/safety';

export interface CommerceConfig {
  jwtSecret: string;
  jwtExpiresIn: string;
  deliverySpeedKmph: number;
  confirmationTtlSeconds: number;
  defaultEvalBudgetRupees: number;
  lifecycleTimingsSeconds: {
    ACCEPTED: number;
    PREPARING: number;
    OUT_FOR_DELIVERY: number;
    DELIVERED: number;
  };
}

export function loadCommerceConfig(overrides?: Partial<CommerceConfig>): CommerceConfig {
  return {
    jwtSecret: overrides?.jwtSecret ?? process.env.JWT_SECRET ?? '',
    jwtExpiresIn: overrides?.jwtExpiresIn ?? process.env.JWT_EXPIRES_IN ?? '24h',
    deliverySpeedKmph:
      overrides?.deliverySpeedKmph ??
      (Number(process.env.DELIVERY_SPEED_KMPH) || DEFAULT_DELIVERY_SPEED_KMPH),
    confirmationTtlSeconds:
      overrides?.confirmationTtlSeconds ??
      (Number(process.env.CONFIRMATION_TTL_SECONDS) || DEFAULT_CONFIRMATION_TTL_SECONDS),
    defaultEvalBudgetRupees:
      overrides?.defaultEvalBudgetRupees ??
      (Number(process.env.DEFAULT_EVAL_BUDGET_RUPEES) || DEFAULT_EVAL_BUDGET_RUPEES),
    lifecycleTimingsSeconds: overrides?.lifecycleTimingsSeconds ?? {
      ACCEPTED: Number(process.env.LIFECYCLE_ACCEPTED_SECONDS) || 10,
      PREPARING: Number(process.env.LIFECYCLE_PREPARING_SECONDS) || 25,
      OUT_FOR_DELIVERY: Number(process.env.LIFECYCLE_OUT_FOR_DELIVERY_SECONDS) || 50,
      DELIVERED: Number(process.env.LIFECYCLE_DELIVERED_SECONDS) || 90,
    },
  };
}

export interface AuthContext {
  userId: string;
}

export function generateConfirmationId(): string {
  return `cfm_${crypto.randomBytes(24).toString('base64url')}`;
}

export function computeCartFingerprint(params: {
  restaurantId: string;
  items: Array<{ dishId: string; quantity: number; pricePaise: number }>;
  totalPaise: number;
}): string {
  const canonical = params.items
    .slice()
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => `${item.dishId}:${item.quantity}:${item.pricePaise}`)
    .join('|');
  const payload = `${params.restaurantId}::${canonical}::${params.totalPaise}`;
  return crypto.createHash('sha256').update(payload).digest('hex');
}

export function toDishDto(dish: Dish): DishDto {
  return {
    id: dish.id,
    restaurantId: dish.restaurantId,
    name: dish.name,
    vegType: dish.vegType,
    jainFriendly: dish.jainFriendly,
    spiceLevel: dish.spiceLevel,
    allergens: dish.allergens,
    price: paiseToRupees(dish.pricePaise),
    prepMinutes: dish.prepMinutes,
    rating: dish.rating,
  };
}

export function toSafeRestaurantDto(restaurant: Restaurant) {
  return sanitizeRestaurantForAgent(restaurant);
}

export function toPublicUserDto(user: User, profile: UserProfile | null) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    isEvalUser: user.isEvalUser,
    diet: profile?.diet ?? 'veg',
    allergens: profile?.allergens ?? [],
    defaultBudget: profile ? paiseToRupees(profile.defaultBudgetPaise) : DEFAULT_EVAL_BUDGET_RUPEES,
    city: profile?.city ?? 'Bengaluru',
    address: profile?.address ?? '',
    latitude: profile?.latitude ?? null,
    longitude: profile?.longitude ?? null,
    profileVersion: profile?.profileVersion ?? 1,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export function toOrderDto(
  order: Order & {
    items: OrderItem[];
    statusHistory: OrderStatusHistory[];
  },
) {
  return {
    id: order.id,
    userId: order.userId,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantNameSnapshot,
    restaurantCity: order.restaurantCitySnapshot,
    confirmationId: order.confirmationId,
    status: order.status as OrderStatus,
    delivery: {
      address: order.deliveryAddressSnapshot,
      city: order.deliveryCitySnapshot,
      latitude: order.deliveryLatSnapshot,
      longitude: order.deliveryLngSnapshot,
    },
    eta: {
      distanceKm: order.distanceKm,
      prepMinutes: order.prepMinutes,
      travelMinutes: order.travelMinutes,
      estimatedDeliveryMinutes: order.estimatedDeliveryMinutes,
    },
    subtotal: paiseToRupees(order.subtotalPaise),
    deliveryFee: paiseToRupees(order.deliveryFeePaise),
    total: paiseToRupees(order.totalPaise),
    additionalConfirmedAt: order.additionalConfirmedAt?.toISOString() ?? null,
    placedAt: order.placedAt.toISOString(),
    acceptedAt: order.acceptedAt?.toISOString() ?? null,
    preparingAt: order.preparingAt?.toISOString() ?? null,
    outForDeliveryAt: order.outForDeliveryAt?.toISOString() ?? null,
    deliveredAt: order.deliveredAt?.toISOString() ?? null,
    cancelledAt: order.cancelledAt?.toISOString() ?? null,
    cancellationReason: order.cancellationReason,
    items: order.items.map((item) => ({
      dishId: item.dishId,
      name: item.dishNameSnapshot,
      vegType: item.vegTypeSnapshot,
      jainFriendly: item.jainFriendlySnapshot,
      spiceLevel: item.spiceLevelSnapshot,
      allergens: item.allergensSnapshot,
      unitPrice: paiseToRupees(item.unitPricePaise),
      quantity: item.quantity,
      lineTotal: paiseToRupees(item.lineTotalPaise),
      prepMinutes: item.prepMinutesSnapshot,
    })),
    statusHistory: order.statusHistory
      .slice()
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((h) => ({
        status: h.status as OrderStatus,
        note: h.note,
        at: h.createdAt.toISOString(),
      })),
  };
}
