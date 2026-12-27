import { GoogleGenAI } from '@google/genai';
import { pcmToWavBuffer } from './speech-normalizer.js';
import {
  DEFAULT_GEMINI_TTS_MODEL,
  DEFAULT_GEMINI_TTS_VOICE,
  type SpeechProvider,
  type SynthesizedSpeech,
} from './speech-provider.js';
import type { SpeechOutputLang } from './speech-language.js';

/**
 * Gemini TTS SpeechProvider using the official Google Gen AI SDK.
 * Preferred voice: Kore (warm, calm, natural Indian female delivery).
 * Converts raw L16 PCM into a valid RIFF/WAV buffer before returning.
 */
export class GeminiTtsProvider implements SpeechProvider {
  private readonly client: GoogleGenAI;
  private readonly model: string;
  private readonly defaultVoice: string;

  constructor(params: { apiKey: string; model?: string; voice?: string }) {
    this.client = new GoogleGenAI({ apiKey: params.apiKey });
    this.model = params.model?.trim() || DEFAULT_GEMINI_TTS_MODEL;
    this.defaultVoice = params.voice?.trim() || DEFAULT_GEMINI_TTS_VOICE;
  }

  public async synthesize(params: {
    text: string;
    lang: SpeechOutputLang;
    voice?: string;
  }): Promise<SynthesizedSpeech> {
    const voice = params.voice?.trim() || this.defaultVoice;
    const stylePrefix =
      params.lang === 'hi-IN'
        ? 'Speak naturally in a warm, calm, friendly Indian female voice in Hindi/Hinglish: '
        : 'Speak naturally in a warm, calm, friendly Indian female voice: ';

    const res = await this.client.models.generateContent({
      model: this.model,
      contents: `${stylePrefix}${params.text}`,
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voice,
            },
          },
        },
      },
    });

    const parts = res.candidates?.[0]?.content?.parts ?? [];
    const audioPart = parts.find(
      (p) => (p as { inlineData?: { data?: string; mimeType?: string } }).inlineData?.data,
    ) as { inlineData?: { data?: string; mimeType?: string } } | undefined;

    const b64 = audioPart?.inlineData?.data;
    const mime = audioPart?.inlineData?.mimeType ?? 'audio/L16;rate=24000';
    if (!b64) {
      throw new Error('Gemini TTS returned no audio data.');
    }

    const rawBuffer = Buffer.from(b64, 'base64');
    if (mime.toLowerCase().includes('mpeg') || mime.toLowerCase().includes('mp3')) {
      return { audio: rawBuffer, mimeType: 'audio/mpeg', provider: 'gemini', model: this.model, voice };
    }

    const rateMatch = mime.match(/rate=(\d+)/i);
    const sampleRate = rateMatch?.[1] ? Number(rateMatch[1]) : 24000;
    const wav = mime.toLowerCase().includes('wav')
      ? rawBuffer
      : pcmToWavBuffer({ pcm: rawBuffer, sampleRate, channels: 1, bitsPerSample: 16 });

    return { audio: wav, mimeType: 'audio/wav', provider: 'gemini', model: this.model, voice };
  }
}
