import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import type { PrismaClient } from '@prisma/client';
import {
  addCartItemSchema,
  cancelOrderSchema,
  dishSearchSchema,
  evalTokenSchema,
  loginSchema,
  placeOrderSchema,
  previewOrderSchema,
  restaurantSearchSchema,
  signupSchema,
  updateCartItemSchema,
  updateProfileSchema,
  AppError,
  ERROR_CODES,
} from '@twiggy/shared';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { createTwiggyMcpServer } from '@twiggy/mcp';
import {
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_TTS_MODEL,
  DEFAULT_GEMINI_TTS_VOICE,
  DEFAULT_SARVAM_STT_MODEL,
  DEFAULT_SARVAM_TTS_MODEL,
  DEFAULT_SARVAM_TTS_VOICE,
  GeminiLlmProvider,
  GeminiTtsProvider,
  SarvamTtsProvider,
  connectToTwiggyMcp,
  createEmptyConversationState,
  detectSpokenLanguage,
  generateConversationTitle,
  invalidatePendingApproval,
  isConfirmationExpired,
  normalizeTextForSpeech,
  runAgentTurn,
  type AgentMessage,
  type AgentStreamEvent,
  type ConversationState,
} from '@twiggy/agent';
import { z } from 'zod';
import {
  AuthService,
  CartService,
  CatalogService,
  OrderService,
  loadCommerceConfig,
  type CommerceConfig,
} from '@twiggy/commerce';
import { asyncHandler, createAuthMiddleware, errorHandler, extractBearerToken } from './middleware.js';

export function createApp(deps: { prisma: PrismaClient; config?: Partial<CommerceConfig> }) {
  const config = loadCommerceConfig(deps.config);
  const authService = new AuthService(deps.prisma, config);
  const catalogService = new CatalogService(deps.prisma, config);
  const cartService = new CartService(deps.prisma, config);
  const orderService = new OrderService(deps.prisma, config);
  const { requireAuth, optionalAuth } = createAuthMiddleware(authService);

  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = (process.env.FRONTEND_URL ?? 'http://localhost:5180')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '1mb' }));

  const generalLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const evalTokenLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api', generalLimiter);

  // --- Health ---
  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      let dbStatus: 'connected' | 'disconnected' = 'disconnected';
      try {
        await deps.prisma.$queryRaw`SELECT 1`;
        dbStatus = 'connected';
      } catch {
        dbStatus = 'disconnected';
      }
      res.status(dbStatus === 'connected' ? 200 : 503).json({
        status: dbStatus === 'connected' ? 'ok' : 'degraded',
        service: 'twiggy-genie-api',
        version: '0.1.0',
        database: dbStatus,
        timestamp: new Date().toISOString(),
      });
    }),
  );

  // --- Auth & Profile ---
  app.post(
    '/api/auth/signup',
    asyncHandler(async (req, res) => {
      const input = signupSchema.parse(req.body);
      const result = await authService.signup(input);
      res.status(201).json(result);
    }),
  );

  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const input = loginSchema.parse(req.body);
      const result = await authService.login(input);
      res.status(200).json(result);
    }),
  );

  app.get(
    '/api/auth/me',
    requireAuth,
    asyncHandler(async (req, res) => {
      const user = await authService.getMe(req.authUser!.userId);
      res.status(200).json({ user });
    }),
  );

  app.patch(
    '/api/profile',
    requireAuth,
    asyncHandler(async (req, res) => {
      const input = updateProfileSchema.parse(req.body);
      const user = await authService.updateProfile(req.authUser!.userId, input);
      res.status(200).json({ user });
    }),
  );

  // --- Saved Addresses Management (authenticated, strictly user-isolated) ---
  const addressCreateSchema = z.object({
    label: z.string().trim().min(1).max(40).default('Home'),
    line1: z.string().trim().min(3).max(300),
    city: z.enum(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    isDefault: z.boolean().optional(),
  });

  app.get(
    '/api/addresses',
    requireAuth,
    asyncHandler(async (req, res) => {
      const items = await deps.prisma.address.findMany({
        where: { userId: req.authUser!.userId },
        orderBy: [{ isDefault: 'desc' }, { updatedAt: 'desc' }],
      });
      res.status(200).json({ items });
    }),
  );

  app.post(
    '/api/addresses',
    requireAuth,
    asyncHandler(async (req, res) => {
      const input = addressCreateSchema.parse(req.body);
      const userId = req.authUser!.userId;
      const profile = await deps.prisma.userProfile.findUnique({ where: { userId } });
      const lat = input.latitude ?? profile?.latitude ?? 12.968;
      const lng = input.longitude ?? profile?.longitude ?? 77.5871;

      const created = await deps.prisma.$transaction(async (tx) => {
        if (input.isDefault) {
          await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
        }
        const addr = await tx.address.create({
          data: {
            userId,
            label: input.label,
            line1: input.line1,
            city: input.city,
            latitude: lat,
            longitude: lng,
            isDefault: Boolean(input.isDefault),
          },
        });
        if (input.isDefault) {
          await tx.userProfile.update({
            where: { userId },
            data: { city: input.city, address: input.line1, latitude: lat, longitude: lng, profileVersion: { increment: 1 } },
          });
          await tx.orderConfirmation.updateMany({
            where: { userId, consumedAt: null, invalidatedAt: null },
            data: { invalidatedAt: new Date(), invalidationReason: 'ADDRESS_CHANGED' },
          });
        }
        return addr;
      });
      res.status(201).json({ address: created });
    }),
  );

  app.post(
    '/api/addresses/:id/default',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const userId = req.authUser!.userId;
      const existing = await deps.prisma.address.findUnique({ where: { id } });
      if (!existing || existing.userId !== userId) {
        throw new AppError({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Address not found.',
          statusCode: 404,
        });
      }
      const updated = await deps.prisma.$transaction(async (tx) => {
        await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
        const addr = await tx.address.update({ where: { id }, data: { isDefault: true } });
        await tx.userProfile.update({
          where: { userId },
          data: {
            city: addr.city,
            address: addr.line1,
            latitude: addr.latitude,
            longitude: addr.longitude,
            profileVersion: { increment: 1 },
          },
        });
        await tx.orderConfirmation.updateMany({
          where: { userId, consumedAt: null, invalidatedAt: null },
          data: { invalidatedAt: new Date(), invalidationReason: 'ADDRESS_CHANGED' },
        });
        return addr;
      });
      res.status(200).json({ address: updated });
    }),
  );

  app.patch(
    '/api/addresses/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const userId = req.authUser!.userId;
      const existing = await deps.prisma.address.findUnique({ where: { id } });
      if (!existing || existing.userId !== userId) {
        throw new AppError({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Address not found.',
          statusCode: 404,
        });
      }
      const patch = addressCreateSchema.partial().parse(req.body);
      const updated = await deps.prisma.$transaction(async (tx) => {
        if (patch.isDefault) {
          await tx.address.updateMany({ where: { userId }, data: { isDefault: false } });
        }
        const addr = await tx.address.update({
          where: { id },
          data: {
            ...(patch.label !== undefined ? { label: patch.label } : {}),
            ...(patch.line1 !== undefined ? { line1: patch.line1 } : {}),
            ...(patch.city !== undefined ? { city: patch.city } : {}),
            ...(patch.latitude !== undefined ? { latitude: patch.latitude } : {}),
            ...(patch.longitude !== undefined ? { longitude: patch.longitude } : {}),
            ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
          },
        });
        if (addr.isDefault) {
          await tx.userProfile.update({
            where: { userId },
            data: {
              city: addr.city,
              address: addr.line1,
              latitude: addr.latitude,
              longitude: addr.longitude,
              profileVersion: { increment: 1 },
            },
          });
          await tx.orderConfirmation.updateMany({
            where: { userId, consumedAt: null, invalidatedAt: null },
            data: { invalidatedAt: new Date(), invalidationReason: 'ADDRESS_CHANGED' },
          });
        }
        return addr;
      });
      res.status(200).json({ address: updated });
    }),
  );

  app.delete(
    '/api/addresses/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const userId = req.authUser!.userId;
      const existing = await deps.prisma.address.findUnique({ where: { id } });
      if (!existing || existing.userId !== userId) {
        throw new AppError({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Address not found.',
          statusCode: 404,
        });
      }
      await deps.prisma.address.delete({ where: { id } });
      res.status(200).json({ deleted: true, id });
    }),
  );

  // --- Mandatory Hackathon Eval Token Endpoint ---
  app.post(
    '/api/eval/token',
    evalTokenLimiter,
    asyncHandler(async (req, res) => {
      const input = evalTokenSchema.parse(req.body);
      const result = await authService.createEvalToken(input);
      res.status(201).json(result);
    }),
  );

  // --- Catalog: Restaurants ---
  app.get(
    '/api/restaurants',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const params = restaurantSearchSchema.parse(req.query);
      const result = await catalogService.listRestaurants(params, req.authUser?.userId);
      res.status(200).json(result);
    }),
  );

  app.get(
    '/api/restaurants/:id',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const restaurantId = String(req.params.id);
      const restaurant = await catalogService.getRestaurantById(
        restaurantId,
        req.authUser?.userId,
      );
      res.status(200).json({ restaurant });
    }),
  );

  app.get(
    '/api/restaurants/:id/menu',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const restaurantId = String(req.params.id);
      const filters = dishSearchSchema.parse(req.query);
      const result = await catalogService.getRestaurantMenu(
        restaurantId,
        {
          vegType: filters.vegType,
          vegOnly: filters.vegOnly,
          jainFriendly: filters.jainFriendly,
          maxPrice: filters.maxPrice,
          minRating: filters.minRating,
          minSpice: filters.minSpice,
          maxSpice: filters.maxSpice,
          excludeAllergens: filters.excludeAllergens,
          query: filters.query,
        },
        req.authUser?.userId,
      );
      res.status(200).json(result);
    }),
  );

  // --- Catalog: Dishes ---
  app.get(
    '/api/dishes/search',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const params = dishSearchSchema.parse(req.query);
      const result = await catalogService.searchDishes(params, req.authUser?.userId);
      res.status(200).json(result);
    }),
  );

  app.get(
    '/api/dishes/:id',
    optionalAuth,
    asyncHandler(async (req, res) => {
      const dishId = String(req.params.id);
      const dish = await catalogService.getDishById(dishId, req.authUser?.userId);
      res.status(200).json({ dish });
    }),
  );

  // --- Cart (Authenticated, strictly user-isolated) ---
  app.get(
    '/api/cart',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cart = await cartService.getCart({ userId: req.authUser!.userId });
      res.status(200).json({ cart });
    }),
  );

  app.post(
    '/api/cart/items',
    requireAuth,
    asyncHandler(async (req, res) => {
      const input = addCartItemSchema.parse(req.body);
      const cart = await cartService.addItem({ userId: req.authUser!.userId }, input);
      res.status(200).json({ cart });
    }),
  );

  app.patch(
    '/api/cart/items/:dishId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const dishId = String(req.params.dishId);
      const input = updateCartItemSchema.parse(req.body);
      const cart = await cartService.updateItemQuantity(
        { userId: req.authUser!.userId },
        dishId,
        input,
      );
      res.status(200).json({ cart });
    }),
  );

  app.delete(
    '/api/cart/items/:dishId',
    requireAuth,
    asyncHandler(async (req, res) => {
      const dishId = String(req.params.dishId);
      const cart = await cartService.removeItem({ userId: req.authUser!.userId }, dishId);
      res.status(200).json({ cart });
    }),
  );

  app.delete(
    '/api/cart',
    requireAuth,
    asyncHandler(async (req, res) => {
      const cart = await cartService.clearCart({ userId: req.authUser!.userId });
      res.status(200).json({ cart });
    }),
  );

  // --- Orders & Two-Stage Confirmation ---
  app.post(
    '/api/orders/preview',
    requireAuth,
    asyncHandler(async (req, res) => {
      const input = previewOrderSchema.parse(req.body ?? undefined);
      const preview = await orderService.previewOrder({ userId: req.authUser!.userId }, input);
      res.status(200).json({ preview });
    }),
  );

  app.post(
    '/api/orders',
    requireAuth,
    asyncHandler(async (req, res) => {
      if (!req.body || !req.body.confirmationId) {
        throw new AppError({
          code: ERROR_CODES.CONFIRMATION_REQUIRED,
          message:
            'A valid confirmationId from POST /api/orders/preview is required to place an order.',
          statusCode: 400,
          recoverySuggestions: ['Call POST /api/orders/preview first to obtain a confirmationId.'],
        });
      }
      const input = placeOrderSchema.parse(req.body);
      const order = await orderService.placeOrder({ userId: req.authUser!.userId }, input);
      res.status(201).json({ order });
    }),
  );

  app.get(
    '/api/orders',
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = await orderService.getOrders({ userId: req.authUser!.userId });
      res.status(200).json(result);
    }),
  );

  app.get(
    '/api/orders/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const orderId = String(req.params.id);
      const order = await orderService.getOrderById({ userId: req.authUser!.userId }, orderId);
      res.status(200).json({ order });
    }),
  );

  app.post(
    '/api/orders/:id/cancel',
    requireAuth,
    asyncHandler(async (req, res) => {
      const orderId = String(req.params.id);
      const input = cancelOrderSchema.parse(req.body ?? undefined);
      const order = await orderService.cancelOrder(
        { userId: req.authUser!.userId },
        orderId,
        input?.reason,
      );
      res.status(200).json({ order });
    }),
  );

  // --- Authenticated SSE Order Status Stream ---
  app.get(
    '/api/orders/:id/events',
    requireAuth,
    asyncHandler(async (req, res) => {
      const orderId = String(req.params.id);
      const ctx = { userId: req.authUser!.userId };

      // Verify ownership and existence before opening the stream
      const initialOrder = await orderService.getOrderById(ctx, orderId);

      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      let lastStatus = initialOrder.status;
      res.write(`event: status\ndata: ${JSON.stringify(initialOrder)}\n\n`);

      if (lastStatus === 'DELIVERED' || lastStatus === 'CANCELLED') {
        res.end();
        return;
      }

      const interval = setInterval(async () => {
        try {
          const latest = await orderService.getOrderById(ctx, orderId);
          if (latest.status !== lastStatus) {
            lastStatus = latest.status;
            res.write(`event: status\ndata: ${JSON.stringify(latest)}\n\n`);
          } else {
            res.write(`: heartbeat\n\n`);
          }
          if (latest.status === 'DELIVERED' || latest.status === 'CANCELLED') {
            clearInterval(interval);
            res.end();
          }
        } catch {
          clearInterval(interval);
          res.end();
        }
      }, 2000);

      req.on('close', () => {
        clearInterval(interval);
      });
    }),
  );

  // --- Official Remote MCP Server (Streamable HTTP, stateless per-user isolation) ---
  app.post(
    '/mcp',
    requireAuth,
    asyncHandler(async (req, res) => {
      const mcpServer = createTwiggyMcpServer({
        prisma: deps.prisma,
        config,
        authContext: { userId: req.authUser!.userId },
      });
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      res.on('close', () => {
        void transport.close();
        void mcpServer.close();
      });

      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
    }),
  );

  app.get('/mcp', requireAuth, (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed: stateless Streamable HTTP MCP endpoint accepts POST requests.',
      },
      id: null,
    });
  });

  app.delete('/mcp', requireAuth, (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Method not allowed: stateless Streamable HTTP MCP endpoint does not maintain sessions.',
      },
      id: null,
    });
  });

  // --- Agent Speech Synthesis (Sarvam AI preferred if configured, Gemini TTS fallback, honest 503 otherwise) ---
  const speechRequestSchema = z.object({
    text: z.string().trim().min(1).max(600),
    language: z.enum(['auto', 'hi', 'en']).optional().default('auto'),
  });

  app.get('/api/agent/speech/status', (_req, res) => {
    const sarvamConfigured = Boolean(process.env.SARVAM_API_KEY?.trim());
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const ttsProviderPref = (process.env.TTS_PROVIDER?.trim() || 'auto').toLowerCase();
    const sttProviderPref = (process.env.STT_PROVIDER?.trim() || 'browser').toLowerCase();
    res.status(200).json({
      tts: {
        preference: ttsProviderPref,
        sarvamConfigured,
        sarvamModel: process.env.SARVAM_TTS_MODEL?.trim() || DEFAULT_SARVAM_TTS_MODEL,
        sarvamVoice: process.env.SARVAM_TTS_VOICE?.trim() || DEFAULT_SARVAM_TTS_VOICE,
        geminiConfigured,
        geminiModel: process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL,
        geminiVoice: process.env.GEMINI_TTS_VOICE?.trim() || DEFAULT_GEMINI_TTS_VOICE,
      },
      stt: {
        preference: sttProviderPref,
        sarvamConfigured,
        sarvamModel: process.env.SARVAM_STT_MODEL?.trim() || DEFAULT_SARVAM_STT_MODEL,
        browserFallbackAvailable: true,
      },
    });
  });

  app.post(
    '/api/agent/speech',
    requireAuth,
    asyncHandler(async (req, res) => {
      const sarvamKey = process.env.SARVAM_API_KEY?.trim() ?? '';
      const geminiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
      const providerPref = (process.env.TTS_PROVIDER?.trim() || 'auto').toLowerCase();

      const input = speechRequestSchema.parse(req.body);
      const lang = detectSpokenLanguage(input.text, input.language);
      const normalized = normalizeTextForSpeech(input.text, lang);
      if (!normalized) {
        res.status(400).json({
          error: { code: 'VALIDATION_ERROR', message: 'No speakable text provided.' },
        });
        return;
      }

      const errors: string[] = [];

      // 1. Try Sarvam AI Indian voice provider when configured
      if (sarvamKey && (providerPref === 'sarvam' || providerPref === 'auto')) {
        try {
          const sarvam = new SarvamTtsProvider({
            apiKey: sarvamKey,
            model: process.env.SARVAM_TTS_MODEL?.trim() || DEFAULT_SARVAM_TTS_MODEL,
            voice: process.env.SARVAM_TTS_VOICE?.trim() || DEFAULT_SARVAM_TTS_VOICE,
          });
          const synthesized = await sarvam.synthesize({ text: normalized, lang });
          res.setHeader('Content-Type', synthesized.mimeType);
          res.setHeader('X-TTS-Provider', synthesized.provider);
          res.setHeader('X-TTS-Model', synthesized.model);
          res.setHeader('X-TTS-Voice', synthesized.voice);
          res.setHeader('X-TTS-Lang', lang);
          res.status(200).send(synthesized.audio);
          return;
        } catch (err) {
          errors.push(
            `sarvam: ${err instanceof Error ? err.message : 'TTS generation failed'}`,
          );
        }
      }

      // 2. Try Gemini TTS when configured
      if (geminiKey && (providerPref === 'gemini' || providerPref === 'auto')) {
        try {
          const gemini = new GeminiTtsProvider({
            apiKey: geminiKey,
            model: process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL,
            voice: process.env.GEMINI_TTS_VOICE?.trim() || DEFAULT_GEMINI_TTS_VOICE,
          });
          const synthesized = await gemini.synthesize({ text: normalized, lang });
          res.setHeader('Content-Type', synthesized.mimeType);
          res.setHeader('X-TTS-Provider', synthesized.provider);
          res.setHeader('X-TTS-Model', synthesized.model);
          res.setHeader('X-TTS-Voice', synthesized.voice);
          res.setHeader('X-TTS-Lang', lang);
          res.status(200).send(synthesized.audio);
          return;
        } catch (err) {
          errors.push(
            `gemini: ${err instanceof Error ? err.message : 'TTS generation failed'}`,
          );
        }
      }

      res.status(503).json({
        error: {
          code: 'TTS_PROVIDER_UNAVAILABLE',
          message:
            errors.length > 0
              ? errors.join(' | ')
              : 'No cloud TTS credentials configured (set SARVAM_API_KEY for Indian female voices).',
          fallback: 'browser',
        },
      });
    }),
  );

  // --- Read-Only Sanitized Evaluation Results (for /evaluation judge dashboard) ---
  app.get('/api/eval/results', (_req, res) => {
    const candidates = [
      path.resolve(process.cwd(), 'evals/results/latest.json'),
      path.resolve(process.cwd(), '../../evals/results/latest.json'),
    ];
    const filePath = candidates.find((p) => fs.existsSync(p));
    if (!filePath) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Evaluation results artifact not found.' },
      });
      return;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        generatedAt?: string;
        summary?: Record<string, unknown>;
        results?: Array<Record<string, unknown>>;
      };
      const sanitizedResults = (raw.results ?? []).map((r) => ({
        id: r.id ?? r.intentId,
        prompt: r.prompt,
        status: r.status,
        latencyMs: r.latencyMs,
        toolCallCount: Array.isArray(r.toolCalls) ? r.toolCalls.length : (r.toolCallCount ?? 0),
        violations: Array.isArray(r.violations) ? r.violations : [],
        estimatedCostUsd: r.estimatedCostUsd ?? null,
        error: typeof r.error === 'string' ? r.error.slice(0, 240) : undefined,
      }));
      res.status(200).json({
        generatedAt: raw.generatedAt,
        summary: raw.summary ?? {},
        results: sanitizedResults,
      });
    } catch {
      res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Failed to parse evaluation results artifact.' },
      });
    }
  });

  // --- Agent Status (never exposes API key) ---
  app.get('/api/agent/status', (_req, res) => {
    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
    const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
    res.status(200).json({
      configured: apiKey.length > 0,
      model,
    });
  });

  // --- Conversations History (strict user ownership) ---
  app.get(
    '/api/conversations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const conversations = await deps.prisma.conversation.findMany({
        where: { userId: req.authUser!.userId },
        orderBy: { updatedAt: 'desc' },
        take: 40,
        select: { id: true, title: true, createdAt: true, updatedAt: true },
      });
      res.status(200).json({ items: conversations });
    }),
  );

  app.post(
    '/api/conversations',
    requireAuth,
    asyncHandler(async (req, res) => {
      const title =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 80)
          : 'New craving';
      const created = await deps.prisma.conversation.create({
        data: { userId: req.authUser!.userId, title },
      });
      res.status(201).json({ conversation: created });
    }),
  );

  app.get(
    '/api/conversations/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const conv = await deps.prisma.conversation.findUnique({
        where: { id },
        include: { messages: { orderBy: { createdAt: 'asc' } } },
      });
      if (!conv) {
        throw new AppError({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Conversation not found.',
          statusCode: 404,
        });
      }
      if (conv.userId !== req.authUser!.userId) {
        throw new AppError({
          code: ERROR_CODES.FORBIDDEN,
          message: 'You do not have permission to access this conversation.',
          statusCode: 403,
        });
      }
      const pref = await deps.prisma.userPreference.findUnique({
        where: { userId_key: { userId: req.authUser!.userId, key: `conv_state:${conv.id}` } },
      });
      let state = (pref?.value as unknown as ConversationState) ?? createEmptyConversationState();
      if (state.pendingConfirmationId && isConfirmationExpired(state.pendingConfirmationExpiresAt)) {
        state = invalidatePendingApproval(state);
      }
      res.status(200).json({
        conversation: { id: conv.id, title: conv.title, createdAt: conv.createdAt, updatedAt: conv.updatedAt },
        messages: conv.messages,
        state,
      });
    }),
  );

  app.delete(
    '/api/conversations/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const id = String(req.params.id);
      const conv = await deps.prisma.conversation.findUnique({ where: { id } });
      if (!conv) {
        throw new AppError({
          code: ERROR_CODES.NOT_FOUND,
          message: 'Conversation not found.',
          statusCode: 404,
        });
      }
      if (conv.userId !== req.authUser!.userId) {
        throw new AppError({
          code: ERROR_CODES.FORBIDDEN,
          message: 'You do not have permission to delete this conversation.',
          statusCode: 403,
        });
      }
      await deps.prisma.userPreference.deleteMany({
        where: { userId: req.authUser!.userId, key: `conv_state:${id}` },
      });
      await deps.prisma.conversation.delete({ where: { id } });
      res.status(200).json({ deleted: true, id });
    }),
  );

  // --- V3 Streaming Conversational Agent (connects to real /mcp via official MCP client) ---
  const agentChatSchema = z.object({
    conversationId: z.string().trim().min(1).optional(),
    message: z.string().trim().min(1).max(2000),
    clientMessageId: z.string().trim().min(1).max(120).optional(),
  });

  // Short-lived per-user idempotency cache preventing double-click/retry duplicate mutations
  const inFlightClientMessageIds = new Set<string>();

  app.post(
    '/api/agent/chat',
    requireAuth,
    asyncHandler(async (req, res) => {
      const apiKey = process.env.GEMINI_API_KEY?.trim() ?? '';
      if (!apiKey) {
        res.status(503).json({
          error: {
            code: 'AI_PROVIDER_NOT_CONFIGURED',
            message:
              'GEMINI_API_KEY is not configured on the backend server. Add GEMINI_API_KEY to your root .env file to enable live Gemini conversations.',
          },
        });
        return;
      }

      const input = agentChatSchema.parse(req.body);
      const userId = req.authUser!.userId;
      const bearerToken = extractBearerToken(req)!;

      // Prevent duplicate concurrent execution for the same clientMessageId
      const idempotencyKey = input.clientMessageId ? `${userId}:${input.clientMessageId}` : null;
      if (idempotencyKey && inFlightClientMessageIds.has(idempotencyKey)) {
        res.status(409).json({
          error: {
            code: 'DUPLICATE_REQUEST',
            message: 'This message is already being processed.',
          },
        });
        return;
      }
      if (idempotencyKey) {
        inFlightClientMessageIds.add(idempotencyKey);
      }

      const userRecord = await deps.prisma.user.findUnique({
        where: { id: userId },
        include: { profile: true },
      });
      if (!userRecord || !userRecord.profile) {
        throw new AppError({
          code: ERROR_CODES.NOT_FOUND,
          message: 'User profile not found.',
          statusCode: 404,
        });
      }

      let conv = input.conversationId
        ? await deps.prisma.conversation.findUnique({
            where: { id: input.conversationId },
            include: { messages: { orderBy: { createdAt: 'asc' } } },
          })
        : null;

      if (conv && conv.userId !== userId) {
        throw new AppError({
          code: ERROR_CODES.FORBIDDEN,
          message: 'You do not have permission to access this conversation.',
          statusCode: 403,
        });
      }

      const isFirstMessage = !conv || conv.messages.length === 0;
      if (!conv) {
        conv = await deps.prisma.conversation.create({
          data: {
            userId,
            title: generateConversationTitle(input.message),
          },
          include: { messages: { orderBy: { createdAt: 'asc' } } },
        });
      }

      const stateKey = `conv_state:${conv.id}`;
      const existingPref = await deps.prisma.userPreference.findUnique({
        where: { userId_key: { userId, key: stateKey } },
      });
      const currentState =
        (existingPref?.value as unknown as ConversationState) ?? createEmptyConversationState();

      await deps.prisma.message.create({
        data: {
          conversationId: conv.id,
          role: 'user',
          content: input.message,
        },
      });

      const history: AgentMessage[] = conv.messages
        .filter((m) => m.role === 'user' || m.role === 'assistant')
        .map((m) => ({
          role: m.role === 'user' ? ('user' as const) : ('model' as const),
          text: m.content,
        }));

      res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const abortController = new AbortController();
      req.on('close', () => {
        if (!res.writableEnded) abortController.abort();
      });

      const emit = (event: AgentStreamEvent) => {
        if (!res.writableEnded) {
          res.write(`${JSON.stringify(event)}\n`);
        }
      };

      const port = Number(process.env.PORT) || 5100;
      const mcpUrl = `http://127.0.0.1:${port}/mcp`;
      let mcpClient: Awaited<ReturnType<typeof connectToTwiggyMcp>> | null = null;

      try {
        mcpClient = await connectToTwiggyMcp({ mcpUrl, bearerToken });
        const provider = new GeminiLlmProvider({
          apiKey,
          model: process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL,
        });

        const result = await runAgentTurn({
          conversationId: conv.id,
          isFirstMessage,
          userMessage: input.message,
          history,
          state: currentState,
          user: {
            name: userRecord.name,
            city: userRecord.profile.city,
            diet: userRecord.profile.diet,
            allergens: userRecord.profile.allergens,
            defaultBudget: userRecord.profile.defaultBudgetPaise / 100,
          },
          provider,
          mcpClient,
          signal: abortController.signal,
          emit,
        });

        await deps.prisma.message.create({
          data: {
            conversationId: conv.id,
            role: 'assistant',
            content: result.assistantText,
            metadata: {
              trace: result.trace,
              recommendations: result.recommendations,
              orderPreview: result.orderPreview,
              orderPlaced: result.orderPlaced,
              usage: result.usage,
            } as unknown as object,
          },
        });

        await deps.prisma.userPreference.upsert({
          where: { userId_key: { userId, key: stateKey } },
          update: { value: result.state as unknown as object },
          create: {
            userId,
            key: stateKey,
            value: result.state as unknown as object,
          },
        });

        if (result.title && isFirstMessage) {
          await deps.prisma.conversation.update({
            where: { id: conv.id },
            data: { title: result.title },
          });
        }
      } catch (err) {
        emit({
          type: 'error',
          code: 'AGENT_ERROR',
          message: err instanceof Error ? err.message : 'Agent execution failed.',
        });
      } finally {
        if (idempotencyKey) {
          inFlightClientMessageIds.delete(idempotencyKey);
        }
        if (mcpClient) {
          await mcpClient.close().catch(() => {});
        }
        if (!res.writableEnded) {
          res.end();
        }
      }
    }),
  );

  app.use((_req, res) => {
    res.status(404).json({
      error: {
        code: ERROR_CODES.NOT_FOUND,
        message: 'Endpoint not found.',
      },
    });
  });

  app.use(errorHandler);
  return app;
}
