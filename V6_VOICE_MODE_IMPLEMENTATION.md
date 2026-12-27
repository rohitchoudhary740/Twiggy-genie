# V6 — Conversational Voice Mode Implementation

## Components
- **`apps/web/src/components/GenieSpeech.ts`** — Feature-detected Web Speech API wrapper (`SpeechRecognition` / `webkitSpeechRecognition` + `SpeechSynthesis`), `en-IN` and `hi-IN` language switching, safe cancellation, and zero paid speech dependencies.
- **`apps/web/src/components/VoiceMode.tsx`** — Hands-free turn-based Voice Mode inspired by ChatGPT Voice:
  `LISTENING → UNDERSTANDING → EXECUTING → SPEAKING → LISTENING`
- **`apps/web/src/components/ChatView.tsx`** — Inline microphone icon, `EN`/`HI` toggle, and dedicated **Audio Waveform (`Voice Mode`) button** next to the composer.
- **`apps/web/src/App.tsx`** — Quick microphone button directly inside the homepage hero composer.

## Safety & Anti-Loop Guarantees
- Stops speech recognition while TTS playback runs (prevents Genie from hearing itself).
- Ignores stale recognition events after close/stop.
- Never treats interim speech recognition results as order approval.
- Only final transcripts enter the exact same `POST /api/agent/chat` + deterministic confirmation router pipeline.
- Stops microphone and cancels speech synthesis cleanly on close, navigation, logout, or unmount.
- No raw audio is stored by Twiggy Genie.

## Browser Compatibility Notes
- **Supported:** Google Chrome and Microsoft Edge (desktop & Android) for both `SpeechRecognition` and `SpeechSynthesis`.
- **Fallback:** Unsupported browsers display a clear message and retain full text ordering.
- *Hardware microphone verification requires an interactive physical mic test by the founder.*
