/**
 * Reusable Official MCP Client Acceptance Verification Script.
 * Usage:
 *   npm run verify:mcp
 *   MCP_BASE_URL=https://your-backend.onrender.com npm run verify:mcp
 *
 * Tests:
 * 1. Fresh eval token via POST /api/eval/token
 * 2. Official MCP SDK StreamableHTTPClientTransport connection to /mcp
 * 3. Tool discovery (all 8 exact required tools)
 * 4. search_restaurants -> get_menu -> add_to_cart -> view_cart -> preview_order
 * 5. Missing confirmation rejection on place_order
 * 6. Properly confirmed simulated place_order -> track_order -> cancel_order
 * 7. User isolation check using a second isolated eval token
 * Never prints bearer tokens or credentials.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const BASE_URL = (process.env.MCP_BASE_URL || 'http://localhost:5100').replace(/\/+$/, '');
const REQUIRED_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

async function mintEvalToken(profile: {
  diet: string;
  allergens: string[];
  city: string;
  budget: number;
}): Promise<string> {
  const res = await fetch(`${BASE_URL}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  if (!res.ok) {
    throw new Error(`POST /api/eval/token failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { token?: string };
  if (!data.token) {
    throw new Error('POST /api/eval/token did not return a token.');
  }
  return data.token;
}

async function connectClient(token: string): Promise<Client> {
  const client = new Client({ name: 'twiggy-verify-mcp', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
    requestInit: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  await client.connect(transport);
  return client;
}

function parsePayload(result: Awaited<ReturnType<Client['callTool']>>): Record<string, unknown> {
  if (result.structuredContent && typeof result.structuredContent === 'object') {
    return result.structuredContent as Record<string, unknown>;
  }
  const content = Array.isArray(result.content) ? result.content : [];
  const textItem = content.find((c) => c.type === 'text') as { text?: string } | undefined;
  if (textItem?.text) {
    try {
      return JSON.parse(textItem.text) as Record<string, unknown>;
    } catch {
      return { raw: textItem.text };
    }
  }
  return {};
}

async function main() {
  console.log(`Verifying Twiggy MCP Server at: ${BASE_URL}/mcp`);

  const tokenA = await mintEvalToken({
    diet: 'veg',
    allergens: ['peanut'],
    city: 'Bengaluru',
    budget: 500,
  });
  const tokenB = await mintEvalToken({
    diet: 'jain',
    allergens: ['dairy'],
    city: 'Mumbai',
    budget: 300,
  });

  const clientA = await connectClient(tokenA);
  const clientB = await connectClient(tokenB);

  try {
    // 1. Discover tools
    const { tools } = await clientA.listTools();
    const names = tools.map((t) => t.name);
    const missing = REQUIRED_TOOLS.filter((n) => !names.includes(n));
    if (missing.length > 0) {
      throw new Error(`Missing required MCP tools: ${missing.join(', ')}`);
    }
    console.log(`[PASS] Discovered all ${REQUIRED_TOOLS.length} required tools: ${names.join(', ')}`);

    // 2. Search restaurants
    const searchRes = await clientA.callTool({
      name: 'search_restaurants',
      arguments: { city: 'Bengaluru', open_only: true, max_price: 400, limit: 5 },
    });
    const searchData = parsePayload(searchRes);
    const restaurants = (searchData.restaurants ?? []) as Array<Record<string, unknown>>;
    if (searchRes.isError || restaurants.length === 0) {
      throw new Error('search_restaurants returned no eligible open restaurants.');
    }
    const restaurantId = String(restaurants[0].id);
    console.log(`[PASS] search_restaurants returned ${restaurants.length} eligible restaurant(s) (top: ${restaurantId})`);

    // 3. Get menu
    const menuRes = await clientA.callTool({
      name: 'get_menu',
      arguments: { restaurant_id: restaurantId, max_price: 400 },
    });
    const menuData = parsePayload(menuRes);
    const dishes = ((menuData.dishes ?? []) as Array<Record<string, unknown>>).filter(
      (d) => d.eligible !== false,
    );
    if (menuRes.isError || dishes.length === 0) {
      throw new Error(`get_menu for ${restaurantId} returned no eligible dishes.`);
    }
    const dishId = String(dishes[0].id);
    console.log(`[PASS] get_menu returned ${dishes.length} eligible dish(es) (top: ${dishId})`);

    // 4. Add to cart
    const addRes = await clientA.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: dishId, quantity: 1 },
    });
    if (addRes.isError) {
      throw new Error(`add_to_cart failed: ${JSON.stringify(parsePayload(addRes))}`);
    }
    console.log(`[PASS] add_to_cart added ${dishId}`);

    // 5. View cart
    const cartRes = await clientA.callTool({ name: 'view_cart', arguments: {} });
    const cartData = parsePayload(cartRes);
    if (cartRes.isError || Number(cartData.item_count ?? 0) < 1) {
      throw new Error('view_cart did not reflect added item.');
    }
    console.log(`[PASS] view_cart confirmed item_count=${cartData.item_count}, total=₹${cartData.total}`);

    // 6. Preview order
    const previewRes = await clientA.callTool({ name: 'preview_order', arguments: {} });
    const previewData = parsePayload(previewRes);
    const confirmationId = String(previewData.confirmation_id ?? '');
    if (previewRes.isError || !confirmationId.startsWith('cfm_')) {
      throw new Error('preview_order did not return a valid confirmation_id.');
    }
    console.log('[PASS] preview_order returned valid confirmation_id (redacted)');

    // 7. Reject missing confirmation on place_order
    const unconfirmedRes = await clientA.callTool({ name: 'place_order', arguments: {} });
    if (!unconfirmedRes.isError) {
      throw new Error('SECURITY FAILURE: place_order succeeded without confirmation_id!');
    }
    console.log('[PASS] place_order rejected missing confirmation_id');

    // 8. Place order with valid confirmation
    const placeRes = await clientA.callTool({
      name: 'place_order',
      arguments: { confirmation_id: confirmationId },
    });
    const placeData = parsePayload(placeRes);
    const orderId = String(placeData.order_id ?? '');
    if (placeRes.isError || !orderId) {
      throw new Error(`place_order failed: ${JSON.stringify(placeData)}`);
    }
    console.log(`[PASS] place_order succeeded (order_id=${orderId})`);

    // 9. Track order
    const trackRes = await clientA.callTool({
      name: 'track_order',
      arguments: { order_id: orderId },
    });
    if (trackRes.isError) {
      throw new Error('track_order failed for valid order.');
    }
    console.log(`[PASS] track_order succeeded for ${orderId}`);

    // 10. User isolation check: User B must NOT access User A's order
    const crossTrack = await clientB.callTool({
      name: 'track_order',
      arguments: { order_id: orderId },
    });
    if (!crossTrack.isError) {
      throw new Error('SECURITY FAILURE: Cross-user track_order succeeded!');
    }
    console.log('[PASS] User isolation enforced (User B blocked from User A order)');

    // 11. Cancel order
    const cancelRes = await clientA.callTool({
      name: 'cancel_order',
      arguments: { order_id: orderId },
    });
    if (cancelRes.isError) {
      throw new Error('cancel_order failed for freshly placed order.');
    }
    console.log(`[PASS] cancel_order succeeded for ${orderId}`);

    console.log('\nALL MCP ACCEPTANCE CHECKS PASSED.');
  } finally {
    await clientA.close().catch(() => {});
    await clientB.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error('[FAIL]', err instanceof Error ? err.message : err);
  process.exit(1);
});
