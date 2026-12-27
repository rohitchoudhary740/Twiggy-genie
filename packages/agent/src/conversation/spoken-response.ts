import type { ConversationLanguage } from './language-detector.js';

export interface SpokenResponseInput {
  language: ConversationLanguage;
  displayText: string;
  recommendations: Array<Record<string, unknown>>;
  orderPreview: Record<string, unknown> | null;
  orderPlaced: Record<string, unknown> | null;
  orderFailed?: boolean;
  userName?: string;
  userMessage?: string;
}

/**
 * Generates a SHORT, natural, human-like spoken summary (5-25 words).
 * Never sends full rendered Markdown, ratings, long lists of prices, tool traces,
 * confirmation IDs, or order IDs into automatic TTS!
 */
export function buildSpokenResponse(input: SpokenResponseInput): string {
  const { language, recommendations, orderPreview, orderPlaced, orderFailed } = input;
  const isHi = language === 'hi-IN';
  const firstName = input.userName?.trim().split(/\s+/)[0] || '';
  const msg = (input.userMessage ?? '').trim().toLowerCase();

  // 1. Verified order placed
  if (orderPlaced && typeof orderPlaced.order_id === 'string') {
    const etaObj = (orderPlaced.eta ?? {}) as Record<string, unknown>;
    const etaMin = etaObj.estimated_delivery_minutes;
    const total = orderPlaced.total;
    if (isHi) {
      return `आपका ऑर्डर हो गया है! कुल ${total} रुपये${etaMin ? `, करीब ${etaMin} मिनट में आ जाएगा` : ''}।`;
    }
    return `Your order is placed for ${total} rupees${etaMin ? `, arriving in about ${etaMin} minutes` : ''}.`;
  }

  // 2. Order failed (never announce success!)
  if (orderFailed) {
    return isHi
      ? 'माफ़ कीजिए, ऑर्डर नहीं हो पाया। आपका कार्ट सुरक्षित है।'
      : "Sorry, I couldn't place your order. Your cart is safe.";
  }

  // 3. Order preview awaiting confirmation
  if (orderPreview) {
    const total = orderPreview.total ?? '';
    const etaObj = (orderPreview.eta ?? {}) as Record<string, unknown>;
    const etaMin = etaObj.estimated_delivery_minutes;
    const items = Array.isArray(orderPreview.items)
      ? (orderPreview.items as Array<Record<string, unknown>>)
      : [];
    const firstDish = items[0]?.name ? String(items[0].name).replace(/\(.*?\)/g, '').trim() : '';

    if (isHi) {
      return firstDish
        ? `मैंने ${firstDish} चुना है। कुल ${total} रुपये${etaMin ? `, करीब ${etaMin} मिनट` : ''}। ऑर्डर कर दूँ?`
        : `कुल ${total} रुपये हैं${etaMin ? `, करीब ${etaMin} मिनट` : ''}। ऑर्डर कर दूँ?`;
    }
    return firstDish
      ? `I picked ${firstDish} for ${total} rupees${etaMin ? `, around ${etaMin} minutes` : ''}. Shall I order it?`
      : `Your total is ${total} rupees${etaMin ? `, around ${etaMin} minutes` : ''}. Shall I place the order?`;
  }

  // 4. Short greetings
  if (/^(hi|hello|hey|namaste|hare krishna|good morning|good afternoon|good evening)\b/i.test(msg)) {
    if (isHi) {
      return firstName
        ? `नमस्ते ${firstName}! आज क्या खाने का मन है?`
        : 'नमस्ते! आज क्या खाने का मन है?';
    }
    return firstName
      ? `Hey ${firstName}! What would you like to eat today?`
      : 'Hi! What would you like to eat today?';
  }

  // 5. Recommendations — speak ONLY top 1-2 dish names, never ratings or long lists!
  if (recommendations.length > 0) {
    const topNames = recommendations
      .slice(0, 2)
      .map((r) => String(r.name ?? '').replace(/\(.*?\)/g, '').trim())
      .filter(Boolean);
    if (topNames.length === 2) {
      return isHi
        ? `आपको ${topNames[0]} पसंद आएगा या ${topNames[1]}?`
        : `Would you like ${topNames[0]} or ${topNames[1]}?`;
    }
    if (topNames.length === 1) {
      const price = recommendations[0].price;
      return isHi
        ? `मुझे ${topNames[0]} मिला है${price ? `, ${price} रुपये का` : ''}। ऑर्डर कर दूँ?`
        : `I found ${topNames[0]}${price ? ` for ${price} rupees` : ''}. Shall I add it?`;
    }
  }

  // 6. Fallback: extract ONLY the first concise sentence (max 140 chars), strip Markdown & IDs
  const clean = input.displayText
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[*_`#>~]+/g, '')
    .replace(/\b(cfm|ord|cmy)[a-z0-9_-]{6,}\b/gi, '')
    .replace(/\([^)]*rating[^)]*\)/gi, '')
    .replace(/₹\s*(\d+)/g, isHi ? '$1 रुपये' : '$1 rupees')
    .replace(/\s+/g, ' ')
    .trim();

  const firstSentence = clean.split(/(?<=[.?!।])\s+/)[0] ?? clean;
  return firstSentence.length > 140 ? `${firstSentence.slice(0, 137)}...` : firstSentence;
}
