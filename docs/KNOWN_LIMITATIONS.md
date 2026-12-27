# Known Limitations

1. **Simulated Delivery Lifecycle:** Order statuses (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`) are simulated via backend timers and SSE — no live GPS or real rider dispatch.
2. **Allergen Metadata Scope:** Allergen safety checks validate declared catalogue metadata (all 7 allergen categories + unknown-allergen blocking). They cannot guarantee zero kitchen cross-contamination.
3. **Gemini Free Tier Rate Limit (`15 RPM`):** In the V10 baseline official 40-intent run, 26 intents completed (24 passed, 2 failed on budget propagation `#20`/`#34` since fixed) and 14 hit HTTP `429 RESOURCE_EXHAUSTED`.
4. **Cloud Indian Female TTS:** The configured `GEMINI_API_KEY` returns `TTS_MODELS: []` and rejects `speechConfig` with HTTP `400`. `SarvamTtsProvider` is implemented and ready, but requires `SARVAM_API_KEY` in `.env`. Without it, voice playback falls back honestly to browser `SpeechSynthesis` with user-selectable voices and diagnostics.
5. **Group Ordering:** Deferred as P2 bonus so all P0/P1 safety, MCP, evaluation, and deployment deliverables remain rock solid.
