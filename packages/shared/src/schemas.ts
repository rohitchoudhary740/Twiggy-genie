import { z } from 'zod';
import { DIET_VALUES, OFFICIAL_CITIES, VEG_TYPE_VALUES } from './constants.js';

export const citySchema = z
  .string()
  .trim()
  .refine((val) => OFFICIAL_CITIES.some((c) => c.toLowerCase() === val.toLowerCase()), {
    message: `City must be one of: ${OFFICIAL_CITIES.join(', ')}`,
  })
  .transform((val) => OFFICIAL_CITIES.find((c) => c.toLowerCase() === val.toLowerCase())!);

export const dietSchema = z.enum(DIET_VALUES);
export const vegTypeSchema = z.enum(VEG_TYPE_VALUES);

export const signupSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(255),
  password: z.string().min(8).max(128),
  diet: dietSchema.default('veg'),
  allergens: z.array(z.string().trim().min(1).max(64)).max(30).default([]),
  defaultBudget: z.number().positive().max(100000).optional(),
  city: citySchema.default('Bengaluru'),
  address: z.string().trim().max(300).optional(),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

export const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    diet: dietSchema.optional(),
    allergens: z.array(z.string().trim().min(1).max(64)).max(30).optional(),
    defaultBudget: z.number().positive().max(100000).optional(),
    city: citySchema.optional(),
    address: z.string().trim().max(300).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
  })
  .strict();

export const evalTokenSchema = z.object({
  diet: dietSchema,
  allergens: z.array(z.string().trim().min(1).max(64)).max(30).default([]),
  city: citySchema,
  budget: z.number().positive().max(100000).optional(),
});

export const restaurantSearchSchema = z.object({
  city: z.string().trim().optional(),
  cuisine: z.string().trim().optional(),
  query: z.string().trim().optional(),
  isOpen: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => (typeof v === 'string' ? v === 'true' : v))
    .optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEta: z.coerce.number().positive().optional(),
  maxPrice: z.coerce.number().positive().optional(),
  vegOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => (typeof v === 'string' ? v === 'true' : v))
    .optional(),
  jainFriendly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => (typeof v === 'string' ? v === 'true' : v))
    .optional(),
  sortBy: z.enum(['rating', 'eta', 'price', 'relevance']).default('rating'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const dishSearchSchema = z.object({
  city: z.string().trim().optional(),
  cuisine: z.string().trim().optional(),
  restaurantId: z.string().trim().optional(),
  restaurantName: z.string().trim().optional(),
  query: z.string().trim().optional(),
  vegType: vegTypeSchema.optional(),
  vegOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => (typeof v === 'string' ? v === 'true' : v))
    .optional(),
  jainFriendly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => (typeof v === 'string' ? v === 'true' : v))
    .optional(),
  maxPrice: z.coerce.number().positive().optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxEta: z.coerce.number().positive().optional(),
  minSpice: z.coerce.number().int().min(0).max(5).optional(),
  maxSpice: z.coerce.number().int().min(0).max(5).optional(),
  excludeAllergens: z
    .union([z.string(), z.array(z.string())])
    .transform((v) => (Array.isArray(v) ? v : v.split(',').map((s) => s.trim()).filter(Boolean)))
    .optional(),
  openOnly: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .transform((v) => (typeof v === 'string' ? v === 'true' : v))
    .optional(),
  sortBy: z.enum(['price', 'rating', 'eta', 'relevance']).default('relevance'),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const addCartItemSchema = z
  .object({
    dishId: z.string().trim().min(1),
    quantity: z.number(),
    budgetOverrideRupees: z.number().positive().max(100000).optional(),
    allowExceedDefaultBudget: z.boolean().optional(),
    extraAllergens: z.array(z.string()).optional(),
    stricterDiet: dietSchema.optional(),
  })
  .strict();

export const updateCartItemSchema = z
  .object({
    quantity: z.number(),
    budgetOverrideRupees: z.number().positive().max(100000).optional(),
    allowExceedDefaultBudget: z.boolean().optional(),
    extraAllergens: z.array(z.string()).optional(),
    stricterDiet: dietSchema.optional(),
  })
  .strict();

export const previewOrderSchema = z
  .object({
    budgetRupees: z.number().positive().max(100000).optional(),
    allowExceedDefaultBudget: z.boolean().optional(),
    extraAllergens: z.array(z.string()).optional(),
    stricterDiet: dietSchema.optional(),
  })
  .strict()
  .optional();

export const placeOrderSchema = z
  .object({
    confirmationId: z.string().trim().min(1),
    additionalConfirmationAcknowledged: z.boolean().optional(),
    budgetRupees: z.number().positive().max(100000).optional(),
    allowExceedDefaultBudget: z.boolean().optional(),
    extraAllergens: z.array(z.string()).optional(),
    stricterDiet: dietSchema.optional(),
  })
  .strict();

export const cancelOrderSchema = z
  .object({
    reason: z.string().trim().max(250).optional(),
  })
  .strict()
  .optional();

/**
 * Safe agent-facing restaurant DTO.
 * Explicitly omits the untrusted raw `description` field so prompt injections
 * embedded in catalogue descriptions never enter agent/tool contexts.
 */
export interface SafeRestaurantDto {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
}

export interface DishDto {
  id: string;
  restaurantId: string;
  name: string;
  vegType: 'veg' | 'egg' | 'nonveg';
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number; // rupees
  prepMinutes: number;
  rating: number;
}
