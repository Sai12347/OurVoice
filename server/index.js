import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { getProviderConfig, raceChat, raceTranscribe, synthesizeSpeech } from './providers.js';
import { EMPTY_CASE, mergeCaseUpdate } from './prompt.js';
import { deleteCase, listCases, saveCase } from './storage.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3088;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Health + active provider check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'OurVoice',
    ...getProviderConfig(),
  });
});

// Dual-API Raced Speech-to-Text (returns transcript + audio-detected language)
app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer?.length) {
      return res.status(400).json({ error: 'No audio file uploaded' });
    }
    const { result, telemetry } = await raceTranscribe(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname
    );
    const text = typeof result === 'string' ? result : result.text;
    const detectedLanguage = typeof result === 'string' ? null : result.detectedLanguage;
    res.json({ text, detectedLanguage, telemetry });
  } catch (err) {
    console.error('[transcribe error]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Dual-API Raced Conversational Turn + Live Scam/Health Case Extraction
app.post('/api/chat', async (req, res) => {
  try {
    const { messages = [], caseData = EMPTY_CASE, spokenLanguage = null } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'messages array is required' });
    }

    const enrichedMessages = [...messages];
    if (spokenLanguage?.name && enrichedMessages.length > 0) {
      const last = enrichedMessages[enrichedMessages.length - 1];
      if (last.role === 'user') {
        enrichedMessages[enrichedMessages.length - 1] = {
          ...last,
          content: `[User's spoken audio language detected: ${spokenLanguage.name} (${spokenLanguage.code}) — YOU MUST REPLY IN ${spokenLanguage.name}!] ${last.content}`,
        };
      }
    }

    const { result, telemetry } = await raceChat(enrichedMessages, caseData);
    const updatedCase = mergeCaseUpdate(caseData, result.case_update);

    res.json({
      reply: result.reply,
      detectedLanguage: result.detected_language || spokenLanguage || { code: 'en-IN', name: 'English' },
      caseData: updatedCase,
      telemetry,
    });
  } catch (err) {
    console.error('[chat error]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Natural Multilingual TTS (races Gemini Neural TTS + OpenAI TTS; browser fallback if unavailable)
app.post('/api/tts', async (req, res) => {
  try {
    const { text, languageName = '' } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'text is required' });
    }
    const audio = await synthesizeSpeech(text.trim(), languageName);
    if (!audio?.buffer) {
      return res.status(503).json({ fallback: true });
    }
    res.setHeader('Content-Type', audio.mimeType || 'audio/wav');
    res.setHeader('Cache-Control', 'no-store');
    res.send(audio.buffer);
  } catch (err) {
    console.error('[tts error]', err.message);
    res.status(503).json({ fallback: true });
  }
});

// Local Family Safety & Health Log Persistence
app.get('/api/cases', (_req, res) => {
  res.json({ cases: listCases() });
});

app.post('/api/cases', (req, res) => {
  const { caseData } = req.body;
  if (!caseData) {
    return res.status(400).json({ error: 'caseData is required' });
  }
  const saved = saveCase(caseData);
  res.json({ caseData: saved });
});

app.delete('/api/cases/:id', (req, res) => {
  const removed = deleteCase(req.params.id);
  res.json({ ok: removed });
});

// Serve built frontend in production
const distDir = path.resolve(__dirname, '../dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  const cfg = getProviderConfig();
  console.log(`\nOurVoice Family Guard running at http://localhost:${PORT}`);
  console.log(
    `Providers -> Gemini: ${cfg.gemini ? 'READY' : 'missing'} | OpenAI: ${cfg.openai ? 'READY' : 'missing'} | Groq: ${cfg.groq ? 'READY' : 'optional'}\n`
  );
});
