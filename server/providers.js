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

const PROVIDER_TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS) || 25000;

/**
 * Core Dual-API Racing Engine (Request Hedging)
 * Fires all configured providers in parallel with individual AbortControllers and timeouts.
 * Whichever returns a valid result FIRST wins immediately; slower requests are aborted.
 * If one provider fails (rate limit / timeout / network error), automatically falls back to the other.
 */
async function raceProviders(tasks, timeoutMs = PROVIDER_TIMEOUT_MS) {
  if (tasks.length === 0) {
    throw new Error('No AI providers configured. Add OPENAI_API_KEY and/or GEMINI_API_KEY in .env');
  }

  const controllers = new Map();
  const timers = new Map();
  const providerStats = {};
  const startTimes = new Map();

  for (const task of tasks) {
    const controller = new AbortController();
    controllers.set(task.name, controller);
    providerStats[task.name] = { status: 'running', ms: null };
    startTimes.set(task.name, performance.now());
    timers.set(
      task.name,
      setTimeout(() => {
        if (providerStats[task.name].status === 'running') {
          providerStats[task.name] = { status: 'timeout', ms: timeoutMs, error: `Timed out after ${timeoutMs}ms` };
          controller.abort();
        }
      }, timeoutMs)
    );
  }

  const clearTaskTimer = (name) => {
    const timer = timers.get(name);
    if (timer) {
      clearTimeout(timer);
      timers.delete(name);
    }
  };

  let winnerName = null;
  let errorsCount = 0;

  const racedPromises = tasks.map((task) => {
    const controller = controllers.get(task.name);
    return task
      .run(controller.signal)
      .then((result) => {
        clearTaskTimer(task.name);
        const ms = Math.round(performance.now() - startTimes.get(task.name));
        if (!winnerName) {
          winnerName = task.name;
          providerStats[task.name] = { status: 'won', ms };
          // Immediately abort all slower in-flight providers
          for (const [otherName, otherCtrl] of controllers.entries()) {
            clearTaskTimer(otherName);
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
        clearTaskTimer(task.name);
        const ms = Math.round(performance.now() - startTimes.get(task.name));
        if (providerStats[task.name].status === 'timeout') {
          errorsCount += 1;
        } else if (err.name === 'AbortError' || providerStats[task.name].status === 'aborted') {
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
  } catch {
    const details = Object.entries(providerStats)
      .map(([k, v]) => `${k}: ${v.error || v.status}`)
      .join(' | ');
    throw new Error(`All providers failed (${details})`);
  } finally {
    for (const name of timers.keys()) {
      clearTaskTimer(name);
    }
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

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': process.env.GEMINI_API_KEY,
    },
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

export async function raceChat(messages, caseData) {
  const cfg = getProviderConfig();
  const tasks = [];

  if (cfg.groq) {
    tasks.push({
      name: 'groq',
      run: (signal) => callGroqChat(messages, caseData, signal),
    });
  }
  if (cfg.openai) {
    tasks.push({
      name: 'openai',
      run: (signal) => callOpenAIChat(messages, caseData, signal),
    });
  }
  if (cfg.gemini) {
    tasks.push({
      name: 'gemini',
      run: (signal) => callGeminiChat(messages, caseData, signal, GEMINI_CHAT_MODEL),
    });
    if (GEMINI_BACKUP_MODEL && GEMINI_BACKUP_MODEL !== GEMINI_CHAT_MODEL) {
      tasks.push({
        name: 'gemini-lite',
        run: (signal) => callGeminiChat(messages, caseData, signal, GEMINI_BACKUP_MODEL),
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
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': process.env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            {
              text: `Listen carefully to the audio and accurately identify the EXACT Indian language being spoken (do NOT default to Hindi if the speaker is speaking Telugu, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, Odia, Urdu, or English).
Return ONLY valid JSON:
{
  "text": "exact verbatim transcript in the speaker's native script (e.g. తెలుగు for Telugu, தமிழ் for Tamil, हिन्दी for Hindi, ಕನ್ನಡ for Kannada, മലയാളം for Malayalam, English for English)",
  "language_name": "Exact language name e.g. Telugu, Tamil, Hindi, Kannada, Malayalam, English",
  "language_code": "BCP-47 code e.g. te-IN, ta-IN, hi-IN, kn-IN, ml-IN, bn-IN, mr-IN, gu-IN, pa-IN, en-IN"
}
If there is only silence or noise, return {"text":"","language_name":"English","language_code":"en-IN"}.`,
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
      generationConfig: {
        temperature: 0,
        responseMimeType: 'application/json',
      },
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini STT ${res.status}: ${body.slice(0, 140)}`);
  }

  const data = await res.json();
  const raw = (data.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
  const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned);
  const text = (parsed?.text || '').trim();
  if (!text) throw new Error('Empty transcription');
  return {
    text,
    detectedLanguage: {
      name: parsed.language_name || 'English',
      code: parsed.language_code || 'en-IN',
    },
  };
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

function pcm16ToWav(pcmBuffer, sampleRate = 24000, channels = 1) {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * channels * 2;
  const blockAlign = channels * 2;
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcmBuffer.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat = 1 (PCM)
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(16, 34); // BitsPerSample
  header.write('data', 36);
  header.writeUInt32LE(pcmBuffer.length, 40);
  return Buffer.concat([header, pcmBuffer]);
}

async function callGeminiTTS(text, signal, model = 'gemini-2.5-flash-preview-tts', languageName = '') {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const langPrompt = languageName ? `in natural ${languageName}` : 'naturally in the exact language of the text';
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': process.env.GEMINI_API_KEY,
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `Speak this calmly, warmly, and ${langPrompt}: ${text}` }] }],
      generationConfig: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: 'Kore' },
          },
        },
      },
    }),
    signal,
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Gemini TTS ${res.status}: ${body.slice(0, 120)}`);
  }

  const data = await res.json();
  const inline = data.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!inline?.data) throw new Error('Gemini TTS returned no audio');

  const rawBuf = Buffer.from(inline.data, 'base64');
  const mime = (inline.mimeType || '').toLowerCase();
  if (mime.includes('l16') || mime.includes('pcm')) {
    const rateMatch = mime.match(/rate=(\d+)/);
    const rate = rateMatch ? Number(rateMatch[1]) : 24000;
    return { buffer: pcm16ToWav(rawBuf, rate, 1), mimeType: 'audio/wav' };
  }
  return { buffer: rawBuf, mimeType: inline.mimeType || 'audio/wav' };
}

async function callOpenAITTS(text, signal) {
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
    signal,
  });

  if (!res.ok) {
    throw new Error(`OpenAI TTS ${res.status}`);
  }

  const arrayBuffer = await res.arrayBuffer();
  return { buffer: Buffer.from(arrayBuffer), mimeType: 'audio/mpeg' };
}

export async function synthesizeSpeech(text, languageName = '') {
  const cfg = getProviderConfig();
  const tasks = [];

  if (cfg.gemini) {
    tasks.push({
      name: 'gemini-tts',
      run: (signal) => callGeminiTTS(text, signal, 'gemini-2.5-flash-preview-tts', languageName),
    });
    tasks.push({
      name: 'gemini-tts-3',
      run: (signal) => callGeminiTTS(text, signal, 'gemini-3.1-flash-tts-preview', languageName),
    });
  }
  if (cfg.openai) {
    tasks.push({
      name: 'openai-tts',
      run: (signal) => callOpenAITTS(text, signal),
    });
  }

  if (tasks.length === 0) return null;

  try {
    const { result } = await raceProviders(tasks);
    return result;
  } catch {
    return null;
  }
}
