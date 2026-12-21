import React from 'react';
import { X, Trash2, ShieldAlert, HeartPulse, ClipboardList } from 'lucide-react';

export function HistoryDrawer({ open, cases, onClose, onSelect, onDelete }) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 18,
          }}
        >
          <h2 className="serif" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <ClipboardList size={20} color="#c8553d" />
            Family Safety & Care Log
          </h2>
          <button type="button" className="btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {cases.length === 0 ? (
          <p style={{ color: '#6f5f53', fontSize: '0.9rem' }}>
            No saved alerts or care plans yet. Check a suspicious call or record a medicine plan and click “Save to Log”.
          </p>
        ) : (
          cases.map((item) => (
            <div className="saved-card" key={item.id}>
              <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => onSelect(item)}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: '0.95rem' }}>
                  {item.mode === 'scam' ? (
                    <ShieldAlert size={15} color="#c8553d" />
                  ) : (
                    <HeartPulse size={15} color="#3d6b52" />
                  )}
                  {item.title || (item.mode === 'scam' ? 'Scam Check' : 'Health Care Plan')}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#6f5f53', marginTop: 3 }}>
                  {item.mode === 'scam'
                    ? `${item.riskLevel || 'Scam Check'} · ${item.redFlags?.length || 0} red flags`
                    : item.mode === 'health'
                      ? `${item.medicines?.length || 0} medicines · ${item.warningSigns?.length || 0} warning signs`
                      : 'General conversation'}
                  {item.detectedLanguage?.name ? ` · ${item.detectedLanguage.name}` : ''}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#8a7a6d', marginTop: 2 }}>
                  {item.messages?.length ? `${item.messages.length} msgs · ` : ''}
                  {item.savedAt ? new Date(item.savedAt).toLocaleString() : 'Auto-saved'}
                </div>
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => onDelete(item.id)}
                title="Delete record"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
