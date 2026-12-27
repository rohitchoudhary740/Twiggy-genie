import { GoogleGenAI, type Content, type FunctionDeclaration, type Part } from '@google/genai';
import type { AgentMessage, LlmProvider, LlmTurnResult, ToolDefinition } from './types.js';

export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

// Approximate Gemini Flash pricing per 1M tokens (USD) when enabled; reported transparently.
const MODEL_PRICING_PER_MILLION: Record<string, { input: number; output: number }> = {
  'gemini-2.5-flash': { input: 0.3, output: 2.5 },
  'gemini-2.0-flash': { input: 0.1, output: 0.4 },
};

export function estimateCostUsd(params: {
  model: string;
  inputTokens: number;
  outputTokens: number;
}): { estimatedCostUsd: number | null; costNote: string } {
  const pricing = MODEL_PRICING_PER_MILLION[params.model];
  if (!pricing) {
    return {
      estimatedCostUsd: null,
      costNote: `Pricing table unavailable for model "${params.model}". Token usage recorded accurately.`,
    };
  }
  const cost =
    (params.inputTokens / 1_000_000) * pricing.input +
    (params.outputTokens / 1_000_000) * pricing.output;
  return {
    estimatedCostUsd: Number(cost.toFixed(6)),
    costNote: `Estimated using configured rate table for ${params.model}.`,
  };
}

function toGeminiFunctionDeclarations(tools: ToolDefinition[]): FunctionDeclaration[] {
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    parametersJsonSchema: tool.inputSchema,
  }));
}

export class GeminiLlmProvider implements LlmProvider {
  public readonly modelName: string;
  private readonly client: GoogleGenAI;
  private readonly timeoutMs: number;

  constructor(params: { apiKey: string; model?: string; timeoutMs?: number }) {
    this.client = new GoogleGenAI({ apiKey: params.apiKey });
    this.modelName = params.model?.trim() || DEFAULT_GEMINI_MODEL;
    this.timeoutMs = params.timeoutMs ?? 25_000;
  }

  public async generateTurn(params: {
    systemPrompt: string;
    messages: AgentMessage[];
    tools: ToolDefinition[];
    toolHistory: Array<{
      call: { name: string; args: Record<string, unknown>; rawPart?: Record<string, unknown> };
      result: { isError: boolean; data: Record<string, unknown>; rawText: string };
    }>;
    signal?: AbortSignal;
    onTextDelta?: (delta: string) => void;
  }): Promise<LlmTurnResult> {
    const contents: Content[] = params.messages.map((m) => ({
      role: m.role,
      parts: [{ text: m.text }],
    }));

    for (const step of params.toolHistory) {
      contents.push({
        role: 'model',
        parts: [
          step.call.rawPart
            ? (step.call.rawPart as Part)
            : {
                functionCall: {
                  name: step.call.name,
                  args: step.call.args,
                },
              },
        ],
      });
      contents.push({
        role: 'user',
        parts: [
          {
            functionResponse: {
              name: step.call.name,
              response: {
                isError: step.result.isError,
                result: step.result.data,
              },
            },
          },
        ],
      });
    }

    const functionDeclarations = toGeminiFunctionDeclarations(params.tools);
    const maxRetries = 2;
    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (params.signal?.aborted) {
        throw new Error('Request cancelled by user.');
      }

      const timeoutController = new AbortController();
      const timer = setTimeout(() => timeoutController.abort(), this.timeoutMs);
      const onOuterAbort = () => timeoutController.abort();
      params.signal?.addEventListener('abort', onOuterAbort, { once: true });

      try {
        const stream = await this.client.models.generateContentStream({
          model: this.modelName,
          contents,
          config: {
            systemInstruction: params.systemPrompt,
            temperature: 0.2,
            ...(functionDeclarations.length > 0
              ? { tools: [{ functionDeclarations }] }
              : {}),
            abortSignal: timeoutController.signal,
          },
        });

        let fullText = '';
        const toolCalls: Array<{
          name: string;
          args: Record<string, unknown>;
          rawPart?: Record<string, unknown>;
        }> = [];
        let inputTokens = 0;
        let outputTokens = 0;

        for await (const chunk of stream) {
          const chunkText = chunk.text ?? '';
          if (chunkText) {
            fullText += chunkText;
            params.onTextDelta?.(chunkText);
          }

          const candidates = chunk.candidates ?? [];
          for (const candidate of candidates) {
            const parts: Part[] = candidate.content?.parts ?? [];
            for (const part of parts) {
              if (part.functionCall && part.functionCall.name) {
                toolCalls.push({
                  name: part.functionCall.name,
                  args: (part.functionCall.args ?? {}) as Record<string, unknown>,
                  rawPart: part as unknown as Record<string, unknown>,
                });
              }
            }
          }

          if (chunk.usageMetadata) {
            inputTokens = chunk.usageMetadata.promptTokenCount ?? inputTokens;
            outputTokens = chunk.usageMetadata.candidatesTokenCount ?? outputTokens;
          }
        }

        return {
          text: fullText,
          toolCalls,
          usage: {
            model: this.modelName,
            inputTokens,
            outputTokens,
          },
        };
      } catch (err) {
        lastError = err;
        if (params.signal?.aborted) {
          throw new Error('Request cancelled by user.');
        }
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
          continue;
        }
      } finally {
        clearTimeout(timer);
        params.signal?.removeEventListener('abort', onOuterAbort);
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new Error('Gemini provider failed after bounded retries.');
  }

  public async classifyJson(params: {
    prompt: string;
    signal?: AbortSignal;
  }): Promise<string> {
    const res = await this.client.models.generateContent({
      model: this.modelName,
      contents: params.prompt,
      config: {
        responseMimeType: 'application/json',
        temperature: 0,
        abortSignal: params.signal,
      },
    });
    return res.text ?? '';
  }
}
