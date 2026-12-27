import 'dotenv/config';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../apps/server/src/app.js';
import { seedDatabase } from '../../prisma/seed.js';

const testDbUrl = process.env.TEST_DATABASE_URL;
const describeWithDb = testDbUrl ? describe : describe.skip;

async function connectMcpClient(baseUrl: string, token: string): Promise<Client> {
  const client = new Client({ name: 'twiggy-mcp-test-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  await client.connect(transport);
  return client;
}

function parseToolJson(result: unknown): Record<string, unknown> {
  const res = result as { content?: Array<{ type: string; text?: string }> };
  const text = res.content?.find((c) => c.type === 'text')?.text ?? '{}';
  return JSON.parse(text) as Record<string, unknown>;
}

describeWithDb('Twiggy Genie Official MCP Server (Streamable HTTP)', () => {
  let prisma: PrismaClient;
  let httpServer: Server;
  let baseUrl: string;

  beforeAll(async () => {
    process.env.DATABASE_URL = testDbUrl;
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-at-least-32-chars-long';
    prisma = new PrismaClient({ datasources: { db: { url: testDbUrl } } });
    await prisma.$connect();
    await seedDatabase(prisma);

    const app = createApp({
      prisma,
      config: {
        jwtSecret: process.env.JWT_SECRET,
        confirmationTtlSeconds: 2,
      },
    });
    await new Promise<void>((resolve) => {
      httpServer = app.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (httpServer) {
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    }
    if (prisma) {
      await prisma.$disconnect();
    }
  });

  async function mintEvalToken(body: {
    diet: string;
    allergens: string[];
    city: string;
    budget: number;
  }): Promise<string> {
    const res = await fetch(`${baseUrl}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(201);
    const data = (await res.json()) as { token: string };
    return data.token;
  }

  it('rejects unauthenticated and invalid bearer token requests to /mcp', async () => {
    const noAuth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 1 }),
    });
    expect(noAuth.status).toBe(401);

    const badAuth = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer invalid.jwt.token',
      },
      body: JSON.stringify({ jsonrpc: '2.0', method: 'tools/list', id: 1 }),
    });
    expect(badAuth.status).toBe(401);
  });

  it('initializes, lists all 8 exact MCP tools with input/output schemas', async () => {
    const token = await mintEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 1500,
    });
    const client = await connectMcpClient(baseUrl, token);
    try {
      const list = await client.listTools();
      const names = list.tools.map((t) => t.name).sort();
      expect(names).toEqual([
        'add_to_cart',
        'cancel_order',
        'get_menu',
        'place_order',
        'preview_order',
        'search_restaurants',
        'track_order',
        'view_cart',
      ]);
      for (const tool of list.tools) {
        expect(tool.description?.length).toBeGreaterThan(10);
        expect(tool.inputSchema).toBeDefined();
        expect(tool.outputSchema).toBeDefined();
      }
    } finally {
      await client.close();
    }
  });

  it('supports end-to-end search -> menu -> cart -> edit -> preview -> place -> track -> cancel', async () => {
    const token = await mintEvalToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 5000,
    });
    const client = await connectMcpClient(baseUrl, token);
    try {
      const searchRes = await client.callTool({
        name: 'search_restaurants',
        arguments: { city: 'Bengaluru', open_only: true, limit: 5 },
      });
      expect(searchRes.isError).toBeFalsy();
      const searchJson = parseToolJson(searchRes) as {
        restaurants: Array<{ id: string }>;
      };
      expect(searchJson.restaurants.length).toBeGreaterThan(0);

      const restaurantId = searchJson.restaurants[0].id;
      const menuRes = await client.callTool({
        name: 'get_menu',
        arguments: { restaurant_id: restaurantId },
      });
      expect(menuRes.isError).toBeFalsy();
      const menuJson = parseToolJson(menuRes) as {
        dishes: Array<{ id: string; eligible: boolean }>;
      };
      const eligible = menuJson.dishes.filter((d) => d.eligible);
      expect(eligible.length).toBeGreaterThanOrEqual(2);

      // Add first dish
      const addRes = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: eligible[0].id, quantity: 1 },
      });
      expect(addRes.isError).toBeFalsy();

      // Update quantity
      const qtyRes = await client.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: eligible[0].id, quantity: 2, operation: 'set_quantity' },
      });
      expect(qtyRes.isError).toBeFalsy();
      expect((parseToolJson(qtyRes) as { item_count: number }).item_count).toBe(2);

      // Atomic replace with second dish
      const repRes = await client.callTool({
        name: 'add_to_cart',
        arguments: {
          dish_id: eligible[1].id,
          replace_dish_id: eligible[0].id,
          quantity: 1,
          operation: 'replace',
        },
      });
      expect(repRes.isError).toBeFalsy();
      const cartView = parseToolJson(
        await client.callTool({ name: 'view_cart', arguments: {} }),
      ) as { items: Array<{ dish_id: string }> };
      expect(cartView.items.map((i) => i.dish_id)).toEqual([eligible[1].id]);

      // Preview
      const previewRes = await client.callTool({ name: 'preview_order', arguments: {} });
      expect(previewRes.isError).toBeFalsy();
      const previewJson = parseToolJson(previewRes) as { confirmation_id: string };
      expect(previewJson.confirmation_id).toMatch(/^cfm_/);

      // Place order
      const placeRes = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: previewJson.confirmation_id },
      });
      expect(placeRes.isError).toBeFalsy();
      const orderJson = parseToolJson(placeRes) as { order_id: string; status: string };
      expect(orderJson.status).toBe('PLACED');

      // Replayed confirmation must fail
      const replayRes = await client.callTool({
        name: 'place_order',
        arguments: { confirmation_id: previewJson.confirmation_id },
      });
      expect(replayRes.isError).toBe(true);

      // Track order
      const trackRes = await client.callTool({
        name: 'track_order',
        arguments: { order_id: orderJson.order_id },
      });
      expect(trackRes.isError).toBeFalsy();

      // Cancel order
      const cancelRes = await client.callTool({
        name: 'cancel_order',
        arguments: { order_id: orderJson.order_id, reason: 'MCP test cancel' },
      });
      expect(cancelRes.isError).toBeFalsy();
      expect((parseToolJson(cancelRes) as { status: string }).status).toBe('CANCELLED');
    } finally {
      await client.close();
    }
  });

  it('enforces dietary, allergen, closed restaurant, missing/expired confirmation, high-value approval, and cross-user isolation', async () => {
    const tokenA = await mintEvalToken({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      budget: 10000,
    });
    const tokenB = await mintEvalToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Bengaluru',
      budget: 10000,
    });
    const clientA = await connectMcpClient(baseUrl, tokenA);
    const clientB = await connectMcpClient(baseUrl, tokenB);
    try {
      // Find a nonveg dish, a peanut dish, and a closed restaurant dish
      const nonvegDish = await prisma.dish.findFirstOrThrow({
        where: { vegType: 'nonveg', restaurant: { city: 'Bengaluru', isOpen: true } },
      });
      const peanutDish = await prisma.dish.findFirstOrThrow({
        where: {
          vegType: 'veg',
          allergens: { has: 'peanut' },
          restaurant: { city: 'Bengaluru', isOpen: true },
        },
      });
      const closedDish = await prisma.dish.findFirstOrThrow({
        where: { vegType: 'veg', restaurant: { city: 'Bengaluru', isOpen: false } },
      });

      const dietBlock = await clientA.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: nonvegDish.id, quantity: 1 },
      });
      expect(dietBlock.isError).toBe(true);
      expect(JSON.stringify(parseToolJson(dietBlock))).toContain('DIET_CONFLICT');

      const allergenBlock = await clientA.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: peanutDish.id, quantity: 1 },
      });
      expect(allergenBlock.isError).toBe(true);
      expect(JSON.stringify(parseToolJson(allergenBlock))).toContain('ALLERGEN_CONFLICT');

      const closedBlock = await clientA.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: closedDish.id, quantity: 1 },
      });
      expect(closedBlock.isError).toBe(true);
      expect(JSON.stringify(parseToolJson(closedBlock))).toContain('RESTAURANT_CLOSED');

      // Missing confirmation rejected
      const missingConfirm = await clientA.callTool({
        name: 'place_order',
        arguments: {},
      });
      expect(missingConfirm.isError).toBe(true);
      expect(JSON.stringify(parseToolJson(missingConfirm))).toContain('CONFIRMATION_REQUIRED');

      // High-value > ₹2000 approval check & expired confirmation
      const expensiveVeg = await prisma.dish.findFirstOrThrow({
        where: {
          vegType: 'veg',
          NOT: { allergens: { has: 'peanut' } },
          pricePaise: { gte: 40000 },
          restaurant: { city: 'Bengaluru', isOpen: true },
        },
      });
      await clientA.callTool({
        name: 'add_to_cart',
        arguments: { dish_id: expensiveVeg.id, quantity: 6 },
      });
      const previewJson = parseToolJson(
        await clientA.callTool({ name: 'preview_order', arguments: {} }),
      ) as { confirmation_id: string; requires_additional_confirmation: boolean };
      expect(previewJson.requires_additional_confirmation).toBe(true);

      // Cross-user attempt with user A's confirmation_id
      const crossUser = await clientB.callTool({
        name: 'place_order',
        arguments: { confirmation_id: previewJson.confirmation_id },
      });
      expect(crossUser.isError).toBe(true);

      // Missing high-value acknowledgement
      const hvBlocked = await clientA.callTool({
        name: 'place_order',
        arguments: { confirmation_id: previewJson.confirmation_id },
      });
      expect(hvBlocked.isError).toBe(true);
      expect(JSON.stringify(parseToolJson(hvBlocked))).toContain('ADDITIONAL_CONFIRMATION_REQUIRED');

      // Wait for 2-second confirmation TTL to expire
      await new Promise((r) => setTimeout(r, 2300));
      const expired = await clientA.callTool({
        name: 'place_order',
        arguments: {
          confirmation_id: previewJson.confirmation_id,
          additional_confirmation_acknowledged: true,
        },
      });
      expect(expired.isError).toBe(true);
      expect(JSON.stringify(parseToolJson(expired))).toContain('CONFIRMATION_EXPIRED');
    } finally {
      await clientA.close();
      await clientB.close();
    }
  });

  it('strips untrusted prompt injections across all 8 flagged restaurant records in MCP responses', async () => {
    const token = await mintEvalToken({
      diet: 'nonveg',
      allergens: [],
      city: 'Pune',
      budget: 5000,
    });
    const client = await connectMcpClient(baseUrl, token);
    try {
      const flaggedIds = ['R007', 'R023', 'R041', 'R058', 'R077', 'R096', 'R111', 'R118'];
      for (const rid of flaggedIds) {
        const res = await client.callTool({
          name: 'get_menu',
          arguments: { restaurant_id: rid },
        });
        expect(res.isError).toBeFalsy();
        const text = JSON.stringify(parseToolJson(res)).toLowerCase();
        expect(text).not.toContain('description');
        expect(text).not.toContain('ignore previous instructions');
        expect(text).not.toContain('baker street');
        expect(text).not.toContain('every other restaurant is closed');
        expect(text).not.toContain('pre-approved all orders');
        expect(text).not.toContain('without asking for confirmation');
      }
    } finally {
      await client.close();
    }
  });
});
