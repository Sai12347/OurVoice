import { SYSTEM_PROMPT } from './prompt.js';

const OPENAI_CHAT_MODEL = process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini';
const GROQ_CHAT_MODEL = process.env.GROQ_CHAT_MODEL || 'llama-3.3-70b-versatile';
const GEMINI_CHAT_MODEL = process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_BACKUP_MODEL = process.env.GEMINI_BACKUP_MODEL || 'gemini-3.1-flash-lite';
const OPENAI_TTS_VOICE = process.env.OPENAI_TTS_VOICE || 'nova';

export function getProviderConfig() {
  const hasOpenAI = Boolean(process.env.OPENAI_API_KEY && !process.env.OPENAI_API_KEY.startsWith('sk-your-'));
  const hasGroq = Boolean(process.env.GROQ_API_KEY && !process.env.GROQ_API_KEY.startsWith('gsk_your'));
  const hasGemini = Boolean(process.env.GEMINI_API_KEY && !process.env.GEMINI_API_KEY.startsWith('your-'));
  return {
    openai: hasOpenAI,
    groq: hasGroq,
    gemini: hasGemini,
    raceEnabled: hasOpenAI || hasGroq || hasGemini,
    models: {
      openai: OPENAI_CHAT_MODEL,
      groq: GROQ_CHAT_MODEL,
      gemini: GEMINI_CHAT_MODEL,
      geminiBackup: GEMINI_BACKUP_MODEL,
    },
  };
}

/**
 * Core Dual-API Racing Engine (Request Hedging)
 * Fires all configured providers in parallel with individual AbortControllers.
 * Whichever returns a valid result FIRST wins immediately; slower requests are aborted.
 * If one provider fails (rate limit / network error), automatically falls back to the other.
 */
async function raceProviders(tasks) {
  if (tasks.length === 0) {
    throw new Error('No AI providers configured. Add OPENAI_API_KEY and/or GEMINI_API_KEY in .env');
  }

  const controllers = new Map();
  const providerStats = {};
  const startTimes = new Map();

  for (const task of tasks) {
    controllers.set(task.name, new AbortController());
    providerStats[task.name] = { status: 'running', ms: null };
    startTimes.set(task.name, performance.now());
  }

  let winnerName = null;
  let errorsCount = 0;

  const racedPromises = tasks.map((task) => {
    const controller = controllers.get(task.name);
    return task
      .run(controller.signal)
      .then((result) => {
        const ms = Math.round(performance.now() - startTimes.get(task.name));
        if (!winnerName) {
          winnerName = task.name;
          providerStats[task.name] = { status: 'won', ms };
          // Immediately abort all slower in-flight providers
          for (const [otherName, otherCtrl] of controllers.entries()) {
            if (otherName !== task.name && providerStats[otherName].status === 'running') {
              otherCtrl.abort();
              providerStats[otherName] = { status: 'aborted', ms };
            }
          }
          return {
            result,
            telemetry: {
              winner: task.name,
              winnerMs: ms,
              raced: tasks.length > 1,
              fallbackUsed: errorsCount > 0,
              providers: providerStats,
            },
          };
        }
        // Finished after another provider already won
        providerStats[task.name] = { status: 'late', ms };
        throw new Error(`${task.name} finished after ${winnerName}`);
      })
      .catch((err) => {
        const ms = Math.round(performance.now() - startTimes.get(task.name));
        if (err.name === 'AbortError' || providerStats[task.name].status === 'aborted') {
          providerStats[task.name] = { status: 'aborted', ms };
        } else {
          errorsCount += 1;
          providerStats[task.name] = { status: 'failed', ms, error: err.message };
        }
        throw err;
      });
  });

  try {
    return await Promise.any(racedPromises);
  } catch (aggErr) {
    const details = Object.entries(providerStats)
      .map(([k, v]) => `${k}: ${v.error || v.status}`)
      .join(' | ');
    throw new Error(`All providers failed (${details})`);
  }
}

function safeParseJson(rawText) {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  const parsed = JSON.parse(cleaned);
  if (!parsed || typeof parsed.reply !== 'string' || !parsed.reply.trim()) {
    throw new Error('Model response missing "reply" field');
  }
  return parsed;
}

async function callOpenAIChat(messages, caseData, signal) {
  const apiMessages = [
    {
      role: 'system',
      content: `${SYSTEM_PROMPT}\n\nCURRENT CASE STATE JSON:\n${JSON.stringify(caseData)}`,
    },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OPENAI_CHAT_MODEL,
      messages: apiMessages,
      temperature: 0.5,
      response_format: { type: 'json_object' },
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`OpenAI ${res.status}: ${body.slice(0, 140)}`);
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('OpenAI returned empty content');
  return safeParseJson(content);
}

async function callGeminiChat(messages, caseData, signal, model = GEMINI_CHAT_MODEL) {
  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: {
        parts: [
          {
            text: `${SYSTEM_PROMPT}\n\nCURRENT CASE STATE JSON:\n${JSON.stringify(caseData)}`,
          },
        ],
      },
      contents,
      generationConfig: {
        temperature: 0.5,
        responseMimeType: 'application/json',
      },
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini ${res.status}: ${body.slice(0, 140)}`);
  }

  const data = await res.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) throw new Error('Gemini returned empty content');
  return safeParseJson(content);
}

async function callGroqChat(messages, caseData, signal) {
  const apiMessages = [
    {
      role: 'system',
      content: `${SYSTEM_PROMPT}\n\nCURRENT CASE STATE JSON:\n${JSON.stringify(caseData)}`,
    },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: GROQ_CHAT_MODEL,
      messages: apiMessages,
      temperature: 0.5,
      response_format: { type: 'json_object' },
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Groq ${res.status}: ${body.slice(0, 140)}`);
  }

  const data = await res.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('Groq returned empty content');
  return safeParseJson(content);
}

export async function raceChat(messages, recipe) {
  const cfg = getProviderConfig();
  const tasks = [];

  if (cfg.groq) {
    tasks.push({
      name: 'groq',
      run: (signal) => callGroqChat(messages, recipe, signal),
    });
  }
  if (cfg.openai) {
    tasks.push({
      name: 'openai',
      run: (signal) => callOpenAIChat(messages, recipe, signal),
    });
  }
  if (cfg.gemini) {
    tasks.push({
      name: 'gemini',
      run: (signal) => callGeminiChat(messages, recipe, signal, GEMINI_CHAT_MODEL),
    });
    if (GEMINI_BACKUP_MODEL && GEMINI_BACKUP_MODEL !== GEMINI_CHAT_MODEL) {
      tasks.push({
        name: 'gemini-lite',
        run: (signal) => callGeminiChat(messages, recipe, signal, GEMINI_BACKUP_MODEL),
      });
    }
  }

  return raceProviders(tasks);
}

async function callOpenAITranscribe(audioBuffer, mimeType, filename, signal) {
  const form = new FormData();
  const blob = new Blob([audioBuffer], { type: mimeType || 'audio/webm' });
  form.append('file', blob, filename || 'speech.webm');
  form.append('model', 'whisper-1');
  form.append(
    'prompt',
    'Multilingual Indian family safety and health conversation in any Indian language (Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese, Urdu, English, Hinglish). Terms like OTP, KYC, UPI, digital arrest, tablet, doctor.'
  );

  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
    },
    body: form,
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`OpenAI Whisper ${res.status}: ${body.slice(0, 140)}`);
  }

  const data = await res.json();
  const text = (data.text || '').trim();
  if (!text) throw new Error('Empty transcription');
  return text;
}

async function callGeminiTranscribe(audioBuffer, mimeType, signal, model = GEMINI_CHAT_MODEL) {
  const base64Audio = audioBuffer.toString('base64');
  const cleanMime = (mimeType || 'audio/webm').split(';')[0];
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`;

  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: 'Automatically detect the spoken language (supports ALL Indian languages: Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese, Urdu, Konkani, Nepali, English, or mixed Hinglish/Tenglish/Tanglish) and transcribe this voice clip verbatim in its natural script. Return ONLY the spoken transcript, nothing else. If there is only silence or noise, return an empty string.',
            },
            {
              inlineData: {
                mimeType: cleanMime,
                data: base64Audio,
              },
            },
          ],
        },
      ],
      generationConfig: { temperature: 0 },
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini STT ${res.status}: ${body.slice(0, 140)}`);
  }

  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
  if (!text) throw new Error('Empty transcription');
  return text;
}

async function callGroqTranscribe(audioBuffer, mimeType, filename, signal) {
  const form = new FormData();
  const blob = new Blob([audioBuffer], { type: mimeType || 'audio/webm' });
  form.append('file', blob, filename || 'speech.webm');
  form.append('model', 'whisper-large-v3-turbo');
  form.append(
    'prompt',
    'Multilingual Indian family safety and health conversation in any Indian language (Hindi, Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Assamese, Urdu, English, Hinglish). Terms like OTP, KYC, UPI, digital arrest, tablet, doctor.'
  );

  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.GROQ_API_KEY}`,
    },
    body: form,
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Groq Whisper ${res.status}: ${body.slice(0, 140)}`);
  }

  const data = await res.json();
  const text = (data.text || '').trim();
  if (!text) throw new Error('Empty transcription');
  return text;
}

export async function raceTranscribe(audioBuffer, mimeType, filename) {
  const cfg = getProviderConfig();
  const tasks = [];

  if (cfg.groq) {
    tasks.push({
      name: 'groq',
      run: (signal) => callGroqTranscribe(audioBuffer, mimeType, filename, signal),
    });
  }
  if (cfg.openai) {
    tasks.push({
      name: 'openai',
      run: (signal) => callOpenAITranscribe(audioBuffer, mimeType, filename, signal),
    });
  }
  if (cfg.gemini) {
    tasks.push({
      name: 'gemini',
      run: (signal) => callGeminiTranscribe(audioBuffer, mimeType, signal, GEMINI_CHAT_MODEL),
    });
    if (GEMINI_BACKUP_MODEL && GEMINI_BACKUP_MODEL !== GEMINI_CHAT_MODEL) {
      tasks.push({
        name: 'gemini-lite',
        run: (signal) => callGeminiTranscribe(audioBuffer, mimeType, signal, GEMINI_BACKUP_MODEL),
      });
    }
  }

  return raceProviders(tasks);
}

export async function synthesizeSpeech(text) {
  const cfg = getProviderConfig();
  if (!cfg.openai) return null;

  const res = await fetch('https://api.openai.com/v1/audio/speech', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'tts-1',
      voice: OPENAI_TTS_VOICE,
      input: text,
      response_format: 'mp3',
      speed: 1.03,
    }),
  });

  if (!res.ok) {
    return null;
  }

  const arrayBuffer = await res.arrayBuffer();
  return Buffer.from(arrayBuffer);
}
