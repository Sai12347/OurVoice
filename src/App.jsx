import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardList, Plus, Send, ShieldCheck, Volume2 } from 'lucide-react';
import { useVoiceLoop } from './hooks/useVoiceLoop.js';
import { VoiceOrb } from './components/VoiceOrb.jsx';
import { RaceTelemetry } from './components/RaceTelemetry.jsx';
import { ActionCard } from './components/ActionCard.jsx';
import { HistoryDrawer } from './components/HistoryDrawer.jsx';

const STORAGE_KEY = 'ourvoice_active_session_v1';

const EMPTY_CASE = {
  id: '',
  mode: 'general',
  title: '',
  personName: '',
  summary: '',
  riskLevel: '',
  scamType: '',
  callerInfo: '',
  redFlags: [],
  doNotDo: [],
  nextSteps: [],
  spotNextTime: [],
  doctorOrClinic: '',
  medicines: [],
  warningSigns: [],
  questionsForDoctor: [],
  voiceClips: [],
  messages: [],
  detectedLanguage: null,
  isComplete: false,
};

const WELCOME_MSG = {
  role: 'assistant',
  content:
    'Hello! I am OurVoice, your family safety and health guard. Speak in ANY Indian language — Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, or English — no need to select a language. Just tap and talk!',
};

function blobToDataUrl(blob) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => resolve('');
    reader.readAsDataURL(blob);
  });
}

export default function App() {
  const [health, setHealth] = useState(null);
  const [handsFree, setHandsFree] = useState(false);
  const [messages, setMessages] = useState([WELCOME_MSG]);
  const [detectedLang, setDetectedLang] = useState(null);
  const [caseData, setCaseData] = useState(EMPTY_CASE);
  const [raceHistory, setRaceHistory] = useState([]);
  const [textInput, setTextInput] = useState('');
  const [error, setError] = useState('');
  const [savedCases, setSavedCases] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  const messagesRef = useRef(messages);
  const caseRef = useRef(caseData);
  const transcriptEndRef = useRef(null);
  const toastTimerRef = useRef(null);

  messagesRef.current = messages;
  caseRef.current = caseData;

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Restore active session on reload + load all saved history from backend
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const restored = JSON.parse(raw);
        if (restored?.caseData) setCaseData(restored.caseData);
        if (Array.isArray(restored?.messages) && restored.messages.length > 0) {
          setMessages(restored.messages);
        }
        if (restored?.detectedLang) setDetectedLang(restored.detectedLang);
      }
    } catch {
      // ignore corrupted local storage
    }

    fetch('/api/health')
      .then((r) => r.json())
      .then(setHealth)
      .catch(() => setError('Backend server is not running on port 3088. Run "npm run dev".'));

    fetch('/api/cases')
      .then((r) => r.json())
      .then((d) => setSavedCases(d.cases || []))
      .catch(() => {});
  }, []);

  // Auto-persist active session to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ caseData, messages, detectedLang })
      );
    } catch {
      // ignore storage quota errors
    }
  }, [caseData, messages, detectedLang]);

  const persistSessionToServer = useCallback(async (sessionPayload) => {
    try {
      const res = await fetch('/api/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ caseData: sessionPayload }),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (data.caseData) {
        setSavedCases((prev) => [data.caseData, ...prev.filter((c) => c.id !== data.caseData.id)]);
        return data.caseData;
      }
    } catch {
      // keep silent during background auto-save
    }
    return null;
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendTurn = useCallback(async (userText, speakFn, spokenLanguage = null) => {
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
          caseData: caseRef.current,
          spokenLanguage,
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

      const sessionId = caseRef.current.id || `case_${Date.now()}`;
      const updatedMessages = [
        ...nextMessages,
        {
          role: 'assistant',
          content: data.reply,
          detectedLanguage: data.detectedLanguage,
          telemetry: data.telemetry,
        },
      ];

      const fullSession = {
        ...data.caseData,
        id: sessionId,
        voiceClips: caseRef.current.voiceClips || [],
        messages: updatedMessages,
        detectedLanguage: data.detectedLanguage || caseRef.current.detectedLanguage || null,
      };

      setCaseData(fullSession);
      if (data.telemetry) {
        setRaceHistory((prev) => [{ stage: 'LLM', ...data.telemetry }, ...prev].slice(0, 20));
      }
      if (data.detectedLanguage) {
        setDetectedLang(data.detectedLanguage);
      }

      setMessages(updatedMessages);

      // Automatically save every conversation turn to persistent server history
      persistSessionToServer(fullSession);

      await speakFn(
        data.reply,
        data.detectedLanguage?.code || 'en-IN',
        data.detectedLanguage?.name || ''
      );
    } catch (err) {
      setError(err.message);
      return false;
    }
    return true;
  }, [persistSessionToServer]);

  const handleSpeechRecorded = useCallback(
    async (audioBlob) => {
      setError('');
      try {
        const form = new FormData();
        form.append('audio', audioBlob, 'voice.webm');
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

        const audioDataUrl = await blobToDataUrl(audioBlob);
        if (audioDataUrl && data.text) {
          const clip = {
            id: `clip_${Date.now()}`,
            text: data.text,
            audioDataUrl,
          };
          const updatedClips = [...(caseRef.current.voiceClips || []), clip].slice(-8);
          caseRef.current = { ...caseRef.current, voiceClips: updatedClips };
          setCaseData((prev) => ({ ...prev, voiceClips: updatedClips }));
        }

        const ok = await sendTurn(data.text, speakTextRef.current, data.detectedLanguage || null);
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
    voice.unlockAudio();
    if (voice.status === 'listening') {
      voice.stopListening();
    } else if (voice.status === 'speaking') {
      voice.startListening();
    } else if (voice.status === 'idle') {
      voice.startListening();
    }
  };

  const handleTextSubmit = async (e) => {
    e.preventDefault();
    if (!textInput.trim() || voice.status === 'thinking') return;
    voice.unlockAudio();
    const val = textInput;
    setTextInput('');
    voice.setStatus('thinking');
    const ok = await sendTurn(val, voice.speakText);
    if (!ok) voice.setStatus('idle');
  };

  const handleQuickStart = async (promptText) => {
    if (voice.status === 'thinking') return;
    voice.unlockAudio();
    voice.setStatus('thinking');
    const ok = await sendTurn(promptText, voice.speakText);
    if (!ok) voice.setStatus('idle');
  };

  const handleSaveCase = async () => {
    setSaving(true);
    try {
      const payload = {
        ...caseRef.current,
        id: caseRef.current.id || `case_${Date.now()}`,
        messages: messagesRef.current,
        detectedLanguage: detectedLang,
      };
      const saved = await persistSessionToServer(payload);
      if (!saved) throw new Error('Failed to save');
      setCaseData(saved);
      setSavedToast(true);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setSavedToast(false), 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCase = async (id) => {
    try {
      const res = await fetch(`/api/cases/${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete saved case');
      setSavedCases((prev) => prev.filter((c) => c.id !== id));
    } catch (err) {
      setError(err.message);
    }
  };

  const handleNewCheck = () => {
    voice.cancelListening();
    voice.stopAudioPlayback();
    setCaseData(EMPTY_CASE);
    setMessages([WELCOME_MSG]);
    setDetectedLang(null);
    setError('');
    voice.clearMicError();
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <ShieldCheck size={20} />
          </div>
          <div>
            <h1 className="brand-title">OurVoice</h1>
            <div className="brand-sub">Family Scam & Health Voice Guard</div>
          </div>
        </div>

        <div className="topbar-actions">
          {detectedLang && (
            <span className="pill live">
              Language: {detectedLang.name}
            </span>
          )}
          <button type="button" className="btn" onClick={() => setDrawerOpen(true)}>
            <ClipboardList size={15} />
            Family Log ({savedCases.length})
          </button>
          <button type="button" className="btn btn-primary" onClick={handleNewCheck}>
            <Plus size={15} />
            New Check
          </button>
        </div>
      </header>

      {(error || voice.micError) && (
        <div className="error-banner">
          <span>{error || voice.micError}</span>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setError('');
              voice.clearMicError();
            }}
          >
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
                {m.role === 'assistant' && (
                  <div className="msg-meta" style={{ justifyContent: 'space-between' }}>
                    <span>{m.detectedLanguage ? m.detectedLanguage.name : ''}</span>
                    <button
                      type="button"
                      onClick={() => {
                        voice.unlockAudio();
                        voice.speakText(
                          m.content,
                          m.detectedLanguage?.code || 'en-IN',
                          m.detectedLanguage?.name || ''
                        );
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: '#3d6b52',
                        fontSize: '0.72rem',
                        fontWeight: 600,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      <Volume2 size={12} /> Listen
                    </button>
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

        <ActionCard
          caseData={caseData}
          onSave={handleSaveCase}
          saving={saving}
          savedToast={savedToast}
          onQuickStart={handleQuickStart}
        />
      </main>

      <HistoryDrawer
        open={drawerOpen}
        cases={savedCases}
        onClose={() => setDrawerOpen(false)}
        onSelect={(item) => {
          setCaseData(item);
          if (Array.isArray(item.messages) && item.messages.length > 0) {
            setMessages(item.messages);
          } else {
            setMessages([WELCOME_MSG]);
          }
          setDetectedLang(item.detectedLanguage || null);
          setDrawerOpen(false);
        }}
        onDelete={handleDeleteCase}
      />
    </div>
  );
}
