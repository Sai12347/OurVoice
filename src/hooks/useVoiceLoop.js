import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Handles microphone recording, live RMS audio level, optional hands-free
 * silence detection (VAD), audio playback, and instant barge-in interruption.
 */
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
  const hasSpokenRef = useRef(false);
  const silenceStartRef = useRef(null);
  const handsFreeRef = useRef(handsFree);
  const statusRef = useRef(status);

  handsFreeRef.current = handsFree;
  statusRef.current = status;

  const stopAudioPlayback = useCallback(() => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = '';
      audioElRef.current = null;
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
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        cleanupMic();
        if (blob.size < 1800) {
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
    async (text, langCode = 'en-IN') => {
      stopAudioPlayback();
      setStatus('speaking');

      const finishSpeaking = () => {
        setStatus('idle');
        if (handsFreeRef.current) {
          // Small breathing room before re-opening mic in hands-free mode
          setTimeout(() => {
            if (handsFreeRef.current && statusRef.current === 'idle') {
              startListening();
            }
          }, 350);
        }
      };

      // Try OpenAI multilingual TTS first if funded
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });

        if (res.ok) {
          const blob = await res.blob();
          const url = URL.createObjectURL(blob);
          const audio = new Audio(url);
          audioElRef.current = audio;
          audio.onended = () => {
            URL.revokeObjectURL(url);
            finishSpeaking();
          };
          audio.onerror = () => {
            URL.revokeObjectURL(url);
            finishSpeaking();
          };
          await audio.play();
          return;
        }
      } catch {
        // Fall through to browser speechSynthesis
      }

      // Automatic Indian-language voice matching via browser SpeechSynthesis
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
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
        utter.onend = finishSpeaking;
        utter.onerror = finishSpeaking;
        window.speechSynthesis.speak(utter);
      } else {
        finishSpeaking();
      }
    },
    [startListening, stopAudioPlayback]
  );

  useEffect(() => {
    return () => {
      stopAudioPlayback();
      cleanupMic();
    };
  }, [cleanupMic, stopAudioPlayback]);

  return {
    status,
    setStatus,
    micLevel,
    micError,
    startListening,
    stopListening,
    stopAudioPlayback,
    speakText,
  };
}
