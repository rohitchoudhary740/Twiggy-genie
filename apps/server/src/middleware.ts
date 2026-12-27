import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, ERROR_CODES } from '@twiggy/shared';
import type { AuthService } from '@twiggy/commerce';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authUser?: {
        userId: string;
        isEvalUser: boolean;
      };
    }
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (header && header.toLowerCase().startsWith('bearer ')) {
    const token = header.slice(7).trim();
    return token || null;
  }
  return null;
}

export function createAuthMiddleware(authService: AuthService) {
  return {
    requireAuth: (req: Request, _res: Response, next: NextFunction) => {
      try {
        const token = extractBearerToken(req);
        if (!token) {
          throw new AppError({
            code: ERROR_CODES.UNAUTHORIZED,
            message: 'Missing Authorization Bearer token.',
            statusCode: 401,
          });
        }
        req.authUser = authService.verifyToken(token);
        next();
      } catch (err) {
        next(err);
      }
    },

    optionalAuth: (req: Request, _res: Response, next: NextFunction) => {
      const token = extractBearerToken(req);
      if (token) {
        try {
          req.authUser = authService.verifyToken(token);
        } catch {
          // Ignore invalid optional token on public browsing endpoints
        }
      }
      next();
    },
  };
}

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    res.status(err.statusCode).json(err.toJSON());
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Request validation failed.',
        details: {
          issues: err.issues.map((i) => ({
            path: i.path.join('.'),
            message: i.message,
          })),
        },
      },
    });
    return;
  }

  if (
    err &&
    typeof err === 'object' &&
    'type' in err &&
    (err as { type?: string }).type === 'entity.parse.failed'
  ) {
    res.status(400).json({
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Malformed JSON request body.',
      },
    });
    return;
  }

  console.error('Unhandled server error:', err);
  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected internal server error occurred.',
    },
  });
}
