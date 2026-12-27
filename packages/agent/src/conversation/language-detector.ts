/**
 * Accurate utterance-level language detector for English, Hindi (Devanagari), and Hinglish.
 * Indian food names (dosa, paneer, idli, roti, chole, biryani, samosa) are treated as
 * language-neutral entities so "Order a dosa" ALWAYS detects en-IN.
 */

export type ConversationLanguage = 'en-IN' | 'hi-IN';

const HINDI_ROMAN_MARKERS =
  /\b(mujhe|mujhko|mera|meri|mere|mera|aap|aapka|aapke|tum|tumhe|bhai|yaar|kuch|accha|acha|badhiya|chalega|chahiye|chahie|bhook|bhookh|khana|khaana|khani|peena|manga|mangwa|kar|karo|karna|kardo|dikha|dikhao|bata|batao|bhej|hata|badal|badlo|andar|rupaye|rupye|jaldi|kitna|kitne|hai|hain|nahi|nahin|haan|ha|ruko|theek|thik|abhi|wala|wale|wali|kya|isme|ismein|thoda|kam|zyada|pehle|doosra|dusra|pehla|kal|wahi)\b/i;

const SHORT_NEUTRAL_REPLIES =
  /^(yes|yep|yeah|no|nope|ok|okay|sure|confirm|confirmed|cancel|stop|wait|first|second|third|last|1st|2nd|3rd|approve|proceed|thanks|thank you)[.!,\s]*$/i;

const EXPLICIT_HINDI_SHORT =
  /^(haan|ha|ji|ji haan|nahi|nahin|theek hai|thik hai|kar do|order kar do|ruko|ruk jao|mat karo)[.!,\s]*$/i;

export function detectConversationLanguage(params: {
  text: string;
  previousLanguage?: ConversationLanguage;
  preference?: 'auto' | 'en' | 'hi';
}): ConversationLanguage {
  if (params.preference === 'hi') return 'hi-IN';
  if (params.preference === 'en') return 'en-IN';

  const trimmed = params.text.trim();
  if (!trimmed) return params.previousLanguage ?? 'en-IN';

  // Devanagari script -> Hindi
  if (/[\u0900-\u097F]/u.test(trimmed)) {
    return 'hi-IN';
  }

  // Explicitly Hindi short confirmations/rejections
  if (EXPLICIT_HINDI_SHORT.test(trimmed)) {
    return 'hi-IN';
  }

  // Short ambiguous replies preserve previous reliable conversation language
  if (SHORT_NEUTRAL_REPLIES.test(trimmed)) {
    return params.previousLanguage ?? 'en-IN';
  }

  // Roman Hindi / Hinglish markers (note: NO food names like dosa/paneer/idli/roti!)
  if (HINDI_ROMAN_MARKERS.test(trimmed)) {
    return 'hi-IN';
  }

  // Default: complete English sentence immediately switches to en-IN (even after Hindi!)
  return 'en-IN';
}
