# Twiggy Genie — Final Hackathon Demo Script (V7 — 2 min)

1. **Zero-Click Delegated Voice Order (30s)**
   - Open **`http://localhost:5180`** (animated Genie chef robot, fixed ChatGPT-style sidebar).
   - Click the **microphone** and say: **`"Order anything good under 300 rupees."`**
   - No Send button clicked — transcript auto-submits after 900ms silence!
   - Genie autonomously runs **`view_cart` → `search_restaurants` → `add_to_cart` → `preview_order`** via real Streamable HTTP `/mcp` against Neon PostgreSQL with **0 unnecessary questions**.

2. **Instant Verified Spoken Confirmation (25s)**
   - Say or click: **`"Haan bhai, order kar do"`** (or **`"Yes you can order"`**).
   - Deterministic 5-way Confirmation Router bypasses Gemini and executes **only MCP `place_order`** (~2s!).
   - Celebrating Genie shows the **real verified Neon DB Order ID** and clears the right cart panel live.

3. **Safety & Architecture Highlights (30s)**
   - Show **Genie Safety Shield** (*"No peanut listed in the catalogue"* + budget bar).
   - Mention **8 official MCP tools** at `POST /mcp`, **prompt-injection isolation** on all 8 flagged records (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`), **Hands-Free Voice Mode** waveform overlay, and **61/61 passing automated tests**.

4. **Ambiguous Safety Check (20s)**
   - Type **`"Something nice"`** → asks 1 concise clarifying question instead of guessing blindly.
   - Type **`"Yes, but make it two"`** on a preview → invalidates previous approval instead of placing prematurely.
