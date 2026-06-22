# AgentFlow

An AI-powered outbound calling platform. Upload a CSV of leads, configure your AI agent, and AgentFlow will make calls, hold natural conversations, and automatically extract follow-up action items from every call.

![AgentFlow Dashboard](https://placehold.co/1200x600/6366f1/ffffff?text=AgentFlow+Dashboard)

---

## Features

- **AI Voice Agent** — Powered by ElevenLabs TTS + Deepgram STT + any LLM (Groq, OpenAI, Anthropic, OpenRouter)
- **Campaign Dialler** — Upload a CSV, select leads, and dispatch sequential outbound calls
- **Smart CSV Import** — AI detects columns automatically; all extra fields (appointment time, doctor, party size) are passed to the agent as context
- **Live Call Monitor** — Real-time transcript of every call as it happens via Supabase Realtime
- **Call History** — Full transcripts saved per contact (name + phone), searchable by person
- **Action Items** — One follow-up task extracted per call using a second LLM pass after the call ends
- **Knowledge Base** — Add company FAQs/protocols that are injected into every call
- **Call Recordings** — Dual-channel recordings via Twilio, playable and downloadable in-app
- **Inbound Calls** — Point a Twilio webhook at your server for inbound call handling

---

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS, shadcn/ui |
| Backend | Node.js, Express, WebSocket (`ws`) |
| Database | Supabase (PostgreSQL + Realtime) |
| Telephony | Twilio (calls, recordings, webhooks) |
| STT | Deepgram Nova-3 |
| TTS | ElevenLabs Flash v2.5 |
| LLM | Groq / OpenAI / Anthropic / OpenRouter |
| Audio | ffmpeg (MP3 → μ-law conversion) |

---

## Prerequisites

- Node.js 18+
- A [Twilio](https://twilio.com) account with a phone number
- A [Deepgram](https://deepgram.com) API key
- An [ElevenLabs](https://elevenlabs.io) API key
- A [Groq](https://console.groq.com) API key (or OpenAI / Anthropic / OpenRouter)
- A [Supabase](https://supabase.com) project
- A public HTTPS URL pointing to your backend (e.g. [ngrok](https://ngrok.com), a VPS, or Railway)

---

## Setup

### 1. Clone and install

```bash
git clone https://github.com/your-username/agentflow.git
cd agentflow
npm install
```

### 2. Set up Supabase

Create the following tables in your Supabase project (SQL Editor):

```sql
-- Call transcripts
CREATE TABLE call_logs (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  call_sid TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE call_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public access" ON call_logs FOR ALL USING (true) WITH CHECK (true);

-- Follow-up tasks extracted from calls
CREATE TABLE call_tasks (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  call_sid TEXT NOT NULL,
  task TEXT,
  completed BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE call_tasks ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public access" ON call_tasks FOR ALL USING (true) WITH CHECK (true);

-- Contact name + phone saved per call
CREATE TABLE call_contacts (
  call_sid TEXT PRIMARY KEY,
  name TEXT,
  phone TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE call_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public access" ON call_contacts FOR ALL USING (true) WITH CHECK (true);

-- Knowledge base for the agent
CREATE TABLE company_knowledge (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  category TEXT,
  topic TEXT,
  details TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE company_knowledge ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public access" ON company_knowledge FOR ALL USING (true) WITH CHECK (true);
```

Then create a `.env` file in the project root:

```bash
cp .env.example .env
# Edit .env and fill in your Supabase URL and anon key
```

### 3. Run the app

```bash
npm run dev
```

This starts both the Vite frontend (port 5173) and the Express backend (port 3001) concurrently.

### 4. Configure via the UI

Open `http://localhost:5173` and go to **Settings**. Fill in:

- **Twilio** Account SID, Auth Token, and phone number
- **Deepgram** API key
- **ElevenLabs** API key and Voice ID
- **AI Provider** + model + API key
- **Groq Extractor Key** — used for post-call task extraction (can be same as main key if using Groq)
- **Public URL** — your publicly accessible backend URL (e.g. `https://abc123.ngrok.io`)

Click **Save Settings**, then set your Twilio phone number's Voice webhook to:

```
https://your-public-url.com/api/voice/inbound
```

---

## Usage

### Outbound Campaign

1. Go to **Leads** and upload a CSV file
2. The AI auto-detects name, phone, and category columns
3. Select leads and click **Start Campaign**
4. Alex calls each person sequentially, waits for each call to fully end before dialling the next

### Manual Call

Go to **Calls & Dispatch**, enter a phone number, optional task context, and custom greeting, then click **Dispatch**.

### Live Monitor

Watch the real-time transcript under **Call Monitor → Live** as calls happen.

### Call History

View full transcripts per contact under **Call Monitor → History**. Delete individual calls or clear all history.

### Action Items

Auto-extracted after every call. View and check off tasks on the **Dashboard**.

---

## Project Structure

```
agentflow/
├── src/
│   ├── pages/
│   │   └── Index.tsx          # Main app (all pages/routes)
│   ├── components/
│   │   └── LiveMonitor.tsx    # Live call transcript component
│   ├── integrations/
│   │   └── supabase/
│   │       └── client.ts      # Supabase client
│   └── lib/
│       └── agent-api.ts       # Knowledge base helpers
├── local-backend/
│   ├── server.ts              # Express + WebSocket server entrypoint
│   └── api.ts                 # All routes + WebSocket media stream handler
└── package.json
```

---

## Environment / Secrets

Supabase credentials live in `.env` (gitignored). All other credentials (Twilio, Deepgram, ElevenLabs, LLM keys) are stored via the **Settings** UI and persisted in `local-backend/stored-settings.json` (also gitignored).

> ⚠️ Never commit `.env` or `stored-settings.json` — they contain your API keys. Both are covered by `.gitignore`.

---

## License

MIT
