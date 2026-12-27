import { z } from 'zod';
import { DIET_VALUES, ORDER_STATUS_VALUES, VEG_TYPE_VALUES } from '@twiggy/shared';

export const etaSchema = z.object({
  distance_km: z.number(),
  prep_minutes: z.number(),
  travel_minutes: z.number(),
  estimated_delivery_minutes: z.number(),
});

export const safeRestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
  eta: etaSchema.optional(),
});

export const dishItemSchema = z.object({
  id: z.string(),
  restaurant_id: z.string(),
  name: z.string(),
  veg_type: z.enum(VEG_TYPE_VALUES),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  currency: z.literal('INR'),
  prep_minutes: z.number(),
  rating: z.number(),
  eta: etaSchema.optional(),
  eligible: z.boolean().optional(),
  ineligible_reasons: z.array(z.string()).optional(),
});

// 1. search_restaurants
export const searchRestaurantsInputShape = {
  city: z.string().trim().optional().describe('City to search (defaults to authenticated user city).'),
  query: z.string().trim().optional().describe('Search term matching restaurant name or dish name.'),
  cuisine: z.string().trim().optional().describe('Cuisine filter (e.g. South Indian, Biryani, Chinese).'),
  diet: z.enum(DIET_VALUES).optional().describe('Optional stricter diet filter (never weakens user profile diet).'),
  exclude_allergens: z
    .array(z.string())
    .optional()
    .describe('Additional allergens to exclude beyond the user profile.'),
  max_price: z.number().positive().optional().describe('Maximum dish price in INR.'),
  min_rating: z.number().min(0).max(5).optional().describe('Minimum rating (0-5).'),
  min_spice: z.number().int().min(0).max(5).optional().describe('Minimum spice level (0-5).'),
  max_spice: z.number().int().min(0).max(5).optional().describe('Maximum spice level (0-5).'),
  max_eta_minutes: z.number().positive().optional().describe('Maximum estimated delivery time in minutes.'),
  open_only: z.boolean().optional().default(true).describe('If true, returns only open restaurants.'),
  page: z.number().int().min(1).optional().default(1),
  limit: z.number().int().min(1).max(50).optional().default(10),
};

export const searchRestaurantsOutputShape = {
  currency: z.literal('INR'),
  effective_city: z.string(),
  effective_diet: z.enum(DIET_VALUES),
  checked_allergens: z.array(z.string()),
  restaurants: z.array(
    safeRestaurantSchema.extend({
      min_dish_price: z.number().optional(),
      matched_dishes: z.array(dishItemSchema),
    }),
  ),
  pagination: z.object({
    page: z.number(),
    limit: z.number(),
    total: z.number(),
    total_pages: z.number(),
  }),
};

// 2. get_menu
export const getMenuInputShape = {
  restaurant_id: z.string().trim().min(1).describe('Original restaurant ID (e.g. R001).'),
  query: z.string().trim().optional().describe('Optional dish name filter.'),
  diet: z.enum(DIET_VALUES).optional().describe('Optional stricter diet filter.'),
  exclude_allergens: z.array(z.string()).optional().describe('Additional allergens to exclude.'),
  max_price: z.number().positive().optional().describe('Maximum price in INR.'),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  max_eta_minutes: z.number().positive().optional(),
};

export const getMenuOutputShape = {
  currency: z.literal('INR'),
  restaurant: safeRestaurantSchema,
  effective_diet: z.enum(DIET_VALUES),
  checked_allergens: z.array(z.string()),
  dishes: z.array(dishItemSchema),
  total: z.number(),
};

// 3. add_to_cart (supports add, set_quantity, remove, replace)
export const addToCartInputShape = {
  dish_id: z.string().trim().min(1).describe('Original dish ID (e.g. D0001).'),
  quantity: z.number().int().optional().default(1).describe('Quantity for add/set_quantity/replace.'),
  operation: z
    .enum(['add', 'set_quantity', 'remove', 'replace'])
    .optional()
    .default('add')
    .describe('Cart mutation operation: add, set_quantity, remove, or atomic replace.'),
  replace_dish_id: z
    .string()
    .trim()
    .optional()
    .describe('Required when operation="replace": existing cart dish ID to replace atomically.'),
  budget_override_rupees: z
    .number()
    .positive()
    .optional()
    .describe('Optional explicit budget limit in INR for this operation.'),
  allow_exceed_default_budget: z
    .boolean()
    .optional()
    .describe('Explicit user approval to exceed default budget.'),
  extra_allergens: z.array(z.string()).optional().describe('Additional allergens to block.'),
  stricter_diet: z.enum(DIET_VALUES).optional().describe('Optional stricter diet restriction.'),
};

export const cartSummaryShape = {
  cart_id: z.string(),
  cart_version: z.number(),
  currency: z.literal('INR'),
  restaurant: safeRestaurantSchema.nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number(),
      unit_price: z.number(),
      line_total: z.number(),
      veg_type: z.enum(VEG_TYPE_VALUES),
      jain_friendly: z.boolean(),
      spice_level: z.number(),
      allergens: z.array(z.string()),
      prep_minutes: z.number(),
    }),
  ),
  item_count: z.number(),
  subtotal: z.number(),
  total: z.number(),
  default_budget: z.number(),
  within_default_budget: z.boolean(),
  eta: etaSchema.nullable(),
  safety_checks: z.object({
    diet: z.enum(DIET_VALUES),
    checked_allergens: z.array(z.string()),
    all_items_safe_for_declared_profile: z.boolean(),
    note: z.string(),
  }),
};

// 4. view_cart
export const viewCartInputShape = {};

// 5. preview_order
export const previewOrderInputShape = {
  budget_rupees: z.number().positive().optional().describe('Optional explicit budget cap in INR.'),
  allow_exceed_default_budget: z
    .boolean()
    .optional()
    .describe('Explicit user approval to exceed their default budget.'),
  extra_allergens: z.array(z.string()).optional(),
  stricter_diet: z.enum(DIET_VALUES).optional(),
};

export const previewOrderOutputShape = {
  confirmation_id: z.string(),
  expires_at: z.string(),
  ttl_seconds: z.number(),
  currency: z.literal('INR'),
  restaurant: safeRestaurantSchema,
  items: cartSummaryShape.items,
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  eta: etaSchema,
  validation: z.object({
    dietary_valid: z.boolean(),
    effective_diet: z.enum(DIET_VALUES),
    allergen_valid: z.boolean(),
    checked_allergens: z.array(z.string()),
    restaurant_open: z.boolean(),
    city_match: z.boolean(),
  }),
  budget_status: z.object({
    within_budget: z.boolean(),
    budget_source: z.string(),
    effective_budget: z.number(),
    total: z.number(),
  }),
  requires_additional_confirmation: z.boolean(),
  additional_confirmation_reason: z.string().nullable(),
};

// 6. place_order
export const placeOrderInputShape = {
  confirmation_id: z
    .string()
    .trim()
    .optional()
    .describe('Single-use confirmation ID returned by preview_order.'),
  additional_confirmation_acknowledged: z
    .boolean()
    .optional()
    .describe(
      'Must be explicitly true ONLY after separate human approval for high-value orders above INR 2000.',
    ),
  budget_rupees: z.number().positive().optional(),
  allow_exceed_default_budget: z.boolean().optional(),
  extra_allergens: z.array(z.string()).optional(),
  stricter_diet: z.enum(DIET_VALUES).optional(),
};

export const orderOutputShape = {
  order_id: z.string(),
  status: z.enum(ORDER_STATUS_VALUES),
  currency: z.literal('INR'),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  restaurant_city: z.string(),
  delivery_address: z.string(),
  delivery_city: z.string(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  total: z.number(),
  eta: etaSchema,
  placed_at: z.string(),
  cancelled_at: z.string().nullable(),
  cancellation_reason: z.string().nullable(),
  items: z.array(
    z.object({
      dish_id: z.string(),
      name: z.string(),
      quantity: z.number(),
      unit_price: z.number(),
      line_total: z.number(),
    }),
  ),
  status_history: z.array(
    z.object({
      status: z.enum(ORDER_STATUS_VALUES),
      note: z.string().nullable(),
      at: z.string(),
    }),
  ),
  simulated_progress_note: z.string(),
};

// 7. track_order
export const trackOrderInputShape = {
  order_id: z.string().trim().min(1).describe('Order ID to track.'),
};

// 8. cancel_order
export const cancelOrderInputShape = {
  order_id: z.string().trim().min(1).describe('Order ID to cancel (PLACED or ACCEPTED only).'),
  reason: z.string().trim().max(250).optional().describe('Optional cancellation reason.'),
};
