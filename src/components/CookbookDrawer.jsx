import React from 'react';
import { X, Trash2, BookOpen } from 'lucide-react';

export function CookbookDrawer({ open, recipes, onClose, onSelect, onDelete }) {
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
            <BookOpen size={20} color="#c8553d" />
            Family Cookbook
          </h2>
          <button type="button" className="btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {recipes.length === 0 ? (
          <p style={{ color: '#6f5f53', fontSize: '0.9rem' }}>
            No saved recipes yet. Record a dish and click “Save Recipe” to build your family archive.
          </p>
        ) : (
          recipes.map((rec) => (
            <div className="saved-card" key={rec.id}>
              <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => onSelect(rec)}>
                <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                  {rec.title || 'Untitled Recipe'}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#6f5f53', marginTop: 2 }}>
                  {rec.cookedBy ? `By ${rec.cookedBy} · ` : ''}
                  {rec.ingredients?.length || 0} ingredients · {rec.steps?.length || 0} steps
                </div>
              </div>
              <button
                type="button"
                className="btn"
                onClick={() => onDelete(rec.id)}
                title="Delete recipe"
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
