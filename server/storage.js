import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'recipes.json');

function ensureStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, '[]', 'utf8');
  }
}

export function listRecipes() {
  ensureStore();
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
}

export function saveRecipe(recipe) {
  ensureStore();
  const all = listRecipes();
  const id = recipe.id || `rec_${Date.now()}`;
  const entry = {
    ...recipe,
    id,
    savedAt: new Date().toISOString(),
  };

  const idx = all.findIndex((r) => r.id === id);
  if (idx >= 0) {
    all[idx] = entry;
  } else {
    all.unshift(entry);
  }

  fs.writeFileSync(DATA_FILE, JSON.stringify(all, null, 2), 'utf8');
  return entry;
}

export function deleteRecipe(id) {
  ensureStore();
  const all = listRecipes();
  const filtered = all.filter((r) => r.id !== id);
  fs.writeFileSync(DATA_FILE, JSON.stringify(filtered, null, 2), 'utf8');
  return filtered.length < all.length;
}
