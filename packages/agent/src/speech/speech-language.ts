export type SpeechOutputLang = 'hi-IN' | 'en-IN';

export function detectSpokenLanguage(
  text: string,
  preference: 'auto' | 'hi' | 'en' = 'auto',
): SpeechOutputLang {
  if (preference === 'hi') return 'hi-IN';
  if (preference === 'en') return 'en-IN';
  if (/[\u0900-\u097F]/u.test(text)) return 'hi-IN';
  if (
    /\b(bhai|kar do|kuch|accha|acha|dikha|manga|mangwa|rupaye|aapka|aapke|maine|hai|hain|kya|nahi|haan|ruko|bhook|order kar)\b/i.test(
      text,
    )
  ) {
    return 'hi-IN';
  }
  return 'en-IN';
}

/**
 * Normalizes assistant text into natural spoken text for Indian female TTS delivery.
 * Strips markdown, raw JSON, internal IDs, and expands rupee / ETA units cleanly.
 */
export function normalizeTextForSpeech(text: string, lang: SpeechOutputLang): string {
  let out = text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[*_`#>~]+/g, '')
    .replace(/\b(cfm|ord|cmy)[a-z0-9_-]{6,}\b/gi, '')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (lang === 'hi-IN') {
    out = out
      .replace(/₹\s*(\d+)/g, '$1 रुपये')
      .replace(/\b(\d+)\s*(?:min|mins|minutes)\b/gi, '$1 मिनट')
      .replace(/\bOrder ID:\s*/gi, '');
  } else {
    out = out
      .replace(/₹\s*(\d+)/g, '$1 rupees')
      .replace(/\b(\d+)\s*(?:min|mins)\b/gi, '$1 minutes');
  }

  return out.slice(0, 600).trim();
}
