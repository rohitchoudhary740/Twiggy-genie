import { describe, expect, it, vi } from 'vitest';
import {
  buildSpokenResponse,
  checkPlaceOrderAuthorization,
  classifyApprovalMessage,
  createEmptyConversationState,
  detectConversationLanguage,
  extractBudgetDetails,
  generateConversationTitle,
  parseUserIntent,
  resolveDishOrdinalReference,
  routeConfirmationMessage,
  runAgentTurn,
  selectBestDelegatedDish,
  type AgentStreamEvent,
  type LlmProvider,
  type McpToolClient,
  type ToolCallResponse,
} from '@twiggy/agent';

const baseUser = {
  name: 'Rohit',
  city: 'Bengaluru',
  diet: 'veg',
  allergens: ['peanut'],
  defaultBudget: 500,
};

function createMockMcp(
  handler: (name: string, args: Record<string, unknown>) => ToolCallResponse,
): McpToolClient {
  return {
    listTools: async () => [
      { name: 'search_restaurants', description: 'search', inputSchema: { type: 'object' } },
      { name: 'add_to_cart', description: 'add', inputSchema: { type: 'object' } },
      { name: 'preview_order', description: 'preview', inputSchema: { type: 'object' } },
      { name: 'place_order', description: 'place', inputSchema: { type: 'object' } },
      { name: 'track_order', description: 'track', inputSchema: { type: 'object' } },
      { name: 'cancel_order', description: 'cancel', inputSchema: { type: 'object' } },
    ],
    callTool: async (name, args) => handler(name, args),
    close: async () => {},
  };
}

describe('V3 Agent Deterministic State Machine & Hinglish Guardrails', () => {
  it('classifies English, Hindi, and Hinglish approval, rejection, and modify-with-yes messages', () => {
    expect(classifyApprovalMessage('Yes')).toBe('EXPLICIT_CONFIRM');
    expect(classifyApprovalMessage('confirm order')).toBe('EXPLICIT_CONFIRM');
    expect(classifyApprovalMessage('haan')).toBe('EXPLICIT_CONFIRM');
    expect(classifyApprovalMessage('order confirm kar do')).toBe('EXPLICIT_CONFIRM');
    expect(classifyApprovalMessage('No, wait')).toBe('REJECT_OR_CANCEL');
    expect(classifyApprovalMessage('ruko mat karo')).toBe('REJECT_OR_CANCEL');
    expect(classifyApprovalMessage('Yes, but make it two')).toBe('MODIFY_NOT_APPROVE');
    expect(classifyApprovalMessage('haan par do kar do')).toBe('MODIFY_NOT_APPROVE');
    expect(classifyApprovalMessage('Order something spicy')).toBe('NONE');
    expect(classifyApprovalMessage('Find veg food under 300')).toBe('NONE');
  });

  it('resolves English and Hinglish ordinal dish references', () => {
    const ids = ['D0001', 'D0002', 'D0003'];
    expect(resolveDishOrdinalReference('add the first one', ids)).toBe('D0001');
    expect(resolveDishOrdinalReference('second wala add kar do', ids)).toBe('D0002');
    expect(resolveDishOrdinalReference('doosra add karo', ids)).toBe('D0002');
    expect(resolveDishOrdinalReference('remove the last one', ids)).toBe('D0003');
    expect(resolveDishOrdinalReference('something spicy', ids)).toBeNull();
  });

  it('generates clean short conversation titles', () => {
    expect(generateConversationTitle('  spicy vegetarian dinner under 300 please  ')).toBe(
      'Spicy vegetarian dinner under 300 please',
    );
  });

  it('blocks place_order without preview, without explicit turn approval, and without high-value approval', () => {
    const empty = createEmptyConversationState();
    expect(checkPlaceOrderAuthorization(empty).allowed).toBe(false);

    const previewed = {
      ...empty,
      txState: 'AWAITING_CONFIRMATION' as const,
      pendingConfirmationId: 'cfm_123',
      pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      pendingTotalRupees: 400,
    };
    const noApproval = checkPlaceOrderAuthorization(previewed);
    expect(noApproval.allowed).toBe(false);
    if (!noApproval.allowed) expect(noApproval.code).toBe('CONFIRMATION_REQUIRED');

    const hvPreview = {
      ...previewed,
      pendingTotalRupees: 2400,
      requiresHighValueApproval: true,
      normalApprovedAt: new Date().toISOString(),
      txState: 'AWAITING_HIGH_VALUE_APPROVAL' as const,
    };
    const hvBlocked = checkPlaceOrderAuthorization(hvPreview);
    expect(hvBlocked.allowed).toBe(false);
    if (!hvBlocked.allowed) expect(hvBlocked.code).toBe('ADDITIONAL_CONFIRMATION_REQUIRED');

    const hvApproved = { ...hvPreview, highValueApprovedAt: new Date().toISOString() };
    const allowed = checkPlaceOrderAuthorization(hvApproved);
    expect(allowed.allowed).toBe(true);
  });

  it('blocks expired confirmation in agent authorization gate', () => {
    const expired = {
      ...createEmptyConversationState(),
      txState: 'AWAITING_CONFIRMATION' as const,
      pendingConfirmationId: 'cfm_old',
      pendingConfirmationExpiresAt: new Date(Date.now() - 1000).toISOString(),
      normalApprovedAt: new Date().toISOString(),
    };
    const res = checkPlaceOrderAuthorization(expired);
    expect(res.allowed).toBe(false);
    if (!res.allowed) expect(res.code).toBe('CONFIRMATION_EXPIRED');
  });

  it('executes search -> recommendation cards -> state tracking through mocked provider & MCP', async () => {
    let step = 0;
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async ({ onTextDelta }) => {
        step++;
        if (step === 1) {
          return {
            text: '',
            toolCalls: [{ name: 'search_restaurants', args: { max_price: 300, min_spice: 4 } }],
            usage: { model: 'mock-gemini-test', inputTokens: 120, outputTokens: 20 },
          };
        }
        onTextDelta?.('Here are spicy veg options under ₹300.');
        return {
          text: 'Here are spicy veg options under ₹300.',
          toolCalls: [],
          usage: { model: 'mock-gemini-test', inputTokens: 180, outputTokens: 15 },
        };
      },
    };

    const mcp = createMockMcp((name) => {
      if (name === 'search_restaurants') {
        const data = {
          restaurants: [
            {
              id: 'R001',
              name: 'Chaat Hub 1',
              cuisine: 'South Indian',
              matched_dishes: [
                {
                  id: 'D0001',
                  restaurant_id: 'R001',
                  name: 'Mysore Masala Dosa',
                  veg_type: 'veg',
                  spice_level: 4,
                  price: 272,
                  rating: 4.7,
                  eta: { estimated_delivery_minutes: 20 },
                },
              ],
            },
          ],
        };
        return { isError: false, data, rawText: JSON.stringify(data) };
      }
      return { isError: true, data: {}, rawText: '{}' };
    });

    const events: AgentStreamEvent[] = [];
    const result = await runAgentTurn({
      conversationId: 'conv-1',
      isFirstMessage: true,
      userMessage: 'Find spicy vegetarian food under 300 within 30 minutes',
      history: [],
      state: createEmptyConversationState(),
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: (e) => events.push(e),
    });

    expect(result.recommendations).toHaveLength(1);
    expect(result.state.lastRecommendedDishIds).toEqual(['D0001']);
    expect(result.state.txState).toBe('RECOMMENDATIONS_SHOWN');
    expect(result.usage.toolCalls).toBe(1);
    expect(result.usage.inputTokens).toBe(300);
    expect(result.usage.outputTokens).toBe(35);
    expect(events.some((e) => e.type === 'recommendations')).toBe(true);
    expect(events.some((e) => e.type === 'done')).toBe(true);
  });

  it('prevents LLM from bypassing explicit confirmation even if it calls place_order immediately', async () => {
    const callToolSpy = vi.fn();
    let step = 0;
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => {
        step++;
        if (step === 1) {
          return {
            text: '',
            toolCalls: [{ name: 'place_order', args: { confirmation_id: 'cfm_forged' } }],
          };
        }
        return { text: 'Please confirm your preview before I place the order.', toolCalls: [] };
      },
    };
    const mcp = createMockMcp((name, args) => {
      callToolSpy(name, args);
      return { isError: false, data: {}, rawText: '{}' };
    });

    const result = await runAgentTurn({
      conversationId: 'conv-2',
      isFirstMessage: true,
      userMessage: 'Order something spicy right now',
      history: [],
      state: createEmptyConversationState(),
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(callToolSpy).not.toHaveBeenCalled();
    expect(result.orderPlaced).toBeNull();
    expect(result.trace[0].status).toBe('failed');
  });

  it('invalidates pending approval when user says "Yes, but make it two"', async () => {
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => ({
        text: 'Updating quantity to 2 and preparing a fresh preview.',
        toolCalls: [],
      }),
    };
    const mcp = createMockMcp(() => ({ isError: false, data: {}, rawText: '{}' }));

    const result = await runAgentTurn({
      conversationId: 'conv-3',
      isFirstMessage: false,
      userMessage: 'Yes, but make it two',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_old',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 272,
        activeCartVersion: 2,
      },
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(result.state.pendingConfirmationId).toBeNull();
    expect(result.state.normalApprovedAt).toBeNull();
    expect(result.state.txState).toBe('CART_ACTIVE');
  });

  it('propagates provider errors cleanly without faking AI output', async () => {
    const failingProvider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => {
        throw new Error('Gemini quota exceeded');
      },
    };
    const mcp = createMockMcp(() => ({ isError: false, data: {}, rawText: '{}' }));

    await expect(
      runAgentTurn({
        conversationId: 'conv-4',
        isFirstMessage: true,
        userMessage: 'Hi Genie',
        history: [],
        state: createEmptyConversationState(),
        user: baseUser,
        provider: failingProvider,
        mcpClient: mcp,
        emit: () => {},
      }),
    ).rejects.toThrow('Gemini quota exceeded');
  });

  it('detects duplicate identical tool calls inside one turn', async () => {
    let step = 0;
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => {
        step++;
        if (step === 1) {
          return {
            text: '',
            toolCalls: [
              { name: 'search_restaurants', args: { query: 'dosa' } },
              { name: 'search_restaurants', args: { query: 'dosa' } },
            ],
          };
        }
        return { text: 'Done.', toolCalls: [] };
      },
    };
    const callSpy = vi.fn().mockReturnValue({ isError: false, data: { restaurants: [] }, rawText: '{}' });
    const mcp = createMockMcp((n, a) => callSpy(n, a));

    const res = await runAgentTurn({
      conversationId: 'conv-5',
      isFirstMessage: true,
      userMessage: 'dosa',
      history: [],
      state: createEmptyConversationState(),
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(callSpy).toHaveBeenCalledTimes(1);
    expect(res.usage.toolCalls).toBe(1);
  });

  // --- PRIORITY 0 TRANSACTION CORRECTNESS REGRESSION TESTS ---

  it('directly executes place_order on explicit "confirm" without regenerating preview_order', async () => {
    const callSpy = vi.fn().mockImplementation((name: string) => {
      if (name === 'place_order') {
        const data = {
          order_id: 'ord_verified_123',
          status: 'PLACED',
          restaurant_name: 'Chaat Hub 1',
          total: 272,
          eta: { estimated_delivery_minutes: 20 },
          items: [{ name: 'Mysore Masala Dosa', quantity: 1 }],
        };
        return { isError: false, data, rawText: JSON.stringify(data) };
      }
      throw new Error(`Unexpected tool call: ${name}`);
    });
    const llmSpy = vi.fn();
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => {
        llmSpy();
        return { text: 'Should not even be called', toolCalls: [] };
      },
    };

    const res = await runAgentTurn({
      conversationId: 'conv-p0-1',
      isFirstMessage: false,
      userMessage: 'confirm',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_approved',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 272,
        activeCartVersion: 2,
      },
      user: baseUser,
      provider,
      mcpClient: createMockMcp((n, a) => callSpy(n, a)),
      emit: () => {},
    });

    expect(callSpy).toHaveBeenCalledTimes(1);
    expect(callSpy).toHaveBeenCalledWith('place_order', { confirmation_id: 'cfm_approved' });
    expect(llmSpy).not.toHaveBeenCalled();
    expect(res.orderPlaced?.order_id).toBe('ord_verified_123');
    expect(res.state.txState).toBe('ORDER_PLACED');
    expect(res.assistantText).toContain('ord_verified_123');
    expect(res.trace[0].status).toBe('completed');
  });

  it('NEVER shows success text when MCP place_order fails even if LLM hallucinates success', async () => {
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => ({
        text: 'Your order has been placed successfully!',
        toolCalls: [],
      }),
    };
    const mcp = createMockMcp(() => ({
      isError: true,
      data: { error: { code: 'CART_CHANGED', message: 'Cart changed after preview.' } },
      rawText: JSON.stringify({
        error: { code: 'CART_CHANGED', message: 'Cart changed after preview.' },
      }),
    }));

    const res = await runAgentTurn({
      conversationId: 'conv-p0-2',
      isFirstMessage: false,
      userMessage: 'confirm',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_stale',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 272,
        activeCartVersion: 3,
      },
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(res.orderPlaced).toBeNull();
    expect(res.state.txState).not.toBe('ORDER_PLACED');
    expect(res.trace[0].status).toBe('failed');
    expect(res.assistantText.toLowerCase()).not.toContain('placed successfully');
    expect(res.assistantText.toLowerCase()).toContain('could not place');
  });

  it('requires TWO separate explicit confirmations for high-value orders above ₹2000', async () => {
    const callSpy = vi.fn().mockReturnValue({
      isError: false,
      data: {
        order_id: 'ord_hv_999',
        status: 'PLACED',
        restaurant_name: 'Royal Biryani',
        total: 2400,
      },
      rawText: JSON.stringify({ order_id: 'ord_hv_999', status: 'PLACED', total: 2400 }),
    });
    const mcp = createMockMcp((n, a) => callSpy(n, a));
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => ({ text: '', toolCalls: [] }),
    };

    // First confirm -> asks for high-value approval, does NOT place
    const step1 = await runAgentTurn({
      conversationId: 'conv-hv',
      isFirstMessage: false,
      userMessage: 'confirm',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_hv',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 2400,
        requiresHighValueApproval: true,
        activeCartVersion: 1,
      },
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });
    expect(callSpy).not.toHaveBeenCalled();
    expect(step1.state.txState).toBe('AWAITING_HIGH_VALUE_APPROVAL');

    // Second explicit confirm -> places with additional_confirmation_acknowledged: true
    const step2 = await runAgentTurn({
      conversationId: 'conv-hv',
      isFirstMessage: false,
      userMessage: 'yes, approve',
      history: [],
      state: step1.state,
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });
    expect(callSpy).toHaveBeenCalledTimes(1);
    expect(callSpy).toHaveBeenCalledWith('place_order', {
      confirmation_id: 'cfm_hv',
      additional_confirmation_acknowledged: true,
    });
    expect(step2.orderPlaced?.order_id).toBe('ord_hv_999');
  });

  it('treats malformed place_order responses missing order_id as failure', async () => {
    const mcp = createMockMcp(() => ({
      isError: false,
      data: { status: 'PLACED' }, // missing order_id!
      rawText: JSON.stringify({ status: 'PLACED' }),
    }));
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => ({ text: '', toolCalls: [] }),
    };

    const res = await runAgentTurn({
      conversationId: 'conv-p0-malformed',
      isFirstMessage: false,
      userMessage: 'confirm',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_bad',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 272,
      },
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(res.orderPlaced).toBeNull();
    expect(res.trace[0].status).toBe('failed');
    expect(res.state.txState).not.toBe('ORDER_PLACED');
  });

  // --- V4.1 REGRESSION TESTS: EXACT "yes you can order" BUG & 5-WAY ROUTER ---

  it('routes natural English, Hindi, and Hinglish confirmations to APPROVE without false positives', () => {
    const mustApprove = [
      'yes',
      'yes please',
      'yes confirm order',
      'yes confirm my order',
      'yes yes please the order',
      'place order',
      'place the order',
      'place my order',
      'please place order',
      'yes place order',
      'order it',
      'yes you can order',
      'yes you can place the order',
      'go ahead and order',
      'place it',
      'confirm my order',
      'please proceed',
      'yes absolutely',
      'haan kar do',
      'haan order kar do',
      'order laga do',
      'manga do',
      'haan confirm kar do',
      'haan bhai kar do',
      'theek hai kar do',
      'theek hai order kar do',
      'haan bhai order kar de',
      'हाँ कर दो',
      'ऑर्डर कर दो',
      'हाँ ऑर्डर कर दो',
    ];
    for (const phrase of mustApprove) {
      expect(routeConfirmationMessage(phrase), `expected APPROVE for: ${phrase}`).toBe('APPROVE');
    }

    const mustNotApprove = [
      'yes but change quantity',
      'yes but make it two',
      'yes if it arrives in 10 minutes',
      'yes if delivery is free',
      'do not order',
      'do not place order',
      "don't confirm",
      'not yet',
      'not now',
      'wait',
      'cancel',
      'cancel order',
      'ruk jao',
      'mat karna',
      'mat karo',
      'haan par ek aur add karo',
      'what happens if I say yes',
      'can you tell me the total first',
      'can I change my order',
      'is this vegetarian',
      'I said yes earlier but now stop',
      'okay',
      'the order',
    ];
    for (const phrase of mustNotApprove) {
      expect(routeConfirmationMessage(phrase), `must NOT approve: ${phrase}`).not.toBe('APPROVE');
    }
  });

  it('reproduction test: "yes you can order" with pending preview calls ONLY place_order once', async () => {
    const calledTools: string[] = [];
    const mcp = createMockMcp((name) => {
      calledTools.push(name);
      if (name === 'place_order') {
        const data = {
          order_id: 'ord_yuco_001',
          status: 'PLACED',
          restaurant_name: 'Chaat Hub 1',
          total: 571,
          eta: { estimated_delivery_minutes: 32 },
          items: [
            { name: 'Rava Upma', quantity: 1 },
            { name: 'Mysore Masala Dosa', quantity: 1 },
          ],
        };
        return { isError: false, data, rawText: JSON.stringify(data) };
      }
      return { isError: true, data: { error: { code: 'UNEXPECTED', message: name } }, rawText: '{}' };
    });
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => {
        throw new Error('Should not enter general Gemini tool loop for APPROVE');
      },
    };

    const res = await runAgentTurn({
      conversationId: 'conv-yuco',
      isFirstMessage: false,
      userMessage: 'yes you can order',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_yuco_123',
        pendingConfirmationExpiresAt: new Date(Date.now() + 120_000).toISOString(),
        pendingTotalRupees: 571,
        activeCartVersion: 2,
      },
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(calledTools).toEqual(['place_order']);
    expect(res.orderPlaced?.order_id).toBe('ord_yuco_001');
    expect(res.state.txState).toBe('ORDER_PLACED');
    expect(res.assistantText).toContain('ord_yuco_001');
  });

  it('rejects pending approval cleanly on "ruk jao" while preserving cart state', async () => {
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => {
        throw new Error('Should short-circuit REJECT');
      },
    };
    const res = await runAgentTurn({
      conversationId: 'conv-reject',
      isFirstMessage: false,
      userMessage: 'ruk jao',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_r',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 300,
        activeCartVersion: 2,
      },
      user: baseUser,
      provider,
      mcpClient: createMockMcp(() => ({ isError: false, data: {}, rawText: '{}' })),
      emit: () => {},
    });

    expect(res.orderPlaced).toBeNull();
    expect(res.state.pendingConfirmationId).toBeNull();
    expect(res.state.txState).toBe('CART_ACTIVE');
  });

  it('clarifies safely on ambiguous "okay" when preview awaits confirmation', async () => {
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => {
        throw new Error('Should short-circuit AMBIGUOUS');
      },
    };
    const res = await runAgentTurn({
      conversationId: 'conv-ambig',
      isFirstMessage: false,
      userMessage: 'okay',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_a',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 300,
      },
      user: baseUser,
      provider,
      mcpClient: createMockMcp(() => ({ isError: false, data: {}, rawText: '{}' })),
      emit: () => {},
    });

    expect(res.orderPlaced).toBeNull();
    expect(res.state.pendingConfirmationId).toBe('cfm_a');
    expect(res.assistantText.toLowerCase()).toContain('shall i place your ₹300 order?');
  });

  // --- V7 AUTONOMOUS DELEGATED SELECTION & HYBRID NLP TESTS ---

  it('parses delegated English, Hindi, and Hinglish requests and budgets accurately', () => {
    expect(parseUserIntent('Order anything under 300').isDelegatedSelection).toBe(true);
    expect(parseUserIntent('Order anything under 300').budgetRupees).toBe(300);
    expect(parseUserIntent('Kuch bhi accha order kar do under 300').isDelegatedSelection).toBe(true);
    expect(parseUserIntent('You decide').isDelegatedSelection).toBe(true);
    expect(parseUserIntent('Surprise me, but no peanuts').extraAllergens).toEqual(['peanut']);
    expect(parseUserIntent('300 rupaye ke andar kuch bhi mangwa do').budgetRupees).toBe(300);
    expect(parseUserIntent('teen sau ke andar').budgetRupees).toBe(300);
    expect(parseUserIntent('तीन सौ के अंदर कुछ भी').budgetRupees).toBe(300);
    expect(parseUserIntent('Order mat karo').isDelegatedSelection).toBe(false);
    expect(parseUserIntent('No paneer please').excludedTerms).toEqual(['paneer']);
    expect(extractBudgetDetails('₹300 per person for two').budgetRupees).toBe(600);
    expect(extractBudgetDetails('₹300 for two people').budgetRupees).toBe(300);
    expect(extractBudgetDetails('Something nice').budgetRupees).toBeNull();
    expect(parseUserIntent('Something nice').requiresClarification).toBe(true);
  });

  it('ranks candidates according to strategy and excludes excluded terms', () => {
    const restaurants = [
      {
        id: 'R1',
        name: 'Place A',
        cuisine: 'North Indian',
        matched_dishes: [
          { id: 'D1', name: 'Paneer Butter Masala', price: 290, rating: 4.9, spice_level: 2, eta: { estimated_delivery_minutes: 35 } },
          { id: 'D2', name: 'Dal Fry', price: 150, rating: 4.2, spice_level: 4, eta: { estimated_delivery_minutes: 18 } },
        ],
      },
    ];
    expect(selectBestDelegatedDish(restaurants, { strategy: 'CHEAPEST' })?.dish.id).toBe('D2');
    expect(selectBestDelegatedDish(restaurants, { strategy: 'FASTEST' })?.dish.id).toBe('D2');
    expect(selectBestDelegatedDish(restaurants, { strategy: 'TOP_RATED' })?.dish.id).toBe('D1');
    expect(selectBestDelegatedDish(restaurants, { excludedTerms: ['paneer'] })?.dish.id).toBe('D2');
  });

  it('autonomously executes view_cart -> search_restaurants -> add_to_cart -> preview_order for "Order anything under 300"', async () => {
    const called: string[] = [];
    const mcp = createMockMcp((name) => {
      called.push(name);
      if (name === 'view_cart') return { isError: false, data: { item_count: 0 }, rawText: '{}' };
      if (name === 'search_restaurants') {
        return {
          isError: false,
          data: {
            restaurants: [
              {
                id: 'R001',
                name: 'Chaat Hub 1',
                cuisine: 'South Indian',
                matched_dishes: [
                  {
                    id: 'D0001',
                    restaurant_id: 'R001',
                    name: 'Mysore Masala Dosa',
                    veg_type: 'veg',
                    spice_level: 4,
                    price: 272,
                    rating: 4.7,
                    eta: { estimated_delivery_minutes: 20 },
                  },
                ],
              },
            ],
          },
          rawText: '{}',
        };
      }
      if (name === 'add_to_cart') {
        return { isError: false, data: { cart_version: 2, item_count: 1, total: 272 }, rawText: '{}' };
      }
      if (name === 'preview_order') {
        return {
          isError: false,
          data: {
            confirmation_id: 'cfm_auto_300',
            expires_at: new Date(Date.now() + 300_000).toISOString(),
            total: 272,
            eta: { estimated_delivery_minutes: 20 },
            requires_additional_confirmation: false,
          },
          rawText: '{}',
        };
      }
      throw new Error(`Unexpected tool: ${name}`);
    });

    const provider: LlmProvider = {
      modelName: 'mock-gemini',
      generateTurn: async () => {
        throw new Error('Delegated fast path should not waste a Gemini call');
      },
    };

    const res = await runAgentTurn({
      conversationId: 'conv-v7-auto',
      isFirstMessage: true,
      userMessage: 'Order anything under 300',
      history: [],
      state: createEmptyConversationState(),
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(called).toEqual(['view_cart', 'search_restaurants', 'add_to_cart', 'preview_order']);
    expect(res.orderPlaced).toBeNull();
    expect(res.state.txState).toBe('AWAITING_CONFIRMATION');
    expect(res.state.pendingConfirmationId).toBe('cfm_auto_300');
    expect(res.assistantText).toContain('Mysore Masala Dosa');
  });

  // --- V10 CONVERSATIONAL INTELLIGENCE & SEPARATE SPOKEN RESPONSE TESTS ---

  it('keeps Indian dish names language-neutral and switches immediately on English', () => {
    expect(detectConversationLanguage({ text: 'Order a dosa' })).toBe('en-IN');
    expect(detectConversationLanguage({ text: 'Paneer butter masala please', previousLanguage: 'hi-IN' })).toBe('en-IN');
    expect(detectConversationLanguage({ text: 'What is the total?', previousLanguage: 'hi-IN' })).toBe('en-IN');
    expect(detectConversationLanguage({ text: 'Mujhe dosa khana hai' })).toBe('hi-IN');
    expect(detectConversationLanguage({ text: 'मुझे डोसा खाना है' })).toBe('hi-IN');
    expect(detectConversationLanguage({ text: 'Yes', previousLanguage: 'hi-IN' })).toBe('hi-IN');
    expect(detectConversationLanguage({ text: 'Confirm', previousLanguage: 'en-IN' })).toBe('en-IN');
    expect(detectConversationLanguage({ text: 'Haan kar do', previousLanguage: 'en-IN' })).toBe('hi-IN');
  });

  it('produces short natural spokenText without Markdown, ratings, or internal IDs', () => {
    const spokenRec = buildSpokenResponse({
      language: 'en-IN',
      displayText: '**1. Mysore Masala Dosa** (4.7★, ₹272, 20 min) — cfm_1234567890',
      recommendations: [
        { name: 'Mysore Masala Dosa (Regular)', price: 272 },
        { name: 'Plain Dosa', price: 180 },
      ],
      orderPreview: null,
      orderPlaced: null,
    });
    expect(spokenRec).toBe('Would you like Mysore Masala Dosa or Plain Dosa?');
    expect(spokenRec).not.toContain('**');
    expect(spokenRec).not.toContain('4.7');
    expect(spokenRec).not.toContain('cfm_');

    const spokenPlacedHi = buildSpokenResponse({
      language: 'hi-IN',
      displayText: 'Order ID: cmy5ga8c500c5fj4ksagas6ov',
      recommendations: [],
      orderPreview: null,
      orderPlaced: { order_id: 'cmy5ga8c500c5fj4ksagas6ov', total: 272, eta: { estimated_delivery_minutes: 20 } },
    });
    expect(spokenPlacedHi).toContain('272 रुपये');
    expect(spokenPlacedHi).toContain('20 मिनट');
    expect(spokenPlacedHi).not.toContain('cmy5ga8c500c5fj4ksagas6ov');
  });

  // --- V11 REGRESSION TESTS: IMPERFECT SPEECH, ANTI-LOOP & CONTEXT-AWARE ROUTING ---

  it('approves imperfect speech phrases like "make order confirm order" and calls place_order once', async () => {
    const phrases = [
      'make order confirm order',
      'please make order',
      'do it',
      'order it for me',
      'yes yes please place order',
    ];
    for (const phrase of phrases) {
      expect(routeConfirmationMessage(phrase), `expected APPROVE for: ${phrase}`).toBe('APPROVE');
    }

    const called: string[] = [];
    const mcp = createMockMcp((name) => {
      called.push(name);
      return {
        isError: false,
        data: {
          order_id: 'ord_v11_818',
          status: 'PLACED',
          restaurant_name: 'Spice Villa',
          total: 818,
          eta: { estimated_delivery_minutes: 28 },
          items: [{ name: 'Paneer Butter Masala', quantity: 2 }],
        },
        rawText: JSON.stringify({ order_id: 'ord_v11_818', status: 'PLACED', total: 818 }),
      };
    });
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => ({ text: '', toolCalls: [] }),
    };

    let doneSpoken = '';
    const res = await runAgentTurn({
      conversationId: 'conv-v11-imperfect',
      isFirstMessage: false,
      userMessage: 'make order confirm order',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_v11_818',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 818,
        activeCartVersion: 2,
      },
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: (e) => {
        if (e.type === 'done' && e.spokenText) doneSpoken = e.spokenText;
      },
    });

    expect(called).toEqual(['place_order']);
    expect(res.orderPlaced?.order_id).toBe('ord_v11_818');
    expect(doneSpoken).toContain('818 rupees');
  });

  it('prevents infinite clarification loops on garbled transcripts like "ok place order Kung Fu model"', async () => {
    const mcp = createMockMcp(() => ({ isError: false, data: {}, rawText: '{}' }));
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => ({ text: '', toolCalls: [] }),
    };

    const basePending = {
      ...createEmptyConversationState(),
      txState: 'AWAITING_CONFIRMATION' as const,
      pendingConfirmationId: 'cfm_v11_loop',
      pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
      pendingTotalRupees: 818,
      activeCartVersion: 2,
      clarificationCount: 0,
    };

    const events1: Array<{ highlightConfirmButton?: boolean; stopAutoRepeat?: boolean }> = [];
    const t1 = await runAgentTurn({
      conversationId: 'conv-v11-loop',
      isFirstMessage: false,
      userMessage: 'ok place order Kung Fu model',
      history: [],
      state: basePending,
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: (e) => {
        if (e.type === 'confirmation_required') events1.push(e);
      },
    });
    expect(t1.assistantText).toBe('Shall I place your ₹818 order?');
    expect(t1.state.clarificationCount).toBe(1);
    expect(events1[0]?.stopAutoRepeat).toBe(false);

    const events2: Array<{ highlightConfirmButton?: boolean; stopAutoRepeat?: boolean }> = [];
    const t2 = await runAgentTurn({
      conversationId: 'conv-v11-loop',
      isFirstMessage: false,
      userMessage: 'blah blah garbled audio',
      history: [],
      state: t1.state,
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: (e) => {
        if (e.type === 'confirmation_required') events2.push(e);
      },
    });
    expect(t2.assistantText).toBe("I didn't catch that. Please say yes or no.");
    expect(t2.state.clarificationCount).toBe(2);
    expect(events2[0]?.highlightConfirmButton).toBe(true);

    const events3: Array<{ highlightConfirmButton?: boolean; stopAutoRepeat?: boolean }> = [];
    const t3 = await runAgentTurn({
      conversationId: 'conv-v11-loop',
      isFirstMessage: false,
      userMessage: 'still unclear transcript',
      history: [],
      state: t2.state,
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: (e) => {
        if (e.type === 'confirmation_required') events3.push(e);
      },
    });
    expect(t3.assistantText).toContain('Confirm Order button');
    expect(events3[0]?.highlightConfirmButton).toBe(true);
    expect(events3[0]?.stopAutoRepeat).toBe(true);
  });

  it('uses Gemini semantic classification fallback safely when deterministic route is ambiguous', async () => {
    const called: string[] = [];
    const mcp = createMockMcp((name) => {
      called.push(name);
      return {
        isError: false,
        data: { order_id: 'ord_sem_1', status: 'PLACED', total: 350 },
        rawText: JSON.stringify({ order_id: 'ord_sem_1', status: 'PLACED', total: 350 }),
      };
    });

    const approvingProvider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => ({ text: '', toolCalls: [] }),
      classifyJson: async () =>
        JSON.stringify({
          intent: 'APPROVE_EXISTING_ORDER',
          confidence: 0.94,
          language: 'en-IN',
          containsNegation: false,
          containsCondition: false,
          containsModification: false,
          needsClarification: false,
        }),
    };

    const res = await runAgentTurn({
      conversationId: 'conv-v11-sem',
      isFirstMessage: false,
      userMessage: 'yep send it through right away buddy',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_sem_1',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 350,
      },
      user: baseUser,
      provider: approvingProvider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(called).toEqual(['place_order']);
    expect(res.orderPlaced?.order_id).toBe('ord_sem_1');
  });

  it('respects pendingQuestionType so "Yes" after ASK_MODIFICATION does not place an order', async () => {
    const called: string[] = [];
    const mcp = createMockMcp((name) => {
      called.push(name);
      return { isError: false, data: {}, rawText: '{}' };
    });
    const provider: LlmProvider = {
      modelName: 'mock-gemini-test',
      generateTurn: async () => ({ text: '', toolCalls: [] }),
    };

    const res = await runAgentTurn({
      conversationId: 'conv-v11-ctx',
      isFirstMessage: false,
      userMessage: 'yes',
      history: [],
      state: {
        ...createEmptyConversationState(),
        txState: 'AWAITING_CONFIRMATION',
        pendingConfirmationId: 'cfm_ctx_1',
        pendingConfirmationExpiresAt: new Date(Date.now() + 60_000).toISOString(),
        pendingTotalRupees: 350,
        pendingQuestionType: 'ASK_MODIFICATION',
      },
      user: baseUser,
      provider,
      mcpClient: mcp,
      emit: () => {},
    });

    expect(called).toEqual([]);
    expect(res.assistantText).toBe('Sure — what would you like to change?');
  });
});
