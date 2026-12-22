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

function writeStoreAtomic(records) {
  ensureStore();
  const tmpFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(records, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

export function listCases() {
  ensureStore();
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCase(caseData) {
  if (!caseData || typeof caseData !== 'object') {
    throw new Error('caseData must be an object');
  }
  const all = listCases();
  const id = typeof caseData.id === 'string' && caseData.id.trim()
    ? caseData.id.trim()
    : `case_${Date.now()}`;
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

  writeStoreAtomic(all);
  return entry;
}

export function deleteCase(id) {
  const all = listCases();
  const filtered = all.filter((c) => c.id !== id);
  if (filtered.length === all.length) return false;
  writeStoreAtomic(filtered);
  return true;
}
