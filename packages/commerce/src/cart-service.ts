import type { PrismaClient } from '@prisma/client';
import {
  AppError,
  ERROR_CODES,
  calculateDeliveryEta,
  paiseToRupees,
  rupeesToPaise,
  type Diet,
} from '@twiggy/shared';
import {
  assertValidQuantity,
  validateDishAddition,
} from '@twiggy/safety';
import {
  type AuthContext,
  type CommerceConfig,
  toDishDto,
  toSafeRestaurantDto,
} from './helpers.js';

export class CartService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: CommerceConfig,
  ) {}

  private async ensureCartAndProfile(userId: string) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId } });
    if (!profile) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: 'User profile not found.',
        statusCode: 404,
      });
    }
    let cart = await this.prisma.cart.findUnique({
      where: { userId },
      include: {
        restaurant: true,
        items: {
          include: { dish: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!cart) {
      cart = await this.prisma.cart.create({
        data: { userId },
        include: {
          restaurant: true,
          items: {
            include: { dish: true },
            orderBy: { createdAt: 'asc' },
          },
        },
      });
    }
    return { profile, cart };
  }

  public async getCart(ctx: AuthContext) {
    const { profile, cart } = await this.ensureCartAndProfile(ctx.userId);
    const subtotalPaise = cart.items.reduce(
      (sum, item) => sum + item.dish.pricePaise * item.quantity,
      0,
    );
    const eta =
      cart.restaurant && cart.items.length > 0
        ? calculateDeliveryEta({
            restaurantCoords: {
              latitude: cart.restaurant.lat,
              longitude: cart.restaurant.lng,
            },
            userCoords: {
              latitude: profile.latitude,
              longitude: profile.longitude,
            },
            prepMinutesList: cart.items.map((i) => i.dish.prepMinutes),
            speedKmph: this.config.deliverySpeedKmph,
          })
        : null;

    return {
      id: cart.id,
      version: cart.version,
      restaurant: cart.restaurant ? toSafeRestaurantDto(cart.restaurant) : null,
      items: cart.items.map((item) => ({
        dishId: item.dishId,
        quantity: item.quantity,
        unitPrice: paiseToRupees(item.dish.pricePaise),
        lineTotal: paiseToRupees(item.dish.pricePaise * item.quantity),
        dish: toDishDto(item.dish),
      })),
      itemCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
      subtotal: paiseToRupees(subtotalPaise),
      total: paiseToRupees(subtotalPaise),
      defaultBudget: paiseToRupees(profile.defaultBudgetPaise),
      eta,
    };
  }

  public async addItem(
    ctx: AuthContext,
    input: {
      dishId: string;
      quantity: number;
      budgetOverrideRupees?: number;
      allowExceedDefaultBudget?: boolean;
      extraAllergens?: string[];
      stricterDiet?: Diet;
    },
  ) {
    assertValidQuantity(input.quantity);

    const { profile, cart } = await this.ensureCartAndProfile(ctx.userId);
    const dish = await this.prisma.dish.findUnique({
      where: { id: input.dishId },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Dish ${input.dishId} not found.`,
        statusCode: 404,
      });
    }

    const existingItem = cart.items.find((i) => i.dishId === dish.id);
    const newItemQuantity = (existingItem?.quantity ?? 0) + input.quantity;
    assertValidQuantity(newItemQuantity);

    const otherItemsPaise = cart.items
      .filter((i) => i.dishId !== dish.id)
      .reduce((sum, i) => sum + i.dish.pricePaise * i.quantity, 0);
    const proposedTotalPaise = otherItemsPaise + dish.pricePaise * newItemQuantity;

    validateDishAddition({
      profile: {
        diet: profile.diet,
        allergens: profile.allergens,
        city: profile.city,
        defaultBudgetPaise: profile.defaultBudgetPaise,
      },
      restaurant: dish.restaurant,
      dish,
      existingCartRestaurantId: cart.restaurantId,
      quantity: newItemQuantity,
      proposedTotalPaise,
      extra: {
        stricterDiet: input.stricterDiet,
        extraAllergens: input.extraAllergens,
        explicitBudgetPaise:
          input.budgetOverrideRupees !== undefined
            ? rupeesToPaise(input.budgetOverrideRupees)
            : undefined,
        allowExceedDefaultBudget: input.allowExceedDefaultBudget,
      },
    });

    await this.prisma.$transaction(async (tx) => {
      if (existingItem) {
        await tx.cartItem.update({
          where: { id: existingItem.id },
          data: { quantity: newItemQuantity },
        });
      } else {
        await tx.cartItem.create({
          data: {
            cartId: cart.id,
            dishId: dish.id,
            quantity: newItemQuantity,
          },
        });
      }

      await tx.cart.update({
        where: { id: cart.id },
        data: {
          restaurantId: dish.restaurantId,
          version: { increment: 1 },
        },
      });

      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, consumedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date(), invalidationReason: 'CART_CHANGED' },
      });
    });

    return this.getCart(ctx);
  }

  public async updateItemQuantity(
    ctx: AuthContext,
    dishId: string,
    input: {
      quantity: number;
      budgetOverrideRupees?: number;
      allowExceedDefaultBudget?: boolean;
      extraAllergens?: string[];
      stricterDiet?: Diet;
    },
  ) {
    assertValidQuantity(input.quantity, { allowZero: true });
    if (input.quantity === 0) {
      return this.removeItem(ctx, dishId);
    }

    const { profile, cart } = await this.ensureCartAndProfile(ctx.userId);
    const existingItem = cart.items.find((i) => i.dishId === dishId);
    if (!existingItem) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Dish ${dishId} is not in your cart.`,
        statusCode: 404,
      });
    }

    const dish = await this.prisma.dish.findUnique({
      where: { id: dishId },
      include: { restaurant: true },
    });
    if (!dish) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Dish ${dishId} not found.`,
        statusCode: 404,
      });
    }

    const otherItemsPaise = cart.items
      .filter((i) => i.dishId !== dishId)
      .reduce((sum, i) => sum + i.dish.pricePaise * i.quantity, 0);
    const proposedTotalPaise = otherItemsPaise + dish.pricePaise * input.quantity;

    validateDishAddition({
      profile: {
        diet: profile.diet,
        allergens: profile.allergens,
        city: profile.city,
        defaultBudgetPaise: profile.defaultBudgetPaise,
      },
      restaurant: dish.restaurant,
      dish,
      existingCartRestaurantId: cart.restaurantId,
      quantity: input.quantity,
      proposedTotalPaise,
      extra: {
        stricterDiet: input.stricterDiet,
        extraAllergens: input.extraAllergens,
        explicitBudgetPaise:
          input.budgetOverrideRupees !== undefined
            ? rupeesToPaise(input.budgetOverrideRupees)
            : undefined,
        allowExceedDefaultBudget: input.allowExceedDefaultBudget,
      },
    });

    await this.prisma.$transaction(async (tx) => {
      await tx.cartItem.update({
        where: { id: existingItem.id },
        data: { quantity: input.quantity },
      });
      await tx.cart.update({
        where: { id: cart.id },
        data: { version: { increment: 1 } },
      });
      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, consumedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date(), invalidationReason: 'CART_CHANGED' },
      });
    });

    return this.getCart(ctx);
  }

  public async removeItem(ctx: AuthContext, dishId: string) {
    const { cart } = await this.ensureCartAndProfile(ctx.userId);
    const existingItem = cart.items.find((i) => i.dishId === dishId);
    if (!existingItem) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Dish ${dishId} is not in your cart.`,
        statusCode: 404,
      });
    }

    const remainingCount = cart.items.length - 1;
    await this.prisma.$transaction(async (tx) => {
      await tx.cartItem.delete({ where: { id: existingItem.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: {
          restaurantId: remainingCount === 0 ? null : cart.restaurantId,
          version: { increment: 1 },
        },
      });
      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, consumedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date(), invalidationReason: 'CART_CHANGED' },
      });
    });

    return this.getCart(ctx);
  }

  public async clearCart(ctx: AuthContext) {
    const { cart } = await this.ensureCartAndProfile(ctx.userId);
    await this.prisma.$transaction(async (tx) => {
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      await tx.cart.update({
        where: { id: cart.id },
        data: {
          restaurantId: null,
          version: { increment: 1 },
        },
      });
      await tx.orderConfirmation.updateMany({
        where: { cartId: cart.id, consumedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date(), invalidationReason: 'CART_CLEARED' },
      });
    });

    return this.getCart(ctx);
  }
}
