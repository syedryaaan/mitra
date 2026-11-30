# MandiMitra – Your Voice-Powered Mandi Companion

**Speak naturally. Understand clearly. Track every rupee.**

MandiMitra is a mobile-first, multilingual web application built to help small and marginal farmers in India record, understand, and track their mandi crop sales through natural voice conversations in **Hindi (हिंदी)**, **Telugu (తెలుగు)**, and **English**.

## Key Features

- **Multilingual First-Visit Experience**: Native-script selection for Hindi, Telugu, and English, plus an instant **Try Demo** mode with realistic sample mandi records.
- **Simple Farmer Onboarding**: Collects name, preferred language, state, district, and optional village/main crop with a Skip option.
- **5-Step Voice-Powered Transaction Recording**:
  1. **Crop & Quantity** (supports mixed Hinglish/Tenglish/Hindi/Telugu/English & number words like *"Maine 20 quintal gehun becha"*, *"Pachas quintal chawal"*, *"10 kilo tamata"*)
  2. **Selling Price** (e.g., *"2200 rupaye"*, *"Do hazaar rupaye prati quintal"*)
  3. **Deductions** (e.g., *"500 rupaye transport ke aur 200 rupaye mandi charge"*)
  4. **Payment Details** (Fully Paid, Partially Paid with amount received, or Pending)
  5. **Confirmation Summary** with spoken readout (Text-to-Speech), `[Confirm & Save]`, and `[Edit Details]`
- **Real Mandi Error Handling**: Handles background noise, unclear quantities (e.g., *"20 or 12"* clarification), unclear prices, offline warnings, and microphone permission fallbacks with manual entry.
- **Dashboard & Recharts Analytics**: Live totals (Total Sales, Total Deductions, Net Earnings, Pending Payments), Monthly Earnings, Crop-wise Sales, Deductions Breakdown, and Payment Received vs Pending with date filters.
- **Transaction History & Printable Receipts**: Search, filter by crop/date/status, sort, edit, delete with confirmation, and print/save digital receipts.
- **Backend API + Persistent Storage**: Express.js + Mongoose (`POST/GET/PUT/DELETE /api/transactions`, `GET /api/analytics`, `POST /api/voice/extract`) with automatic local JSON fallback when MongoDB is not configured, and `localStorage` offline fallback on the client.

## Tech Stack

- **Frontend**: React 18, Vite, Tailwind CSS, React Router, Lucide React, Recharts
- **Backend**: Node.js, Express.js, Mongoose (MongoDB)
- **Voice & AI**: Web Speech API (`SpeechRecognition` & `speechSynthesis`), modular backend AI extraction (`GEMINI_API_KEY` / `OPENAI_API_KEY` optional), and deterministic multilingual rule-based NLP fallback

## Running Locally

```bash
# Install all dependencies
npm run install:all

# Start both Express API (port 5001) and Vite frontend (port 5173)
npm run dev
```

### Environment Variables (`server/.env`)

Copy `server/.env.example` to `server/.env` if connecting to MongoDB or an external AI model:

```env
PORT=5001
MONGODB_URI=mongodb://127.0.0.1:27017/mandimitra
GEMINI_API_KEY=
OPENAI_API_KEY=
```

## Testing

```bash
npm run test:server
node --test client/tests/voiceParser.test.mjs
npm run build
```
# mitra
