/**
 * Safe browser Web Speech API helper for voice ordering & read-aloud.
 * Never auto-submits financial orders and never plays unsolicited audio.
 */

export type SpeechLang = 'en-IN' | 'hi-IN';

interface MinimalSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

function getSpeechRecognitionCtor(): (new () => MinimalSpeechRecognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => MinimalSpeechRecognition;
    webkitSpeechRecognition?: new () => MinimalSpeechRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function startVoiceRecognition(params: {
  lang: SpeechLang;
  onTranscript: (text: string, isFinal: boolean) => void;
  onError: (message: string) => void;
  onEnd: () => void;
}): (() => void) | null {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    params.onError('Voice input is not supported in this browser. Please type your message.');
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = params.lang;
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    let transcript = '';
    let isFinal = false;
    for (let i = 0; i < event.results.length; i++) {
      const res = event.results[i];
      if (res?.[0]?.transcript) {
        transcript += res[0].transcript;
      }
      if (res?.isFinal) isFinal = true;
    }
    params.onTranscript(transcript.trim(), isFinal);
  };

  recognition.onerror = (event) => {
    if (event.error === 'not-allowed') {
      params.onError('Microphone permission was denied. Please allow microphone access to use voice.');
    } else if (event.error !== 'no-speech' && event.error !== 'aborted') {
      params.onError(`Voice recognition error (${event.error}). Please try again or type.`);
    }
  };

  recognition.onend = () => {
    params.onEnd();
  };

  try {
    recognition.start();
  } catch {
    params.onError('Could not start microphone. Please try again.');
    return null;
  }

  return () => {
    try {
      recognition.abort();
    } catch {
      // ignore
    }
  };
}

export function speakText(params: {
  text: string;
  lang?: SpeechLang;
  onStart?: () => void;
  onEnd?: () => void;
}): boolean {
  if (!isSpeechSynthesisSupported()) return false;
  try {
    window.speechSynthesis.cancel();
    // Strip simple markdown markers so speech sounds natural
    const clean = params.text.replace(/[*_`#]+/g, '').trim();
    if (!clean) return false;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = params.lang ?? 'en-IN';
    utterance.rate = 1.0;
    utterance.onstart = () => params.onStart?.();
    utterance.onend = () => params.onEnd?.();
    utterance.onerror = () => params.onEnd?.();
    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    return false;
  }
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}
