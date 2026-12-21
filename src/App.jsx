import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookOpen, Mic, Plus, Send, Zap } from 'lucide-react';
import { useVoiceLoop } from './hooks/useVoiceLoop.js';
import { VoiceOrb } from './components/VoiceOrb.jsx';
import { RaceTelemetry } from './components/RaceTelemetry.jsx';
import { RecipeCard } from './components/RecipeCard.jsx';
import { CookbookDrawer } from './components/CookbookDrawer.jsx';

const EMPTY_RECIPE = {
  title: '',
  cookedBy: '',
  servings: '',
  prepTime: '',
  cookTime: '',
  ingredients: [],
  steps: [],
  tips: [],
  storyNote: '',
  voiceClips: [],
  isComplete: false,
};

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}

const WELCOME_MSG = {
  role: 'assistant',
  content:
    'Namaste! Tell me which dish we are saving today — speak in English, Hinglish, or Hindi, and I will write down the recipe as we talk.',
};

export default function App() {
  const [health, setHealth] = useState(null);
  const [handsFree, setHandsFree] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MSG]);
  const [recipe, setRecipe] = useState(EMPTY_RECIPE);
  const [raceHistory, setRaceHistory] = useState([]);
  const [textInput, setTextInput] = useState('');
  const [error, setError] = useState('');
  const [savedRecipes, setSavedRecipes] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const messagesRef = useRef(messages);
  const recipeRef = useRef(recipe);
  const transcriptEndRef = useRef(null);

  messagesRef.current = messages;
  recipeRef.current = recipe;

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setError('Backend server is not running on port 3088. Run "npm run dev".'));

    fetch('/api/recipes')
      .then((r) => r.json())
      .then((d) => setSavedRecipes(d.recipes || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendTurn = useCallback(async (userText, speakFn) => {
    if (!userText.trim()) return;
    setError('');

    const nextMessages = [...messagesRef.current, { role: 'user', content: userText.trim() }];
    setMessages(nextMessages);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: nextMessages.map(({ role, content }) => ({ role, content })),
          recipe: recipeRef.current,
        }),
      });
      const raw = await res.text();
      let data = {};
      try {
        data = raw ? JSON.parse(raw) : {};
      } catch {
        throw new Error('Backend returned an invalid response. Restart "npm run dev".');
      }
      if (!res.ok) throw new Error(data.error || `Chat request failed (${res.status})`);

      setRecipe({
        ...data.recipe,
        voiceClips: recipeRef.current.voiceClips || [],
      });
      if (data.telemetry) {
        setRaceHistory((prev) => [{ stage: 'LLM', ...data.telemetry }, ...prev].slice(0, 20));
      }

      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.reply,
          telemetry: data.telemetry,
        },
      ]);

      await speakFn(data.reply);
    } catch (err) {
      setError(err.message);
      return false;
    }
    return true;
  }, []);

  const handleSpeechRecorded = useCallback(
    async (audioBlob) => {
      setError('');
      try {
        const form = new FormData();
        form.append('audio', audioBlob, 'kitchen.webm');
        const res = await fetch('/api/transcribe', { method: 'POST', body: form });
        const raw = await res.text();
        let data = {};
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          throw new Error('Backend returned an invalid response. Restart "npm run dev".');
        }
        if (!res.ok) throw new Error(data.error || `Could not transcribe audio (${res.status})`);

        if (data.telemetry) {
          setRaceHistory((prev) => [{ stage: 'STT', ...data.telemetry }, ...prev].slice(0, 20));
        }

        // Preserve this spoken clip as a replayable "Voice Moment" on the Recipe Card
        const audioDataUrl = await blobToDataUrl(audioBlob);
        if (audioDataUrl && data.text) {
          const clip = {
            id: `clip_${Date.now()}`,
            text: data.text,
            audioDataUrl,
          };
          const updatedClips = [...(recipeRef.current.voiceClips || []), clip].slice(-8);
          recipeRef.current = { ...recipeRef.current, voiceClips: updatedClips };
          setRecipe((prev) => ({ ...prev, voiceClips: updatedClips }));
        }

        const ok = await sendTurn(data.text, speakTextRef.current);
        if (!ok) setStatusRef.current('idle');
      } catch (err) {
        setError(err.message);
        setStatusRef.current('idle');
      }
    },
    [sendTurn]
  );

  const voice = useVoiceLoop({
    handsFree,
    onSpeechRecorded: handleSpeechRecorded,
  });

  const speakTextRef = useRef(voice.speakText);
  const setStatusRef = useRef(voice.setStatus);
  speakTextRef.current = voice.speakText;
  setStatusRef.current = voice.setStatus;

  const handleOrbPress = () => {
    if (voice.status === 'listening') {
      voice.stopListening();
    } else if (voice.status === 'speaking') {
      // Instant barge-in
      voice.startListening();
    } else if (voice.status === 'idle') {
      voice.startListening();
    }
  };

  const handleTextSubmit = async (e) => {
    e.preventDefault();
    if (!textInput.trim() || voice.status === 'thinking') return;
    const val = textInput;
    setTextInput('');
    voice.setStatus('thinking');
    const ok = await sendTurn(val, voice.speakText);
    if (!ok) voice.setStatus('idle');
  };

  const handleQuickStart = async (promptText) => {
    voice.setStatus('thinking');
    const ok = await sendTurn(promptText, voice.speakText);
    if (!ok) voice.setStatus('idle');
  };

  const handleSaveRecipe = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/recipes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipe }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save');
      setRecipe({
        ...data.recipe,
        voiceClips: recipeRef.current.voiceClips || [],
      });
      setSavedRecipes((prev) => [data.recipe, ...prev.filter((r) => r.id !== data.recipe.id)]);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRecipe = async (id) => {
    await fetch(`/api/recipes/${id}`, { method: 'DELETE' });
    setSavedRecipes((prev) => prev.filter((r) => r.id !== id));
  };

  const handleNewRecipe = () => {
    voice.stopAudioPlayback();
    setRecipe(EMPTY_RECIPE);
    setMessages([WELCOME_MSG]);
    setError('');
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Mic size={19} />
          </div>
          <div>
            <h1 className="brand-title">OurVoice</h1>
            <div className="brand-sub">Family Recipe Voice Recorder</div>
          </div>
        </div>

        <div className="topbar-actions">
          {health && (
            <span className={`pill ${health.raceEnabled ? 'live' : 'warn'}`}>
              <Zap size={13} />
              {health.raceEnabled
                ? `Racing: ${[health.groq && 'Groq', health.gemini && 'Gemini', health.openai && 'OpenAI'].filter(Boolean).join(' + ')}`
                : 'Add API keys in .env'}
            </span>
          )}
          <button type="button" className="btn" onClick={() => setDrawerOpen(true)}>
            <BookOpen size={15} />
            Cookbook ({savedRecipes.length})
          </button>
          <button type="button" className="btn btn-primary" onClick={handleNewRecipe}>
            <Plus size={15} />
            New Recipe
          </button>
        </div>
      </header>

      {(error || voice.micError) && (
        <div className="error-banner">
          <span>{error || voice.micError}</span>
          <button type="button" className="btn" onClick={() => setError('')}>
            Dismiss
          </button>
        </div>
      )}

      <main className="workspace">
        <section className="panel voice-panel">
          <VoiceOrb
            status={voice.status}
            micLevel={voice.micLevel}
            handsFree={handsFree}
            onToggleMode={setHandsFree}
            onPress={handleOrbPress}
          />

          <div className="transcript-list">
            {messages.map((m, idx) => (
              <div key={idx} className={`msg ${m.role}`}>
                <div>{m.content}</div>
                {m.telemetry && (
                  <div className="msg-meta">
                    <Zap size={11} />
                    <span style={{ textTransform: 'capitalize' }}>{m.telemetry.winner}</span> won in{' '}
                    {m.telemetry.winnerMs}ms
                    {m.telemetry.fallbackUsed ? ' (failover)' : ''}
                  </div>
                )}
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>

          <form className="text-fallback" onSubmit={handleTextSubmit}>
            <input
              type="text"
              placeholder="Or type a message to test without mic..."
              value={textInput}
              onChange={(e) => setTextInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary" disabled={voice.status === 'thinking'}>
              <Send size={15} />
            </button>
          </form>

          <RaceTelemetry history={raceHistory} health={health} />
        </section>

        <RecipeCard
          recipe={recipe}
          onSave={handleSaveRecipe}
          saving={saving}
          savedToast={savedToast}
          onQuickStart={handleQuickStart}
        />
      </main>

      <CookbookDrawer
        open={drawerOpen}
        recipes={savedRecipes}
        onClose={() => setDrawerOpen(false)}
        onSelect={(rec) => {
          setRecipe(rec);
          setDrawerOpen(false);
        }}
        onDelete={handleDeleteRecipe}
      />
    </div>
  );
}
