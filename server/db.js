import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { INITIAL_PISTAS, INITIAL_PERGUNTAS } from './seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.join(__dirname, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const initial = {
      pistas: structuredClone(INITIAL_PISTAS),
      perguntas: structuredClone(INITIAL_PERGUNTAS),
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    return {
      pistas: Array.isArray(parsed.pistas) ? parsed.pistas : structuredClone(INITIAL_PISTAS),
      perguntas: Array.isArray(parsed.perguntas) ? parsed.perguntas : structuredClone(INITIAL_PERGUNTAS),
    };
  } catch {
    const initial = {
      pistas: structuredClone(INITIAL_PISTAS),
      perguntas: structuredClone(INITIAL_PERGUNTAS),
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf-8');
    return initial;
  }
}

let db = ensureDb();

function saveDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf-8');
}

export function getPistas() {
  return db.pistas;
}

export function addPista({ category, clues, answer }) {
  const item = {
    id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    category: (category || 'Personalizada').trim(),
    clues: clues.map((c) => String(c).trim()),
    answer: String(answer).trim().toUpperCase(),
  };
  db.pistas.unshift(item);
  saveDb();
  return item;
}

export function updatePista(id, { category, clues, answer }) {
  const idx = db.pistas.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  db.pistas[idx] = {
    ...db.pistas[idx],
    category: (category || db.pistas[idx].category).trim(),
    clues: clues.map((c) => String(c).trim()),
    answer: String(answer).trim().toUpperCase(),
  };
  saveDb();
  return db.pistas[idx];
}

export function deletePista(id) {
  const before = db.pistas.length;
  db.pistas = db.pistas.filter((p) => p.id !== id);
  if (db.pistas.length !== before) {
    saveDb();
    return true;
  }
  return false;
}

export function resetPistas() {
  db.pistas = structuredClone(INITIAL_PISTAS);
  saveDb();
  return db.pistas;
}

export function getPerguntas() {
  return db.perguntas;
}

export function addPergunta({ text, category }) {
  const item = {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    category: (category || 'personalizada').trim(),
    text: String(text).trim(),
  };
  db.perguntas.unshift(item);
  saveDb();
  return item;
}

export function updatePergunta(id, { text, category }) {
  const idx = db.perguntas.findIndex((q) => q.id === id);
  if (idx === -1) return null;
  db.perguntas[idx] = {
    ...db.perguntas[idx],
    category: (category || db.perguntas[idx].category).trim(),
    text: String(text).trim(),
  };
  saveDb();
  return db.perguntas[idx];
}

export function deletePergunta(id) {
  const before = db.perguntas.length;
  db.perguntas = db.perguntas.filter((q) => q.id !== id);
  if (db.perguntas.length !== before) {
    saveDb();
    return true;
  }
  return false;
}

export function resetPerguntas() {
  db.perguntas = structuredClone(INITIAL_PERGUNTAS);
  saveDb();
  return db.perguntas;
}
