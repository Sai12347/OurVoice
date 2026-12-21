import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'cases.json');

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, '[]', 'utf8');
  }
}

export function listCases() {
  ensureStore();
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
}

export function saveCase(caseData) {
  ensureStore();
  const all = listCases();
  const id = caseData.id || `case_${Date.now()}`;
  const entry = {
    ...caseData,
    id,
    savedAt: new Date().toISOString(),
  };

  const idx = all.findIndex((c) => c.id === id);
  if (idx >= 0) {
    all[idx] = entry;
  } else {
    all.unshift(entry);
  }

  fs.writeFileSync(DATA_FILE, JSON.stringify(all, null, 2), 'utf8');
  return entry;
}

export function deleteCase(id) {
  ensureStore();
  const all = listCases();
  const filtered = all.filter((c) => c.id !== id);
  fs.writeFileSync(DATA_FILE, JSON.stringify(filtered, null, 2), 'utf8');
  return filtered.length < all.length;
}
