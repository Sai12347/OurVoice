import React, { useRef, useState } from 'react';
import { BookmarkCheck, Copy, Check, Printer, Clock, Users, Sparkles, Utensils, Play, Square, Volume2 } from 'lucide-react';

function formatWhatsAppText(recipe) {
  const lines = [];
  lines.push(`*${recipe.title || 'Family Recipe'}*`);
  if (recipe.cookedBy) lines.push(`_From the kitchen of ${recipe.cookedBy}_`);
  const meta = [
    recipe.servings && `Serves: ${recipe.servings}`,
    recipe.prepTime && `Prep: ${recipe.prepTime}`,
    recipe.cookTime && `Cook: ${recipe.cookTime}`,
  ].filter(Boolean);
  if (meta.length) lines.push(meta.join(' • '));

  if (recipe.ingredients?.length) {
    lines.push('\n*Ingredients:*');
    for (const ing of recipe.ingredients) {
      const qty = ing.quantity ? ` — ${ing.quantity}` : '';
      const andaaza = ing.andaaza_note ? ` _("${ing.andaaza_note}")_` : '';
      lines.push(`• ${ing.item}${qty}${andaaza}`);
    }
  }

  if (recipe.steps?.length) {
    lines.push('\n*Steps:*');
    for (const step of recipe.steps) {
      const cue = step.cue ? ` _(${step.cue})_` : '';
      lines.push(`${step.order}. ${step.instruction}${cue}`);
    }
  }

  if (recipe.tips?.length) {
    lines.push('\n*Kitchen Tips:*');
    for (const tip of recipe.tips) lines.push(`- ${tip}`);
  }

  if (recipe.storyNote) {
    lines.push(`\n*Memory:* ${recipe.storyNote}`);
  }

  lines.push('\n_Recorded with OurVoice_');
  return lines.join('\n');
}

export function RecipeCard({ recipe, onSave, saving, savedToast, onQuickStart }) {
  const [copied, setCopied] = useState(false);
  const [playingClipId, setPlayingClipId] = useState(null);
  const clipAudioRef = useRef(null);

  const toggleClip = (clip) => {
    if (clipAudioRef.current) {
      clipAudioRef.current.pause();
      clipAudioRef.current = null;
    }
    if (playingClipId === clip.id) {
      setPlayingClipId(null);
      return;
    }
    const audio = new Audio(clip.audioDataUrl);
    clipAudioRef.current = audio;
    setPlayingClipId(clip.id);
    audio.onended = () => setPlayingClipId(null);
    audio.onerror = () => setPlayingClipId(null);
    audio.play().catch(() => setPlayingClipId(null));
  };

  const hasContent =
    Boolean(recipe.title) ||
    recipe.ingredients?.length > 0 ||
    recipe.steps?.length > 0 ||
    recipe.voiceClips?.length > 0;

  const handleCopyWhatsApp = async () => {
    await navigator.clipboard.writeText(formatWhatsAppText(recipe));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!hasContent) {
    return (
      <div className="panel recipe-card">
        <div className="empty-state">
          <Utensils size={38} color="#c8553d" />
          <h3 className="serif">Your live Recipe Card will appear here</h3>
          <p style={{ maxWidth: 440, margin: '0 auto', lineHeight: 1.55 }}>
            Tap the mic and start talking like you’re explaining a dish to someone in the kitchen.
            OurVoice captures ingredients, preserves <em>“andaaza”</em> cues, and reorders steps automatically.
          </p>
          <div className="starter-chips">
            <button
              type="button"
              className="btn"
              onClick={() =>
                onQuickStart(
                  'Aaj main apni Mummy ki Dal Tadka ki recipe save karna chahta hoon, 4 logon ke liye.'
                )
              }
            >
              Try: “Mummy ki Dal Tadka” (Hinglish)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                onQuickStart(
                  "Let's record my grandma's masala chai recipe for 2 cups."
                )
              }
            >
              Try: “Grandma’s Masala Chai” (English)
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel recipe-card">
      <div className="recipe-header">
        <div>
          <h2 className="recipe-title">{recipe.title || 'Untitled Family Recipe'}</h2>
          {recipe.cookedBy && (
            <p className="recipe-by">From the kitchen of {recipe.cookedBy}</p>
          )}
          <div className="meta-badges">
            {recipe.servings && (
              <span className="pill">
                <Users size={13} /> {recipe.servings}
              </span>
            )}
            {recipe.prepTime && (
              <span className="pill">
                <Clock size={13} /> Prep: {recipe.prepTime}
              </span>
            )}
            {recipe.cookTime && (
              <span className="pill">
                <Clock size={13} /> Cook: {recipe.cookTime}
              </span>
            )}
            {recipe.isComplete && (
              <span className="pill live">
                <Sparkles size={13} /> Ready to Share
              </span>
            )}
          </div>
        </div>

        <div className="recipe-actions">
          <button type="button" className="btn btn-sage" onClick={onSave} disabled={saving}>
            <BookmarkCheck size={15} />
            {savedToast ? 'Saved!' : saving ? 'Saving...' : 'Save Recipe'}
          </button>
          <button type="button" className="btn" onClick={handleCopyWhatsApp}>
            {copied ? <Check size={15} /> : <Copy size={15} />}
            {copied ? 'Copied!' : 'Copy for WhatsApp'}
          </button>
          <button type="button" className="btn" onClick={() => window.print()}>
            <Printer size={15} />
            Print / PDF
          </button>
        </div>
      </div>

      <div className="recipe-columns">
        <div>
          <h3 className="section-label">Ingredients ({recipe.ingredients?.length || 0})</h3>
          {recipe.ingredients?.length > 0 ? (
            <ul className="ing-list">
              {recipe.ingredients.map((ing, i) => (
                <li className="ing-item" key={i}>
                  <div className="ing-main">
                    <span>{ing.item}</span>
                    {ing.quantity && <span className="ing-qty">{ing.quantity}</span>}
                  </div>
                  {ing.andaaza_note && (
                    <span className="andaaza-tag">“{ing.andaaza_note}”</span>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p style={{ fontSize: '0.86rem', color: '#6f5f53' }}>
              Mention ingredients as you go — no need to list them all first.
            </p>
          )}
        </div>

        <div>
          <h3 className="section-label">Method ({recipe.steps?.length || 0} steps)</h3>
          {recipe.steps?.length > 0 ? (
            <ol className="step-list">
              {recipe.steps.map((step) => (
                <li className="step-item" key={step.order}>
                  <span className="step-num">{step.order}</span>
                  <div>
                    <div className="step-text">{step.instruction}</div>
                    {step.cue && <div className="step-cue">Look for: {step.cue}</div>}
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <p style={{ fontSize: '0.86rem', color: '#6f5f53' }}>
              Tell me the steps in any order — I’ll organize them cleanly.
            </p>
          )}
        </div>
      </div>

      {(recipe.tips?.length > 0 || recipe.storyNote) && (
        <div className="notes-box">
          {recipe.tips?.length > 0 && (
            <div style={{ marginBottom: recipe.storyNote ? 12 : 0 }}>
              <h3 className="section-label" style={{ marginBottom: 6 }}>
                Kitchen Tips
              </h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.88rem', lineHeight: 1.5 }}>
                {recipe.tips.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
          {recipe.storyNote && (
            <div>
              <h3 className="section-label" style={{ marginBottom: 4 }}>
                Family Note
              </h3>
              <p style={{ margin: 0, fontSize: '0.9rem', fontStyle: 'italic' }}>
                “{recipe.storyNote}”
              </p>
            </div>
          )}
        </div>
      )}
      {recipe.voiceClips?.length > 0 && (
        <div className="voice-clips-box">
          <h3 className="section-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Volume2 size={14} /> Voice Moments (In Their Own Voice)
          </h3>
          <div className="voice-clips-list">
            {recipe.voiceClips.map((clip, i) => {
              const isPlaying = playingClipId === clip.id;
              return (
                <button
                  key={clip.id || i}
                  type="button"
                  className={`voice-clip-btn ${isPlaying ? 'playing' : ''}`}
                  onClick={() => toggleClip(clip)}
                >
                  <span className="clip-icon">
                    {isPlaying ? <Square size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}
                  </span>
                  <span className="clip-text">“{clip.text}”</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
