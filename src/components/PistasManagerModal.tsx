import React, { useState } from 'react';
import { Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { PistaChallenge } from '../types';
import { createPista, deletePistaItem, resetPistasDefaults, updatePistaItem } from '../services/dataStore';

interface Props {
  pistas: PistaChallenge[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
}

const CATEGORIES = ['Clássico', 'Natal', 'Comida', 'Objetos', 'Animais', 'TV & Cultura', 'Lugares', 'Música', 'Esporte', 'Personalizada'];

export const PistasManagerModal: React.FC<Props> = ({ pistas, onClose, onRefresh }) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [category, setCategory] = useState('Personalizada');
  const [clue1, setClue1] = useState('');
  const [clue2, setClue2] = useState('');
  const [clue3, setClue3] = useState('');
  const [answer, setAnswer] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setCategory('Personalizada');
    setClue1('');
    setClue2('');
    setClue3('');
    setAnswer('');
    setError('');
  };

  const startEdit = (item: PistaChallenge) => {
    setEditingId(item.id);
    setCategory(item.category || 'Personalizada');
    setClue1(item.clues[0] || '');
    setClue2(item.clues[1] || '');
    setClue3(item.clues[2] || '');
    setAnswer(item.answer || '');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clue1.trim() || !clue2.trim() || !clue3.trim() || !answer.trim()) {
      setError('Preencha as 3 pistas e a resposta correta.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        category,
        clues: [clue1.trim(), clue2.trim(), clue3.trim()] as [string, string, string],
        answer: answer.trim().toUpperCase(),
      };
      if (editingId) {
        await updatePistaItem(editingId, payload);
      } else {
        await createPista(payload);
      }
      await onRefresh();
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Remover este desafio das 3 Pistas?')) return;
    await deletePistaItem(id);
    await onRefresh();
    if (editingId === id) resetForm();
  };

  const handleResetDefaults = async () => {
    if (!window.confirm('Restaurar a lista original de 36 desafios? Isso substitui edições feitas.')) return;
    await resetPistasDefaults();
    await onRefresh();
    resetForm();
  };

  const filtered = pistas.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.answer.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.clues.some((c) => c.toLowerCase().includes(q))
    );
  });

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">🎯 Banco de Desafios — 3 Pistas ({pistas.length})</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost" onClick={handleResetDefaults} title="Restaurar lista padrão">
              <RotateCcw size={16} /> Restaurar padrão
            </button>
            <button className="btn btn-ghost icon-btn" onClick={onClose} aria-label="Fechar">
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          <form
            onSubmit={handleSubmit}
            style={{
              padding: 18,
              borderRadius: 18,
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <strong style={{ fontSize: '1.1rem', color: 'var(--accent-gold)' }}>
                {editingId ? '✏️ Editando desafio' : '➕ Adicionar novo desafio'}
              </strong>
              {editingId && (
                <button type="button" className="btn btn-ghost btn-mini" onClick={resetForm}>
                  Cancelar edição
                </button>
              )}
            </div>

            {error && <div className="error-banner">{error}</div>}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 220px', gap: 10 }}>
              <div>
                <label className="field-label">Resposta Correta</label>
                <input
                  className="text-input"
                  placeholder="Ex: PANETONE"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                />
              </div>
              <div>
                <label className="field-label">Categoria</label>
                <select className="select-input" value={category} onChange={(e) => setCategory(e.target.value)}>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 8 }}>
              <input
                className="text-input"
                style={{ fontSize: '1rem', padding: '11px 14px' }}
                placeholder="Pista 1 (mais difícil — pontuação máxima)"
                value={clue1}
                onChange={(e) => setClue1(e.target.value)}
              />
              <input
                className="text-input"
                style={{ fontSize: '1rem', padding: '11px 14px' }}
                placeholder="Pista 2 (intermediária)"
                value={clue2}
                onChange={(e) => setClue2(e.target.value)}
              />
              <input
                className="text-input"
                style={{ fontSize: '1rem', padding: '11px 14px' }}
                placeholder="Pista 3 (mais fácil / entrega a resposta)"
                value={clue3}
                onChange={(e) => setClue3(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-gold" disabled={saving}>
                <Plus size={18} /> {editingId ? 'Salvar Alterações' : 'Adicionar ao Banco'}
              </button>
            </div>
          </form>

          <div>
            <input
              className="text-input"
              style={{ fontSize: '0.98rem', padding: '10px 14px', marginBottom: 12 }}
              placeholder="🔎 Buscar pista, resposta ou categoria..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filtered.map((item) => (
                <div key={item.id} className="manager-item">
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: '1.1rem', color: 'var(--accent-gold)' }}>{item.answer}</strong>
                      <span
                        style={{
                          fontSize: '0.78rem',
                          fontWeight: 700,
                          padding: '3px 9px',
                          borderRadius: 999,
                          background: 'rgba(255,255,255,0.12)',
                        }}
                      >
                        {item.category}
                      </span>
                    </div>
                    <ol style={{ margin: 0, paddingLeft: 20, color: 'var(--text-muted)', fontSize: '0.95rem', lineHeight: 1.45 }}>
                      <li>{item.clues[0]}</li>
                      <li>{item.clues[1]}</li>
                      <li>{item.clues[2]}</li>
                    </ol>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button className="btn btn-ghost btn-mini" onClick={() => startEdit(item)} title="Editar">
                      <Pencil size={15} />
                    </button>
                    <button className="btn btn-danger btn-mini" onClick={() => handleDelete(item.id)} title="Excluir">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
              {filtered.length === 0 && (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                  Nenhum desafio encontrado.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
