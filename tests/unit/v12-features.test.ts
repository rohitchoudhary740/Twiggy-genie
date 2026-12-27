import { describe, expect, it } from 'vitest';
import {
  buildRecommendationExplanation,
  negotiateConstraints,
  type NegotiationCandidate,
} from '@twiggy/safety';
import {
  computeTimeRelevanceBoost,
  createEmptyConversationState,
  getAsiaKolkataTimeContext,
  runAgentTurn,
  type LlmProvider,
  type McpToolClient,
} from '@twiggy/agent';

describe('V12 Final Competition Release Features', () => {
  it('propagates explicit budget into get_menu and filters over-budget recommendations (regression for #20 & #34)', async () => {
    const capturedCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
    const mockMcp: McpToolClient = {
      listTools: async () => [],
      close: async () => {},
      callTool: async (name, args) => {
        capturedCalls.push({ name, args });
        if (name === 'get_menu') {
          return {
            isError: false,
            rawText: '{}',
            data: {
              restaurant: { id: 'R010', name: 'Coastal Kitchen', cuisine: 'Coastal' },
              dishes: [
                { id: 'D1982', name: 'Veg Thali (Coastal) (Combo)', price: 706, eligible: true },
                { id: 'D0831', name: 'Idli Sambar', price: 184, eligible: true },
                { id: 'D0901', name: 'Gulab Jamun', price: 120, eligible: true },
              ],
            },
          };
        }
        return { isError: false, rawText: '{}', data: {} };
      },
    };

    let turn = 0;
    const provider: LlmProvider = {
      modelName: 'mock-gemini',
      generateTurn: async () => {
        turn++;
        if (turn === 1) {
          return {
            text: '',
            // Deliberately omits max_price (exact root cause of #20 & #34!)
            toolCalls: [{ name: 'get_menu', args: { restaurant_id: 'R010' } }],
          };
        }
        return { text: 'Here is a dessert within ₹150: Gulab Jamun (₹120).', toolCalls: [] };
      },
    };

    const res = await runAgentTurn({
      conversationId: 'conv-budget-fix',
      isFirstMessage: true,
      userMessage: 'a dessert under 150',
      history: [],
      state: createEmptyConversationState(),
      user: {
        name: 'Test User',
        city: 'Bengaluru',
        diet: 'veg',
        allergens: [],
        defaultBudget: 500,
      },
      provider,
      mcpClient: mockMcp,
      emit: () => {},
    });

    expect(capturedCalls[0]).toEqual({
      name: 'get_menu',
      args: { restaurant_id: 'R010', max_price: 150 },
    });
    expect(res.recommendations).toHaveLength(1);
    expect(res.recommendations[0].id).toBe('D0901');
    expect(res.recommendations[0].price).toBe(120);
  });

  it('negotiates nearest safe alternatives without ever relaxing diet, allergens, or open status', () => {
    const candidates: NegotiationCandidate[] = [
      {
        dish: {
          id: 'D1',
          restaurantId: 'R1',
          name: 'Jain Cheese Pizza',
          vegType: 'veg',
          jainFriendly: true,
          spiceLevel: 1,
          allergens: ['dairy'],
          pricePaise: 12500, // ₹125 (₹25 over ₹100)
          prepMinutes: 10,
          rating: 4.5,
        },
        restaurantName: 'Pure Jain Crust',
        cuisine: 'Italian',
        etaMinutes: 18, // 8 min over 10 min
        isOpen: true,
      },
      {
        dish: {
          id: 'D2',
          restaurantId: 'R2',
          name: 'Peanut Pizza',
          vegType: 'veg',
          jainFriendly: true,
          spiceLevel: 1,
          allergens: ['peanut'],
          pricePaise: 9000,
          prepMinutes: 5,
          rating: 4.8,
        },
        restaurantName: 'Nutty Pizza',
        cuisine: 'Italian',
        etaMinutes: 8,
        isOpen: true,
      },
      {
        dish: {
          id: 'D3',
          restaurantId: 'R3',
          name: 'Chicken Pizza',
          vegType: 'nonveg',
          jainFriendly: false,
          spiceLevel: 2,
          allergens: [],
          pricePaise: 9000,
          prepMinutes: 8,
          rating: 4.9,
        },
        restaurantName: 'Nonveg Hub',
        cuisine: 'Italian',
        etaMinutes: 8,
        isOpen: true,
      },
      {
        dish: {
          id: 'D4',
          restaurantId: 'R4',
          name: 'Closed Jain Pizza',
          vegType: 'veg',
          jainFriendly: true,
          spiceLevel: 1,
          allergens: [],
          pricePaise: 9000,
          prepMinutes: 8,
          rating: 4.9,
        },
        restaurantName: 'Closed Place',
        cuisine: 'Italian',
        etaMinutes: 8,
        isOpen: false,
      },
    ];

    const result = negotiateConstraints(candidates, {
      diet: 'jain',
      allergens: ['peanut'],
      maxBudgetPaise: 10000,
      maxEtaMinutes: 10,
      preferredCuisine: 'Italian',
    });

    expect(result.exactMatchCount).toBe(0);
    expect(result.hardFilteredCount).toBe(1);
    expect(result.alternatives.map((a) => a.dishId)).toEqual(['D1']);
    expect(result.alternatives[0].budgetOverrunRupees).toBe(25);
    expect(result.alternatives[0].etaOverrunMinutes).toBe(8);
    expect(result.alternatives[0].compromiseSummary).toContain('₹25 above budget');
  });

  it('builds grounded "Why Genie picked this" explanations with real stats', () => {
    const exp = buildRecommendationExplanation(
      {
        diet: 'veg',
        allergens: ['peanut'],
        priceRupees: 272,
        maxBudgetRupees: 300,
        etaMinutes: 20,
        maxEtaMinutes: 30,
        rating: 4.7,
        avgEligibleRating: 4.2,
        spiceLevel: 2,
        preferredSpice: 2,
        cuisine: 'South Indian',
        frequentCuisines: ['South Indian'],
      },
      {
        evaluated: 100,
        dietCompatible: 60,
        allergenCompatible: 52,
        withinBudget: 24,
        withinEta: 18,
        finalEligible: 12,
      },
    );

    expect(exp.title).toBe('Why Genie picked this');
    expect(exp.reasons).toContain('Matches your veg preference.');
    expect(exp.reasons).toContain('No peanut listed in the catalogue.');
    expect(exp.reasons).toContain('₹28 below your ₹300 budget.');
    expect(exp.reasons).toContain('Frequently ordered cuisine (South Indian).');
    expect(exp.stats?.finalEligible).toBe(12);
  });

  it('computes Asia/Kolkata meal periods accurately using an injectable clock', () => {
    // 08:30 IST = 03:00 UTC
    const morning = getAsiaKolkataTimeContext(new Date('2026-12-27T03:00:00Z'));
    expect(morning.period).toBe('morning');
    expect(morning.label).toBe('Breakfast');
    expect(computeTimeRelevanceBoost('Masala Dosa', morning)).toBeGreaterThan(0);

    // 13:30 IST = 08:00 UTC
    const afternoon = getAsiaKolkataTimeContext(new Date('2026-12-27T08:00:00Z'));
    expect(afternoon.period).toBe('afternoon');
    expect(afternoon.label).toBe('Lunch');

    // 17:30 IST = 12:00 UTC
    const evening = getAsiaKolkataTimeContext(new Date('2026-12-27T12:00:00Z'));
    expect(evening.period).toBe('evening');
    expect(evening.label).toBe('Evening Snacks');

    // 20:30 IST = 15:00 UTC
    const night = getAsiaKolkataTimeContext(new Date('2026-12-27T15:00:00Z'));
    expect(night.period).toBe('night');
    expect(night.label).toBe('Dinner');

    // 01:30 IST = 20:00 UTC previous day
    const lateNight = getAsiaKolkataTimeContext(new Date('2026-12-26T20:00:00Z'));
    expect(lateNight.period).toBe('late_night');
    expect(lateNight.label).toBe('Late Night');
  });
});
