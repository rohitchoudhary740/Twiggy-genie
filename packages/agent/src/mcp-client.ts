import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { McpToolClient, ToolCallResponse, ToolDefinition } from './types.js';

export const ALLOWED_MCP_TOOLS = new Set([
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
]);

/**
 * Connects to the real Twiggy MCP Streamable HTTP endpoint using the official SDK client,
 * forwarding ONLY the authenticated user's bearer token. Never shares auth/session state across users.
 */
export async function connectToTwiggyMcp(params: {
  mcpUrl: string;
  bearerToken: string;
}): Promise<McpToolClient> {
  const client = new Client({
    name: 'twiggy-genie-agent',
    version: '0.3.0',
  });

  const transport = new StreamableHTTPClientTransport(new URL(params.mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${params.bearerToken}`,
      },
    },
  });

  await client.connect(transport);

  return {
    async listTools(): Promise<ToolDefinition[]> {
      const res = await client.listTools();
      return res.tools
        .filter((t) => ALLOWED_MCP_TOOLS.has(t.name))
        .map((t) => ({
          name: t.name,
          description: t.description ?? '',
          inputSchema: (t.inputSchema ?? { type: 'object', properties: {} }) as Record<
            string,
            unknown
          >,
        }));
    },

    async callTool(name: string, args: Record<string, unknown>): Promise<ToolCallResponse> {
      if (!ALLOWED_MCP_TOOLS.has(name)) {
        return {
          isError: true,
          rawText: JSON.stringify({
            error: { code: 'FORBIDDEN_TOOL', message: `Tool "${name}" is not permitted.` },
          }),
          data: {
            error: { code: 'FORBIDDEN_TOOL', message: `Tool "${name}" is not permitted.` },
          },
        };
      }
      const res = await client.callTool({ name, arguments: args });
      const content = res.content as Array<{ type: string; text?: string }> | undefined;
      const rawText = content?.find((c) => c.type === 'text')?.text ?? '{}';
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        data = { text: rawText };
      }
      return {
        isError: Boolean(res.isError),
        rawText,
        data,
      };
    },

    async close(): Promise<void> {
      await client.close();
    },
  };
}
