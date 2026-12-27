# V7 — Zero-Click Automatic Voice Submission Report

## What Changed
Both the **Homepage Hero Composer** (`apps/web/src/App.tsx`) and the **Main Chat Composer** (`apps/web/src/components/ChatView.tsx`) now support zero-click automatic submission:
1. Click microphone → recording session starts.
2. Live interim transcription displays in the input field.
3. On final recognition segment, a **900ms silence debounce** starts.
4. Once the customer finishes speaking, the final transcript is **automatically submitted** to `POST /api/agent/chat` with a unique `clientMessageId` — **no manual Send button required**.

## Duplicate & Safety Guards
- Unique recording `voiceSessionId` + `submittedSessionRef` ensures `onresult` + `onend` firing together **never** submit twice.
- Interim fragments are **never** submitted.
- Cancel / stop mic increments `voiceSessionId`, discarding stale callbacks cleanly.
- Voice Mode (`VoiceMode.tsx`) continues to pause recognition while TTS speaks, preventing feedback loops.
- Order placement **still requires** a separate explicit spoken/typed/clicked confirmation after the preview.

## Hardware Note
- Automated event-level logic is tested; physical microphone capture should be verified manually in Chrome/Edge before presenting.
