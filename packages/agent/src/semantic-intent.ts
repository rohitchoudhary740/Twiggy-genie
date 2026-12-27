import { z } from 'zod';
import type { ConversationState, LlmProvider } from './types.js';

export const SemanticIntentTypeSchema = z.enum([
  'GREETING',
  'SEARCH_FOOD',
  'SELECT_DISH',
  'DELEGATE_SELECTION',
  'ASK_PRICE',
  'ASK_ETA',
  'ASK_RECOMMENDATION',
  'MODIFY_QUANTITY',
  'REPLACE_ITEM',
  'REMOVE_ITEM',
  'REVIEW_CART',
  'APPROVE_EXISTING_ORDER',
  'REJECT_ORDER',
  'TRACK_ORDER',
  'CANCEL_ORDER',
  'CHANGE_ADDRESS',
  'REPEAT_PREVIOUS_ORDER',
  'GENERAL_CONVERSATION',
  'UNCERTAIN',
]);

export type SemanticIntentType = z.infer<typeof SemanticIntentTypeSchema>;

export const SemanticIntentResultSchema = z.object({
  intent: SemanticIntentTypeSchema,
  confidence: z.number().min(0).max(1),
  language: z.enum(['en-IN', 'hi-IN']).default('en-IN'),
  containsNegation: z.boolean().default(false),
  containsCondition: z.boolean().default(false),
  containsModification: z.boolean().default(false),
  needsClarification: z.boolean().default(false),
  referencedItem: z.string().nullable().default(null),
  requestedQuantity: z.number().int().positive().max(20).nullable().default(null),
  spokenResponse: z.string().max(180).default(''),
});

export type SemanticIntentResult = z.infer<typeof SemanticIntentResultSchema>;

/**
 * Classifies an unresolved utterance using Gemini structured JSON output + Zod validation.
 * IMPORTANT: The LLM's confidence score NEVER authorizes a purchase on its own.
 * Backend state validation (preview existence, expiry, cart version, diet, allergens, budget, >₹2000)
 * always independently authorizes transactions.
 */
export async function classifySemanticIntentWithLlm(params: {
  userMessage: string;
  state: ConversationState;
  provider: LlmProvider;
  recentHistory?: Array<{ role: 'user' | 'model'; text: string }>;
  signal?: AbortSignal;
}): Promise<SemanticIntentResult | null> {
  if (!params.provider.classifyJson) return null;

  const historySnippet = (params.recentHistory ?? [])
    .slice(-4)
    .map((m) => `${m.role}: ${m.text.slice(0, 140)}`)
    .join('\n');

  const prompt = [
    'Classify the user utterance for Twiggy Genie (Indian food ordering assistant).',
    'Output ONLY raw valid JSON matching this exact schema (no markdown fences):',
    '{"intent":"...","confidence":0.0,"language":"en-IN|hi-IN","containsNegation":false,"containsCondition":false,"containsModification":false,"needsClarification":false,"referencedItem":null,"requestedQuantity":null,"spokenResponse":""}',
    'Allowed intents: GREETING, SEARCH_FOOD, SELECT_DISH, DELEGATE_SELECTION, ASK_PRICE, ASK_ETA, ASK_RECOMMENDATION, MODIFY_QUANTITY, REPLACE_ITEM, REMOVE_ITEM, REVIEW_CART, APPROVE_EXISTING_ORDER, REJECT_ORDER, TRACK_ORDER, CANCEL_ORDER, CHANGE_ADDRESS, REPEAT_PREVIOUS_ORDER, GENERAL_CONVERSATION, UNCERTAIN.',
    '',
    'Rules:',
    '- Consider the last assistant question and pending transaction state.',
    '- Users may have speech-to-text errors (e.g. "make order confirm order", "please make order", "yes yes place order", "order laga do").',
    '- If the user clearly wants to place/confirm the pending order WITHOUT negation, condition, or modification, use APPROVE_EXISTING_ORDER.',
    '- If there are garbled unrelated words that make intent genuinely unclear (e.g. "ok place order Kung Fu model"), set needsClarification=true and intent=UNCERTAIN with lower confidence (<0.75).',
    '- If the user says "yes" after a CONFIRM_ADD_PORTION question, use MODIFY_QUANTITY (NOT APPROVE_EXISTING_ORDER).',
    '- Never strip negations ("don\'t", "mat", "not"), conditions ("if", "unless"), or modifications ("but change", "make it two").',
    '',
    `Context:`,
    `- txState: ${params.state.txState}`,
    `- pendingPreviewActive: ${Boolean(params.state.pendingConfirmationId)}`,
    `- pendingTotalRupees: ${params.state.pendingTotalRupees ?? 'none'}`,
    `- pendingQuestionType: ${params.state.pendingQuestionType ?? 'none'}`,
    `- lastAssistantQuestion: ${params.state.lastAssistantQuestion ?? 'none'}`,
    `- clarificationCount: ${params.state.clarificationCount ?? 0}`,
    historySnippet ? `Recent messages:\n${historySnippet}` : '',
    `User utterance: ${JSON.stringify(params.userMessage)}`,
  ]
    .filter(Boolean)
    .join('\n');

  try {
    const raw = await params.provider.classifyJson({ prompt, signal: params.signal });
    const cleaned = raw
      .trim()
      .replace(/^```(?:json)?\s*/i, '')
      .replace(/\s*```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned);
    const validated = SemanticIntentResultSchema.safeParse(parsed);
    return validated.success ? validated.data : null;
  } catch {
    return null;
  }
}
