import type { ConversationState } from './types.js';

export type ApprovalRoute = 'APPROVE' | 'REJECT' | 'MODIFY' | 'QUESTION' | 'AMBIGUOUS';

export type ApprovalSignal =
  | 'REJECT_OR_CANCEL'
  | 'MODIFY_NOT_APPROVE'
  | 'EXPLICIT_CONFIRM'
  | 'NONE';

const REJECT_PATTERNS = [
  /\b(no|nope|nah|wait|stop|hold on|pause|cancel|nevermind|never mind|don't|dont|do not|not yet|not now|change it)\b/i,
  /\b(nahi|nahin|ruko|ruk jao|mat karo|mat karna|band karo|cancel kar do|rehne do)\b/i,
  /(नहीं|मत करो|मत करना|रुक जाओ|रुको|कैंसल)/u,
];

const MODIFY_PATTERNS = [
  /\b(but|however|instead|make it|change|add|remove|swap|replace|less spicy|more spicy|actually|only|extra|another|quantity|qty)\b/i,
  /\b(par|lekin|badal|badlo|do kar do|ek kar do|ek aur|kam spicy|zyada spicy|hata do|aur)\b/i,
  /(लेकिन|पर|बदल|एक और|दो कर दो)/u,
];

const CONDITIONAL_OR_QUOTE_PATTERNS = [
  /\b(if|unless|when|suppose|what if|what happens|earlier|would|could you|can you|should i)\b/i,
  /["""'']/u,
];

const QUESTION_PATTERNS = [
  /\?\s*$/,
  /^(what|why|how|when|where|who|which|is|are|does|do|can|could|will|tell me|show me|check)\b/i,
  /\b(kya|kitna|kitne|kaise|hai kya)\b/i,
];

const AMBIGUOUS_SET = new Set([
  'ok',
  'okay',
  'k',
  'hmm',
  'hm',
  'maybe',
  'alright',
  'fine',
  'sure',
  'theek hai',
  'thik hai',
]);

// Safe tokens that may appear inside an explicit approval utterance (after safety checks pass)
const APPROVAL_TOKENS = new Set([
  'yes',
  'yep',
  'yeah',
  'yup',
  'please',
  'kindly',
  'now',
  'right',
  'absolutely',
  'definitely',
  'surely',
  'for',
  'me',
  'you',
  'can',
  'go',
  'ahead',
  'and',
  'to',
  'i',
  'confirm',
  'confirmed',
  'approve',
  'approved',
  'place',
  'order',
  'proceed',
  'the',
  'my',
  'this',
  'it',
  'high',
  'value',
  'thats',
  'that',
  'is',
  'correct',
  'looks',
  'good',
  'haan',
  'ha',
  'ji',
  'bhai',
  'yaar',
  'theek',
  'thik',
  'hai',
  'kar',
  'do',
  'de',
  'laga',
  'manga',
  'bhej',
  'हाँ',
  'हां',
  'कर',
  'दो',
  'ऑर्डर',
  'जी',
]);

// Strong intent tokens — at least one MUST appear for APPROVE
const STRONG_APPROVAL_TOKENS = new Set([
  'yes',
  'confirm',
  'confirmed',
  'approve',
  'approved',
  'place',
  'order',
  'proceed',
  'manga',
  'kar',
  'haan',
  'ha',
  'हाँ',
  'हां',
  'ऑर्डर',
]);

function normalizeForApproval(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/['’‘“”"]/g, '')
    .replace(/[-_]/g, ' ')
    .replace(/[.,!;:()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapseRepeats(tokens: string[]): string[] {
  const out: string[] = [];
  for (const t of tokens) {
    if (out.length === 0 || out[out.length - 1] !== t) {
      out.push(t);
    }
  }
  return out;
}

// Imperfect speech-transcript phrases that unambiguously mean "place/confirm the pending order"
// ONLY evaluated AFTER reject/question/modify/conditional guards pass.
const IMPERFECT_APPROVAL_PATTERNS = [
  /^(?:ok\s+|okay\s+)?(?:please\s+)?make\s+(?:the\s+|my\s+)?order(?:\s+confirm(?:\s+(?:the\s+|my\s+)?order)?)?$/,
  /^(?:yes\s+)*(?:please\s+)?(?:you\s+can\s+)?(?:go\s+ahead\s+(?:and\s+)?)?(?:place|confirm|approve|proceed)(?:\s+(?:with\s+)?)?(?:the\s+|my\s+)?(?:order|it)?$/,
  /^do\s+it(?:\s+please)?$/,
  /^(?:please\s+)?order\s+it(?:\s+for\s+me)?$/,
  /^(?:go\s+ahead|looks\s+good|thats\s+correct|that\s+is\s+correct)(?:\s+(?:and\s+)?(?:place|confirm|order)\s*(?:it)?)?$/,
  /^(?:haan|ha|ji)?\s*(?:bhai\s+|yaar\s+)?(?:ab\s+)?(?:order\s+)?(?:laga|kar|bhej|manga)\s*(?:do|de)(?:\s+na)?$/,
];

/**
 * Builds progressive, non-repetitive clarification copy to prevent infinite loops.
 * Step 0 -> single clear question ("Shall I place your ₹818 order?")
 * Step 1 -> simplified retry ("I didn't catch that. Please say yes or no.")
 * Step 2+ -> stop auto-repeating and direct user to the prominent Confirm Order button.
 */
export function buildOrderClarificationPrompt(params: {
  totalRupees: number;
  clarificationCount: number;
  language?: 'en-IN' | 'hi-IN';
  requiresHighValue?: boolean;
}): {
  displayText: string;
  spokenText: string;
  highlightConfirmButton: boolean;
  stopAutoRepeat: boolean;
  nextCount: number;
} {
  const isHi = params.language === 'hi-IN';
  const total = params.totalRupees;
  const count = params.clarificationCount;

  if (count <= 0) {
    const displayText = params.requiresHighValue
      ? `This order totals ₹${total}. Please give one more explicit confirmation to place it.`
      : isHi
        ? `क्या मैं आपका ₹${total} का ऑर्डर लगा दूँ?`
        : `Shall I place your ₹${total} order?`;
    const spokenText = params.requiresHighValue
      ? isHi
        ? `कुल ${total} रुपये हैं। कृपया एक बार और कन्फ़र्म करें।`
        : `This order is ${total} rupees. Please confirm once more to place it.`
      : isHi
        ? `क्या मैं ${total} रुपये का ऑर्डर कर दूँ?`
        : `Shall I place your ${total} rupee order?`;
    return { displayText, spokenText, highlightConfirmButton: false, stopAutoRepeat: false, nextCount: 1 };
  }

  if (count === 1) {
    const displayText = isHi
      ? 'माफ़ कीजिए, ठीक से समझ नहीं आया। कृपया हाँ या नहीं बोलें।'
      : "I didn't catch that. Please say yes or no.";
    return {
      displayText,
      spokenText: displayText,
      highlightConfirmButton: true,
      stopAutoRepeat: false,
      nextCount: 2,
    };
  }

  const displayText = isHi
    ? `ऑर्डर पूरा करने के लिए नीचे Confirm Order बटन दबाएँ (₹${total})।`
    : `Please tap the Confirm Order button below to place your ₹${total} order.`;
  const spokenText = isHi
    ? 'कृपया स्क्रीन पर कन्फ़र्म ऑर्डर बटन दबाएँ।'
    : 'Please tap Confirm Order on your screen.';
  return {
    displayText,
    spokenText,
    highlightConfirmButton: true,
    stopAutoRepeat: true,
    nextCount: count + 1,
  };
}

/**
 * Conservative, robust 5-way deterministic Confirmation Router.
 * Uses negation/question/modify/conditional guards FIRST, then token-based & imperfect-speech approval.
 * Handles speech repetition ("yes yes please the order"), "make order confirm order", "place order",
 * Hindi Devanagari, and Hinglish without risking false positives.
 */
export function routeConfirmationMessage(text: string): ApprovalRoute {
  const trimmed = text.trim();
  if (!trimmed) return 'AMBIGUOUS';

  // Safety priority: reject / cancel / stop always win first
  if (REJECT_PATTERNS.some((p) => p.test(trimmed))) {
    return 'REJECT';
  }

  // Imperfect speech "do it" / "do it please" without a question mark must NOT hit /^do\b/ QUESTION_PATTERNS
  const norm = normalizeForApproval(trimmed);
  if (!/\?\s*$/.test(trimmed) && /^do\s+it(?:\s+please)?$/.test(norm)) {
    return 'APPROVE';
  }

  // Questions never approve
  if (QUESTION_PATTERNS.some((p) => p.test(trimmed))) {
    return 'QUESTION';
  }

  // Mixed modification + yes ("yes but make it two", "haan par ek aur add karo") -> MODIFY
  if (MODIFY_PATTERNS.some((p) => p.test(trimmed))) {
    return 'MODIFY';
  }

  // Conditional or quoted hypothetical statements never approve
  if (CONDITIONAL_OR_QUOTE_PATTERNS.some((p) => p.test(trimmed))) {
    return 'AMBIGUOUS';
  }

  // Bare ambiguous acknowledgements ask for explicit confirmation
  if (AMBIGUOUS_SET.has(norm)) {
    return 'AMBIGUOUS';
  }

  // Check imperfect speech-transcript approval patterns first
  if (IMPERFECT_APPROVAL_PATTERNS.some((p) => p.test(norm))) {
    return 'APPROVE';
  }

  // Handle "yes you can order" / "yes yes please the order" / "yes confirm order" / "place order" / "order laga do" / "manga do"
  const rawTokens = norm.split(' ').filter(Boolean);
  const tokens = collapseRepeats(rawTokens);

  if (
    tokens.length > 0 &&
    tokens.length <= 8 &&
    tokens.every((t) => APPROVAL_TOKENS.has(t)) &&
    tokens.some((t) => STRONG_APPROVAL_TOKENS.has(t))
  ) {
    // Reject bare "order" / "the order" / "my order" without an approval/action word
    if (norm === 'order' || norm === 'the order' || norm === 'my order') {
      return 'AMBIGUOUS';
    }
    return 'APPROVE';
  }

  return 'AMBIGUOUS';
}

export function classifyApprovalMessage(text: string): ApprovalSignal {
  const route = routeConfirmationMessage(text);
  if (route === 'REJECT') return 'REJECT_OR_CANCEL';
  if (route === 'MODIFY') return 'MODIFY_NOT_APPROVE';
  if (route === 'APPROVE') return 'EXPLICIT_CONFIRM';
  return 'NONE';
}

export function isConfirmationExpired(expiresAtIso: string | null): boolean {
  if (!expiresAtIso) return true;
  const ts = Date.parse(expiresAtIso);
  if (!Number.isFinite(ts)) return true;
  return ts <= Date.now();
}

export function invalidatePendingApproval(state: ConversationState): ConversationState {
  return {
    ...state,
    pendingConfirmationId: null,
    pendingConfirmationExpiresAt: null,
    pendingTotalRupees: null,
    requiresHighValueApproval: false,
    normalApprovedAt: null,
    highValueApprovedAt: null,
    pendingQuestionType: null,
    pendingAction: null,
    pendingPreviewId: null,
    pendingCartVersion: null,
    lastAssistantQuestion: null,
    clarificationCount: 0,
    lastClarificationReason: null,
    txState: state.activeCartVersion ? 'CART_ACTIVE' : 'IDLE',
  };
}

export function resolveDishOrdinalReference(
  text: string,
  recommendedIds: readonly string[],
): string | null {
  if (recommendedIds.length === 0) return null;
  const lower = text.toLowerCase();
  if (/\b(first|1st|pehla|pehle|first one|first wala)\b/.test(lower)) {
    return recommendedIds[0] ?? null;
  }
  if (/\b(second|2nd|doosra|dusra|second one|second wala)\b/.test(lower)) {
    return recommendedIds[1] ?? null;
  }
  if (/\b(third|3rd|teesra|tisra|third one|third wala)\b/.test(lower)) {
    return recommendedIds[2] ?? null;
  }
  if (/\b(last|last one|last wala|aakhiri|akhiri)\b/.test(lower)) {
    return recommendedIds[recommendedIds.length - 1] ?? null;
  }
  return null;
}

export function checkPlaceOrderAuthorization(
  state: ConversationState,
):
  | { allowed: true; confirmationId: string; highValueAcknowledged: boolean }
  | {
      allowed: false;
      code: string;
      reason: string;
      requiredLevel?: 'normal' | 'high_value';
    } {
  if (!state.pendingConfirmationId) {
    return {
      allowed: false,
      code: 'CONFIRMATION_REQUIRED',
      reason: 'Ready when you are — let me prepare a preview of your order first.',
    };
  }
  if (isConfirmationExpired(state.pendingConfirmationExpiresAt)) {
    return {
      allowed: false,
      code: 'CONFIRMATION_EXPIRED',
      reason: 'Your previous order preview expired. Let me refresh the preview so you can confirm.',
    };
  }
  if (!state.normalApprovedAt) {
    return {
      allowed: false,
      code: 'CONFIRMATION_REQUIRED',
      reason: 'Everything looks ready. Shall I place your order?',
      requiredLevel: 'normal',
    };
  }
  if (state.requiresHighValueApproval && !state.highValueApprovedAt) {
    return {
      allowed: false,
      code: 'ADDITIONAL_CONFIRMATION_REQUIRED',
      reason: `This order totals ₹${state.pendingTotalRupees ?? ''}, which is above ₹2,000. Please give one more explicit confirmation to place it.`,
      requiredLevel: 'high_value',
    };
  }

  return {
    allowed: true,
    confirmationId: state.pendingConfirmationId,
    highValueAcknowledged: state.requiresHighValueApproval && Boolean(state.highValueApprovedAt),
  };
}

export function generateConversationTitle(firstMessage: string): string {
  const cleaned = firstMessage.trim().replace(/\s+/g, ' ');
  if (!cleaned) return 'New craving';
  const words = cleaned.split(' ').slice(0, 6).join(' ');
  const capped = words.length > 42 ? `${words.slice(0, 39)}...` : words;
  return capped.charAt(0).toUpperCase() + capped.slice(1);
}
