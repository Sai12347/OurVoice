# OurVoice — Family Recipe Voice Recorder

**Option Chosen:** Option 1 — Build a Voice Agent

## 1. The Use Case & Why Talking Is the Right Way
Every family has recipes trapped in someone's head (*"andaaze se namak"*, *"do seeti"*, *"jab tak tel na chhode"*). Nobody can type them while cooking with messy hands, parents often prefer speaking naturally in **Hinglish / Hindi / regional mixes**, and real people tell recipes **out of order** (*"Oh wait, soak the dal for 2 hours before that!"*).

**OurVoice** is a hands-free voice agent that interviews a family member while they cook or reminisce, asks one gentle clarifying question at a time, preserves their original *"andaaza"* cues alongside practical quantities, and turns the conversation into a **printable / WhatsApp-ready Family Recipe Card** saved to a local cookbook.

---

## 2. Key Engineering Choice: Dual-API Speed Racing (Request Hedging)
In live voice agents, tail latency (a single slow 3-second API response) ruins the feeling of a real conversation.

On every turn — for **both Speech-to-Text (`/api/transcribe`) and LLM reasoning (`/api/chat`)** — OurVoice fires **OpenAI (`gpt-4o-mini` / `whisper-1`)** and **Google Gemini (`gemini-2.5-flash`)** **in parallel** using native `Promise.any` + per-provider `AbortController` (`server/providers.js`):
- **Fastest valid response wins immediately**, and the slower in-flight request is aborted.
- **Automatic failover:** If one provider hits a rate limit (429), times out, or returns malformed JSON, the turn seamlessly completes using the second provider with zero dead air.
- **Live Telemetry:** A collapsible **Dual-API Speed Race** panel shows which provider won each turn, the exact latency in ms, and the running scoreboard.

---

## 3. Architecture
```text
Browser (React + Vite)
 ├── useVoiceLoop.js     → MediaRecorder + Web Audio RMS VAD + Tap-to-Talk + Barge-in
 ├── VoiceOrb.jsx        → Audio-reactive voice control
 ├── RaceTelemetry.jsx   → Live Gemini vs OpenAI latency scoreboard
 └── RecipeCard.jsx      → Live draft + Copy for WhatsApp + Print/PDF + Save
        │
        ▼  (REST /api)
Node.js + Express Backend (server/)
 ├── providers.js        → raceProviders() hedging engine (OpenAI + Gemini REST via fetch)
 ├── prompt.js           → Kitchen interviewer system prompt + recipe merge logic
 ├── storage.js          → Local JSON cookbook persistence (server/data/recipes.json)
 └── index.js            → /api/health, /api/transcribe, /api/chat, /api/tts, /api/recipes
```

---

## 4. Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Add your API keys:**
   Copy `.env.example` to `.env` and fill in your keys:
   ```env
   OPENAI_API_KEY=sk-...
   GEMINI_API_KEY=AIza...
   ```
   *(Works with both keys for live Dual-API Racing, or with just one key in single-provider mode.)*
3. **Run the app:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173`.

---

## 5. Trade-offs & What I Deliberately Left Out
- **Browser app instead of phone/WhatsApp call:** Zero telephony setup cost and lets the speaker watch the live recipe card assemble in real time.
- **Turn-based racing over streaming WebRTC Realtime:** Racing two REST providers (`OpenAI` + `Gemini`) via `AbortController` is transparent, deterministic, works across two different model vendors, and gives automatic failover.
- **Tap-to-Talk + Hands-Free toggle:** Real kitchens have mixer/pressure-cooker noise. A pure VAD loop false-triggers in noisy kitchens, so Tap-to-Talk is the default with Hands-Free Auto one click away.
- **Local JSON storage instead of auth + cloud DB:** Kept focus on voice UX, latency, and structured extraction within the 4–6 hour budget.
- **Browser TTS fallback:** Uses OpenAI `tts-1` (`nova`) for natural voice, with automatic fallback to browser `speechSynthesis` so the agent never goes silent if TTS errors.

---

## 6. Real-Person Testing Log & What Broke
> **Before submitting:** Have at least one real person (mom, relative, or roommate) record a real recipe without coaching them, and fill in your honest observations below!

- **Tester:** _[e.g., My mom / roommate]_
- **Dish recorded:** _[e.g., Dal Tadka / Masala Chai]_
- **What worked well:** _[e.g., Hinglish understanding, reordering a forgotten step, WhatsApp copy]_
- **What broke / surprised me:**
  - _[Example: Background pressure cooker noise kept hands-free VAD open → switched to Tap-to-Talk]_
  - _[Example: Misheard a specific spice name → added Indian spice hints to Whisper prompt]_
  - _[Example: One provider spiked to 2.1s on turn 3, and the other provider won in 480ms]_
