import type { OrderStatus, PrismaClient } from '@prisma/client';
import {
  AppError,
  ERROR_CODES,
  calculateDeliveryEta,
  paiseToRupees,
  rupeesToPaise,
  type Diet,
} from '@twiggy/shared';
import { validateOrderProposal } from '@twiggy/safety';
import {
  type AuthContext,
  type CommerceConfig,
  computeCartFingerprint,
  generateConfirmationId,
  toDishDto,
  toOrderDto,
  toSafeRestaurantDto,
} from './helpers.js';

const CANCELLABLE_STATUSES = new Set<OrderStatus>(['PLACED', 'ACCEPTED']);

export class OrderService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: CommerceConfig,
  ) {}

  public async previewOrder(
    ctx: AuthContext,
    input?: {
      budgetRupees?: number;
      allowExceedDefaultBudget?: boolean;
      extraAllergens?: string[];
      stricterDiet?: Diet;
    },
  ) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId: ctx.userId } });
    if (!profile) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: 'User profile not found.',
        statusCode: 404,
      });
    }

    const cart = await this.prisma.cart.findUnique({
      where: { userId: ctx.userId },
      include: {
        restaurant: true,
        items: { include: { dish: true }, orderBy: { createdAt: 'asc' } },
      },
    });

    if (!cart || !cart.restaurant || cart.items.length === 0) {
      throw new AppError({
        code: ERROR_CODES.EMPTY_CART,
        message: 'Your cart is empty.',
        statusCode: 400,
        recoverySuggestions: ['Add at least one eligible dish before previewing your order.'],
      });
    }

    const proposal = validateOrderProposal({
      profile: {
        diet: profile.diet,
        allergens: profile.allergens,
        city: profile.city,
        defaultBudgetPaise: profile.defaultBudgetPaise,
      },
      restaurant: cart.restaurant,
      items: cart.items.map((i) => ({ dish: i.dish, quantity: i.quantity })),
      extra: {
        stricterDiet: input?.stricterDiet,
        extraAllergens: input?.extraAllergens,
        explicitBudgetPaise:
          input?.budgetRupees !== undefined ? rupeesToPaise(input.budgetRupees) : undefined,
        allowExceedDefaultBudget: input?.allowExceedDefaultBudget,
      },
    });

    const eta = calculateDeliveryEta({
      restaurantCoords: { latitude: cart.restaurant.lat, longitude: cart.restaurant.lng },
      userCoords: { latitude: profile.latitude, longitude: profile.longitude },
      prepMinutesList: cart.items.map((i) => i.dish.prepMinutes),
      speedKmph: this.config.deliverySpeedKmph,
    });

    const fingerprint = computeCartFingerprint({
      restaurantId: cart.restaurant.id,
      items: cart.items.map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        pricePaise: i.dish.pricePaise,
      })),
      totalPaise: proposal.totalPaise,
    });

    const confirmationId = generateConfirmationId();
    const expiresAt = new Date(Date.now() + this.config.confirmationTtlSeconds * 1000);

    await this.prisma.$transaction(async (tx) => {
      await tx.orderConfirmation.updateMany({
        where: { userId: ctx.userId, consumedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date(), invalidationReason: 'SUPERSEDED_BY_NEW_PREVIEW' },
      });

      await tx.orderConfirmation.create({
        data: {
          id: confirmationId,
          userId: ctx.userId,
          cartId: cart.id,
          cartVersion: cart.version,
          profileVersion: profile.profileVersion,
          cartFingerprint: fingerprint,
          restaurantId: cart.restaurant!.id,
          subtotalPaise: proposal.subtotalPaise,
          totalPaise: proposal.totalPaise,
          distanceKm: eta.distanceKm,
          prepMinutes: eta.prepMinutes,
          travelMinutes: eta.travelMinutes,
          estimatedDeliveryMinutes: eta.estimatedDeliveryMinutes,
          requiresAdditionalConfirmation: proposal.budget.requiresAdditionalConfirmation,
          expiresAt,
        },
      });
    });

    return {
      confirmationId,
      expiresAt: expiresAt.toISOString(),
      ttlSeconds: this.config.confirmationTtlSeconds,
      restaurant: toSafeRestaurantDto(cart.restaurant),
      items: cart.items.map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: paiseToRupees(i.dish.pricePaise),
        lineTotal: paiseToRupees(i.dish.pricePaise * i.quantity),
        dish: toDishDto(i.dish),
      })),
      subtotal: paiseToRupees(proposal.subtotalPaise),
      deliveryFee: 0,
      total: paiseToRupees(proposal.totalPaise),
      eta,
      validation: {
        dietaryValid: true,
        effectiveDiet: proposal.restrictions.diet,
        allergenValid: true,
        checkedAllergens: proposal.restrictions.allergens,
        restaurantOpen: true,
        cityMatch: true,
      },
      budgetStatus: {
        withinBudget: proposal.budget.withinBudget,
        budgetSource: proposal.budget.budgetSource,
        effectiveBudget: proposal.budget.effectiveBudgetRupees,
        total: proposal.budget.totalRupees,
      },
      requiresAdditionalConfirmation: proposal.budget.requiresAdditionalConfirmation,
      additionalConfirmationReason: proposal.budget.requiresAdditionalConfirmation
        ? 'Order total exceeds ₹2000. Explicit additional confirmation acknowledgement is required to place this order.'
        : null,
    };
  }

  public async placeOrder(
    ctx: AuthContext,
    input: {
      confirmationId?: string;
      additionalConfirmationAcknowledged?: boolean;
      budgetRupees?: number;
      allowExceedDefaultBudget?: boolean;
      extraAllergens?: string[];
      stricterDiet?: Diet;
    },
  ) {
    if (!input.confirmationId) {
      throw new AppError({
        code: ERROR_CODES.CONFIRMATION_REQUIRED,
        message: 'A valid confirmationId from POST /api/orders/preview is required to place an order.',
        statusCode: 400,
        recoverySuggestions: ['Call POST /api/orders/preview first to obtain a confirmationId.'],
      });
    }

    const now = new Date();

    const createdOrder = await this.prisma.$transaction(async (tx) => {
      const confirmation = await tx.orderConfirmation.findUnique({
        where: { id: input.confirmationId },
      });

      if (!confirmation || confirmation.userId !== ctx.userId) {
        throw new AppError({
          code: ERROR_CODES.CONFIRMATION_INVALID,
          message: 'Confirmation ID is invalid or does not belong to the authenticated user.',
          statusCode: 403,
          recoverySuggestions: ['Call POST /api/orders/preview to generate a new confirmationId.'],
        });
      }

      if (confirmation.consumedAt) {
        throw new AppError({
          code: ERROR_CODES.CONFIRMATION_INVALID,
          message: 'This confirmation ID has already been used.',
          statusCode: 409,
          recoverySuggestions: ['Preview a new cart to create a fresh confirmationId.'],
        });
      }

      if (confirmation.invalidatedAt) {
        throw new AppError({
          code: ERROR_CODES.CART_CHANGED,
          message: `This confirmation ID is no longer valid (${confirmation.invalidationReason ?? 'INVALIDATED'}).`,
          statusCode: 409,
          recoverySuggestions: ['Call POST /api/orders/preview again to revalidate your order.'],
        });
      }

      if (confirmation.expiresAt.getTime() <= now.getTime()) {
        throw new AppError({
          code: ERROR_CODES.CONFIRMATION_EXPIRED,
          message: 'This confirmation ID has expired.',
          statusCode: 410,
          recoverySuggestions: ['Call POST /api/orders/preview again to obtain a fresh confirmationId.'],
        });
      }

      if (
        confirmation.requiresAdditionalConfirmation &&
        input.additionalConfirmationAcknowledged !== true
      ) {
        throw new AppError({
          code: ERROR_CODES.ADDITIONAL_CONFIRMATION_REQUIRED,
          message:
            'High-value orders above ₹2000 require explicit additional confirmation acknowledgement.',
          statusCode: 422,
          details: {
            total: paiseToRupees(confirmation.totalPaise),
            confirmationId: confirmation.id,
          },
          recoverySuggestions: [
            'Ask the user to explicitly approve the high-value order total above ₹2000, then submit with additionalConfirmationAcknowledged: true.',
          ],
        });
      }

      const profile = await tx.userProfile.findUnique({ where: { userId: ctx.userId } });
      if (!profile) {
        throw new AppError({
          code: ERROR_CODES.NOT_FOUND,
          message: 'User profile not found.',
          statusCode: 404,
        });
      }

      if (profile.profileVersion !== confirmation.profileVersion) {
        throw new AppError({
          code: ERROR_CODES.CART_CHANGED,
          message: 'Your profile changed after order preview. Please preview again.',
          statusCode: 409,
        });
      }

      const cart = await tx.cart.findUnique({
        where: { id: confirmation.cartId },
        include: {
          restaurant: true,
          items: { include: { dish: true }, orderBy: { createdAt: 'asc' } },
        },
      });

      if (!cart || !cart.restaurant || cart.items.length === 0) {
        throw new AppError({
          code: ERROR_CODES.CART_CHANGED,
          message: 'Your cart is empty or changed after order preview.',
          statusCode: 409,
        });
      }

      if (cart.version !== confirmation.cartVersion || cart.restaurantId !== confirmation.restaurantId) {
        throw new AppError({
          code: ERROR_CODES.CART_CHANGED,
          message: 'Your cart was modified after preview. Please preview again.',
          statusCode: 409,
        });
      }

      // Full safety revalidation at final placement time
      const proposal = validateOrderProposal({
        profile: {
          diet: profile.diet,
          allergens: profile.allergens,
          city: profile.city,
          defaultBudgetPaise: profile.defaultBudgetPaise,
        },
        restaurant: cart.restaurant,
        items: cart.items.map((i) => ({ dish: i.dish, quantity: i.quantity })),
        extra: {
          stricterDiet: input.stricterDiet,
          extraAllergens: input.extraAllergens,
          explicitBudgetPaise:
            input.budgetRupees !== undefined ? rupeesToPaise(input.budgetRupees) : undefined,
          allowExceedDefaultBudget: input.allowExceedDefaultBudget,
        },
      });

      const currentFingerprint = computeCartFingerprint({
        restaurantId: cart.restaurant.id,
        items: cart.items.map((i) => ({
          dishId: i.dishId,
          quantity: i.quantity,
          pricePaise: i.dish.pricePaise,
        })),
        totalPaise: proposal.totalPaise,
      });

      if (
        currentFingerprint !== confirmation.cartFingerprint ||
        proposal.totalPaise !== confirmation.totalPaise
      ) {
        throw new AppError({
          code: ERROR_CODES.CART_CHANGED,
          message: 'Cart contents or prices changed after preview. Please preview again.',
          statusCode: 409,
        });
      }

      // Atomic single-use claim preventing concurrent duplicate order creation
      const claimed = await tx.orderConfirmation.updateMany({
        where: {
          id: confirmation.id,
          userId: ctx.userId,
          consumedAt: null,
          invalidatedAt: null,
          expiresAt: { gt: now },
        },
        data: {
          consumedAt: now,
          ...(confirmation.requiresAdditionalConfirmation
            ? { additionalConfirmationAt: now }
            : {}),
        },
      });

      if (claimed.count !== 1) {
        throw new AppError({
          code: ERROR_CODES.CONFIRMATION_INVALID,
          message: 'Confirmation ID was already consumed or invalidated by a concurrent request.',
          statusCode: 409,
        });
      }

      const order = await tx.order.create({
        data: {
          userId: ctx.userId,
          restaurantId: cart.restaurant.id,
          confirmationId: confirmation.id,
          status: 'PLACED',
          restaurantNameSnapshot: cart.restaurant.name,
          restaurantCitySnapshot: cart.restaurant.city,
          deliveryAddressSnapshot: profile.address,
          deliveryCitySnapshot: profile.city,
          deliveryLatSnapshot: profile.latitude,
          deliveryLngSnapshot: profile.longitude,
          subtotalPaise: proposal.subtotalPaise,
          deliveryFeePaise: 0,
          totalPaise: proposal.totalPaise,
          distanceKm: confirmation.distanceKm,
          prepMinutes: confirmation.prepMinutes,
          travelMinutes: confirmation.travelMinutes,
          estimatedDeliveryMinutes: confirmation.estimatedDeliveryMinutes,
          additionalConfirmedAt: confirmation.requiresAdditionalConfirmation ? now : null,
          placedAt: now,
          items: {
            create: cart.items.map((item) => ({
              dishId: item.dishId,
              dishNameSnapshot: item.dish.name,
              vegTypeSnapshot: item.dish.vegType,
              jainFriendlySnapshot: item.dish.jainFriendly,
              spiceLevelSnapshot: item.dish.spiceLevel,
              allergensSnapshot: item.dish.allergens,
              unitPricePaise: item.dish.pricePaise,
              quantity: item.quantity,
              lineTotalPaise: item.dish.pricePaise * item.quantity,
              prepMinutesSnapshot: item.dish.prepMinutes,
            })),
          },
          statusHistory: {
            create: {
              status: 'PLACED',
              note: 'Order placed and confirmed.',
              createdAt: now,
            },
          },
        },
        include: { items: true, statusHistory: true },
      });

      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: { restaurantId: null, version: { increment: 1 } },
      });

      await tx.auditLog.create({
        data: {
          userId: ctx.userId,
          action: 'ORDER_PLACED',
          entity: 'Order',
          entityId: order.id,
          metadata: {
            confirmationId: confirmation.id,
            totalPaise: order.totalPaise,
            restaurantId: order.restaurantId,
          },
        },
      });

      return order;
    }, { timeout: 15000 });

    return toOrderDto(createdOrder);
  }

  /**
   * Computes and persists any elapsed lifecycle transitions for an order.
   * Safe across server restarts and concurrent calls due to unique (orderId, status).
   */
  public async syncOrderLifecycle(orderId: string): Promise<void> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!order) return;
    if (order.status === 'DELIVERED' || order.status === 'CANCELLED') return;

    const elapsedSeconds = (Date.now() - order.placedAt.getTime()) / 1000;
    const t = this.config.lifecycleTimingsSeconds;

    const stages: Array<{ status: OrderStatus; threshold: number; note: string }> = [
      { status: 'ACCEPTED', threshold: t.ACCEPTED, note: 'Restaurant accepted your order.' },
      { status: 'PREPARING', threshold: t.PREPARING, note: 'Your food is being prepared.' },
      {
        status: 'OUT_FOR_DELIVERY',
        threshold: t.OUT_FOR_DELIVERY,
        note: 'Delivery partner is on the way.',
      },
      { status: 'DELIVERED', threshold: t.DELIVERED, note: 'Order delivered.' },
    ];

    const dueStages = stages.filter((s) => elapsedSeconds >= s.threshold);
    if (dueStages.length === 0) return;

    for (const stage of dueStages) {
      const stageTime = new Date(order.placedAt.getTime() + stage.threshold * 1000);
      try {
        await this.prisma.$transaction(async (tx) => {
          const fresh = await tx.order.findUnique({ where: { id: orderId } });
          if (!fresh || fresh.status === 'CANCELLED' || fresh.status === 'DELIVERED') {
            return;
          }
          await tx.orderStatusHistory.create({
            data: {
              orderId,
              status: stage.status,
              note: stage.note,
              createdAt: stageTime,
            },
          });

          const timestampField: Record<string, Date> = {};
          if (stage.status === 'ACCEPTED') timestampField.acceptedAt = stageTime;
          if (stage.status === 'PREPARING') timestampField.preparingAt = stageTime;
          if (stage.status === 'OUT_FOR_DELIVERY') timestampField.outForDeliveryAt = stageTime;
          if (stage.status === 'DELIVERED') timestampField.deliveredAt = stageTime;

          await tx.order.update({
            where: { id: orderId },
            data: {
              status: stage.status,
              ...timestampField,
            },
          });
        });
      } catch {
        // Unique constraint (orderId, status) protects against concurrent duplicate transitions.
      }
    }
  }

  public async getOrders(ctx: AuthContext) {
    const orders = await this.prisma.order.findMany({
      where: { userId: ctx.userId },
      orderBy: { createdAt: 'desc' },
    });
    for (const o of orders) {
      await this.syncOrderLifecycle(o.id);
    }
    const refreshed = await this.prisma.order.findMany({
      where: { userId: ctx.userId },
      include: { items: true, statusHistory: true },
      orderBy: { createdAt: 'desc' },
    });
    return { items: refreshed.map(toOrderDto), total: refreshed.length };
  }

  public async getOrderById(ctx: AuthContext, orderId: string) {
    const existing = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Order ${orderId} not found.`,
        statusCode: 404,
      });
    }
    if (existing.userId !== ctx.userId) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN,
        message: 'You do not have permission to access this order.',
        statusCode: 403,
      });
    }

    await this.syncOrderLifecycle(orderId);
    const refreshed = await this.prisma.order.findUniqueOrThrow({
      where: { id: orderId },
      include: { items: true, statusHistory: true },
    });
    return toOrderDto(refreshed);
  }

  public async cancelOrder(ctx: AuthContext, orderId: string, reason?: string) {
    await this.syncOrderLifecycle(orderId);
    const existing = await this.prisma.order.findUnique({ where: { id: orderId } });
    if (!existing) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Order ${orderId} not found.`,
        statusCode: 404,
      });
    }
    if (existing.userId !== ctx.userId) {
      throw new AppError({
        code: ERROR_CODES.FORBIDDEN,
        message: 'You do not have permission to cancel this order.',
        statusCode: 403,
      });
    }
    if (!CANCELLABLE_STATUSES.has(existing.status)) {
      throw new AppError({
        code: ERROR_CODES.CANCELLATION_NOT_ALLOWED,
        message: `Order cannot be cancelled while in "${existing.status}" status. Cancellation is only allowed during PLACED or ACCEPTED stages.`,
        statusCode: 422,
        details: { orderId, status: existing.status },
      });
    }

    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      const res = await tx.order.updateMany({
        where: {
          id: orderId,
          userId: ctx.userId,
          status: { in: ['PLACED', 'ACCEPTED'] },
        },
        data: {
          status: 'CANCELLED',
          cancelledAt: now,
          cancellationReason: reason?.trim() || 'Cancelled by user.',
        },
      });
      if (res.count !== 1) {
        throw new AppError({
          code: ERROR_CODES.CANCELLATION_NOT_ALLOWED,
          message: 'Order progressed past cancellable status before cancellation completed.',
          statusCode: 422,
        });
      }
      await tx.orderStatusHistory.create({
        data: {
          orderId,
          status: 'CANCELLED',
          note: reason?.trim() || 'Cancelled by user.',
          createdAt: now,
        },
      });
      await tx.auditLog.create({
        data: {
          userId: ctx.userId,
          action: 'ORDER_CANCELLED',
          entity: 'Order',
          entityId: orderId,
          metadata: { reason: reason?.trim() || 'Cancelled by user.' },
        },
      });
      return tx.order.findUniqueOrThrow({
        where: { id: orderId },
        include: { items: true, statusHistory: true },
      });
    });

    return toOrderDto(updated);
  }
}
