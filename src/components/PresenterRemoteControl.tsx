import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  Lock,
  LogOut,
  Mic,
  Plus,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  Volume2,
  XCircle,
} from 'lucide-react';
import type { ControllerAction, PistasRoomState, ThemeMode } from '../types';
import { createPresenterControllerClient, type PresenterControllerClient } from '../services/roomClient';
import { createPista } from '../services/dataStore';
import { StageBackdrop } from './StageBackdrop';

interface Props {
  initialRoomCode?: string;
}

const CATEGORIES = ['Personalizada', 'Clássico', 'Natal', 'Comida', 'Objetos', 'Animais', 'TV & Cultura', 'Lugares'];
const GROUP_AVATARS = ['🏆', '🔥', '⭐', '🎤', '🥳', '🎄'];

export const PresenterRemoteControl: React.FC<Props> = ({ initialRoomCode = '' }) => {
  const [codeInput, setCodeInput] = useState(initialRoomCode.toUpperCase());
  const [presenterNameInput, setPresenterNameInput] = useState('');
  const [room, setRoom] = useState<PistasRoomState | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'control' | 'new_pista'>('control');

  // Quick add participant/group on phone
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerAvatar, setNewPlayerAvatar] = useState('🏆');

  // New clue form on presenter's phone
  const [pAnswer, setPAnswer] = useState('');
  const [pCategory, setPCategory] = useState('Personalizada');
  const [pClue1, setPClue1] = useState('');
  const [pClue2, setPClue2] = useState('');
  const [pClue3, setPClue3] = useState('');
  const [savingPista, setSavingPista] = useState(false);
  const [pistaSuccess, setPistaSuccess] = useState('');

  const clientRef = useRef<PresenterControllerClient | null>(null);
  const theme: ThemeMode = room?.theme || 'auditorio';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const client = createPresenterControllerClient({
      onState: (nextState) => setRoom(nextState),
    });
    clientRef.current = client;

    // Auto-connect if URL already has room code!
    if (initialRoomCode.trim()) {
      setConnecting(true);
      client.connect(initialRoomCode.trim().toUpperCase()).then((resp) => {
        setConnecting(false);
        if (resp?.ok && resp.state) {
          setRoom(resp.state);
          setPresenterNameInput(resp.state.presenterName || '');
        } else if (resp?.error) {
          setError(resp.error);
        }
      });
    }

    return () => {
      client.disconnect();
      clientRef.current = null;
    };
  }, [initialRoomCode]);

  const dispatch = async (action: ControllerAction) => {
    if (!room || !clientRef.current) return;
    setError('');
    const resp = await clientRef.current.sendAction(room.code, action);
    if (!resp?.ok && resp?.error) {
      setError(resp.error);
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientRef.current) return;
    const cleanCode = codeInput.trim().toUpperCase();
    if (!cleanCode) {
      setError('Digite o código de 4 letras exibido na TV.');
      return;
    }
    setConnecting(true);
    setError('');
    const resp = await clientRef.current.connect(cleanCode);
    setConnecting(false);
    if (!resp?.ok || !resp.state) {
      setError(resp?.error || 'Não foi possível conectar na TV.');
      return;
    }
    setRoom(resp.state);
    if (presenterNameInput.trim()) {
      await clientRef.current.sendAction(resp.state.code, {
        type: 'set_presenter_name',
        name: presenterNameInput.trim(),
      });
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlayerName.trim()) return;
    await dispatch({ type: 'add_guest', name: newPlayerName.trim(), avatar: newPlayerAvatar });
    setNewPlayerName('');
  };

  const handleCreatePista = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pAnswer.trim() || !pClue1.trim() || !pClue2.trim() || !pClue3.trim()) {
      setError('Preencha a resposta e as 3 pistas!');
      return;
    }
    setSavingPista(true);
    setError('');
    setPistaSuccess('');
    try {
      const created = await createPista({
        category: pCategory,
        clues: [pClue1.trim(), pClue2.trim(), pClue3.trim()],
        answer: pAnswer.trim().toUpperCase(),
      });
      await dispatch({ type: 'refresh_pistas', prioritizeId: created.id });
      setPAnswer('');
      setPClue1('');
      setPClue2('');
      setPClue3('');
      setPistaSuccess(`✅ "${created.answer}" cadastrada e colocada como próxima rodada!`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao salvar pista.');
    } finally {
      setSavingPista(false);
    }
  };

  const currentTurnPlayer = room?.players.find((p) => p.id === room.currentTurnPlayerId) || null;
  const currentPts = room
    ? room.step === 1
      ? room.pointValues[0]
      : room.step === 2
      ? room.pointValues[1]
      : room.pointValues[2]
    : 10;

  return (
    <div className="stage-root" data-theme={theme}>
      <StageBackdrop theme={theme} />

      <main className="mobile-root">
        {/* TOP BAR WHEN CONNECTED */}
        {room && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 12,
              padding: '10px 14px',
              borderRadius: 16,
              background: 'rgba(0,0,0,0.42)',
              border: '1px solid var(--border-glow)',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, minWidth: 0 }}>
              <span>🎙️</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: 'var(--accent-gold)' }}>
                {room.presenterName || 'Apresentador(a)'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  fontSize: '0.8rem',
                  fontWeight: 800,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: 'rgba(34,229,139,0.2)',
                  color: '#a7f3d0',
                }}
              >
                🟢 TV {room.code}
              </span>
              <button
                className="btn btn-ghost btn-mini"
                onClick={() => {
                  clientRef.current?.disconnect();
                  setRoom(null);
                }}
                title="Desconectar controle"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>
        )}

        {/* CONNECT SCREEN */}
        {!room ? (
          <div className="mobile-card" style={{ marginTop: 'auto', marginBottom: 'auto' }}>
            <div style={{ textAlign: 'center', fontSize: '3rem', marginBottom: 4 }}>🎙️</div>
            <h1 className="mobile-title">Controle do Apresentador</h1>
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: 0, marginBottom: 20 }}>
              Veja as <strong>respostas secretas</strong> só no seu celular, cadastre pistas e controle o jogo na TV!
            </p>

            {error && (
              <div className="error-banner" style={{ marginBottom: 14 }}>
                {error}
              </div>
            )}

            <form onSubmit={handleConnect} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label className="field-label">Código da Sala (na TV)</label>
                <input
                  className="text-input"
                  style={{ textTransform: 'uppercase', letterSpacing: '0.2em', textAlign: 'center', fontSize: '1.5rem' }}
                  placeholder="EX: FAML"
                  maxLength={6}
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                />
              </div>

              <div>
                <label className="field-label">Seu Nome (Apresentador/a)</label>
                <input
                  className="text-input"
                  placeholder="Ex: Malu, Igor, Apresentadora..."
                  maxLength={28}
                  value={presenterNameInput}
                  onChange={(e) => setPresenterNameInput(e.target.value)}
                />
              </div>

              <button type="submit" className="btn btn-gold btn-xl" disabled={connecting} style={{ width: '100%' }}>
                <Sparkles size={22} /> {connecting ? 'Conectando na TV...' : 'CONECTAR CONTROLE'}
              </button>
            </form>
          </div>
        ) : (
          <>
            {/* TWO TABS: CONTROLAR JOGO | CADASTRAR NOVA PISTA */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
              <button
                className={`btn ${tab === 'control' ? 'btn-gold' : 'btn-ghost'}`}
                onClick={() => setTab('control')}
              >
                🎙️ Controlar TV
              </button>
              <button
                className={`btn ${tab === 'new_pista' ? 'btn-gold' : 'btn-ghost'}`}
                onClick={() => {
                  setTab('new_pista');
                  setPistaSuccess('');
                  setError('');
                }}
              >
                ➕ Cadastrar Pista
              </button>
            </div>

            {error && (
              <div className="error-banner" style={{ marginBottom: 10 }}>
                {error}
              </div>
            )}

            {/* TAB 2: CADASTRAR NOVA PISTA PELO CELULAR */}
            {tab === 'new_pista' ? (
              <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '1.5rem', margin: 0, color: 'var(--accent-gold)' }}>
                  ➕ Nova Pista Secreta
                </h2>
                <p style={{ margin: 0, fontSize: '0.92rem', color: 'var(--text-muted)' }}>
                  Cadastre direto pelo seu celular (sem aparecer na TV!) e ela já entra como a próxima rodada!
                </p>

                {pistaSuccess && <div className="success-banner">{pistaSuccess}</div>}

                <form onSubmit={handleCreatePista} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div>
                    <label className="field-label">Resposta Correta</label>
                    <input
                      className="text-input"
                      placeholder="Ex: CHURRASQUEIRA"
                      value={pAnswer}
                      onChange={(e) => setPAnswer(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="field-label">Categoria</label>
                    <select className="select-input" value={pCategory} onChange={(e) => setPCategory(e.target.value)}>
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <input
                    className="text-input"
                    style={{ fontSize: '1rem', padding: '11px 14px' }}
                    placeholder="Pista 1 (10 pts — mais difícil)"
                    value={pClue1}
                    onChange={(e) => setPClue1(e.target.value)}
                  />
                  <input
                    className="text-input"
                    style={{ fontSize: '1rem', padding: '11px 14px' }}
                    placeholder="Pista 2 (6 pts — intermediária)"
                    value={pClue2}
                    onChange={(e) => setPClue2(e.target.value)}
                  />
                  <input
                    className="text-input"
                    style={{ fontSize: '1rem', padding: '11px 14px' }}
                    placeholder="Pista 3 (3 pts — mais fácil)"
                    value={pClue3}
                    onChange={(e) => setPClue3(e.target.value)}
                  />

                  <button type="submit" className="btn btn-gold btn-xl" disabled={savingPista}>
                    <Plus size={20} /> {savingPista ? 'Salvando...' : 'Salvar e Usar na Próxima'}
                  </button>
                </form>
              </div>
            ) : room.phase === 'lobby' ? (
              /* TAB 1 — LOBBY CONTROL FROM PHONE */
              <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label className="field-label">Seu Nome na TV (Apresentador/a)</label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="text-input"
                      style={{ fontSize: '1rem', padding: '10px 12px' }}
                      placeholder="Ex: Malu"
                      value={presenterNameInput}
                      onChange={(e) => setPresenterNameInput(e.target.value)}
                    />
                    <button
                      className="btn btn-gold btn-mini"
                      onClick={() => dispatch({ type: 'set_presenter_name', name: presenterNameInput })}
                    >
                      Salvar
                    </button>
                  </div>
                </div>

                <div>
                  <label className="field-label">Modo do Jogo</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      className={`btn ${room.mode === 'presencial' ? 'btn-gold' : 'btn-ghost'}`}
                      onClick={() => dispatch({ type: 'set_mode', mode: 'presencial' })}
                    >
                      <Mic size={16} /> Presencial
                    </button>
                    <button
                      className={`btn ${room.mode === 'online' ? 'btn-gold' : 'btn-ghost'}`}
                      onClick={() => dispatch({ type: 'set_mode', mode: 'online' })}
                    >
                      <Smartphone size={16} /> Online
                    </button>
                  </div>
                </div>

                <div>
                  <label className="field-label">Meta de Pontos para Vencer</label>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {[30, 50, 80, 100, 0].map((val) => (
                      <button
                        key={val}
                        type="button"
                        className={`btn btn-mini ${room.targetPoints === val ? 'btn-gold' : 'btn-ghost'}`}
                        onClick={() => dispatch({ type: 'set_target_points', targetPoints: val })}
                      >
                        {val === 0 ? '∞ Livre' : `${val} pts`}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="field-label">Placar na TV durante o jogo</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <button
                      type="button"
                      className={`btn btn-mini ${room.showScores ? 'btn-gold' : 'btn-ghost'}`}
                      onClick={() => dispatch({ type: 'set_show_scores', showScores: true })}
                    >
                      <Eye size={15} /> Mostrar pontos
                    </button>
                    <button
                      type="button"
                      className={`btn btn-mini ${!room.showScores ? 'btn-primary' : 'btn-ghost'}`}
                      onClick={() => dispatch({ type: 'set_show_scores', showScores: false })}
                    >
                      <EyeOff size={15} /> Só no Pódio!
                    </button>
                  </div>
                </div>

                <div>
                  <label className="field-label">
                    Participantes / Grupos ({room.players.length})
                  </label>
                  <form onSubmit={handleAddParticipant} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <input
                        className="text-input"
                        style={{ fontSize: '1rem', padding: '10px 12px' }}
                        placeholder="Ex: Grupo 1, Tio Carlos..."
                        value={newPlayerName}
                        onChange={(e) => setNewPlayerName(e.target.value)}
                      />
                      <button type="submit" className="btn btn-gold icon-btn">
                        <Plus size={18} />
                      </button>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {GROUP_AVATARS.map((av) => (
                        <button
                          key={av}
                          type="button"
                          className={`btn btn-mini ${newPlayerAvatar === av ? 'btn-gold' : 'btn-ghost'}`}
                          onClick={() => setNewPlayerAvatar(av)}
                        >
                          {av}
                        </button>
                      ))}
                      {room.players.length === 0 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-mini"
                          onClick={async () => {
                            await dispatch({ type: 'add_guest', name: 'Grupo 1', avatar: '🏆' });
                            await dispatch({ type: 'add_guest', name: 'Grupo 2', avatar: '🔥' });
                          }}
                        >
                          + Grupo 1 e 2
                        </button>
                      )}
                    </div>
                  </form>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
                    {room.players.map((p, idx) => (
                      <div
                        key={p.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          borderRadius: 14,
                          background: 'rgba(255,255,255,0.08)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <span style={{ fontWeight: 700 }}>
                          {idx + 1}º {p.avatar} {p.name}
                        </span>
                        <button
                          className="btn btn-danger btn-mini"
                          onClick={() => dispatch({ type: 'remove_player', playerId: p.id })}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <button
                  className="btn btn-gold btn-xl pulse-glow"
                  disabled={room.players.length === 0}
                  onClick={() => dispatch({ type: 'start_game' })}
                  style={{ width: '100%' }}
                >
                  ▶️ COMEÇAR JOGO NA TV!
                </button>
              </div>
            ) : room.phase === 'finished' ? (
              /* TAB 1 — FINISHED (PODIUM ON TV) */
              <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'center' }}>
                <div style={{ fontSize: '3.2rem' }}>🏆</div>
                <h2 className="mobile-title">Fim de Jogo!</h2>
                <p style={{ margin: 0, color: 'var(--text-muted)' }}>
                  O Pódio do Campeão está sendo exibido na TV!
                </p>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left' }}>
                  {[...room.players]
                    .sort((a, b) => (b.points || 0) - (a.points || 0))
                    .map((p, idx) => (
                      <div
                        key={p.id}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          padding: '10px 12px',
                          borderRadius: 12,
                          background: idx === 0 ? 'rgba(255,209,59,0.2)' : 'rgba(255,255,255,0.06)',
                          border: idx === 0 ? '1px solid var(--accent-gold)' : '1px solid var(--border)',
                          fontWeight: 800,
                        }}
                      >
                        <span>
                          {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}º`} {p.avatar} {p.name}
                        </span>
                        <span style={{ color: 'var(--accent-gold)' }}>{p.points || 0} pts</span>
                      </div>
                    ))}
                </div>
                <button
                  className="btn btn-gold btn-xl"
                  onClick={() => dispatch({ type: 'new_match' })}
                  style={{ width: '100%' }}
                >
                  <RotateCcw size={20} /> Nova Partida (Zerar)
                </button>
                <button className="btn btn-ghost" onClick={() => dispatch({ type: 'back_to_lobby' })}>
                  <Users size={18} /> Voltar ao Lobby
                </button>
              </div>
            ) : (
              /* TAB 1 — LIVE GAME REMOTE CONTROL (WITH SECRET ANSWER!) */
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {/* SECRET ANSWER CARD — ONLY ON PRESENTER PHONE! */}
                {room.challenge && (
                  <div
                    className="mobile-card"
                    style={{
                      padding: '16px 18px',
                      borderColor: 'var(--accent-gold)',
                      background: 'linear-gradient(145deg, rgba(255,209,59,0.2), rgba(20,10,44,0.88))',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '0.8rem',
                        fontWeight: 800,
                        color: 'var(--accent-gold)',
                        letterSpacing: '0.08em',
                        marginBottom: 4,
                      }}
                    >
                      <span>
                        <Lock size={13} style={{ verticalAlign: 'text-bottom', marginRight: 4 }} />
                        RESPOSTA SECRETA (SÓ VOCÊ VÊ)
                      </span>
                      <span>Rodada {room.roundNumber}</span>
                    </div>
                    <div
                      style={{
                        fontFamily: 'var(--font-display)',
                        fontSize: '2rem',
                        color: '#22e58b',
                        lineHeight: 1.1,
                        marginBottom: 12,
                      }}
                    >
                      {room.challenge.answer}
                    </div>

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {room.challenge.clues.map((c, idx) => {
                        const shown = room.step >= idx + 1;
                        return (
                          <div
                            key={idx}
                            style={{
                              padding: '8px 10px',
                              borderRadius: 12,
                              background: shown ? 'rgba(34,229,139,0.14)' : 'rgba(255,255,255,0.06)',
                              border: shown ? '1px solid rgba(34,229,139,0.45)' : '1px solid var(--border)',
                              fontSize: '0.92rem',
                            }}
                          >
                            <strong style={{ color: shown ? '#a7f3d0' : 'var(--text-muted)' }}>
                              {shown ? '👁️' : '🔒'} Pista {idx + 1} ({room.pointValues[idx]} pts):
                            </strong>{' '}
                            {c}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ONLINE PENDING GUESS APPROVAL ON PRESENTER PHONE */}
                {room.pendingGuess && room.step >= 1 && room.step <= 3 && !room.roundWinner && (
                  <div
                    className="mobile-card"
                    style={{
                      padding: 16,
                      borderColor: 'var(--accent-secondary)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--accent-secondary)' }}>
                      📱 RESPOSTA DE {room.pendingGuess.playerName.toUpperCase()}:
                    </div>
                    <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.65rem' }}>
                      "{room.pendingGuess.text}"
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                      <button
                        className="btn btn-success"
                        onClick={() =>
                          dispatch({
                            type: 'award_player',
                            playerId: room.pendingGuess!.playerId,
                            points: room.pointValues[Math.max(0, Math.min(2, room.pendingGuess!.clueStep - 1))],
                            via: 'phone',
                            guessId: room.pendingGuess!.id,
                          })
                        }
                      >
                        <Check size={18} /> Aceitar
                      </button>
                      <button className="btn btn-danger" onClick={() => dispatch({ type: 'mark_wrong', advanceClue: true })}>
                        <XCircle size={18} /> Errada
                      </button>
                    </div>
                  </div>
                )}

                {/* MAIN REMOTE ACTION BUTTONS */}
                <div className="mobile-card" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {currentTurnPlayer && room.step < 4 && (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '10px 12px',
                        borderRadius: 14,
                        background: 'rgba(255,209,59,0.16)',
                        border: '1px solid var(--accent-gold)',
                        fontWeight: 800,
                      }}
                    >
                      🎯 Vez de: {currentTurnPlayer.avatar}{' '}
                      <span style={{ color: 'var(--accent-gold)' }}>{currentTurnPlayer.name}</span>{' '}
                      {room.step >= 1 && `· Valendo ${currentPts} pts`}
                    </div>
                  )}

                  {room.step === 0 ? (
                    <button
                      className="btn btn-gold btn-xl pulse-glow"
                      style={{ width: '100%' }}
                      onClick={() => dispatch({ type: 'next_step' })}
                    >
                      <Eye size={22} /> REVELAR 1ª PISTA NA TV
                    </button>
                  ) : room.step < 4 ? (
                    <>
                      {currentTurnPlayer && (
                        <button
                          className="btn btn-success btn-xl"
                          style={{ width: '100%' }}
                          onClick={() =>
                            dispatch({
                              type: 'award_player',
                              playerId: currentTurnPlayer.id,
                              points: currentPts,
                              via: 'voice',
                            })
                          }
                        >
                          <CheckCircle2 size={24} /> {currentTurnPlayer.name} ACERTOU! (+{currentPts})
                        </button>
                      )}

                      <button
                        className="btn btn-danger btn-lg"
                        style={{ width: '100%' }}
                        onClick={() => dispatch({ type: 'mark_wrong', advanceClue: true })}
                      >
                        <XCircle size={22} />{' '}
                        {room.step < 3 ? 'ERROU → Próx. Pista & Próx. Vez' : 'ERROU → Revelar Resposta'}
                      </button>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                        <button className="btn btn-ghost btn-mini" onClick={() => dispatch({ type: 'next_step' })}>
                          <ArrowRight size={15} /> Próx. Pista
                        </button>
                        <button
                          className="btn btn-ghost btn-mini"
                          onClick={() => dispatch({ type: 'mark_wrong', advanceClue: false })}
                        >
                          <RefreshCw size={15} /> Só vez
                        </button>
                        <button className="btn btn-ghost btn-mini" onClick={() => dispatch({ type: 'buzzer' })}>
                          <Volume2 size={15} /> Buzina
                        </button>
                      </div>
                    </>
                  ) : room.targetPoints > 0 && room.players.some((p) => (p.points || 0) >= room.targetPoints) ? (
                    <button
                      className="btn btn-gold btn-xl pulse-glow"
                      style={{ width: '100%' }}
                      onClick={() => dispatch({ type: 'finish_game' })}
                    >
                      🏆 VER PÓDIO DO CAMPEÃO NA TV!
                    </button>
                  ) : (
                    <button
                      className="btn btn-gold btn-xl pulse-glow"
                      style={{ width: '100%' }}
                      onClick={() => dispatch({ type: 'next_round' })}
                    >
                      PRÓXIMA RODADA <ArrowRight size={22} />
                    </button>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                    <button className="btn btn-ghost btn-mini" onClick={() => dispatch({ type: 'prev_step' })}>
                      <ArrowLeft size={15} /> Voltar
                    </button>
                    <button className="btn btn-danger btn-mini" onClick={() => dispatch({ type: 'finish_game' })}>
                      <Flag size={15} /> Encerrar Jogo
                    </button>
                    <button className="btn btn-ghost btn-mini" onClick={() => dispatch({ type: 'back_to_lobby' })}>
                      <Users size={15} /> Lobby
                    </button>
                  </div>
                </div>

                {/* COMPACT SCOREBOARD / TURN PICKER */}
                <div className="mobile-card" style={{ padding: 14 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontWeight: 800,
                      color: 'var(--accent-gold)',
                      marginBottom: 8,
                    }}
                  >
                    <Trophy size={17} /> Placar & Trocar Vez
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {room.players.map((p) => {
                      const isTurn = p.id === room.currentTurnPlayerId && room.step < 4;
                      return (
                        <div
                          key={p.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 10px',
                            borderRadius: 12,
                            background: isTurn ? 'rgba(255,209,59,0.16)' : 'rgba(255,255,255,0.06)',
                            border: isTurn ? '1px solid var(--accent-gold)' : '1px solid var(--border)',
                          }}
                        >
                          <span style={{ fontWeight: 700 }}>
                            {isTurn ? '🎯 ' : ''}
                            {p.avatar} {p.name} — <strong style={{ color: 'var(--accent-gold)' }}>{p.points || 0}</strong>
                          </span>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {room.step >= 1 && room.step <= 3 && (
                              <button
                                className="btn btn-success btn-mini"
                                onClick={() =>
                                  dispatch({ type: 'award_player', playerId: p.id, points: currentPts, via: 'voice' })
                                }
                              >
                                +{currentPts}
                              </button>
                            )}
                            {!isTurn && room.step < 4 && (
                              <button
                                className="btn btn-ghost btn-mini"
                                onClick={() => dispatch({ type: 'set_turn', playerId: p.id })}
                              >
                                Vez
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
};
