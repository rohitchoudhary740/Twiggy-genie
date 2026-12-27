import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  startVoiceRecognition,
  stopSpeaking,
  type SpeechLang,
} from '../components/GenieSpeech.ts';

export type VoiceConversationState =
  | 'IDLE'
  | 'LISTENING'
  | 'TRANSCRIBING'
  | 'SUBMITTING'
  | 'PROCESSING'
  | 'SPEAKING';

// Hold active utterance at module level so browsers do not GC it mid-playback
let activeUtteranceRef: SpeechSynthesisUtterance | null = null;

const FEMALE_VOICE_HINTS =
  /\b(zira|heera|swara|neerja|kalpana|priya|kavya|veena|lekha|aditi|raveena|samantha|victoria|karen|moira|tessa|fiona|female|kore|leda|aoede|google हिन्दी)\b/i;

function getPreferredBrowserVoiceName(lang: SpeechLang): string | null {
  try {
    return localStorage.getItem(lang === 'hi-IN' ? 'twiggy_voice_hi' : 'twiggy_voice_en');
  } catch {
    return null;
  }
}

function pickBestVoice(lang: SpeechLang): SpeechSynthesisVoice | null {
  if (!isSpeechSynthesisSupported()) return null;
  const voices = window.speechSynthesis.getVoices();
  if (voices.length === 0) return null;

  // Respect explicit user-selected voice from Settings first
  const preferredName = getPreferredBrowserVoiceName(lang);
  if (preferredName) {
    const exact = voices.find((v) => v.name === preferredName);
    if (exact) return exact;
  }

  const prefix = lang.split('-')[0].toLowerCase();
  const sameLocale = voices.filter((v) => v.lang.toLowerCase() === lang.toLowerCase());
  const sameLang = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));

  // Prefer verified female voices matching the exact locale, then language, then any Indian/female voice
  return (
    sameLocale.find((v) => FEMALE_VOICE_HINTS.test(v.name)) ??
    sameLang.find((v) => FEMALE_VOICE_HINTS.test(v.name)) ??
    voices.find((v) => FEMALE_VOICE_HINTS.test(v.name) && v.lang.toLowerCase().startsWith('en-in')) ??
    sameLocale[0] ??
    sameLang[0] ??
    voices[0] ??
    null
  );
}

export interface SpeechDiagnostics {
  activeProvider: 'sarvam' | 'gemini' | 'browser' | 'none';
  selectedVoiceName: string;
  lang: SpeechLang;
  fallbackReason: string | null;
  playbackStatus: 'idle' | 'playing' | 'blocked' | 'error';
}

function cleanTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[*_`#>~]+/g, '')
    .replace(/\b(cfm|ord|cmy)[a-z0-9_-]{8,}\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);
}

/**
 * Single shared voice conversation controller mounted at App.tsx level so
 * transitioning between Homepage and ChatView NEVER destroys the active mic session.
 * Lifecycle: IDLE -> LISTENING -> TRANSCRIBING -> SUBMITTING -> PROCESSING -> SPEAKING -> LISTENING
 */
export function useGenieVoiceConversation(params: {
  onSubmitTranscript: (text: string) => void;
  onError: (message: string) => void;
}) {
  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceConversationState>('IDLE');
  const [voiceLang, setVoiceLang] = useState<SpeechLang>('en-IN');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [speechDiagnostics, setSpeechDiagnostics] = useState<SpeechDiagnostics>({
    activeProvider: 'none',
    selectedVoiceName: '',
    lang: 'en-IN',
    fallbackReason: null,
    playbackStatus: 'idle',
  });

  const activeRef = useRef(false);
  const sessionCounterRef = useRef(0);
  const submittedSessionRef = useRef<number | null>(null);
  const transcriptRef = useRef('');
  const stopRecRef = useRef<(() => void) | null>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onSubmitRef = useRef(params.onSubmitTranscript);
  const onErrorRef = useRef(params.onError);

  onSubmitRef.current = params.onSubmitTranscript;
  onErrorRef.current = params.onError;

  // Warm up browser voices list safely
  useEffect(() => {
    if (!isSpeechSynthesisSupported()) return;
    window.speechSynthesis.getVoices();
    const onVoices = () => window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', onVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
    };
  }, []);

  const clearTimersAndRec = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    stopRecRef.current?.();
    stopRecRef.current = null;
  }, []);

  const stopConversation = useCallback(() => {
    activeRef.current = false;
    sessionCounterRef.current++;
    transcriptRef.current = '';
    clearTimersAndRec();
    stopSpeaking();
    activeUtteranceRef = null;
    setVoiceActive(false);
    setLiveTranscript('');
    setVoiceState('IDLE');
  }, [clearTimersAndRec]);

  const startListening = useCallback(() => {
    if (!activeRef.current) return;
    if (!isSpeechRecognitionSupported()) {
      stopConversation();
      onErrorRef.current('Voice input is not supported in this browser. Please use Chrome or Edge.');
      return;
    }

    clearTimersAndRec();
    stopSpeaking();
    activeUtteranceRef = null;

    const sessionId = ++sessionCounterRef.current;
    transcriptRef.current = '';
    setLiveTranscript('');
    setVoiceState('LISTENING');

    const submitFinalOnce = (raw: string) => {
      if (!activeRef.current) return;
      if (sessionCounterRef.current !== sessionId) return;
      if (submittedSessionRef.current === sessionId) return;
      const clean = raw.trim();
      if (!clean) return;
      submittedSessionRef.current = sessionId;
      clearTimersAndRec();
      setLiveTranscript('');
      setVoiceState('SUBMITTING');
      // Pass transcript DIRECTLY (never read stale React input state!)
      onSubmitRef.current(clean);
      setVoiceState('PROCESSING');
    };

    const stop = startVoiceRecognition({
      lang: voiceLang,
      onTranscript: (text, isFinal) => {
        if (!activeRef.current || sessionCounterRef.current !== sessionId) return;
        transcriptRef.current = text;
        setLiveTranscript(text);
        setVoiceState('TRANSCRIBING');

        if (isFinal && text.trim()) {
          if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
          debounceTimerRef.current = setTimeout(() => {
            submitFinalOnce(transcriptRef.current);
          }, 850);
        }
      },
      onError: (msg) => {
        if (sessionCounterRef.current !== sessionId) return;
        stopConversation();
        onErrorRef.current(msg);
      },
      onEnd: () => {
        if (!activeRef.current || sessionCounterRef.current !== sessionId) return;
        if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
        if (transcriptRef.current.trim()) {
          submitFinalOnce(transcriptRef.current);
        } else if (submittedSessionRef.current !== sessionId) {
          setVoiceState('IDLE');
        }
      },
    });

    stopRecRef.current = stop;
  }, [clearTimersAndRec, stopConversation, voiceLang]);

  const toggleVoiceConversation = useCallback(() => {
    if (activeRef.current) {
      stopConversation();
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      onErrorRef.current('Voice input is not supported in this browser. Please use Chrome or Edge.');
      return;
    }
    // Unlock audio context during direct user gesture
    if (isSpeechSynthesisSupported()) {
      try {
        window.speechSynthesis.resume?.();
      } catch {
        // ignore
      }
    }
    activeRef.current = true;
    setVoiceActive(true);
    setAudioBlocked(false);
    startListening();
  }, [startListening, stopConversation]);

  const speakAssistantReply = useCallback(
    (text: string, langOverride?: SpeechLang) => {
      if (!activeRef.current) return;
      const targetLang = langOverride ?? voiceLang;
      const clean = cleanTextForSpeech(text);
      if (!clean) {
        if (activeRef.current) startListening();
        return;
      }

      clearTimersAndRec();
      stopSpeaking();
      setVoiceState('SPEAKING');

      const finishAndResume = (() => {
        let resumed = false;
        return () => {
          if (resumed) return;
          resumed = true;
          activeUtteranceRef = null;
          if (activeRef.current) {
            startListening();
          } else {
            setVoiceState('IDLE');
          }
        };
      })();

      const fallbackBrowserTts = (reason?: string) => {
        if (!activeRef.current || !isSpeechSynthesisSupported()) {
          setSpeechDiagnostics({
            activeProvider: 'none',
            selectedVoiceName: '',
            lang: targetLang,
            fallbackReason: reason ?? 'Speech synthesis unavailable in browser',
            playbackStatus: 'error',
          });
          finishAndResume();
          return;
        }
        try {
          const utterance = new SpeechSynthesisUtterance(clean);
          activeUtteranceRef = utterance;
          utterance.lang = targetLang;
          const voice = pickBestVoice(targetLang);
          if (voice) utterance.voice = voice;
          utterance.rate = 1.0;
          setSpeechDiagnostics({
            activeProvider: 'browser',
            selectedVoiceName: voice?.name ?? 'Browser default',
            lang: targetLang,
            fallbackReason: reason ?? null,
            playbackStatus: 'playing',
          });
          utterance.onstart = () => {
            setAudioBlocked(false);
            setVoiceState('SPEAKING');
          };
          utterance.onend = () => {
            setSpeechDiagnostics((d) => ({ ...d, playbackStatus: 'idle' }));
            finishAndResume();
          };
          utterance.onerror = (ev) => {
            const errCode = (ev as { error?: string }).error;
            if (errCode === 'not-allowed') {
              setAudioBlocked(true);
            }
            setSpeechDiagnostics((d) => ({
              ...d,
              playbackStatus: errCode === 'not-allowed' ? 'blocked' : 'error',
              fallbackReason: errCode ? `browser: ${errCode}` : d.fallbackReason,
            }));
            finishAndResume();
          };
          window.speechSynthesis.speak(activeUtteranceRef);
        } catch {
          setAudioBlocked(true);
          setSpeechDiagnostics({
            activeProvider: 'browser',
            selectedVoiceName: '',
            lang: targetLang,
            fallbackReason: 'browser playback blocked',
            playbackStatus: 'blocked',
          });
          finishAndResume();
        }
      };

      // Try real server-side cloud TTS (Sarvam AI / Gemini TTS) first, fall back honestly to browser TTS
      const token = localStorage.getItem('twiggy_genie_token');
      if (!token) {
        fallbackBrowserTts('Not authenticated for server-side TTS');
        return;
      }

      void (async () => {
        try {
          const res = await fetch('/api/agent/speech', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              text: clean,
              language: targetLang === 'hi-IN' ? 'hi' : 'en',
            }),
          });
          if (!res.ok || !activeRef.current) {
            const errText = res.ok ? 'cancelled' : `server TTS HTTP ${res.status}`;
            fallbackBrowserTts(errText);
            return;
          }
          const providerHeader = (res.headers.get('X-TTS-Provider') ?? 'gemini') as 'sarvam' | 'gemini';
          const voiceHeader = res.headers.get('X-TTS-Voice') ?? 'cloud-voice';
          setSpeechDiagnostics({
            activeProvider: providerHeader,
            selectedVoiceName: voiceHeader,
            lang: targetLang,
            fallbackReason: null,
            playbackStatus: 'playing',
          });
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audio.onended = () => {
            URL.revokeObjectURL(url);
            setSpeechDiagnostics((d) => ({ ...d, playbackStatus: 'idle' }));
            finishAndResume();
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            fallbackBrowserTts('cloud audio playback error');
          };
          await audio.play();
        } catch {
          fallbackBrowserTts('cloud TTS network error');
        }
      })();
    },
    [clearTimersAndRec, startListening, voiceLang],
  );

  // Stop cleanly on unmount
  useEffect(() => {
    return () => {
      stopConversation();
    };
  }, [stopConversation]);

  return {
    voiceActive,
    voiceState,
    voiceLang,
    setVoiceLang,
    liveTranscript,
    audioBlocked,
    speechDiagnostics,
    toggleVoiceConversation,
    stopConversation,
    speakAssistantReply,
  };
}
