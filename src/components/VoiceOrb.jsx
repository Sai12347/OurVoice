import React from 'react';
import { Mic, Square, Volume2, Loader2 } from 'lucide-react';

export function VoiceOrb({ status, micLevel, handsFree, onToggleMode, onPress }) {
  const ringScale = status === 'listening' ? 1 + micLevel * 0.45 : status === 'speaking' ? 1.15 : 1;

  const statusText = {
    idle: handsFree ? 'Tap to start hands-free' : 'Tap to speak',
    listening: handsFree ? 'Listening... pause when done' : 'Listening... tap to send',
    thinking: 'Racing OpenAI & Gemini...',
    speaking: 'Speaking... tap to interrupt',
  }[status];

  const hintText = {
    idle: 'Speak naturally in English, Hinglish, or Hindi — even out of order.',
    listening: 'Say ingredients, steps, or "andaaze se" notes just like you cook.',
    thinking: 'Whichever API responds first wins & cancels the slower one.',
    speaking: 'Tap anytime to jump in (barge-in enabled).',
  }[status];

  return (
    <div className="voice-stage">
      <div className="orb-wrap">
        <div
          className="orb-ring"
          style={{
            transform: `scale(${ringScale})`,
            opacity: status === 'idle' ? 0.45 : 0.9,
          }}
        />
        <button
          type="button"
          className={`orb-btn ${status}`}
          onClick={onPress}
          aria-label={statusText}
        >
          {status === 'listening' && <Square size={30} fill="currentColor" />}
          {status === 'thinking' && <Loader2 size={32} className="spin" />}
          {status === 'speaking' && <Volume2 size={32} />}
          {status === 'idle' && <Mic size={32} />}
        </button>
      </div>

      <div>
        <p className="stage-status">{statusText}</p>
        <p className="stage-hint">{hintText}</p>
      </div>

      <div className="mode-row">
        <button
          type="button"
          className={`mode-chip ${!handsFree ? 'active' : ''}`}
          onClick={() => onToggleMode(false)}
        >
          Tap-to-Talk (Noisy Kitchen)
        </button>
        <button
          type="button"
          className={`mode-chip ${handsFree ? 'active' : ''}`}
          onClick={() => onToggleMode(true)}
        >
          Hands-Free Auto
        </button>
      </div>
    </div>
  );
}
