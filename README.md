# OurVoice — Family Scam & Health Voice Guard

**Option Chosen:** Option 1 — Build a Voice Agent  
**Live Demo:** https://ourvoice-2bgg.onrender.com *(Render free tier — first load may take ~30–50s to wake up)*

## 1. The Real Unprevented Problem & Why Talking Is the Right Way
When parents or elders are home alone, two preventable emergencies happen every week:
1. **Panic Scam Calls & Messages** (*"KYC expired, account will block in 10 mins"*, *"Digital arrest"*, *"Wrong UPI transfer, scan this QR to refund"*). People panic and share an OTP or pay before anyone can stop them.
2. **Post-Doctor Medicine Confusion** (*"Before food or after food? Morning or night? When do I need to call the doctor?"*), leading to missed doses or medication errors at home.

**Why voice is the ONLY right modality:** A panicking parent or someone tired after a clinic visit will never fill out forms or switch between 5 apps. They need **one calm voice button** they can talk to in **English, Hinglish, or Hindi** — and get concrete protection immediately.

---

## 2. What It Actually Does at the End of the Conversation (Not Just Chat)
OurVoice automatically detects whether the user is dealing with a **Scam Alert** or a **Health / Medicine Plan** and generates real, actionable outputs:

- **Scam Protection Mode:**
  - Live **Risk Verdict Banner** (`HIGH RISK SCAM` / `SUSPICIOUS` / `LIKELY SAFE`), detected **Red Flags**, **Do-Not-Do** list, and **Safe Next Steps**.
  - **1-Click Family WhatsApp Alert** (`wa.me` pre-filled alert to warn family immediately).
  - **1-Click 1930 Cybercrime / Chakshu Report Summary** (formatted incident report ready to submit).
- **Health & Medicine Care Mode:**
  - Live **Morning / Afternoon / Night Pill Schedule** (dosage, timing, before/after food, duration), **Warning Signs** to call a doctor, and **Questions for Doctor/Pharmacist**.
  - **Download `.ics` Calendar Reminders** (real iCalendar file that imports directly into Google/Apple Calendar with daily medicine alerts).
  - **1-Click WhatsApp Care Plan** + **Large-Font Printable Pill Chart**.
- **Shared:** Saves cases + **Replayable Voice Moments** to a persistent local **Family Safety & Care Log**.

---

## 3. Core Engineering: Multi-Provider Speed Racing (Request Hedging)
Voice UX breaks when a single API spikes or fails. On every **Speech-to-Text (`/api/transcribe`)** and **Chat (`/api/chat`)** turn, `server/providers.js` races configured providers in parallel using `Promise.any` + per-provider `AbortController`:
- **Fastest valid response wins immediately** and aborts slower in-flight requests.
- **Automatic failover:** Survives `429` rate limits and `503` model-demand spikes with zero dead air (races `gemini-3.5-flash-lite` + `gemini-3.1-flash-lite` + `OpenAI` / optional `Groq`).
- **Live Telemetry Panel:** Shows the winning provider and exact latency (ms) on every turn.

---

## 4. Quick Start
1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and add your `GEMINI_API_KEY` (and optionally `OPENAI_API_KEY` / `GROQ_API_KEY`).
3. Run the app:
   ```bash
   npm run dev
   ```
   Open `http://localhost:5173`.

---

## 5. Prompts & Development Iteration Log
All runtime agent & transcription prompts live in the repository:
- **Voice Agent System Prompt:** [`server/prompt.js`](server/prompt.js) (`SYSTEM_PROMPT` — enforces 1–2 sentence calm spoken replies, automatic Indian language detection + native script replies, strict JSON output, non-diagnostic health guidance, and Fake-vs-Genuine scam comparisons).
- **Multilingual STT Prompt:** [`server/providers.js`](server/providers.js) (`callGeminiTranscribe`, `callOpenAITranscribe`, `callGroqTranscribe` — zero-dropdown auto-detection for all Indian languages + code-switched speech).

### How I Iterated & Directed the Build
1. **Project Identity & Core Architecture:** Named the app **OurVoice**  and designed a **Dual-API Speed Racing** backend (`Promise.any` + `AbortController`) so whichever provider responds fastest wins and cancels the slower call.
2. **Pivoting to a Real Unprevented Problem:** Questioned whether a recipe recorder was painful enough, and pivoted to combining **Scam Call/Email Protection + Health & Medicine Care** in one voice button for parents/families.
3. **Zero-Friction Multilingual UX:** Added **automatic Indian language detection** across all major Indian languages (Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese, Urdu, English) so users never select a language — the AI detects it and speaks back in the same language.
4. **Next-Time Scam Prevention:** Added the side-by-side **Fake vs. Genuine** comparison card so users don't just get a warning once — they learn how real banks/employers/UPI behave vs. scammers.
5. **Full Automatic History:** Upgraded storage so every turn, transcript, detected language, and voice clip auto-saves to `server/data/cases.json` + `localStorage` without clicking Save.

---

## 6. Trade-offs & What I Deliberately Left Out
- **Browser web app over telephony:** Zero phone-number cost and lets the user see the big visual **Red/Green Scam Verdict** or **Pill Schedule** while talking.
- **No medical diagnosis:** Strictly organizes what the user/doctor said and flags unclear dosing to verify with a pharmacist/doctor.
- **Tap-to-Talk + Hands-Free toggle:** Real homes have TV/fan noise, so Tap-to-Talk is default with Hands-Free Auto one tap away.
- **Local JSON storage (`server/data/cases.json`):** Keeps focus on voice reliability and real end-of-call actions within the 4–6 hour budget.

---

## 7. Real-Person Testing & What Broke (Honest Log)
- **What broke during our own build & testing:**
  - OpenAI returned `429 (no credits remaining)` and `gemini-3.5-flash` spiked with `503 (high demand)` on the exact same turn → added a third backup racer (`gemini-3.1-flash-lite`) into `raceProviders()` so every turn survived automatically.
  - Port `3001` collided with another local process (`EADDRINUSE`) causing `Unexpected end of JSON input` on the frontend → moved backend to port `3088` and added safe JSON response error handling.
- **Real-person test:**
  - **Tester:** My friend (tested both Health and Scam modes without coaching).
  - **Scenarios tested:**
    1. **Health:** Asked about a gastric problem he has been dealing with — OurVoice kept its guidance calm and non-diagnostic, organized practical care steps & warning signs to watch for, and listed questions to confirm with a doctor.
    2. **Scam:** Described a suspicious recurring email he gets daily from the **same email address** but with **different offers every day** (SBI credit card one day, HDFC credit card the next, then a job application link). OurVoice flagged it as a phishing/lead-harvesting scam pattern, explained why genuine banks (SBI/HDFC) and employers never send offers from the same third-party address in the **Fake vs. Genuine** guide, and generated a ready-to-share warning & reporting steps.
  - **Observations:** Auto-saved both conversations to the Family Log with full history, and the friend immediately understood the side-by-side **Fake vs. Genuine** breakdown for spotting spoofed/bulk-phishing senders next time.

---

## 8. What I Would Build Next (With One More Week)
- **Phone / WhatsApp Voice Number:** Connect Twilio/Exotel + WebRTC streaming so elders can just dial a number without opening a browser.
- **Camera + Voice Input:** Let parents point their phone camera at a medicine strip or suspicious SMS/email screenshot while talking.
- **Dedicated Indian Regional TTS:** Add streaming Indian-language TTS (e.g., Sarvam Bulbul) so regional voices sound identical across all phones and laptops instead of relying on browser `speechSynthesis`.
- **Multi-user Persistence:** Replace local JSON (`server/data/cases.json`) with Postgres + S3/R2 audio storage and per-family auth for 1,000+ users.

---

## 9. Tools & AI Systems Used
- **Stack:** React + Vite, Node.js + Express, Web Audio API (`MediaRecorder` + RMS silence detection), native `fetch` + `AbortController`, local JSON + `localStorage` persistence, deployed on Render.
- **Models & Voice APIs:** Google Gemini (`gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`), OpenAI REST API (`gpt-4o-mini`, `whisper-1`, `tts-1`), optional Groq support, and browser `speechSynthesis` locale-matched fallback.
- **AI Coding Assistant:** Google Antigravity (used to scaffold, iterate, and debug quickly; all product decisions, prompts, and live debugging verified end-to-end).
