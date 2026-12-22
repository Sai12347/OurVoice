import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Handles microphone recording, live RMS audio level, optional hands-free
 * silence detection (VAD), audio playback, and instant barge-in interruption.
 */
// Tiny 1-sample silent WAV used to unlock mobile Safari/Chrome audio on first tap
const SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

export function useVoiceLoop({ handsFree, silenceMs = 1700, onSpeechRecorded }) {
  const [status, setStatus] = useState('idle'); // idle | listening | thinking | speaking
  const [micLevel, setMicLevel] = useState(0);
  const [micError, setMicError] = useState('');

  const mediaRecorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);
  const audioElRef = useRef(null);
  const currentUrlRef = useRef(null);
  const hasSpokenRef = useRef(false);
  const silenceStartRef = useRef(null);
  const handsFreeRef = useRef(handsFree);
  const statusRef = useRef(status);
  const ttsAbortRef = useRef(null);
  const playbackTokenRef = useRef(0);
  const safetyTimerRef = useRef(null);
  const handsFreeTimerRef = useRef(null);
  const discardRecordingRef = useRef(false);

  handsFreeRef.current = handsFree;
  statusRef.current = status;

  const clearMicError = useCallback(() => setMicError(''), []);

  const getSharedAudio = useCallback(() => {
    if (!audioElRef.current) {
      const el = new Audio();
      el.playsInline = true;
      el.preload = 'auto';
      audioElRef.current = el;
    }
    return audioElRef.current;
  }, []);

  // Must be called synchronously inside a user tap/click so mobile browsers allow playback after async fetch
  const unlockAudio = useCallback(() => {
    try {
      const el = getSharedAudio();
      el.src = SILENT_WAV;
      el.muted = true;
      const p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          el.pause();
          el.muted = false;
        }).catch(() => {
          el.muted = false;
        });
      }
    } catch {
      // ignore
    }

    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.getVoices();
        const u = new SpeechSynthesisUtterance('');
        u.volume = 0;
        window.speechSynthesis.speak(u);
      }
    } catch {
      // ignore
    }
  }, [getSharedAudio]);

  const stopAudioPlayback = useCallback(() => {
    playbackTokenRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (safetyTimerRef.current) {
      clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = null;
    }
    if (handsFreeTimerRef.current) {
      clearTimeout(handsFreeTimerRef.current);
      handsFreeTimerRef.current = null;
    }
    if (audioElRef.current) {
      audioElRef.current.onended = null;
      audioElRef.current.onerror = null;
      audioElRef.current.pause();
    }
    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
      currentUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const cleanupMic = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const stopListening = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'recording') {
      rec.stop();
    }
  }, []);

  const cancelListening = useCallback(() => {
    discardRecordingRef.current = true;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state === 'recording') {
      rec.stop();
    } else {
      cleanupMic();
      setStatus('idle');
    }
  }, [cleanupMic]);

  const startListening = useCallback(async () => {
    setMicError('');
    // Barge-in: immediately interrupt any playing assistant voice
    stopAudioPlayback();

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';

      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      hasSpokenRef.current = false;
      silenceStartRef.current = null;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };

      recorder.onstop = async () => {
        const shouldDiscard = discardRecordingRef.current;
        discardRecordingRef.current = false;
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        cleanupMic();
        if (shouldDiscard || blob.size < 1800) {
          setStatus('idle');
          return;
        }
        setStatus('thinking');
        await onSpeechRecorded(blob);
      };

      // Web Audio analyser for visual orb level + hands-free silence detection
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      source.connect(analyser);

      const data = new Uint8Array(analyser.fftSize);
      const speechThreshold = 0.022;

      const monitor = () => {
        if (!mediaRecorderRef.current || mediaRecorderRef.current.state !== 'recording') return;
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) {
          const v = (data[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / data.length);
        setMicLevel(Math.min(1, rms * 6));

        if (handsFreeRef.current) {
          const now = performance.now();
          if (rms > speechThreshold) {
            hasSpokenRef.current = true;
            silenceStartRef.current = null;
          } else if (hasSpokenRef.current) {
            if (!silenceStartRef.current) silenceStartRef.current = now;
            if (now - silenceStartRef.current > silenceMs) {
              stopListening();
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(monitor);
      };

      recorder.start(250);
      setStatus('listening');
      rafRef.current = requestAnimationFrame(monitor);
    } catch (err) {
      cleanupMic();
      setStatus('idle');
      setMicError('Microphone access was blocked or unavailable. Please allow mic permission or type below.');
    }
  }, [cleanupMic, onSpeechRecorded, silenceMs, stopAudioPlayback, stopListening]);

  const speakText = useCallback(
    async (text, langCode = 'en-IN', languageName = '') => {
      stopAudioPlayback();
      const token = playbackTokenRef.current;
      const ttsController = new AbortController();
      ttsAbortRef.current = ttsController;
      setStatus('speaking');

      const finishSpeaking = () => {
        if (playbackTokenRef.current !== token) return;
        setStatus('idle');
        if (handsFreeRef.current) {
          // Small breathing room before re-opening mic in hands-free mode
          handsFreeTimerRef.current = setTimeout(() => {
            handsFreeTimerRef.current = null;
            if (playbackTokenRef.current === token && handsFreeRef.current && statusRef.current === 'idle') {
              startListening();
            }
          }, 350);
        }
      };

      // 1. Server-side Neural TTS (Gemini TTS / OpenAI TTS) — works identically on all phones & Indian languages
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text, languageName }),
          signal: ttsController.signal,
        });

        if (playbackTokenRef.current !== token) return;

        if (res.ok) {
          const blob = await res.blob();
          if (playbackTokenRef.current !== token) return;
          const url = URL.createObjectURL(blob);
          currentUrlRef.current = url;
          const audio = getSharedAudio();
          audio.muted = false;
          audio.src = url;
          audio.onended = () => {
            if (currentUrlRef.current === url) {
              URL.revokeObjectURL(url);
              currentUrlRef.current = null;
            }
            finishSpeaking();
          };
          audio.onerror = () => {
            if (currentUrlRef.current === url) {
              URL.revokeObjectURL(url);
              currentUrlRef.current = null;
            }
            finishSpeaking();
          };
          await audio.play();
          return;
        }
      } catch (err) {
        if (err?.name === 'AbortError' || playbackTokenRef.current !== token) {
          return;
        }
        // Fall through to browser speechSynthesis
      } finally {
        if (ttsAbortRef.current === ttsController) {
          ttsAbortRef.current = null;
        }
      }

      if (playbackTokenRef.current !== token) return;

      // 2. Unlocked browser SpeechSynthesis fallback (with safety timeout so mobile never gets stuck)
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        let finished = false;
        const doneOnce = () => {
          if (finished) return;
          finished = true;
          if (safetyTimerRef.current) {
            clearTimeout(safetyTimerRef.current);
            safetyTimerRef.current = null;
          }
          finishSpeaking();
        };
        safetyTimerRef.current = setTimeout(doneOnce, Math.max(6000, text.length * 110));

        const utter = new SpeechSynthesisUtterance(text);
        const normalized = (langCode || 'en-IN').toLowerCase();
        const shortLang = normalized.split('-')[0];
        utter.lang = langCode || 'en-IN';

        const voices = window.speechSynthesis.getVoices();
        const preferred =
          voices.find((v) => v.lang.toLowerCase() === normalized) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(`${shortLang}-`)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith(shortLang)) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('hi-in')) ||
          voices.find((v) => v.lang.toLowerCase().startsWith('en'));

        if (preferred) utter.voice = preferred;
        utter.rate = 0.98;
        utter.onend = doneOnce;
        utter.onerror = doneOnce;
        window.speechSynthesis.speak(utter);
      } else {
        finishSpeaking();
      }
    },
    [getSharedAudio, startListening, stopAudioPlayback]
  );

  useEffect(() => {
    return () => {
      discardRecordingRef.current = true;
      stopAudioPlayback();
      cleanupMic();
    };
  }, [cleanupMic, stopAudioPlayback]);

  return {
    status,
    setStatus,
    micLevel,
    micError,
    clearMicError,
    unlockAudio,
    startListening,
    stopListening,
    cancelListening,
    stopAudioPlayback,
    speakText,
  };
}
