import React, { useState } from 'react';
import { Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import type { TribunalQuestion } from '../types';
import {
  createPergunta,
  deletePerguntaItem,
  resetPerguntasDefaults,
  updatePerguntaItem,
} from '../services/dataStore';

interface Props {
  perguntas: TribunalQuestion[];
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onSelectNow?: (question: TribunalQuestion) => void;
}

const CATEGORIES = [
  { value: 'familia', label: 'Família' },
  { value: 'natal', label: 'Natal' },
  { value: 'personalizada', label: 'Personalizada' },
];

export const PerguntasManagerModal: React.FC<Props> = ({
  perguntas,
  onClose,
  onRefresh,
  onSelectNow,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [category, setCategory] = useState('personalizada');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');

  const resetForm = () => {
    setEditingId(null);
    setText('');
    setCategory('personalizada');
    setError('');
  };

  const startEdit = (q: TribunalQuestion) => {
    setEditingId(q.id);
    setText(q.text);
    setCategory(q.category || 'personalizada');
    setError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) {
      setError('Digite o texto da pergunta.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = { text: text.trim(), category };
      if (editingId) {
        await updatePerguntaItem(editingId, payload);
      } else {
        await createPergunta(payload);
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
    if (!window.confirm('Remover esta pergunta do Tribunal?')) return;
    await deletePerguntaItem(id);
    await onRefresh();
    if (editingId === id) resetForm();
  };

  const handleReset = async () => {
    if (!window.confirm('Restaurar a lista original de 40 perguntas?')) return;
    await resetPerguntasDefaults();
    await onRefresh();
    resetForm();
  };

  const filtered = perguntas.filter((q) => {
    if (!search.trim()) return true;
    return q.text.toLowerCase().includes(search.toLowerCase()) || q.category.toLowerCase().includes(search.toLowerCase());
  });

  const catLabel = (c: string) => {
    if (c === 'natal') return '🎄 Natal';
    if (c === 'personalizada') return '✨ Personalizada';
    return '👨‍👩‍👧‍👦 Família';
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2 className="modal-title">⚖️ Banco de Perguntas — Tribunal ({perguntas.length})</h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn btn-ghost" onClick={handleReset}>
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
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <strong style={{ fontSize: '1.1rem', color: 'var(--accent-gold)' }}>
                {editingId ? '✏️ Editando pergunta' : '➕ Cadastrar pergunta personalizada'}
              </strong>
              {editingId && (
                <button type="button" className="btn btn-ghost btn-mini" onClick={resetForm}>
                  Cancelar edição
                </button>
              )}
            </div>

            {error && <div className="error-banner">{error}</div>}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 190px', gap: 10 }}>
              <input
                className="text-input"
                style={{ fontSize: '1rem', padding: '11px 14px' }}
                placeholder='Ex: Quem é o mais provável de esquecer o peru no forno?'
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <select className="select-input" value={category} onChange={(e) => setCategory(e.target.value)}>
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="submit" className="btn btn-gold" disabled={saving}>
                <Plus size={18} /> {editingId ? 'Salvar Alterações' : 'Adicionar Pergunta'}
              </button>
            </div>
          </form>

          <div>
            <input
              className="text-input"
              style={{ fontSize: '0.98rem', padding: '10px 14px', marginBottom: 12 }}
              placeholder="🔎 Buscar pergunta..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {filtered.map((q) => (
                <div key={q.id} className="manager-item">
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '1.05rem', marginBottom: 5 }}>{q.text}</div>
                    <span
                      style={{
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        padding: '3px 9px',
                        borderRadius: 999,
                        background: 'rgba(255,255,255,0.12)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {catLabel(q.category)}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    {onSelectNow && (
                      <button
                        className="btn btn-gold btn-mini"
                        onClick={() => {
                          onSelectNow(q);
                          onClose();
                        }}
                      >
                        Usar agora
                      </button>
                    )}
                    <button className="btn btn-ghost btn-mini" onClick={() => startEdit(q)} title="Editar">
                      <Pencil size={15} />
                    </button>
                    <button className="btn btn-danger btn-mini" onClick={() => handleDelete(q.id)} title="Excluir">
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              ))}
              {filtered.length === 0 && (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 20 }}>
                  Nenhuma pergunta encontrada.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
