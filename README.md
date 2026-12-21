# OurVoice — Family Scam & Health Voice Guard

**Option Chosen:** Option 1 — Build a Voice Agent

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

## 5. Trade-offs & What I Deliberately Left Out
- **Browser web app over telephony:** Zero phone-number cost and lets the user see the big visual **Red/Green Scam Verdict** or **Pill Schedule** while talking.
- **No medical diagnosis:** Strictly organizes what the user/doctor said and flags unclear dosing to verify with a pharmacist/doctor.
- **Tap-to-Talk + Hands-Free toggle:** Real homes have TV/fan noise, so Tap-to-Talk is default with Hands-Free Auto one tap away.
- **Local JSON storage (`server/data/cases.json`):** Keeps focus on voice reliability and real end-of-call actions within the 4–6 hour budget.

---

## 6. Real-Person Testing & What Broke (Honest Log)
- **What broke during our own build & testing:**
  - OpenAI returned `429 (no credits remaining)` and `gemini-3.5-flash` spiked with `503 (high demand)` on the exact same turn → added a third backup racer (`gemini-3.1-flash-lite`) into `raceProviders()` so every turn survived automatically.
  - Port `3001` collided with another local process (`EADDRINUSE`) causing `Unexpected end of JSON input` on the frontend → moved backend to port `3088` and added safe JSON response error handling.
- **Real-person test (fill in after testing with a parent/friend):**
  - **Tester:** _[e.g., My mom / dad / friend]_
  - **Scenario tested:** _[e.g., Bank KYC scam call in Hinglish + Fever medicine schedule]_
  - **What worked:** _[...]_
  - **What broke / needs improvement:** _[...]_
