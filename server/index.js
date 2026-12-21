import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { getProviderConfig, raceChat, raceTranscribe, synthesizeSpeech } from './providers.js';
import { EMPTY_RECIPE, mergeRecipeUpdate } from './prompt.js';
import { deleteRecipe, listRecipes, saveRecipe } from './storage.js';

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

// Dual-API Raced Speech-to-Text (OpenAI Whisper vs Gemini Flash)
app.post('/api/transcribe', upload.single('audio'), async (req, res) => {
  try {
    if (!req.file || !req.file.buffer?.length) {
      return res.status(400).json({ error: 'No audio file uploaded' });
    }
    const { result: text, telemetry } = await raceTranscribe(
      req.file.buffer,
      req.file.mimetype,
      req.file.originalname
    );
    res.json({ text, telemetry });
  } catch (err) {
    console.error('[transcribe error]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Dual-API Raced Conversational Turn + Live Recipe Extraction
app.post('/api/chat', async (req, res) => {
  try {
    const { messages = [], recipe = EMPTY_RECIPE } = req.body;
    if (!Array.isArray(messages) || messages.length === 0) {
      return res.status(400).json({ error: 'messages array is required' });
    }

    const { result, telemetry } = await raceChat(messages, recipe);
    const updatedRecipe = mergeRecipeUpdate(recipe, result.recipe_update);

    res.json({
      reply: result.reply,
      recipe: updatedRecipe,
      telemetry,
    });
  } catch (err) {
    console.error('[chat error]', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Natural TTS via OpenAI (gracefully signals browser fallback if unavailable)
app.post('/api/tts', async (req, res) => {
  try {
    const { text } = req.body;
    if (!text || !text.trim()) {
      return res.status(400).json({ error: 'text is required' });
    }
    const audioBuffer = await synthesizeSpeech(text.trim());
    if (!audioBuffer) {
      return res.status(503).json({ fallback: true });
    }
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Cache-Control', 'no-store');
    res.send(audioBuffer);
  } catch (err) {
    console.error('[tts error]', err.message);
    res.status(503).json({ fallback: true });
  }
});

// Local Family Cookbook Persistence
app.get('/api/recipes', (_req, res) => {
  res.json({ recipes: listRecipes() });
});

app.post('/api/recipes', (req, res) => {
  const { recipe } = req.body;
  if (!recipe || (!recipe.title && (!recipe.ingredients || recipe.ingredients.length === 0))) {
    return res.status(400).json({ error: 'Recipe needs at least a title or one ingredient' });
  }
  const saved = saveRecipe(recipe);
  res.json({ recipe: saved });
});

app.delete('/api/recipes/:id', (req, res) => {
  const removed = deleteRecipe(req.params.id);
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
  console.log(`\nOurVoice server running at http://localhost:${PORT}`);
  console.log(
    `Providers -> OpenAI: ${cfg.openai ? 'READY' : 'missing'} | Gemini: ${cfg.gemini ? 'READY' : 'missing'} | Dual-API Race: ${cfg.raceEnabled ? 'ACTIVE' : 'single-provider mode'}\n`
  );
});
