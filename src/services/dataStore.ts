import { isSupabaseMode, supabase } from '../lib/supabase';
import { INITIAL_PERGUNTAS, INITIAL_PISTAS } from '../data/seed';
import type { PistaChallenge, TribunalQuestion } from '../types';

const LS_PISTAS = 'jogo_familia_ls_pistas';
const LS_PERGUNTAS = 'jogo_familia_ls_perguntas';

function readLocal<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return structuredClone(fallback);
}

function writeLocal<T>(key: string, data: T[]) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore
  }
}

// ==================== PISTAS ====================

export async function fetchPistas(): Promise<PistaChallenge[]> {
  if (isSupabaseMode && supabase) {
    try {
      const { data, error } = await supabase
        .from('pistas')
        .select('id, category, clues, answer')
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (!data || data.length === 0) {
        // First run: seed default pistas into Supabase
        const seedRows = INITIAL_PISTAS.map((p, idx) => ({
          ...p,
          created_at: new Date(Date.now() - idx * 1000).toISOString(),
        }));
        const { error: seedErr } = await supabase.from('pistas').upsert(seedRows, { onConflict: 'id' });
        if (seedErr) throw seedErr;
        return structuredClone(INITIAL_PISTAS);
      }

      return data.map((row) => ({
        id: String(row.id),
        category: String(row.category || 'Clássico'),
        clues: [
          String(row.clues?.[0] || ''),
          String(row.clues?.[1] || ''),
          String(row.clues?.[2] || ''),
        ] as [string, string, string],
        answer: String(row.answer || ''),
      }));
    } catch {
      return readLocal(LS_PISTAS, INITIAL_PISTAS);
    }
  }

  try {
    const res = await fetch('/api/pistas');
    if (res.ok) return await res.json();
  } catch {
    // fallback if running static preview without local API
  }
  return readLocal(LS_PISTAS, INITIAL_PISTAS);
}

export async function createPista(payload: {
  category: string;
  clues: [string, string, string];
  answer: string;
}): Promise<PistaChallenge> {
  const item: PistaChallenge = {
    id: `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    category: (payload.category || 'Personalizada').trim(),
    clues: [payload.clues[0].trim(), payload.clues[1].trim(), payload.clues[2].trim()],
    answer: payload.answer.trim().toUpperCase(),
  };

  if (isSupabaseMode && supabase) {
    const { error } = await supabase.from('pistas').insert({
      ...item,
      created_at: new Date().toISOString(),
    });
    if (!error) return item;
    // Fallback to localStorage if table wasn't created yet
    const list = [item, ...readLocal(LS_PISTAS, INITIAL_PISTAS)];
    writeLocal(LS_PISTAS, list);
    return item;
  }

  const res = await fetch('/api/pistas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Erro ao salvar pista.');
  }
  return await res.json();
}

export async function updatePistaItem(
  id: string,
  payload: { category: string; clues: [string, string, string]; answer: string }
): Promise<PistaChallenge> {
  const updated: PistaChallenge = {
    id,
    category: (payload.category || 'Personalizada').trim(),
    clues: [payload.clues[0].trim(), payload.clues[1].trim(), payload.clues[2].trim()],
    answer: payload.answer.trim().toUpperCase(),
  };

  if (isSupabaseMode && supabase) {
    const { error } = await supabase
      .from('pistas')
      .update({
        category: updated.category,
        clues: updated.clues,
        answer: updated.answer,
      })
      .eq('id', id);
    if (!error) return updated;
    const list = readLocal(LS_PISTAS, INITIAL_PISTAS).map((p) => (p.id === id ? updated : p));
    writeLocal(LS_PISTAS, list);
    return updated;
  }

  const res = await fetch(`/api/pistas/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Erro ao atualizar pista.');
  }
  return await res.json();
}

export async function deletePistaItem(id: string): Promise<void> {
  if (isSupabaseMode && supabase) {
    const { error } = await supabase.from('pistas').delete().eq('id', id);
    if (!error) return;
    const list = readLocal(LS_PISTAS, INITIAL_PISTAS).filter((p) => p.id !== id);
    writeLocal(LS_PISTAS, list);
    return;
  }
  await fetch(`/api/pistas/${id}`, { method: 'DELETE' });
}

export async function resetPistasDefaults(): Promise<PistaChallenge[]> {
  if (isSupabaseMode && supabase) {
    try {
      await supabase.from('pistas').delete().neq('id', '__none__');
      const seedRows = INITIAL_PISTAS.map((p, idx) => ({
        ...p,
        created_at: new Date(Date.now() - idx * 1000).toISOString(),
      }));
      await supabase.from('pistas').upsert(seedRows, { onConflict: 'id' });
      return structuredClone(INITIAL_PISTAS);
    } catch {
      writeLocal(LS_PISTAS, INITIAL_PISTAS);
      return structuredClone(INITIAL_PISTAS);
    }
  }
  const res = await fetch('/api/pistas/reset', { method: 'POST' });
  if (res.ok) return await res.json();
  return structuredClone(INITIAL_PISTAS);
}

// ==================== PERGUNTAS (TRIBUNAL) ====================

export async function fetchPerguntas(): Promise<TribunalQuestion[]> {
  if (isSupabaseMode && supabase) {
    try {
      const { data, error } = await supabase
        .from('perguntas')
        .select('id, category, text')
        .order('created_at', { ascending: false });

      if (error) throw error;

      if (!data || data.length === 0) {
        const seedRows = INITIAL_PERGUNTAS.map((q, idx) => ({
          ...q,
          created_at: new Date(Date.now() - idx * 1000).toISOString(),
        }));
        const { error: seedErr } = await supabase.from('perguntas').upsert(seedRows, { onConflict: 'id' });
        if (seedErr) throw seedErr;
        return structuredClone(INITIAL_PERGUNTAS);
      }

      return data.map((row) => ({
        id: String(row.id),
        category: String(row.category || 'familia'),
        text: String(row.text || ''),
      }));
    } catch {
      return readLocal(LS_PERGUNTAS, INITIAL_PERGUNTAS);
    }
  }

  try {
    const res = await fetch('/api/perguntas');
    if (res.ok) return await res.json();
  } catch {
    // fallback
  }
  return readLocal(LS_PERGUNTAS, INITIAL_PERGUNTAS);
}

export async function createPergunta(payload: { text: string; category: string }): Promise<TribunalQuestion> {
  const item: TribunalQuestion = {
    id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    category: (payload.category || 'personalizada').trim(),
    text: payload.text.trim(),
  };

  if (isSupabaseMode && supabase) {
    const { error } = await supabase.from('perguntas').insert({
      ...item,
      created_at: new Date().toISOString(),
    });
    if (!error) return item;
    const list = [item, ...readLocal(LS_PERGUNTAS, INITIAL_PERGUNTAS)];
    writeLocal(LS_PERGUNTAS, list);
    return item;
  }

  const res = await fetch('/api/perguntas', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Erro ao salvar pergunta.');
  }
  return await res.json();
}

export async function updatePerguntaItem(
  id: string,
  payload: { text: string; category: string }
): Promise<TribunalQuestion> {
  const updated: TribunalQuestion = {
    id,
    category: (payload.category || 'personalizada').trim(),
    text: payload.text.trim(),
  };

  if (isSupabaseMode && supabase) {
    const { error } = await supabase
      .from('perguntas')
      .update({
        category: updated.category,
        text: updated.text,
      })
      .eq('id', id);
    if (!error) return updated;
    const list = readLocal(LS_PERGUNTAS, INITIAL_PERGUNTAS).map((q) => (q.id === id ? updated : q));
    writeLocal(LS_PERGUNTAS, list);
    return updated;
  }

  const res = await fetch(`/api/perguntas/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Erro ao atualizar pergunta.');
  }
  return await res.json();
}

export async function deletePerguntaItem(id: string): Promise<void> {
  if (isSupabaseMode && supabase) {
    const { error } = await supabase.from('perguntas').delete().eq('id', id);
    if (!error) return;
    const list = readLocal(LS_PERGUNTAS, INITIAL_PERGUNTAS).filter((q) => q.id !== id);
    writeLocal(LS_PERGUNTAS, list);
    return;
  }
  await fetch(`/api/perguntas/${id}`, { method: 'DELETE' });
}

export async function resetPerguntasDefaults(): Promise<TribunalQuestion[]> {
  if (isSupabaseMode && supabase) {
    try {
      await supabase.from('perguntas').delete().neq('id', '__none__');
      const seedRows = INITIAL_PERGUNTAS.map((q, idx) => ({
        ...q,
        created_at: new Date(Date.now() - idx * 1000).toISOString(),
      }));
      await supabase.from('perguntas').upsert(seedRows, { onConflict: 'id' });
      return structuredClone(INITIAL_PERGUNTAS);
    } catch {
      writeLocal(LS_PERGUNTAS, INITIAL_PERGUNTAS);
      return structuredClone(INITIAL_PERGUNTAS);
    }
  }
  const res = await fetch('/api/perguntas/reset', { method: 'POST' });
  if (res.ok) return await res.json();
  return structuredClone(INITIAL_PERGUNTAS);
}
