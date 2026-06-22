import express from 'express';
import cors from 'cors';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Readable, PassThrough } from 'stream';
import twilio from 'twilio';
import { WebSocketServer, WebSocket } from 'ws';
import { DeepgramClient } from '@deepgram/sdk';
import ffmpeg from 'fluent-ffmpeg';
import ffmpegInstaller from '@ffmpeg-installer/ffmpeg';

ffmpeg.setFfmpegPath(ffmpegInstaller.path);

export const apiApp = express();

apiApp.use(cors());
apiApp.use(express.json());
apiApp.use(express.urlencoded({ extended: true }));

const ttsJobs = new Map<string, any>();

const SETTINGS_FILE = path.join(process.cwd(), 'local-backend', 'stored-settings.json');

let storedSettings: any = {};
try {
  if (fs.existsSync(SETTINGS_FILE)) {
    storedSettings = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf-8'));
    console.log('[Settings] Loaded from disk:', Object.keys(storedSettings).join(', '));
  } else {
    console.log('[Settings] No saved settings file found yet — save settings from the UI first.');
  }
} catch(e) {
  console.error('[Settings] Failed to load from disk:', e);
}

const PROVIDER_URLS: Record<string, string> = {
  openai: "https://api.openai.com/v1/chat/completions",
  groq: "https://api.groq.com/openai/v1/chat/completions",
  openrouter: "https://openrouter.ai/api/v1/chat/completions",
  anthropic: "https://api.anthropic.com/v1/messages",
};

const SUPABASE_URL = process.env.SUPABASE_URL || "";
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || "";

async function logCallEvent(callSid: string, role: string, content: string) {
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/call_logs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({ call_sid: callSid, role, content })
    });
  } catch (e) {
    // suppressed
  }
}

async function extractTaskFromFullCall(conversationHistory: any[], callSid: string, groqExtractorKey: string) {
  if (!groqExtractorKey) { console.log('[Task] Skipping extraction — no Groq extractor key configured.'); return; }
  if (conversationHistory.length === 0) { console.log('[Task] Skipping extraction — empty conversation history.'); return; }

  const transcript = conversationHistory.map(m => `${m.role === 'user' ? 'Caller' : 'Agent'}: ${m.content}`).join('\n');
  console.log(`[Task] Running end-of-call extraction on ${conversationHistory.length} messages...`);

  const systemPrompt = [
    'You are a task extraction assistant. Read this phone call transcript and extract follow-up action items.',
    '',
    'ALWAYS include in every task:',
    "- The caller's name if mentioned",
    '- The business name if mentioned',
    '- Specific details (dates, times, preferences, phone numbers)',
    '- Exactly what needs to happen next',
    '',
    'Format each task like a human wrote it with full context. Examples:',
    '"Call back John Martinez at College Street Dental — he wants to reschedule his Tuesday 2pm appointment to Wednesday morning."',
    '"Send pricing info to Sarah at Bloor Dental — she asked about the monthly plan."',
    '"Follow up with College Street Dental — receptionist said the manager Maria makes decisions, call back after 3pm."',
    '',
    'If no actionable tasks exist, output exactly: NONE',
    '',
    'Rules:',
    '- Output EXACTLY ONE task, the single most important follow-up action',
    '- Never output more than one line',
    '- If nothing actionable happened, output: NONE',
    '- Be specific — include name, details, and what needs to happen next',
  ].join('\n');

  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${groqExtractorKey}` },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant', temperature: 0,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Full call transcript:\n\n${transcript}` }
        ]
      })
    });
    const data = await res.json();
    const result = data.choices?.[0]?.message?.content?.trim();
    if (!result || result === 'NONE') { console.log('[Task] No action items found in this call.'); return; }
    const tasks = result.split('\n').map((t: string) => t.trim()).filter((t: string) => t && t !== 'NONE');
    for (const task of tasks) {
      await fetch(`${SUPABASE_URL}/rest/v1/call_tasks`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}`, 'Prefer': 'return=minimal' }, body: JSON.stringify({ call_sid: callSid, task, completed: false }) });
      console.log(`[Task] Logged: ${task}`);
    }
  } catch (e) { console.error('[Task] End-of-call extraction failed:', e); }
}

async function convertMp3ToMulaw(mp3Buffer: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const inputStream = new Readable();
    inputStream.push(mp3Buffer);
    inputStream.push(null);
    const chunks: Buffer[] = [];
    const outputStream = new PassThrough();
    ffmpeg(inputStream).toFormat('mulaw').audioFrequency(8000).audioChannels(1).audioBitrate('128k').audioFilters('volume=2.0').on('error', (err) => { reject(err); }).pipe(outputStream);
    outputStream.on('data', (chunk) => chunks.push(chunk));
    outputStream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

async function correctTranscript(transcript: string, history: any[], apiKey: string) {
  const systemPrompt = ['You are a strict transcript correction AI.', 'Your job is to fix the raw transcription based on the context of the conversation.', "If the text is just background noise, filler words, or completely meaningless, output exactly 'SKIP'.", 'Do not include any conversational text, quotes, or explanations. Only output the corrected text or SKIP.'].join('\n');
  const messages = [{ role: 'system', content: systemPrompt }, ...history.slice(-3), { role: 'user', content: `Raw transcript: "${transcript}"` }];
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ model: 'llama-3.1-8b-instant', temperature: 0, messages }) });
    const data = await res.json();
    return data.choices?.[0]?.message?.content?.trim() || transcript;
  } catch (e) { console.error('[Corrector Error]', e); return transcript; }
}

export function setupMediaStream(server: any) {
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request: any, socket: any, head: any) => {
    const pathname = new URL(request.url, `http://${request.headers.host}`).pathname;
    if (pathname === '/media-stream') {
      wss.handleUpgrade(request, socket, head, (ws) => { wss.emit('connection', ws, request); });
    }
  });

  wss.on('connection', (ws: WebSocket) => {
    let callSid: string;
    let streamSid: string;
    let dgConnection: any;
    let aiSettings: any;
    let lastInterimTranscript = '';
    let currentAbortController: AbortController | null = null;
    let taskExtracted = false;
    const state = { isSpeaking: false, twilioPlaying: false, currentMark: null as string | null };
    let conversationHistory: any[] = [];

    const runTaskExtraction = () => {
      if (taskExtracted) return;
      taskExtracted = true;
      if (!callSid || conversationHistory.length === 0) return;
      const groqKey = storedSettings.groqExtractorKey || aiSettings?.groqExtractorKey || storedSettings.apiKey || aiSettings?.apiKey || '';
      extractTaskFromFullCall(conversationHistory, callSid, groqKey);
    };

    const sendAudio = async (text: string, signal?: AbortSignal) => {
      if (!aiSettings.elApiKey) return;
      if (signal?.aborted) return;
      console.log(`[TTS] Requesting audio for: "${text.slice(0, 50)}..."`);
      try {
        const ttsRes = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${aiSettings.elVoiceId}`, { method: "POST", headers: { "Content-Type": "application/json", "xi-api-key": aiSettings.elApiKey }, body: JSON.stringify({ text, model_id: "eleven_flash_v2_5", output_format: "mp3_44100_128" }) });
        if (signal?.aborted) return;
        if (ttsRes.ok) {
          const mp3Buffer = Buffer.from(await ttsRes.arrayBuffer());
          const mulawBuffer = await convertMp3ToMulaw(mp3Buffer);
          const chunkSize = 160;
          console.log(`[TTS] Success - ${mulawBuffer.length} bytes, sending to Twilio`);
          state.isSpeaking = true; state.twilioPlaying = true;
          for (let i = 0; i < mulawBuffer.length; i += chunkSize) {
            if (!state.isSpeaking || signal?.aborted) break;
            const chunk = mulawBuffer.slice(i, i + chunkSize);
            ws.send(JSON.stringify({ event: 'media', streamSid, media: { payload: chunk.toString('base64') } }));
            await new Promise(resolve => setImmediate(resolve));
          }
          state.isSpeaking = false;
          if (!signal?.aborted) { const markName = `audio-${Date.now()}`; ws.send(JSON.stringify({ event: 'mark', streamSid, mark: { name: markName } })); state.currentMark = markName; }
        } else { console.error(`[TTS] Failed - status ${ttsRes.status}`); }
      } catch (err) { console.error("[TTS Error]", err); }
    };

    const hangupCall = async () => {
      try {
        const twilioSidToUse = storedSettings.twilioSid;
        const twilioTokenToUse = storedSettings.twilioToken;
        if (!twilioSidToUse || !twilioTokenToUse || !callSid) return;
        const twilioClient = twilio(twilioSidToUse, twilioTokenToUse);
        await twilioClient.calls(callSid).update({ status: 'completed' });
        console.log(`[Hangup] Call ${callSid} ended by agent`);
        await logCallEvent(callSid, 'system', 'Call ended by agent');
      } catch (e) { console.error('[Hangup] Failed to end call:', e); }
    };

    const processUserTranscript = async (transcript: string) => {
      if (currentAbortController) currentAbortController.abort();
      currentAbortController = new AbortController();
      const signal = currentAbortController.signal;
      try {
        console.log(`[User] ${transcript}`);
        await logCallEvent(callSid, 'user', transcript);
        if (state.twilioPlaying) { ws.send(JSON.stringify({ event: 'clear', streamSid })); state.twilioPlaying = false; state.isSpeaking = false; console.log('[Interruption] User finished speaking - audio cleared'); }
        conversationHistory.push({ role: "user", content: transcript });
        const taskPrompt = aiSettings.taskContext ? '\n\nCURRENT TASK/MISSION FOR THIS CALL:\n' + aiSettings.taskContext + '\nYou must prioritize completing this task above all else.' : "";
        const enhancedSystemMessage = (aiSettings.agentPersona ? aiSettings.agentPersona + '\n\n' : '') + aiSettings.systemMessage + taskPrompt + (aiSettings.kbContext || "") + '\n\nIMPORTANT CONTEXT: You are a voice AI assistant. If a transcription seems garbled or unclear, use context to infer the user\'s intent rather than asking for clarification repeatedly. Keep all responses under 3 sentences for phone calls.';
        let aiResponse = "";
        console.log(`[LLM] Sending to ${aiSettings.provider}/${aiSettings.model}`);
        if (aiSettings.provider === 'anthropic') {
          const llmRes = await fetch(PROVIDER_URLS['anthropic'], { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": aiSettings.apiKey, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model: aiSettings.model, max_tokens: 1024, system: enhancedSystemMessage, messages: conversationHistory.slice(-10) }), signal });
          if (signal.aborted) return;
          const llmData = await llmRes.json();
          if (llmData.error) throw new Error(llmData.error.message);
          aiResponse = llmData.content[0].text;
        } else {
          const endpoint = PROVIDER_URLS[aiSettings.provider] || PROVIDER_URLS["openai"];
          const llmRes = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${aiSettings.apiKey}` }, body: JSON.stringify({ model: aiSettings.model, messages: [{ role: "system", content: enhancedSystemMessage }, ...conversationHistory.slice(-10)] }), signal });
          if (signal.aborted) return;
          const llmData = await llmRes.json();
          if (llmData.error) throw new Error(llmData.error.message);
          aiResponse = llmData.choices[0].message.content;
        }
        console.log(`[LLM] Response: "${aiResponse.slice(0, 80)}..."`);
        if (signal.aborted) return;
        const shouldHangup = aiResponse.includes('[HANGUP]');
        const cleanedResponse = aiResponse.replace(/\[HANGUP\]/g, '').trim();
        conversationHistory.push({ role: "assistant", content: cleanedResponse });
        await logCallEvent(callSid, 'assistant', cleanedResponse);
        if (cleanedResponse) await sendAudio(cleanedResponse, signal);
        if (shouldHangup && !signal.aborted) { console.log('[Hangup] Agent requested call end — hanging up after audio.'); await new Promise(resolve => setTimeout(resolve, 1500)); await hangupCall(); }
      } catch (err: any) {
        if (err.name === 'AbortError') { console.log('[Interruption] Previous LLM request aborted successfully.'); return; }
        console.error("[AI Error]", err);
      }
    };

    ws.on('message', async (message: string) => {
      const msg = JSON.parse(message);
      switch (msg.event) {
        case 'start':
          callSid = msg.start.callSid;
          streamSid = msg.start.streamSid;
          const params = msg.start.customParameters || {};
          const callToken = params.callToken || '';
          const callSpecific = callSettingsStore.get(callToken) || {};
          callSettingsStore.delete(callToken);
          aiSettings = { ...storedSettings, ...callSpecific };
          console.log(`[MediaStream] Call ${callSid} started`);
          try {
            const sidToUse = storedSettings.twilioSid;
            const tokenToUse = storedSettings.twilioToken;
            if (sidToUse && tokenToUse) { const recordClient = twilio(sidToUse, tokenToUse); await recordClient.calls(callSid).recordings.create({ recordingChannels: 'dual' }); console.log(`[Recording] Started for call ${callSid}`); }
          } catch(e) { console.error('[Recording] Failed to start:', e); }
          let kbContext = "";
          try {
            const kbRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/match_company_knowledge`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` }, body: JSON.stringify({ query_embedding: null, match_count: 5 }) });
            const kbData = await kbRes.json();
            if (kbData && kbData.length > 0 && !kbData.error) {
              kbContext = "\n\nCOMPANY KNOWLEDGE:\n" + kbData.map((k: any) => `[${k.topic}]: ${k.details}`).join("\n");
            } else {
              const fallbackRes = await fetch(`${SUPABASE_URL}/rest/v1/company_knowledge?select=*`, { headers: { 'apikey': SUPABASE_KEY, 'Authorization': `Bearer ${SUPABASE_KEY}` } });
              const fallbackData = await fallbackRes.json();
              if (fallbackData && fallbackData.length > 0) kbContext = "\n\nCOMPANY KNOWLEDGE:\n" + fallbackData.map((k: any) => `[${k.topic}]: ${k.details}`).join("\n");
            }
          } catch(e) { console.error(`[KB] Failed to load knowledge base:`, e); }
          aiSettings.kbContext = kbContext;
          if (aiSettings.deepgramKey) {
            try {
              const deepgram = new DeepgramClient({ apiKey: aiSettings.deepgramKey });
              const socketWrapper = await deepgram.listen.v1.connect({ model: "nova-3", language: "en-US", smart_format: true, encoding: "mulaw", sample_rate: 8000, interim_results: true, utterance_end_ms: 1000, vad_events: true, ...(aiSettings.keywords && aiSettings.keywords.length > 0 ? { keyterms: aiSettings.keywords } : {}) });
              dgConnection = socketWrapper.connect({});
              dgConnection.on('open', () => {
                console.log("[Deepgram] Connection open");
                const customGreeting = aiSettings.customGreeting?.trim();
                const globalGreeting = aiSettings.firstMessage?.trim();
                const defaultGreeting = "Hello, how can I help you today?";
                const greeting = customGreeting || globalGreeting || defaultGreeting;
                conversationHistory.push({ role: "assistant", content: greeting });
                logCallEvent(callSid, 'assistant', greeting);
                sendAudio(greeting);
              });
              dgConnection.on('message', async (data: any) => {
                if (data.type === 'Results') {
                  const transcript = data.channel?.alternatives?.[0]?.transcript;
                  const confidence = data.channel?.alternatives?.[0]?.confidence || 1;
                  if (data.is_final && transcript) {
                    lastInterimTranscript = '';
                    let finalTranscript = transcript;
                    console.log(`[STT] Transcript: "${transcript}" confidence=${confidence.toFixed(2)}`);
                    if (aiSettings.intentCorrectorEnabled && confidence < 0.85) {
                      finalTranscript = await correctTranscript(transcript, conversationHistory, aiSettings.apiKey);
                      if (finalTranscript === 'SKIP') return;
                    }
                    await processUserTranscript(finalTranscript);
                  } else if (transcript) { lastInterimTranscript = transcript; }
                }
                if (data.type === 'UtteranceEnd') {
                  if (lastInterimTranscript && !state.twilioPlaying) { const transcript = lastInterimTranscript; lastInterimTranscript = ''; await processUserTranscript(transcript); }
                }
              });
            } catch (dgErr) { console.error('[Deepgram] Connection error:', dgErr); }
          }
          break;
        case 'media':
          if (dgConnection && dgConnection.socket && dgConnection.socket.readyState === 1) dgConnection.socket.send(Buffer.from(msg.media.payload, 'base64'));
          break;
        case 'mark':
          if (msg.mark?.name === state.currentMark) { state.twilioPlaying = false; console.log(`[Twilio] Mark ${msg.mark.name} received - audio finished playing`); }
          break;
        case 'stop':
          console.log(`[Stop Event] Received for ${callSid}`);
          state.isSpeaking = false; state.twilioPlaying = false;
          if (currentAbortController) currentAbortController.abort();
          if (dgConnection) dgConnection.close();
          runTaskExtraction();
          break;
      }
    });

    ws.on('close', () => {
      console.log(`[WS Close] WebSocket closed for ${callSid}`);
      state.isSpeaking = false; state.twilioPlaying = false;
      if (currentAbortController) currentAbortController.abort();
      if (dgConnection) dgConnection.close();
      runTaskExtraction();
    });
  });
}

// ── IN-MEMORY CALL SETTINGS STORE ─────────────────────────────────────────
// Keeps full AI settings out of TwiML (4000 char limit) by using a UUID token

const callSettingsStore = new Map<string, any>();

apiApp.post('/api/call/prepare', (req, res) => {
  const { callToken, customGreeting, taskContext, businessName } = req.body;
  callSettingsStore.set(callToken, { customGreeting, taskContext, businessName });
  // Auto-expire after 5 minutes in case the call never connects
  setTimeout(() => callSettingsStore.delete(callToken), 300000);
  res.json({ success: true });
});

// ── REST ENDPOINTS ─────────────────────────────────────────────────────────

apiApp.post('/api/settings/save', (req, res) => {
  storedSettings = req.body;
  try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(storedSettings, null, 2)); console.log('[Settings] Saved to disk at:', SETTINGS_FILE); }
  catch(e) { console.error('[Settings] Failed to write to disk:', e); }
  res.json({ success: true });
});

apiApp.get('/api/call/status/:sid', async (req, res) => {
  const { twilioSid, twilioToken } = storedSettings;
  if (!twilioSid || !twilioToken) return res.status(400).json({ error: 'Twilio credentials not configured.' });
  try {
    const client = twilio(twilioSid, twilioToken);
    const call = await client.calls(req.params.sid).fetch();
    res.json({ status: call.status, duration: call.duration });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

apiApp.post('/api/call/listen', async (req, res) => {
  const { callSid } = req.body;
  const { twilioSid, twilioToken, twilioFrom } = storedSettings;
  if (!twilioSid || !twilioToken) return res.status(400).json({ error: 'Twilio credentials not configured.' });
  if (!callSid) return res.status(400).json({ error: 'callSid is required.' });
  const LISTEN_NUMBER = '+14373153698';
  try {
    const client = twilio(twilioSid, twilioToken);
    const conferenceName = `listen-${callSid.slice(-8)}`;
    await client.calls(callSid).update({ twiml: `<Response><Dial><Conference beep="false" startConferenceOnEnter="true" endConferenceOnExit="true">${conferenceName}</Conference></Dial></Response>` });
    await client.calls.create({ to: LISTEN_NUMBER, from: twilioFrom || storedSettings.twilioFrom, twiml: `<Response><Dial><Conference beep="false" startConferenceOnEnter="true" endConferenceOnExit="false" muted="true">${conferenceName}</Conference></Dial></Response>` });
    console.log(`[Listen] Bernard dialed into conference ${conferenceName} for call ${callSid}`);
    res.json({ success: true, conference: conferenceName });
  } catch (e: any) { console.error('[Listen] Failed:', e.message); res.status(500).json({ error: e.message }); }
});

apiApp.post('/api/hangup', async (req, res) => {
  const { callSid } = req.body;
  const { twilioSid, twilioToken } = storedSettings;
  if (!twilioSid || !twilioToken || !callSid) return res.status(400).json({ error: 'Missing callSid or credentials' });
  try {
    const client = twilio(twilioSid, twilioToken);
    await client.calls(callSid).update({ status: 'completed' });
    console.log(`[Hangup] Manual hangup for call ${callSid}`);
    res.json({ success: true });
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

apiApp.get('/api/recordings/:sid/audio', async (req, res) => {
  const { twilioSid, twilioToken } = storedSettings;
  if (!twilioSid || !twilioToken) return res.status(400).json({ error: 'Twilio credentials not configured. Save settings first.' });
  const { sid } = req.params;
  const audioUrl = `https://api.twilio.com/2010-04-01/Accounts/${twilioSid}/Recordings/${sid}.mp3`;
  const authHeader = 'Basic ' + Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
  try {
    const twilioRes = await fetch(audioUrl, { headers: { Authorization: authHeader } });
    if (!twilioRes.ok) return res.status(twilioRes.status).json({ error: 'Failed to fetch recording from Twilio' });
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Content-Disposition', `attachment; filename="${sid}.mp3"`);
    if (twilioRes.body) Readable.fromWeb(twilioRes.body as any).pipe(res);
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

// Delete a single recording
apiApp.delete('/api/recordings/:sid', async (req, res) => {
  const { twilioSid, twilioToken } = storedSettings;
  if (!twilioSid || !twilioToken) return res.status(400).json({ error: 'Twilio credentials not configured.' });
  try {
    const client = twilio(twilioSid, twilioToken);
    await client.recordings(req.params.sid).remove();
    console.log(`[Recording] Deleted ${req.params.sid}`);
    res.json({ success: true });
  } catch (e: any) {
    console.error('[Recording] Delete failed:', e.message);
    res.status(500).json({ error: e.message });
  }
});

apiApp.get('/api/recordings', async (req, res) => {
  const { twilioSid, twilioToken } = storedSettings;
  if (!twilioSid || !twilioToken) return res.status(400).json({ error: 'Twilio credentials not found in backend. Please save settings first.' });
  try {
    const client = twilio(twilioSid, twilioToken);
    const recordings = await client.recordings.list({ limit: 50 });
    res.json(recordings.map(r => ({ sid: r.sid, callSid: r.callSid, duration: r.duration, dateCreated: r.dateCreated })));
  } catch (e: any) { res.status(500).json({ error: e.message }); }
});

apiApp.post('/api/voice/outbound', async (req, res) => {
  const { to, twilioSid, twilioToken, twilioFrom, baseUrl, callToken, businessName } = req.body;
  if (!twilioSid || !twilioToken || !twilioFrom || !baseUrl) { res.status(400).json({ error: "Missing credentials." }); return; }
  try {
    const client = twilio(twilioSid, twilioToken);
    const wsUrl = 'wss://' + baseUrl.replace(/^https?:\/\//, '') + '/media-stream';
    const twiml = `<Response><Connect><Stream url="${wsUrl}"><Parameter name="callToken" value="${callToken || ''}"/></Stream></Connect></Response>`;
    const call = await client.calls.create({ twiml, to, from: twilioFrom });
    const logContent = businessName ? 'Call initiated to ' + to + ' — ' + businessName : 'Call initiated to ' + to;
    await logCallEvent(call.sid, 'system', logContent);
    res.json({ success: true, callSid: call.sid });
  } catch (error: any) { res.status(500).json({ error: error.message }); }
});

apiApp.post('/api/voice/inbound', async (req, res) => {
  const savedSettings = storedSettings;
  console.log(`[Inbound] Call received.`);
  const wsUrl = 'wss://' + req.headers.host + '/media-stream';
  const settingsParam = JSON.stringify({ ...savedSettings, callType: 'inbound' }).replace(/'/g, "&apos;");
  res.setHeader('Content-Type', 'text/xml');
  res.send('<Response><Connect><Stream url="' + wsUrl + '"><Parameter name="settings" value=\'' + settingsParam + '\'/></Stream></Connect></Response>');
});

apiApp.post('/api/chat/llm', async (req, res) => {
  try {
    const { messages, provider, model, systemMessage, apiKey } = req.body;
    if (provider === 'anthropic') {
      const llmRes = await fetch(PROVIDER_URLS['anthropic'], { method: "POST", headers: { "Content-Type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model, max_tokens: 1024, system: systemMessage, messages: messages.filter((m: any) => m.role !== 'system') }) });
      const data = await llmRes.json();
      if (data.error) throw new Error(data.error.message);
      res.json({ text: data.content[0].text });
    } else {
      const endpoint = PROVIDER_URLS[provider] || PROVIDER_URLS["openai"];
      const llmRes = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ model, messages: [{ role: "system", content: systemMessage }, ...messages] }) });
      const data = await llmRes.json();
      if (data.error) throw new Error(data.error.message);
      res.json({ text: data.choices[0].message.content });
    }
  } catch (error: any) { res.status(500).json({ error: error.message }); }
});

apiApp.post('/api/chat/tts-token', (req, res) => {
  const { text, apiKey, voiceId } = req.body;
  const token = crypto.randomUUID();
  ttsJobs.set(token, { text, apiKey, voiceId });
  res.json({ token });
});

apiApp.get('/api/chat/tts/:token', async (req, res) => {
  const { token } = req.params;
  const job = ttsJobs.get(token);
  if (!job) return res.status(404).send("Expired");
  const elRes = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${job.voiceId}/stream`, { method: "POST", headers: { "Content-Type": "application/json", "xi-api-key": job.apiKey }, body: JSON.stringify({ text: job.text, model_id: "eleven_flash_v2_5" }) });
  res.setHeader('Content-Type', 'audio/mpeg');
  if (elRes.body) Readable.fromWeb(elRes.body as any).pipe(res);
});
