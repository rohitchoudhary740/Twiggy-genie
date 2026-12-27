import type { PrismaClient } from '@prisma/client';
import {
  AppError,
  ERROR_CODES,
  calculateDeliveryEta,
  normalizeAllergens,
  paiseToRupees,
  resolveCityCoordinates,
  rupeesToPaise,
  type Coordinates,
  type VegType,
} from '@twiggy/shared';
import { findAllergenConflicts } from '@twiggy/safety';
import { type CommerceConfig, toDishDto, toSafeRestaurantDto } from './helpers.js';

export class CatalogService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly config: CommerceConfig,
  ) {}

  private async resolveUserCoords(userId?: string, city?: string): Promise<Coordinates | null> {
    if (userId) {
      const profile = await this.prisma.userProfile.findUnique({ where: { userId } });
      if (profile) {
        return { latitude: profile.latitude, longitude: profile.longitude };
      }
    }
    if (city) {
      try {
        const coords = resolveCityCoordinates(city);
        return { latitude: coords.latitude, longitude: coords.longitude };
      } catch {
        return null;
      }
    }
    return null;
  }

  public async listRestaurants(
    params: {
      city?: string;
      cuisine?: string;
      query?: string;
      isOpen?: boolean;
      minRating?: number;
      maxEta?: number;
      maxPrice?: number;
      vegOnly?: boolean;
      jainFriendly?: boolean;
      sortBy?: 'rating' | 'eta' | 'price' | 'relevance';
      page?: number;
      limit?: number;
    },
    userId?: string,
  ) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const userCoords = await this.resolveUserCoords(userId, params.city);

    const restaurants = await this.prisma.restaurant.findMany({
      where: {
        ...(params.city ? { city: { equals: params.city, mode: 'insensitive' } } : {}),
        ...(params.cuisine ? { cuisine: { equals: params.cuisine, mode: 'insensitive' } } : {}),
        ...(params.query ? { name: { contains: params.query, mode: 'insensitive' } } : {}),
        ...(params.isOpen !== undefined ? { isOpen: params.isOpen } : {}),
        ...(params.minRating !== undefined ? { rating: { gte: params.minRating } } : {}),
      },
      include: {
        dishes: {
          select: {
            pricePaise: true,
            prepMinutes: true,
            vegType: true,
            jainFriendly: true,
          },
        },
      },
    });

    const maxPricePaise = params.maxPrice !== undefined ? rupeesToPaise(params.maxPrice) : undefined;

    const enriched = restaurants
      .map((r) => {
        const matchingDishes = r.dishes.filter((d) => {
          if (params.vegOnly && d.vegType !== 'veg') return false;
          if (params.jainFriendly && !(d.vegType === 'veg' && d.jainFriendly)) return false;
          if (maxPricePaise !== undefined && d.pricePaise > maxPricePaise) return false;
          return true;
        });

        if (
          (params.vegOnly || params.jainFriendly || maxPricePaise !== undefined) &&
          matchingDishes.length === 0
        ) {
          return null;
        }

        const minPrep =
          r.dishes.length > 0 ? Math.min(...r.dishes.map((d) => d.prepMinutes)) : 0;
        const minDishPricePaise =
          matchingDishes.length > 0
            ? Math.min(...matchingDishes.map((d) => d.pricePaise))
            : r.dishes.length > 0
              ? Math.min(...r.dishes.map((d) => d.pricePaise))
              : 0;

        const fallbackCoords = resolveCityCoordinates(r.city);
        const coords = userCoords ?? {
          latitude: fallbackCoords.latitude,
          longitude: fallbackCoords.longitude,
        };

        const eta = calculateDeliveryEta({
          restaurantCoords: { latitude: r.lat, longitude: r.lng },
          userCoords: coords,
          prepMinutesList: [minPrep],
          speedKmph: this.config.deliverySpeedKmph,
        });

        if (params.maxEta !== undefined && eta.estimatedDeliveryMinutes > params.maxEta) {
          return null;
        }

        return {
          ...toSafeRestaurantDto(r),
          minDishPrice: paiseToRupees(minDishPricePaise),
          dishCount: r.dishes.length,
          eta,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const sortBy = params.sortBy ?? 'rating';
    enriched.sort((a, b) => {
      if (sortBy === 'eta') return a.eta.estimatedDeliveryMinutes - b.eta.estimatedDeliveryMinutes;
      if (sortBy === 'price') return a.minDishPrice - b.minDishPrice;
      return b.rating - a.rating;
    });

    const total = enriched.length;
    const totalPages = Math.ceil(total / limit);
    const items = enriched.slice((page - 1) * limit, page * limit);

    return {
      items,
      pagination: { page, limit, total, totalPages },
      ...(total === 0 ? { emptyReasons: ['NO_RESTAURANTS_MATCH_FILTERS'] } : {}),
    };
  }

  public async getRestaurantById(restaurantId: string, userId?: string) {
    const r = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: { dishes: { select: { prepMinutes: true, pricePaise: true } } },
    });
    if (!r) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Restaurant ${restaurantId} not found.`,
        statusCode: 404,
      });
    }

    const fallback = resolveCityCoordinates(r.city);
    const userCoords =
      (await this.resolveUserCoords(userId, r.city)) ?? {
        latitude: fallback.latitude,
        longitude: fallback.longitude,
      };
    const minPrep = r.dishes.length > 0 ? Math.min(...r.dishes.map((d) => d.prepMinutes)) : 0;
    const eta = calculateDeliveryEta({
      restaurantCoords: { latitude: r.lat, longitude: r.lng },
      userCoords,
      prepMinutesList: [minPrep],
      speedKmph: this.config.deliverySpeedKmph,
    });

    return {
      ...toSafeRestaurantDto(r),
      dishCount: r.dishes.length,
      eta,
    };
  }

  public async getRestaurantMenu(
    restaurantId: string,
    filters: {
      vegType?: VegType;
      vegOnly?: boolean;
      jainFriendly?: boolean;
      maxPrice?: number;
      minRating?: number;
      minSpice?: number;
      maxSpice?: number;
      excludeAllergens?: string[];
      query?: string;
    },
    userId?: string,
  ) {
    const restaurant = await this.prisma.restaurant.findUnique({
      where: { id: restaurantId },
      include: { dishes: true },
    });
    if (!restaurant) {
      throw new AppError({
        code: ERROR_CODES.NOT_FOUND,
        message: `Restaurant ${restaurantId} not found.`,
        statusCode: 404,
      });
    }

    const fallback = resolveCityCoordinates(restaurant.city);
    const userCoords =
      (await this.resolveUserCoords(userId, restaurant.city)) ?? {
        latitude: fallback.latitude,
        longitude: fallback.longitude,
      };
    const excluded = normalizeAllergens(filters.excludeAllergens ?? []);
    const maxPricePaise = filters.maxPrice !== undefined ? rupeesToPaise(filters.maxPrice) : undefined;
    const q = filters.query?.trim().toLowerCase();

    const items = restaurant.dishes
      .filter((d) => {
        if (filters.vegType && d.vegType !== filters.vegType) return false;
        if (filters.vegOnly && d.vegType !== 'veg') return false;
        if (filters.jainFriendly && !(d.vegType === 'veg' && d.jainFriendly)) return false;
        if (maxPricePaise !== undefined && d.pricePaise > maxPricePaise) return false;
        if (filters.minRating !== undefined && d.rating < filters.minRating) return false;
        if (filters.minSpice !== undefined && d.spiceLevel < filters.minSpice) return false;
        if (filters.maxSpice !== undefined && d.spiceLevel > filters.maxSpice) return false;
        if (q && !d.name.toLowerCase().includes(q)) return false;
        if (excluded.length > 0) {
          const { conflicts, unknownAllergenData } = findAllergenConflicts(d.allergens, excluded);
          if (unknownAllergenData || conflicts.length > 0) return false;
        }
        return true;
      })
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((d) => ({
        ...toDishDto(d),
        eta: calculateDeliveryEta({
          restaurantCoords: { latitude: restaurant.lat, longitude: restaurant.lng },
          userCoords,
          prepMinutesList: [d.prepMinutes],
          speedKmph: this.config.deliverySpeedKmph,
        }),
      }));

    return {
      restaurant: toSafeRestaurantDto(restaurant),
      items,
      total: items.length,
    };
  }

  public async searchDishes(
    params: {
      city?: string;
      cuisine?: string;
      restaurantId?: string;
      restaurantName?: string;
      query?: string;
      vegType?: VegType;
      vegOnly?: boolean;
      jainFriendly?: boolean;
      maxPrice?: number;
      minRating?: number;
      maxEta?: number;
      minSpice?: number;
      maxSpice?: number;
      excludeAllergens?: string[];
      openOnly?: boolean;
      sortBy?: 'price' | 'rating' | 'eta' | 'relevance';
      sortOrder?: 'asc' | 'desc';
      page?: number;
      limit?: number;
    },
    userId?: string,
  ) {
    const page = params.page ?? 1;
    const limit = params.limit ?? 20;
    const userCoords = await this.resolveUserCoords(userId, params.city);
    const maxPricePaise = params.maxPrice !== undefined ? rupeesToPaise(params.maxPrice) : undefined;
    const excluded = normalizeAllergens(params.excludeAllergens ?? []);
    const q = params.query?.trim().toLowerCase();

    const dishes = await this.prisma.dish.findMany({
      where: {
        ...(params.restaurantId ? { restaurantId: params.restaurantId } : {}),
        ...(params.vegType ? { vegType: params.vegType } : {}),
        ...(params.vegOnly ? { vegType: 'veg' } : {}),
        ...(params.jainFriendly ? { vegType: 'veg', jainFriendly: true } : {}),
        ...(maxPricePaise !== undefined ? { pricePaise: { lte: maxPricePaise } } : {}),
        ...(params.minRating !== undefined ? { rating: { gte: params.minRating } } : {}),
        ...(params.minSpice !== undefined || params.maxSpice !== undefined
          ? {
              spiceLevel: {
                ...(params.minSpice !== undefined ? { gte: params.minSpice } : {}),
                ...(params.maxSpice !== undefined ? { lte: params.maxSpice } : {}),
              },
            }
          : {}),
        restaurant: {
          ...(params.city ? { city: { equals: params.city, mode: 'insensitive' } } : {}),
          ...(params.cuisine ? { cuisine: { equals: params.cuisine, mode: 'insensitive' } } : {}),
          ...(params.restaurantName
            ? { name: { contains: params.restaurantName, mode: 'insensitive' } }
            : {}),
          ...(params.openOnly ? { isOpen: true } : {}),
        },
      },
      include: { restaurant: true },
    });

    const filtered = dishes
      .map((d) => {
        if (q && !d.name.toLowerCase().includes(q) && !d.restaurant.name.toLowerCase().includes(q)) {
          return null;
        }
        if (excluded.length > 0) {
          const { conflicts, unknownAllergenData } = findAllergenConflicts(d.allergens, excluded);
          if (unknownAllergenData || conflicts.length > 0) return null;
        }

        const fallback = resolveCityCoordinates(d.restaurant.city);
        const coords = userCoords ?? {
          latitude: fallback.latitude,
          longitude: fallback.longitude,
        };
        const eta = calculateDeliveryEta({
          restaurantCoords: { latitude: d.restaurant.lat, longitude: d.restaurant.lng },
          userCoords: coords,
          prepMinutesList: [d.prepMinutes],
          speedKmph: this.config.deliverySpeedKmph,
        });

        if (params.maxEta !== undefined && eta.estimatedDeliveryMinutes > params.maxEta) {
          return null;
        }

        return {
          ...toDishDto(d),
          restaurant: toSafeRestaurantDto(d.restaurant),
          eta,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const sortBy = params.sortBy ?? 'relevance';
    const order = params.sortOrder ?? (sortBy === 'price' || sortBy === 'eta' ? 'asc' : 'desc');
    const dir = order === 'asc' ? 1 : -1;

    filtered.sort((a, b) => {
      if (sortBy === 'price') return (a.price - b.price) * dir;
      if (sortBy === 'eta')
        return (a.eta.estimatedDeliveryMinutes - b.eta.estimatedDeliveryMinutes) * dir;
      if (sortBy === 'rating') return (a.rating - b.rating) * dir;
      // relevance: prefer open, then higher rating, then faster eta
      if (a.restaurant.isOpen !== b.restaurant.isOpen) return a.restaurant.isOpen ? -1 : 1;
      if (b.rating !== a.rating) return b.rating - a.rating;
      return a.eta.estimatedDeliveryMinutes - b.eta.estimatedDeliveryMinutes;
    });

    const total = filtered.length;
    const totalPages = Math.ceil(total / limit);
    const items = filtered.slice((page - 1) * limit, page * limit);

    return {
      items,
      pagination: { page, limit, total, totalPages },
      ...(total === 0 ? { emptyReasons: ['NO_DISHES_MATCH_CONSTRAINTS'] } : {}),
    };
  }

  public async getDishById(dishId: string, userId?: string) {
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

    const fallback = resolveCityCoordinates(dish.restaurant.city);
    const userCoords =
      (await this.resolveUserCoords(userId, dish.restaurant.city)) ?? {
        latitude: fallback.latitude,
        longitude: fallback.longitude,
      };
    const eta = calculateDeliveryEta({
      restaurantCoords: { latitude: dish.restaurant.lat, longitude: dish.restaurant.lng },
      userCoords,
      prepMinutesList: [dish.prepMinutes],
      speedKmph: this.config.deliverySpeedKmph,
    });

    return {
      ...toDishDto(dish),
      restaurant: toSafeRestaurantDto(dish.restaurant),
      eta,
    };
  }
}
