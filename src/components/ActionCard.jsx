import React, { useEffect, useRef, useState } from 'react';
import {
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  HeartPulse,
  Pill,
  BookmarkCheck,
  Copy,
  Check,
  Printer,
  CalendarPlus,
  MessageCircle,
  Play,
  Square,
  Volume2,
  PhoneCall,
} from 'lucide-react';

function buildScamWhatsAppText(c) {
  const lines = [
    `🚨 *FAMILY SCAM ALERT — OurVoice*`,
    `*Verdict:* ${c.riskLevel === 'HIGH_RISK' ? 'HIGH RISK SCAM' : c.riskLevel === 'SUSPICIOUS' ? 'SUSPICIOUS — VERIFY FIRST' : 'LIKELY SAFE'}`,
    c.title && `*Incident:* ${c.title}`,
    c.scamType && `*Type:* ${c.scamType}`,
    c.callerInfo && `*Caller/Source:* ${c.callerInfo}`,
    c.summary && `\n*Summary:* ${c.summary}`,
  ].filter(Boolean);

  if (c.redFlags?.length) {
    lines.push('\n*Red Flags:*');
    c.redFlags.forEach((f) => lines.push(`• ${f}`));
  }
  if (c.doNotDo?.length) {
    lines.push('\n*DO NOT:*');
    c.doNotDo.forEach((d) => lines.push(`✖ ${d}`));
  }
  if (c.nextSteps?.length) {
    lines.push('\n*Safe Next Steps:*');
    c.nextSteps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
  }
  if (c.spotNextTime?.length) {
    lines.push('\n*How to Spot This Next Time (Fake vs Genuine):*');
    c.spotNextTime.forEach((p) => {
      lines.push(`• ❌ Fake: ${p.fake}`);
      lines.push(`  ✅ Genuine: ${p.genuine}`);
    });
  }
  lines.push('\n_Cybercrime Helpline (India): 1930 | cybercrime.gov.in_');
  return lines.join('\n');
}

function build1930Report(c) {
  return [
    `CYBERCRIME / CHAKSHU INCIDENT SUMMARY (Prepared by OurVoice)`,
    `Date/Time: ${new Date().toLocaleString()}`,
    `Suspected Scam Type: ${c.scamType || c.title || 'Suspicious Call/Message'}`,
    `Risk Assessment: ${c.riskLevel || 'SUSPICIOUS'}`,
    `Caller / Number / App: ${c.callerInfo || 'Not provided'}`,
    `Summary: ${c.summary || 'User reported a suspicious contact.'}`,
    `Red Flags Observed:\n${(c.redFlags || []).map((f) => `- ${f}`).join('\n') || '- None listed'}`,
    `Helpline: Dial 1930 or report at https://cybercrime.gov.in or https://sancharsaathi.gov.in/sfc/`,
  ].join('\n');
}

function buildHealthWhatsAppText(c) {
  const lines = [
    `💊 *FAMILY CARE & MEDICINE PLAN — OurVoice*`,
    c.title && `*Plan:* ${c.title}`,
    c.personName && `*For:* ${c.personName}`,
    c.doctorOrClinic && `*Doctor/Clinic:* ${c.doctorOrClinic}`,
    c.summary && `\n${c.summary}`,
  ].filter(Boolean);

  if (c.medicines?.length) {
    lines.push('\n*Medicine Schedule:*');
    c.medicines.forEach((m) => {
      const bits = [m.dosage, m.timing, m.foodRule, m.duration].filter(Boolean).join(' · ');
      lines.push(`• *${m.name}*${bits ? ` — ${bits}` : ''}`);
    });
  }
  if (c.warningSigns?.length) {
    lines.push('\n*⚠️ Contact Doctor If:*');
    c.warningSigns.forEach((w) => lines.push(`• ${w}`));
  }
  if (c.questionsForDoctor?.length) {
    lines.push('\n*Questions to Confirm with Pharmacist/Doctor:*');
    c.questionsForDoctor.forEach((q) => lines.push(`• ${q}`));
  }
  lines.push('\n_Note: Organized from your voice notes. Always follow your doctor’s prescription._');
  return lines.join('\n');
}

function parseDurationDays(durationStr) {
  if (!durationStr || typeof durationStr !== 'string') return 7;
  const weekMatch = durationStr.match(/(\d+)\s*week/i);
  if (weekMatch) return Math.min(90, Math.max(1, Number(weekMatch[1]) * 7));
  const dayMatch = durationStr.match(/(\d+)\s*day/i);
  if (dayMatch) return Math.min(90, Math.max(1, Number(dayMatch[1])));
  return 7;
}

function downloadMedicineIcs(c) {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const ymd = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;

  const events = [];
  (c.medicines || []).forEach((m, idx) => {
    const t = (m.timing || 'Morning').toLowerCase();
    const hours = [];
    if (t.includes('morning') || t.includes('breakfast') || t.includes('subah')) hours.push('080000');
    if (t.includes('afternoon') || t.includes('lunch') || t.includes('dopahar')) hours.push('133000');
    if (t.includes('evening') || t.includes('shaam')) hours.push('180000');
    if (t.includes('night') || t.includes('dinner') || t.includes('raat') || t.includes('bed')) hours.push('210000');
    if (hours.length === 0) hours.push('090000');
    const countDays = parseDurationDays(m.duration);

    hours.forEach((hh, hIdx) => {
      const desc = [m.dosage, m.foodRule, m.duration].filter(Boolean).join(' | ');
      events.push(
        [
          'BEGIN:VEVENT',
          `UID:ourvoice-${Date.now()}-${idx}-${hIdx}@ourvoice.local`,
          `DTSTART:${ymd}T${hh}`,
          `DURATION:PT15M`,
          `RRULE:FREQ=DAILY;COUNT=${countDays}`,
          `SUMMARY:Take ${m.name}${m.dosage ? ` (${m.dosage})` : ''}`,
          `DESCRIPTION:${desc || 'Medicine reminder created by OurVoice'}`,
          'END:VEVENT',
        ].join('\r\n')
      );
    });
  });

  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//OurVoice//Family Health Guard//EN',
    ...events,
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${(c.title || 'medicine-schedule').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ActionCard({ caseData, onSave, saving, savedToast, onQuickStart }) {
  const [copiedKey, setCopiedKey] = useState('');
  const [playingClipId, setPlayingClipId] = useState(null);
  const clipAudioRef = useRef(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    if (clipAudioRef.current) {
      clipAudioRef.current.pause();
      clipAudioRef.current = null;
      setPlayingClipId(null);
    }
  }, [caseData.id]);

  useEffect(() => {
    return () => {
      if (clipAudioRef.current) {
        clipAudioRef.current.pause();
        clipAudioRef.current = null;
      }
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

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

  const copyText = async (key, text) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedKey(key);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      // ignore clipboard denial on insecure context
    }
  };

  const openWhatsApp = (text) => {
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const hasContent =
    caseData.mode !== 'general' ||
    Boolean(caseData.title) ||
    caseData.redFlags?.length > 0 ||
    caseData.medicines?.length > 0;

  if (!hasContent) {
    return (
      <div className="panel recipe-card">
        <div className="empty-state">
          <div style={{ display: 'flex', justifyContent: 'center', gap: 14 }}>
            <ShieldAlert size={36} color="#c8553d" />
            <HeartPulse size={36} color="#3d6b52" />
          </div>
          <h3 className="serif">One Voice Button for Family Safety & Health</h3>
          <p style={{ maxWidth: 480, margin: '0 auto', lineHeight: 1.55 }}>
            Got a scary bank/UPI/police call? Or confused after a doctor visit about your medicines?
            Just speak naturally in <strong>any Indian language</strong> (Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, Punjabi, or English). OurVoice listens,
            protects you, and creates an actionable WhatsApp alert, 1930 report, or Calendar pill schedule.
          </p>

          <div className="starter-chips">
            <button
              type="button"
              className="btn"
              onClick={() =>
                onQuickStart(
                  'Beta, abhi ek call aaya SBI se, bol rahe hain mera KYC expire ho gaya hai aur 10 minute mein account block ho jayega, ek OTP maang rahe hain.'
                )
              }
            >
              🚨 Try Scam Check: “Bank KYC / OTP Call” (Hinglish)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                onQuickStart(
                  'Someone sent me ₹5000 by mistake on UPI and is urgently asking me to scan a QR code to refund it. Should I do it?'
                )
              }
            >
              🚨 Try Scam Check: “Wrong UPI QR Refund” (English)
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                onQuickStart(
                  'Abhi doctor se aaya hoon, unhone Dolo 650 subah shaam khane ke baad aur Azithromycin 500 din mein ek baar 3 din ke liye di hai.'
                )
              }
            >
              💊 Try Health Check: “Post-Doctor Pill Plan” (Hinglish)
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isScam = caseData.mode === 'scam';
  const riskClass =
    caseData.riskLevel === 'HIGH_RISK'
      ? 'risk-high'
      : caseData.riskLevel === 'SUSPICIOUS'
        ? 'risk-med'
        : 'risk-safe';

  return (
    <div className="panel recipe-card">
      {/* Mode / Verdict Banner */}
      {isScam && caseData.riskLevel && (
        <div className={`verdict-banner ${riskClass}`}>
          {caseData.riskLevel === 'HIGH_RISK' && <ShieldAlert size={22} />}
          {caseData.riskLevel === 'SUSPICIOUS' && <AlertTriangle size={22} />}
          {caseData.riskLevel === 'LIKELY_SAFE' && <ShieldCheck size={22} />}
          <div>
            <div className="verdict-title">
              {caseData.riskLevel === 'HIGH_RISK'
                ? 'HIGH RISK SCAM — DO NOT PAY OR SHARE OTP'
                : caseData.riskLevel === 'SUSPICIOUS'
                  ? 'SUSPICIOUS — PAUSE & VERIFY FIRST'
                  : 'LIKELY SAFE — STILL VERIFY OFFICIAL SOURCE'}
            </div>
            {caseData.scamType && <div className="verdict-sub">Detected pattern: {caseData.scamType}</div>}
          </div>
        </div>
      )}

      {!isScam && (
        <div className="verdict-banner health-banner">
          <HeartPulse size={22} />
          <div>
            <div className="verdict-title">FAMILY HEALTH & MEDICINE CARE PLAN</div>
            <div className="verdict-sub">
              Organized from your voice notes · Always confirm changes with your doctor/pharmacist
            </div>
          </div>
        </div>
      )}

      <div className="recipe-header">
        <div>
          <h2 className="recipe-title">{caseData.title || (isScam ? 'Scam Safety Check' : 'Medicine Care Plan')}</h2>
          {caseData.summary && <p className="recipe-by">{caseData.summary}</p>}
          <div className="meta-badges">
            {caseData.callerInfo && (
              <span className="pill warn">
                <PhoneCall size={13} /> Source: {caseData.callerInfo}
              </span>
            )}
            {caseData.doctorOrClinic && (
              <span className="pill live">
                <HeartPulse size={13} /> {caseData.doctorOrClinic}
              </span>
            )}
          </div>
        </div>

        <div className="recipe-actions">
          <button type="button" className="btn btn-sage" onClick={onSave} disabled={saving}>
            <BookmarkCheck size={15} />
            {savedToast ? 'Saved!' : saving ? 'Saving...' : 'Save to Log'}
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              openWhatsApp(isScam ? buildScamWhatsAppText(caseData) : buildHealthWhatsAppText(caseData))
            }
          >
            <MessageCircle size={15} />
            {isScam ? 'Alert Family on WhatsApp' : 'Send Care Plan on WhatsApp'}
          </button>

          {isScam ? (
            <button
              type="button"
              className="btn"
              onClick={() => copyText('1930', build1930Report(caseData))}
            >
              {copiedKey === '1930' ? <Check size={15} /> : <Copy size={15} />}
              {copiedKey === '1930' ? 'Copied 1930 Report!' : 'Copy 1930 Report'}
            </button>
          ) : (
            <button
              type="button"
              className="btn"
              disabled={!caseData.medicines?.length}
              onClick={() => downloadMedicineIcs(caseData)}
            >
              <CalendarPlus size={15} />
              Add to Calendar (.ics)
            </button>
          )}

          <button type="button" className="btn" onClick={() => window.print()}>
            <Printer size={15} />
            Print / PDF
          </button>
        </div>
      </div>

      {/* SCAM CONTENT */}
      {isScam ? (
        <div className="recipe-columns">
          <div>
            <h3 className="section-label">Red Flags Detected ({caseData.redFlags?.length || 0})</h3>
            {caseData.redFlags?.length > 0 ? (
              <ul className="ing-list">
                {caseData.redFlags.map((flag, i) => (
                  <li className="ing-item flag-item" key={i}>
                    <span>⚠️ {flag}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-copy">Tell me what the caller or message is asking you to do.</p>
            )}

            {caseData.doNotDo?.length > 0 && (
              <div style={{ marginTop: 18 }}>
                <h3 className="section-label">Do NOT Do This</h3>
                <ul className="ing-list">
                  {caseData.doNotDo.map((d, i) => (
                    <li className="ing-item dont-item" key={i}>
                      <span>✖ {d}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <h3 className="section-label">Safe Next Steps</h3>
            {caseData.nextSteps?.length > 0 ? (
              <ol className="step-list">
                {caseData.nextSteps.map((step, i) => (
                  <li className="step-item" key={i}>
                    <span className="step-num">{i + 1}</span>
                    <div className="step-text">{step}</div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="muted-copy">Safe steps will appear here as we verify the call.</p>
            )}

            <div className="notes-box" style={{ marginTop: 18 }}>
              <h3 className="section-label" style={{ marginBottom: 6 }}>
                Official Helplines (India)
              </h3>
              <p style={{ margin: 0, fontSize: '0.86rem', lineHeight: 1.55 }}>
                • Call <strong>1930</strong> immediately if money was transferred.<br />
                • Report suspicious calls/SMS at <strong>cybercrime.gov.in</strong> or{' '}
                <strong>Sanchar Saathi (Chakshu)</strong>.
              </p>
            </div>
          </div>
        </div>
      ) : (
        /* HEALTH CONTENT */
        <div className="recipe-columns">
          <div>
            <h3 className="section-label">
              Medicine Schedule ({caseData.medicines?.length || 0})
            </h3>
            {caseData.medicines?.length > 0 ? (
              <ul className="ing-list">
                {caseData.medicines.map((med, i) => (
                  <li className="ing-item" key={i}>
                    <div className="ing-main">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                        <Pill size={14} color="#3d6b52" /> {med.name}
                      </span>
                      {med.dosage && <span className="ing-qty">{med.dosage}</span>}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      {med.timing && <span className="andaaza-tag">{med.timing}</span>}
                      {med.foodRule && <span className="pill live" style={{ padding: '2px 8px', fontSize: '0.73rem' }}>{med.foodRule}</span>}
                      {med.duration && <span className="pill" style={{ padding: '2px 8px', fontSize: '0.73rem' }}>{med.duration}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-copy">
                Say the medicine names and timings the doctor told you — I’ll build a clean pill chart.
              </p>
            )}
          </div>

          <div>
            <h3 className="section-label">Warning Signs — Contact Doctor If:</h3>
            {caseData.warningSigns?.length > 0 ? (
              <ul className="ing-list">
                {caseData.warningSigns.map((w, i) => (
                  <li className="ing-item flag-item" key={i}>
                    <span>⚠️ {w}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted-copy">Red-flag symptoms to watch out for will appear here.</p>
            )}

            {caseData.questionsForDoctor?.length > 0 && (
              <div className="notes-box" style={{ marginTop: 18 }}>
                <h3 className="section-label" style={{ marginBottom: 6 }}>
                  Confirm with Doctor / Pharmacist
                </h3>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: '0.88rem', lineHeight: 1.55 }}>
                  {caseData.questionsForDoctor.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Fake vs Genuine Learning Guide for Next Time */}
      {isScam && caseData.spotNextTime?.length > 0 && (
        <div className="compare-box">
          <h3 className="section-label" style={{ marginBottom: 10 }}>
            How to Identify This Next Time — Fake vs. Genuine
          </h3>
          <div className="compare-list">
            {caseData.spotNextTime.map((pair, idx) => (
              <div className="compare-row" key={idx}>
                <div className="compare-cell compare-fake">
                  <div className="compare-tag">❌ Fake / Scam</div>
                  <div>{pair.fake}</div>
                </div>
                <div className="compare-cell compare-real">
                  <div className="compare-tag">✅ Real / Genuine</div>
                  <div>{pair.genuine}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Shared Replayable Voice Moments */}
      {caseData.voiceClips?.length > 0 && (
        <div className="voice-clips-box">
          <h3 className="section-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Volume2 size={14} /> Recorded Voice Notes (OurVoice)
          </h3>
          <div className="voice-clips-list">
            {caseData.voiceClips.map((clip, i) => {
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
