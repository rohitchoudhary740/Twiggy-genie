import type { SpeechOutputLang } from './speech-language.js';
import type { SpeechProvider, SynthesizedSpeech } from './speech-provider.js';

export const DEFAULT_SARVAM_TTS_MODEL = 'bulbul:v2';
export const DEFAULT_SARVAM_TTS_VOICE = 'anushka';
export const DEFAULT_SARVAM_STT_MODEL = 'saarika:v2.5';

/**
 * Optional Sarvam AI Indian-voice TTS provider.
 * Activates only when SARVAM_API_KEY is configured in the server environment.
 * Keeps credentials strictly server-side.
 */
export class SarvamTtsProvider implements SpeechProvider {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly defaultVoice: string;

  constructor(params: { apiKey: string; model?: string; voice?: string }) {
    this.apiKey = params.apiKey;
    this.model = params.model?.trim() || DEFAULT_SARVAM_TTS_MODEL;
    this.defaultVoice = params.voice?.trim() || DEFAULT_SARVAM_TTS_VOICE;
  }

  public async synthesize(params: {
    text: string;
    lang: SpeechOutputLang;
    voice?: string;
  }): Promise<SynthesizedSpeech> {
    const voice = params.voice?.trim() || this.defaultVoice;
    const response = await fetch('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api-subscription-key': this.apiKey,
      },
      body: JSON.stringify({
        inputs: [params.text],
        target_language_code: params.lang,
        speaker: voice,
        model: this.model,
        pace: 1.0,
        enable_preprocessing: true,
      }),
    });

    if (!response.ok) {
      throw new Error(`Sarvam TTS failed with HTTP ${response.status}`);
    }

    const payload = (await response.json()) as { audios?: string[] };
    const b64 = payload.audios?.[0];
    if (!b64) {
      throw new Error('Sarvam TTS returned no audio payload.');
    }

    return {
      audio: Buffer.from(b64, 'base64'),
      mimeType: 'audio/wav',
      provider: 'sarvam',
      model: this.model,
      voice,
    };
  }
}

export interface SttTranscriptionResult {
  transcript: string;
  languageCode: string;
  provider: string;
  model: string;
}

/**
 * Optional Sarvam AI Indian-accent STT provider.
 * Activates only when SARVAM_API_KEY is configured in the server environment.
 */
export async function transcribeWithSarvam(params: {
  apiKey: string;
  audioBuffer: Buffer;
  mimeType: string;
  model?: string;
  languageCode?: string;
}): Promise<SttTranscriptionResult> {
  const model = params.model?.trim() || DEFAULT_SARVAM_STT_MODEL;
  const form = new FormData();
  const bytes = new Uint8Array(params.audioBuffer);
  const blob = new Blob([bytes], { type: params.mimeType || 'audio/webm' });
  form.append('file', blob, 'utterance.webm');
  form.append('model', model);
  if (params.languageCode) {
    form.append('language_code', params.languageCode);
  }

  const response = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST',
    headers: {
      'api-subscription-key': params.apiKey,
    },
    body: form,
  });

  if (!response.ok) {
    throw new Error(`Sarvam STT failed with HTTP ${response.status}`);
  }

  const payload = (await response.json()) as {
    transcript?: string;
    language_code?: string;
  };

  return {
    transcript: (payload.transcript ?? '').trim(),
    languageCode: payload.language_code ?? params.languageCode ?? 'unknown',
    provider: 'sarvam',
    model,
  };
}
