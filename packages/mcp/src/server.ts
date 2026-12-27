import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { PrismaClient } from '@prisma/client';
import {
  AppError,
  ERROR_CODES,
  calculateDeliveryEta,
  paiseToRupees,
  resolveCityCoordinates,
  rupeesToPaise,
  type Diet,
} from '@twiggy/shared';
import {
  findAllergenConflicts,
  isDishAllowedForDiet,
  mergeRestrictions,
  sanitizeRestaurantForAgent,
  validateDishAddition,
} from '@twiggy/safety';
import {
  CartService,
  CatalogService,
  OrderService,
  type AuthContext,
  type CommerceConfig,
} from '@twiggy/commerce';
import {
  addToCartInputShape,
  cancelOrderInputShape,
  cartSummaryShape,
  getMenuInputShape,
  getMenuOutputShape,
  orderOutputShape,
  placeOrderInputShape,
  previewOrderInputShape,
  previewOrderOutputShape,
  searchRestaurantsInputShape,
  searchRestaurantsOutputShape,
  trackOrderInputShape,
  viewCartInputShape,
} from './schemas.js';

export const MCP_TOOL_NAMES = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
] as const;

export type McpToolName = (typeof MCP_TOOL_NAMES)[number];

function formatSuccess<T extends Record<string, unknown>>(structuredContent: T) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(structuredContent, null, 2) }],
    structuredContent,
  };
}

function formatError(err: unknown) {
  if (err instanceof AppError) {
    const payload = {
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
        ...(err.recoverySuggestions.length > 0
          ? { recovery_suggestions: err.recoverySuggestions }
          : {}),
      },
    };
    return {
      isError: true,
      content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
    };
  }
  const message = err instanceof Error ? err.message : 'Unexpected tool execution error.';
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: { code: 'INTERNAL_ERROR', message } }, null, 2),
      },
    ],
  };
}

function toMcpEta(eta: {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  estimatedDeliveryMinutes: number;
}) {
  return {
    distance_km: eta.distanceKm,
    prep_minutes: eta.prepMinutes,
    travel_minutes: eta.travelMinutes,
    estimated_delivery_minutes: eta.estimatedDeliveryMinutes,
  };
}

function toMcpRestaurant(
  r: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    rating: number;
    openHours: string;
    isOpen: boolean;
    priceBand: number;
    lat: number;
    lng: number;
  },
  eta?: {
    distanceKm: number;
    prepMinutes: number;
    travelMinutes: number;
    estimatedDeliveryMinutes: number;
  },
) {
  const safe = sanitizeRestaurantForAgent(r);
  return {
    id: safe.id,
    name: safe.name,
    city: safe.city,
    cuisine: safe.cuisine,
    rating: safe.rating,
    open_hours: safe.openHours,
    is_open: safe.isOpen,
    price_band: safe.priceBand,
    ...(eta ? { eta: toMcpEta(eta) } : {}),
  };
}

async function formatCartForMcp(
  cartService: CartService,
  prisma: PrismaClient,
  authContext: AuthContext,
) {
  const cart = await cartService.getCart(authContext);
  const profile = await prisma.userProfile.findUnique({ where: { userId: authContext.userId } });
  const diet = (profile?.diet ?? 'veg') as Diet;
  const allergens = profile?.allergens ?? [];

  const allSafe = cart.items.every((i) => {
    const dietOk = isDishAllowedForDiet(
      { vegType: i.dish.vegType, jainFriendly: i.dish.jainFriendly },
      diet,
    );
    const { conflicts, unknownAllergenData } = findAllergenConflicts(i.dish.allergens, allergens);
    return dietOk && !unknownAllergenData && conflicts.length === 0;
  });

  return {
    cart_id: cart.id,
    cart_version: cart.version,
    currency: 'INR' as const,
    restaurant: cart.restaurant
      ? toMcpRestaurant({
          id: cart.restaurant.id,
          name: cart.restaurant.name,
          city: cart.restaurant.city,
          cuisine: cart.restaurant.cuisine,
          rating: cart.restaurant.rating,
          openHours: cart.restaurant.openHours,
          isOpen: cart.restaurant.isOpen,
          priceBand: cart.restaurant.priceBand,
          lat: cart.restaurant.lat,
          lng: cart.restaurant.lng,
        })
      : null,
    items: cart.items.map((i) => ({
      dish_id: i.dishId,
      name: i.dish.name,
      quantity: i.quantity,
      unit_price: i.unitPrice,
      line_total: i.lineTotal,
      veg_type: i.dish.vegType,
      jain_friendly: i.dish.jainFriendly,
      spice_level: i.dish.spiceLevel,
      allergens: i.dish.allergens,
      prep_minutes: i.dish.prepMinutes,
    })),
    item_count: cart.itemCount,
    subtotal: cart.subtotal,
    total: cart.total,
    default_budget: cart.defaultBudget,
    within_default_budget: cart.total <= cart.defaultBudget,
    eta: cart.eta ? toMcpEta(cart.eta) : null,
    safety_checks: {
      diet,
      checked_allergens: allergens,
      all_items_safe_for_declared_profile: allSafe,
      note:
        allergens.length > 0
          ? `Checked against declared catalogue allergen metadata for: ${allergens.join(', ')}. Cross-contamination cannot be ruled out.`
          : 'No allergens declared in user profile.',
    },
  };
}

function toMcpOrder(order: {
  id: string;
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  restaurantId: string;
  restaurantName: string;
  restaurantCity: string;
  delivery: { address: string; city: string };
  subtotal: number;
  deliveryFee: number;
  total: number;
  eta: {
    distanceKm: number;
    prepMinutes: number;
    travelMinutes: number;
    estimatedDeliveryMinutes: number;
  };
  placedAt: string;
  cancelledAt: string | null;
  cancellationReason: string | null;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  statusHistory: Array<{
    status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
    note: string | null;
    at: string;
  }>;
}) {
  return {
    order_id: order.id,
    status: order.status,
    currency: 'INR' as const,
    restaurant_id: order.restaurantId,
    restaurant_name: order.restaurantName,
    restaurant_city: order.restaurantCity,
    delivery_address: order.delivery.address,
    delivery_city: order.delivery.city,
    subtotal: order.subtotal,
    delivery_fee: order.deliveryFee,
    total: order.total,
    eta: toMcpEta(order.eta),
    placed_at: order.placedAt,
    cancelled_at: order.cancelledAt,
    cancellation_reason: order.cancellationReason,
    items: order.items.map((i) => ({
      dish_id: i.dishId,
      name: i.name,
      quantity: i.quantity,
      unit_price: i.unitPrice,
      line_total: i.lineTotal,
    })),
    status_history: order.statusHistory.map((h) => ({
      status: h.status,
      note: h.note,
      at: h.at,
    })),
    simulated_progress_note:
      'Order progression is simulated using accelerated demo timings backed by persisted database timestamps.',
  };
}

/**
 * Builds a fresh, isolated McpServer instance bound strictly to one authenticated user.
 * Designed for stateless Streamable HTTP transport so zero mutable user state is shared.
 */
export function createTwiggyMcpServer(deps: {
  prisma: PrismaClient;
  config: CommerceConfig;
  authContext: AuthContext;
}): McpServer {
  const { prisma, config, authContext } = deps;
  const catalogService = new CatalogService(prisma, config);
  const cartService = new CartService(prisma, config);
  const orderService = new OrderService(prisma, config);

  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '0.2.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search eligible restaurants and matching dishes enforcing the authenticated user diet, allergen exclusions, city, rating, spice level, price, and delivery ETA. Raw untrusted restaurant descriptions are never returned.',
      inputSchema: searchRestaurantsInputShape,
      outputSchema: searchRestaurantsOutputShape,
    },
    async (args) => {
      try {
        const profile = await prisma.userProfile.findUnique({
          where: { userId: authContext.userId },
        });
        if (!profile) {
          throw new AppError({
            code: ERROR_CODES.NOT_FOUND,
            message: 'Authenticated user profile not found.',
            statusCode: 404,
          });
        }
        const restrictions = mergeRestrictions(
          {
            diet: profile.diet,
            allergens: profile.allergens,
            city: profile.city,
            defaultBudgetPaise: profile.defaultBudgetPaise,
          },
          {
            stricterDiet: args.diet,
            extraAllergens: args.exclude_allergens,
          },
        );
        const effectiveCity = args.city ?? profile.city;
        const userCoords = { latitude: profile.latitude, longitude: profile.longitude };
        const maxPricePaise = args.max_price !== undefined ? rupeesToPaise(args.max_price) : undefined;
        const q = args.query?.trim().toLowerCase();

        const restaurants = await prisma.restaurant.findMany({
          where: {
            city: { equals: effectiveCity, mode: 'insensitive' },
            ...(args.cuisine ? { cuisine: { equals: args.cuisine, mode: 'insensitive' } } : {}),
            ...(args.open_only !== false ? { isOpen: true } : {}),
            ...(args.min_rating !== undefined ? { rating: { gte: args.min_rating } } : {}),
          },
          include: { dishes: true },
        });

        const matched = restaurants
          .map((r) => {
            const nameMatches = q ? r.name.toLowerCase().includes(q) : true;
            const eligibleDishes = r.dishes.filter((d) => {
              if (!isDishAllowedForDiet(d, restrictions.diet)) return false;
              const { conflicts, unknownAllergenData } = findAllergenConflicts(
                d.allergens,
                restrictions.allergens,
              );
              if (unknownAllergenData || conflicts.length > 0) return false;
              if (maxPricePaise !== undefined && d.pricePaise > maxPricePaise) return false;
              if (args.min_spice !== undefined && d.spiceLevel < args.min_spice) return false;
              if (args.max_spice !== undefined && d.spiceLevel > args.max_spice) return false;
              if (q && !nameMatches && !d.name.toLowerCase().includes(q)) return false;
              return true;
            });

            if (eligibleDishes.length === 0) return null;

            const dishWithEta = eligibleDishes
              .map((d) => ({
                dish: d,
                eta: calculateDeliveryEta({
                  restaurantCoords: { latitude: r.lat, longitude: r.lng },
                  userCoords,
                  prepMinutesList: [d.prepMinutes],
                  speedKmph: config.deliverySpeedKmph,
                }),
              }))
              .filter((x) =>
                args.max_eta_minutes !== undefined
                  ? x.eta.estimatedDeliveryMinutes <= args.max_eta_minutes
                  : true,
              );

            if (dishWithEta.length === 0) return null;

            dishWithEta.sort((a, b) => b.dish.rating - a.dish.rating);
            const bestEta = dishWithEta.reduce((min, cur) =>
              cur.eta.estimatedDeliveryMinutes < min.eta.estimatedDeliveryMinutes ? cur : min,
            ).eta;

            return {
              ...toMcpRestaurant(r, bestEta),
              min_dish_price: Math.min(...dishWithEta.map((x) => paiseToRupees(x.dish.pricePaise))),
              matched_dishes: dishWithEta.slice(0, 3).map((x) => ({
                id: x.dish.id,
                restaurant_id: x.dish.restaurantId,
                name: x.dish.name,
                veg_type: x.dish.vegType,
                jain_friendly: x.dish.jainFriendly,
                spice_level: x.dish.spiceLevel,
                allergens: x.dish.allergens,
                price: paiseToRupees(x.dish.pricePaise),
                currency: 'INR' as const,
                prep_minutes: x.dish.prepMinutes,
                rating: x.dish.rating,
                eta: toMcpEta(x.eta),
                eligible: true,
              })),
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);

        matched.sort((a, b) => b.rating - a.rating);
        const page = args.page ?? 1;
        const limit = args.limit ?? 10;
        const total = matched.length;
        const totalPages = Math.ceil(total / limit);

        return formatSuccess({
          currency: 'INR' as const,
          effective_city: effectiveCity,
          effective_diet: restrictions.diet,
          checked_allergens: restrictions.allergens,
          restaurants: matched.slice((page - 1) * limit, page * limit),
          pagination: { page, limit, total, total_pages: totalPages },
        });
      } catch (err) {
        return formatError(err);
      }
    },
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Retrieve dishes for a restaurant using its original ID (e.g. R001) with dietary, allergen, spice, price, ETA, and eligibility information.',
      inputSchema: getMenuInputShape,
      outputSchema: getMenuOutputShape,
    },
    async (args) => {
      try {
        const profile = await prisma.userProfile.findUnique({
          where: { userId: authContext.userId },
        });
        if (!profile) {
          throw new AppError({
            code: ERROR_CODES.NOT_FOUND,
            message: 'Authenticated user profile not found.',
            statusCode: 404,
          });
        }
        const restrictions = mergeRestrictions(
          {
            diet: profile.diet,
            allergens: profile.allergens,
            city: profile.city,
            defaultBudgetPaise: profile.defaultBudgetPaise,
          },
          {
            stricterDiet: args.diet,
            extraAllergens: args.exclude_allergens,
          },
        );
        const restaurant = await prisma.restaurant.findUnique({
          where: { id: args.restaurant_id },
          include: { dishes: true },
        });
        if (!restaurant) {
          throw new AppError({
            code: ERROR_CODES.NOT_FOUND,
            message: `Restaurant ${args.restaurant_id} not found.`,
            statusCode: 404,
          });
        }

        const fallback = resolveCityCoordinates(restaurant.city);
        const userCoords = {
          latitude: profile.latitude ?? fallback.latitude,
          longitude: profile.longitude ?? fallback.longitude,
        };
        const maxPricePaise = args.max_price !== undefined ? rupeesToPaise(args.max_price) : undefined;
        const q = args.query?.trim().toLowerCase();

        const dishes = restaurant.dishes
          .map((d) => {
            if (q && !d.name.toLowerCase().includes(q)) return null;
            if (maxPricePaise !== undefined && d.pricePaise > maxPricePaise) return null;
            if (args.min_spice !== undefined && d.spiceLevel < args.min_spice) return null;
            if (args.max_spice !== undefined && d.spiceLevel > args.max_spice) return null;

            const eta = calculateDeliveryEta({
              restaurantCoords: { latitude: restaurant.lat, longitude: restaurant.lng },
              userCoords,
              prepMinutesList: [d.prepMinutes],
              speedKmph: config.deliverySpeedKmph,
            });
            if (args.max_eta_minutes !== undefined && eta.estimatedDeliveryMinutes > args.max_eta_minutes) {
              return null;
            }

            const ineligibleReasons: string[] = [];
            if (!restaurant.isOpen) ineligibleReasons.push('RESTAURANT_CLOSED');
            if (!isDishAllowedForDiet(d, restrictions.diet)) ineligibleReasons.push('DIET_CONFLICT');
            const { conflicts, unknownAllergenData } = findAllergenConflicts(
              d.allergens,
              restrictions.allergens,
            );
            if (unknownAllergenData) ineligibleReasons.push('ALLERGEN_UNKNOWN');
            if (conflicts.length > 0) ineligibleReasons.push(`ALLERGEN_CONFLICT:${conflicts.join(',')}`);

            return {
              id: d.id,
              restaurant_id: d.restaurantId,
              name: d.name,
              veg_type: d.vegType,
              jain_friendly: d.jainFriendly,
              spice_level: d.spiceLevel,
              allergens: d.allergens,
              price: paiseToRupees(d.pricePaise),
              currency: 'INR' as const,
              prep_minutes: d.prepMinutes,
              rating: d.rating,
              eta: toMcpEta(eta),
              eligible: ineligibleReasons.length === 0,
              ineligible_reasons: ineligibleReasons,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null)
          .sort((a, b) => a.id.localeCompare(b.id));

        return formatSuccess({
          currency: 'INR' as const,
          restaurant: toMcpRestaurant(restaurant),
          effective_diet: restrictions.diet,
          checked_allergens: restrictions.allergens,
          dishes,
          total: dishes.length,
        });
      } catch (err) {
        return formatError(err);
      }
    },
  );

  // 3. add_to_cart (supports add, set_quantity, remove, atomic replace)
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add or Edit Cart Item',
      description:
        'Add a dish to the authenticated user cart with full safety validation. Supports optional operation: "add" (default), "set_quantity", "remove", or atomic "replace" (using replace_dish_id).',
      inputSchema: addToCartInputShape,
      outputSchema: cartSummaryShape,
    },
    async (args) => {
      try {
        const op = args.operation ?? 'add';
        if (op === 'remove') {
          await cartService.removeItem(authContext, args.dish_id);
        } else if (op === 'set_quantity') {
          await cartService.updateItemQuantity(authContext, args.dish_id, {
            quantity: args.quantity ?? 1,
            budgetOverrideRupees: args.budget_override_rupees,
            allowExceedDefaultBudget: args.allow_exceed_default_budget,
            extraAllergens: args.extra_allergens,
            stricterDiet: args.stricter_diet,
          });
        } else if (op === 'replace') {
          if (!args.replace_dish_id) {
            throw new AppError({
              code: ERROR_CODES.VALIDATION_ERROR,
              message: 'replace_dish_id is required when operation is "replace".',
              statusCode: 400,
            });
          }
          // Validate the replacement BEFORE mutating so a failed replacement preserves the original item.
          const profile = await prisma.userProfile.findUniqueOrThrow({
            where: { userId: authContext.userId },
          });
          const cart = await prisma.cart.findUnique({
            where: { userId: authContext.userId },
            include: { items: { include: { dish: true } } },
          });
          if (!cart) {
            throw new AppError({
              code: ERROR_CODES.EMPTY_CART,
              message: 'Cart is empty.',
              statusCode: 400,
            });
          }
          const oldItem = cart.items.find((i) => i.dishId === args.replace_dish_id);
          if (!oldItem) {
            throw new AppError({
              code: ERROR_CODES.NOT_FOUND,
              message: `Dish ${args.replace_dish_id} is not in your cart.`,
              statusCode: 404,
            });
          }
          const newDish = await prisma.dish.findUnique({
            where: { id: args.dish_id },
            include: { restaurant: true },
          });
          if (!newDish) {
            throw new AppError({
              code: ERROR_CODES.NOT_FOUND,
              message: `Dish ${args.dish_id} not found.`,
              statusCode: 404,
            });
          }

          const remainingItems = cart.items.filter((i) => i.dishId !== args.replace_dish_id);
          const remainingRestaurantId = remainingItems.length > 0 ? cart.restaurantId : null;
          const remainingPaise = remainingItems.reduce(
            (sum, i) => sum + i.dish.pricePaise * i.quantity,
            0,
          );
          const newQty = args.quantity ?? oldItem.quantity;
          const proposedTotalPaise = remainingPaise + newDish.pricePaise * newQty;

          validateDishAddition({
            profile: {
              diet: profile.diet,
              allergens: profile.allergens,
              city: profile.city,
              defaultBudgetPaise: profile.defaultBudgetPaise,
            },
            restaurant: newDish.restaurant,
            dish: newDish,
            existingCartRestaurantId: remainingRestaurantId,
            quantity: newQty,
            proposedTotalPaise,
            extra: {
              stricterDiet: args.stricter_diet,
              extraAllergens: args.extra_allergens,
              explicitBudgetPaise:
                args.budget_override_rupees !== undefined
                  ? rupeesToPaise(args.budget_override_rupees)
                  : undefined,
              allowExceedDefaultBudget: args.allow_exceed_default_budget,
            },
          });

          await prisma.$transaction(async (tx) => {
            await tx.cartItem.delete({ where: { id: oldItem.id } });
            await tx.cartItem.upsert({
              where: { cartId_dishId: { cartId: cart.id, dishId: newDish.id } },
              update: { quantity: newQty },
              create: { cartId: cart.id, dishId: newDish.id, quantity: newQty },
            });
            await tx.cart.update({
              where: { id: cart.id },
              data: { restaurantId: newDish.restaurantId, version: { increment: 1 } },
            });
            await tx.orderConfirmation.updateMany({
              where: { cartId: cart.id, consumedAt: null, invalidatedAt: null },
              data: { invalidatedAt: new Date(), invalidationReason: 'CART_CHANGED' },
            });
          });
        } else {
          await cartService.addItem(authContext, {
            dishId: args.dish_id,
            quantity: args.quantity ?? 1,
            budgetOverrideRupees: args.budget_override_rupees,
            allowExceedDefaultBudget: args.allow_exceed_default_budget,
            extraAllergens: args.extra_allergens,
            stricterDiet: args.stricter_diet,
          });
        }

        const summary = await formatCartForMcp(cartService, prisma, authContext);
        return formatSuccess(summary);
      } catch (err) {
        return formatError(err);
      }
    },
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'View the authenticated user cart, itemized totals in INR, ETA, budget status, and safety checks.',
      inputSchema: viewCartInputShape,
      outputSchema: cartSummaryShape,
    },
    async () => {
      try {
        const summary = await formatCartForMcp(cartService, prisma, authContext);
        return formatSuccess(summary);
      } catch (err) {
        return formatError(err);
      }
    },
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Stage 1 of checkout: validate all dietary, allergen, availability, city, and budget rules and return a single-use, 5-minute confirmation_id bound to the exact cart and user. Technical preview does not place an order.',
      inputSchema: previewOrderInputShape,
      outputSchema: previewOrderOutputShape,
    },
    async (args) => {
      try {
        const preview = await orderService.previewOrder(authContext, {
          budgetRupees: args.budget_rupees,
          allowExceedDefaultBudget: args.allow_exceed_default_budget,
          extraAllergens: args.extra_allergens,
          stricterDiet: args.stricter_diet,
        });

        const r = await prisma.restaurant.findUniqueOrThrow({
          where: { id: preview.restaurant.id },
        });

        return formatSuccess({
          confirmation_id: preview.confirmationId,
          expires_at: preview.expiresAt,
          ttl_seconds: preview.ttlSeconds,
          currency: 'INR' as const,
          restaurant: toMcpRestaurant(r),
          items: preview.items.map((i) => ({
            dish_id: i.dishId,
            name: i.dish.name,
            quantity: i.quantity,
            unit_price: i.unitPrice,
            line_total: i.lineTotal,
            veg_type: i.dish.vegType,
            jain_friendly: i.dish.jainFriendly,
            spice_level: i.dish.spiceLevel,
            allergens: i.dish.allergens,
            prep_minutes: i.dish.prepMinutes,
          })),
          subtotal: preview.subtotal,
          delivery_fee: preview.deliveryFee,
          total: preview.total,
          eta: toMcpEta(preview.eta),
          validation: {
            dietary_valid: preview.validation.dietaryValid,
            effective_diet: preview.validation.effectiveDiet,
            allergen_valid: preview.validation.allergenValid,
            checked_allergens: preview.validation.checkedAllergens,
            restaurant_open: preview.validation.restaurantOpen,
            city_match: preview.validation.cityMatch,
          },
          budget_status: {
            within_budget: preview.budgetStatus.withinBudget,
            budget_source: preview.budgetStatus.budgetSource,
            effective_budget: preview.budgetStatus.effectiveBudget,
            total: preview.budgetStatus.total,
          },
          requires_additional_confirmation: preview.requiresAdditionalConfirmation,
          additional_confirmation_reason: preview.additionalConfirmationReason,
        });
      } catch (err) {
        return formatError(err);
      }
    },
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Stage 2 of checkout: place an order using a valid, unexpired confirmation_id from preview_order. Orders above INR 2000 require separate explicit human approval via additional_confirmation_acknowledged: true.',
      inputSchema: placeOrderInputShape,
      outputSchema: orderOutputShape,
    },
    async (args) => {
      try {
        const order = await orderService.placeOrder(authContext, {
          confirmationId: args.confirmation_id,
          additionalConfirmationAcknowledged: args.additional_confirmation_acknowledged,
          budgetRupees: args.budget_rupees,
          allowExceedDefaultBudget: args.allow_exceed_default_budget,
          extraAllergens: args.extra_allergens,
          stricterDiet: args.stricter_diet,
        });
        return formatSuccess(toMcpOrder(order));
      } catch (err) {
        return formatError(err);
      }
    },
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description:
        'Fetch real database-backed order status and lifecycle history for an order owned by the authenticated user.',
      inputSchema: trackOrderInputShape,
      outputSchema: orderOutputShape,
    },
    async (args) => {
      try {
        const order = await orderService.getOrderById(authContext, args.order_id);
        return formatSuccess(toMcpOrder(order));
      } catch (err) {
        return formatError(err);
      }
    },
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description:
        'Cancel an order owned by the authenticated user while it is still in PLACED or ACCEPTED status.',
      inputSchema: cancelOrderInputShape,
      outputSchema: orderOutputShape,
    },
    async (args) => {
      try {
        const order = await orderService.cancelOrder(authContext, args.order_id, args.reason);
        return formatSuccess(toMcpOrder(order));
      } catch (err) {
        return formatError(err);
      }
    },
  );

  // Suppress unused import lint warning while preserving catalogService dependency for future expansion
  void catalogService;

  return server;
}
