export const ERROR_CODES = {
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  CONFLICT: 'CONFLICT',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  EMAIL_ALREADY_EXISTS: 'EMAIL_ALREADY_EXISTS',

  // Safety & policy codes
  DIET_CONFLICT: 'DIET_CONFLICT',
  ALLERGEN_CONFLICT: 'ALLERGEN_CONFLICT',
  ALLERGEN_UNKNOWN: 'ALLERGEN_UNKNOWN',
  RESTAURANT_CLOSED: 'RESTAURANT_CLOSED',
  CITY_MISMATCH: 'CITY_MISMATCH',
  BUDGET_EXCEEDED: 'BUDGET_EXCEEDED',
  INVALID_QUANTITY: 'INVALID_QUANTITY',
  MIXED_RESTAURANT_CART: 'MIXED_RESTAURANT_CART',
  EMPTY_CART: 'EMPTY_CART',

  // Confirmation & checkout codes
  CONFIRMATION_REQUIRED: 'CONFIRMATION_REQUIRED',
  CONFIRMATION_EXPIRED: 'CONFIRMATION_EXPIRED',
  CONFIRMATION_INVALID: 'CONFIRMATION_INVALID',
  CART_CHANGED: 'CART_CHANGED',
  ADDITIONAL_CONFIRMATION_REQUIRED: 'ADDITIONAL_CONFIRMATION_REQUIRED',

  // Order lifecycle codes
  CANCELLATION_NOT_ALLOWED: 'CANCELLATION_NOT_ALLOWED',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;
  public readonly recoverySuggestions: string[];

  constructor(params: {
    code: ErrorCode;
    message: string;
    statusCode?: number;
    details?: Record<string, unknown>;
    recoverySuggestions?: string[];
  }) {
    super(params.message);
    this.name = 'AppError';
    this.code = params.code;
    this.statusCode = params.statusCode ?? 400;
    this.details = params.details;
    this.recoverySuggestions = params.recoverySuggestions ?? [];
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
        ...(this.recoverySuggestions.length > 0
          ? { recoverySuggestions: this.recoverySuggestions }
          : {}),
      },
    };
  }
}
