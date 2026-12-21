import React, { useState } from 'react';
import { Zap, ChevronDown, ChevronUp } from 'lucide-react';

export function RaceTelemetry({ history, health }) {
  const [open, setOpen] = useState(true);

  const openaiWins = history.filter((h) => h.winner === 'openai').length;
  const groqWins = history.filter((h) => h.winner === 'groq').length;
  const geminiWins = history.filter((h) => h.winner === 'gemini' || h.winner === 'gemini-lite').length;
  const avgMs =
    history.length > 0
      ? Math.round(history.reduce((acc, h) => acc + (h.winnerMs || 0), 0) / history.length)
      : 0;

  return (
    <div className="telemetry-box">
      <div className="telemetry-header" onClick={() => setOpen((o) => !o)}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Zap size={14} color="#c8553d" />
          Dual-API Speed Race ({[health?.groq && 'Groq', health?.gemini && 'Gemini', health?.openai && 'OpenAI'].filter(Boolean).join(' vs ') || 'Ready'})
        </span>
        {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
      </div>

      {open && (
        <>
          <div className="telemetry-grid">
            <div className="stat-card">
              <div className="stat-label">Scoreboard</div>
              <div className="stat-val">
                Gemini {geminiWins}
                {health?.groq || groqWins > 0 ? ` · Groq ${groqWins}` : ''}
                {health?.openai || openaiWins > 0 ? ` · OpenAI ${openaiWins}` : ''}
              </div>
            </div>
            <div className="stat-card">
              <div className="stat-label">Avg Winning Latency</div>
              <div className="stat-val">{avgMs ? `${avgMs} ms` : '—'}</div>
            </div>
          </div>

          {history.length > 0 && (
            <div className="race-log">
              {history.slice(0, 4).map((item, idx) => (
                <div className="race-row" key={idx}>
                  <span>
                    <strong>{item.stage}</strong> ·{' '}
                    <span style={{ textTransform: 'capitalize', color: '#3d6b52', fontWeight: 700 }}>
                      {item.winner} won
                    </span>
                    {item.fallbackUsed ? ' (failover)' : ''}
                  </span>
                  <span>
                    <strong>{item.winnerMs}ms</strong>
                    {item.raced && !item.fallbackUsed ? ' · other aborted' : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
