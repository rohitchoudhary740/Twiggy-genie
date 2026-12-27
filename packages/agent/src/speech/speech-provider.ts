import type { SpeechOutputLang } from './speech-language.js';

export interface SynthesizedSpeech {
  audio: Buffer;
  mimeType: 'audio/wav' | 'audio/mpeg';
  provider: string;
  model: string;
  voice: string;
}

export interface SpeechProvider {
  synthesize(params: {
    text: string;
    lang: SpeechOutputLang;
    voice?: string;
  }): Promise<SynthesizedSpeech>;
}

export const DEFAULT_GEMINI_TTS_MODEL = 'gemini-2.5-flash-preview-tts';
export const DEFAULT_GEMINI_TTS_VOICE = 'Kore';
