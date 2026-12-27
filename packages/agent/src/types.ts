export type TransactionState =
  | 'IDLE'
  | 'SEARCHING'
  | 'RECOMMENDATIONS_SHOWN'
  | 'CART_ACTIVE'
  | 'PREVIEW_READY'
  | 'AWAITING_CONFIRMATION'
  | 'AWAITING_HIGH_VALUE_APPROVAL'
  | 'ORDER_PLACED'
  | 'CANCELLED';

export interface ActiveConstraints {
  city?: string;
  cuisine?: string;
  maxPrice?: number;
  maxEtaMinutes?: number;
  minSpice?: number;
  maxSpice?: number;
  extraAllergens?: string[];
  stricterDiet?: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
}

export type PendingQuestionType =
  | 'CONFIRM_ORDER'
  | 'CONFIRM_HIGH_VALUE'
  | 'CONFIRM_ADD_PORTION'
  | 'SELECT_DISH'
  | 'ASK_MODIFICATION'
  | 'GENERAL';

export interface ConversationState {
  txState: TransactionState;
  currentIntent: string | null;
  constraints: ActiveConstraints;
  lastRecommendedDishIds: string[];
  selectedRestaurantId: string | null;
  selectedDishId: string | null;
  requestedQuantity: number | null;
  activeCartVersion: number | null;
  pendingConfirmationId: string | null;
  pendingConfirmationExpiresAt: string | null;
  pendingTotalRupees: number | null;
  requiresHighValueApproval: boolean;
  normalApprovedAt: string | null;
  highValueApprovedAt: string | null;
  latestOrderId: string | null;
  pendingClarification: string | null;
  // V11 context-aware conversation & anti-loop tracking
  pendingQuestionType?: PendingQuestionType | null;
  pendingAction?: string | null;
  pendingPreviewId?: string | null;
  pendingCartVersion?: number | null;
  lastAssistantQuestion?: string | null;
  clarificationCount?: number;
  lastClarificationReason?: string | null;
  conversationLanguage?: 'en-IN' | 'hi-IN';
}

export function createEmptyConversationState(): ConversationState {
  return {
    txState: 'IDLE',
    currentIntent: null,
    constraints: {},
    lastRecommendedDishIds: [],
    selectedRestaurantId: null,
    selectedDishId: null,
    requestedQuantity: null,
    activeCartVersion: null,
    pendingConfirmationId: null,
    pendingConfirmationExpiresAt: null,
    pendingTotalRupees: null,
    requiresHighValueApproval: false,
    normalApprovedAt: null,
    highValueApprovedAt: null,
    latestOrderId: null,
    pendingClarification: null,
    pendingQuestionType: null,
    pendingAction: null,
    pendingPreviewId: null,
    pendingCartVersion: null,
    lastAssistantQuestion: null,
    clarificationCount: 0,
    lastClarificationReason: null,
    conversationLanguage: 'en-IN',
  };
}

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface ToolCallRequest {
  name: string;
  args: Record<string, unknown>;
  /** Raw provider part metadata (e.g. Gemini thoughtSignature) preserved across tool round-trips */
  rawPart?: Record<string, unknown>;
}

export interface ToolCallResponse {
  isError: boolean;
  data: Record<string, unknown>;
  rawText: string;
}

export interface AgentMessage {
  role: 'user' | 'model';
  text: string;
}

export interface LlmTurnResult {
  text: string;
  toolCalls: ToolCallRequest[];
  usage?: {
    model: string;
    inputTokens: number;
    outputTokens: number;
  };
}

export interface LlmProvider {
  readonly modelName: string;
  generateTurn(params: {
    systemPrompt: string;
    messages: AgentMessage[];
    tools: ToolDefinition[];
    toolHistory: Array<{
      call: ToolCallRequest;
      result: ToolCallResponse;
    }>;
    signal?: AbortSignal;
    onTextDelta?: (delta: string) => void;
  }): Promise<LlmTurnResult>;
  classifyJson?(params: {
    prompt: string;
    signal?: AbortSignal;
  }): Promise<string>;
}

export interface UsageMetrics {
  model: string;
  inputTokens: number;
  outputTokens: number;
  toolCalls: number;
  latencyMs: number;
  estimatedCostUsd: number | null;
  costNote: string;
}

export type AgentStreamEvent =
  | { type: 'message_start'; conversationId: string; txState: TransactionState }
  | { type: 'text_delta'; delta: string }
  | { type: 'tool_start'; tool: string; label: string; args?: Record<string, unknown> }
  | {
      type: 'tool_result';
      tool: string;
      label: string;
      status: 'completed' | 'failed';
      durationMs: number;
      summary?: string;
    }
  | { type: 'recommendations'; items: Array<Record<string, unknown>> }
  | { type: 'cart_updated'; cart: Record<string, unknown> }
  | { type: 'order_preview'; preview: Record<string, unknown> }
  | {
      type: 'confirmation_required';
      level: 'normal' | 'high_value';
      total: number;
      message: string;
      highlightConfirmButton?: boolean;
      stopAutoRepeat?: boolean;
    }
  | { type: 'order_placed'; order: Record<string, unknown> }
  | { type: 'order_status'; order: Record<string, unknown> }
  | { type: 'error'; code: string; message: string }
  | {
      type: 'done';
      conversationId: string;
      txState: TransactionState;
      title?: string;
      language?: 'en-IN' | 'hi-IN';
      spokenText?: string;
      usage: UsageMetrics;
      state: ConversationState;
    };

export interface McpToolClient {
  listTools(): Promise<ToolDefinition[]>;
  callTool(name: string, args: Record<string, unknown>): Promise<ToolCallResponse>;
  close(): Promise<void>;
}
