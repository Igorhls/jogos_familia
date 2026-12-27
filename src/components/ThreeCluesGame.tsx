import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Database,
  Mic,
  Minus,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Settings2,
  Shuffle,
  Smartphone,
  Sparkles,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  Volume2,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import type { NetworkInfo, PistaChallenge, PistasMode, PistasRoomState, RoomPlayer, ThemeMode } from '../types';
import { isSupabaseMode } from '../lib/supabase';
import { createPistasHost, type PistasHostController } from '../services/roomClient';
import { sound } from '../utils/sounds';
import { fireCelebration } from '../utils/confetti';
import { PistasManagerModal } from './PistasManagerModal';

interface Props {
  theme: ThemeMode;
  pistas: PistaChallenge[];
  onRefreshPistas: () => Promise<void>;
}

const GROUP_AVATARS = ['🏆', '🔥', '⭐', '🎤', '🥳', '🎄', '👑', '😎'];

export const ThreeCluesGame: React.FC<Props> = ({ theme, pistas, onRefreshPistas }) => {
  const [room, setRoom] = useState<PistasRoomState | null>(null);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [showNetworkConfig, setShowNetworkConfig] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [showQrModal, setShowQrModal] = useState(false);

  const [deckOrder, setDeckOrder] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('Todas');
  const [roundIdx, setRoundIdx] = useState(0);

  const [showPointConfig, setShowPointConfig] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestAvatar, setGuestAvatar] = useState('🏆');
  const [sidebarGuestName, setSidebarGuestName] = useState('');
  const [hostError, setHostError] = useState('');
  const [showManager, setShowManager] = useState(false);
  const hostRef = useRef<PistasHostController | null>(null);
  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  // Fetch local network IP only when not in Supabase cloud mode
  useEffect(() => {
    if (isSupabaseMode) return;
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((info: NetworkInfo) => setNetworkInfo(info))
      .catch(() => {});
  }, []);

  // Connect Host Controller (Supabase Realtime OR local Socket.IO)
  useEffect(() => {
    const controller = createPistasHost(theme, {
      onState: (nextState) => setRoom(nextState),
      onPlayerJoined: () => sound.playerJoin(),
      onNewGuess: () => sound.voteTick(),
      onCorrectGuess: () => {
        sound.correct();
        fireCelebration(themeRef.current);
      },
      onPlayerPassed: () => sound.buzzer(),
    });
    hostRef.current = controller;

    return () => {
      controller.destroy();
      hostRef.current = null;
    };
  }, []);

  // Sync theme to connected phones
  useEffect(() => {
    hostRef.current?.setTheme(theme);
  }, [theme]);

  // Compute join URL for QR Code
  const joinBaseUrl = useMemo(() => {
    if (customBaseUrl.trim()) {
      return customBaseUrl.trim().replace(/\/+$/, '');
    }
    const { hostname, port, protocol, origin } = window.location;
    const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
    if (isLocalhost && networkInfo?.primaryIp && networkInfo.primaryIp !== 'localhost') {
      const effectivePort = port || String(networkInfo.port || 3000);
      return `${protocol}//${networkInfo.primaryIp}${effectivePort && effectivePort !== '80' && effectivePort !== '443' ? `:${effectivePort}` : ''}`;
    }
    return origin;
  }, [customBaseUrl, networkInfo]);

  const joinFullUrl = room ? `${joinBaseUrl}/jogar/${room.code}` : '';

  useEffect(() => {
    if (!joinFullUrl) return;
    QRCode.toDataURL(joinFullUrl, {
      width: 320,
      margin: 1,
      color: { dark: '#140b2e', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [joinFullUrl]);

  const categories = useMemo(() => {
    const set = new Set<string>(['Todas']);
    pistas.forEach((p) => set.add(p.category || 'Clássico'));
    return Array.from(set);
  }, [pistas]);

  const filteredPistas = useMemo(() => {
    const list =
      categoryFilter === 'Todas' ? pistas : pistas.filter((p) => (p.category || 'Clássico') === categoryFilter);
    if (deckOrder.length === 0) return list;
    const byId = new Map(list.map((p) => [p.id, p]));
    const ordered: PistaChallenge[] = [];
    for (const id of deckOrder) {
      const found = byId.get(id);
      if (found) {
        ordered.push(found);
        byId.delete(id);
      }
    }
    for (const rest of byId.values()) ordered.push(rest);
    return ordered;
  }, [pistas, categoryFilter, deckOrder]);

  const startRoundAtIndex = useCallback(
    async (idx: number, advanceStarter = false) => {
      if (!room || !hostRef.current || filteredPistas.length === 0) return;
      if (room.players.length === 0) {
        setHostError('Adicione pelo menos 1 grupo ou participante antes de iniciar!');
        return;
      }
      const safeIdx = ((idx % filteredPistas.length) + filteredPistas.length) % filteredPistas.length;
      const challenge = filteredPistas[safeIdx];
      setRoundIdx(safeIdx);
      setHostError('');
      const resp = await hostRef.current.startRound({
        roundNumber: safeIdx + 1,
        challenge,
        advanceStarter,
      });
      if (!resp?.ok) {
        setHostError(resp?.error || 'Erro ao iniciar rodada.');
      } else {
        sound.nextRound();
      }
    },
    [room, filteredPistas]
  );

  const step = room?.step ?? 0;
  const pointValues = room?.pointValues ?? [10, 6, 3];
  const currentTurnPlayer = useMemo(() => {
    if (!room || !room.currentTurnPlayerId) return null;
    return room.players.find((p) => p.id === room.currentTurnPlayerId) || null;
  }, [room]);

  const currentPointsValue = useMemo(() => {
    if (step === 1) return pointValues[0];
    if (step === 2) return pointValues[1];
    if (step === 3) return pointValues[2];
    if (step === 4) return pointValues[2];
    return pointValues[0];
  }, [step, pointValues]);

  const handleNextStep = useCallback(() => {
    if (!room || !hostRef.current || room.phase !== 'playing') return;
    if (step < 4) {
      const next = (step + 1) as 1 | 2 | 3 | 4;
      hostRef.current.setStep(next);
      if (next === 1 || next === 2 || next === 3) {
        sound.clueReveal(next);
      } else if (next === 4) {
        sound.correct();
        fireCelebration(theme);
      }
    } else {
      startRoundAtIndex(roundIdx + 1, true);
    }
  }, [room, step, roundIdx, startRoundAtIndex, theme]);

  const handlePrevStep = useCallback(() => {
    if (!room || !hostRef.current || room.phase !== 'playing') return;
    if (step > 0) {
      hostRef.current.setStep((step - 1) as 0 | 1 | 2 | 3);
      sound.click();
    } else if (roundIdx > 0) {
      startRoundAtIndex(roundIdx - 1, false);
    }
  }, [room, step, roundIdx, startRoundAtIndex]);

  const handleMarkWrong = (advanceClue: boolean) => {
    if (!room || !hostRef.current) return;
    sound.buzzer();
    hostRef.current.markWrong(advanceClue);
  };

  const handleSetTurn = (playerId: string) => {
    if (!room || !hostRef.current) return;
    hostRef.current.setTurn(playerId);
    sound.click();
  };

  const handleShuffle = () => {
    const ids = filteredPistas.map((p) => p.id);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    setDeckOrder(ids);
    setRoundIdx(0);
    sound.click();
    if (room?.phase === 'playing' && hostRef.current && ids.length > 0) {
      const first = filteredPistas.find((p) => p.id === ids[0]);
      if (first) {
        hostRef.current.startRound({ roundNumber: 1, challenge: first });
      }
    }
  };

  // Keyboard shortcuts during gameplay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showManager || showQrModal || room?.phase !== 'playing') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleNextStep();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrevStep();
      } else if (e.key.toLowerCase() === 'r') {
        e.preventDefault();
        startRoundAtIndex(roundIdx + 1, true);
      } else if (e.key.toLowerCase() === 'x') {
        e.preventDefault();
        if (step >= 1 && step <= 3) {
          handleMarkWrong(true);
        } else {
          sound.buzzer();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showManager, showQrModal, room?.phase, step, handleNextStep, handlePrevStep, startRoundAtIndex, roundIdx]);

  const handleSetMode = (mode: PistasMode) => {
    if (!room || !hostRef.current) return;
    hostRef.current.setMode(mode);
    setHostError('');
    sound.click();
  };

  const handleAddGuest = async (name: string, avatar: string, onSuccess?: () => void) => {
    if (!room || !hostRef.current || !name.trim()) return;
    const resp = await hostRef.current.addGuest(name.trim(), avatar);
    if (!resp?.ok) {
      setHostError(resp?.error || 'Erro ao adicionar participante.');
    } else {
      setHostError('');
      sound.playerJoin();
      onSuccess?.();
    }
  };

  const handleAddDefaultGroups = () => {
    handleAddGuest('Grupo 1', '🏆');
    setTimeout(() => handleAddGuest('Grupo 2', '🔥'), 60);
  };

  const handleRemovePlayer = (playerId: string) => {
    if (!room || !hostRef.current) return;
    hostRef.current.removePlayer(playerId);
    sound.click();
  };

  const handleAwardPlayer = (
    player: RoomPlayer,
    via: 'voice' | 'phone' = 'voice',
    customPoints?: number,
    guessId?: string
  ) => {
    if (!room || !hostRef.current) return;
    const pts = customPoints ?? (step === 1 ? pointValues[0] : step === 2 ? pointValues[1] : pointValues[2]);
    hostRef.current.awardPlayer({
      playerId: player.id,
      points: pts,
      via,
      guessId,
    });
    sound.correct();
    fireCelebration(theme);
  };

  const handleAdjustPoints = (playerId: string, delta: number) => {
    if (!room || !hostRef.current) return;
    hostRef.current.adjustPoints(playerId, delta);
    sound.points();
  };

  const handleResetScores = () => {
    if (!room || !hostRef.current) return;
    if (!window.confirm('Zerar a pontuação de todos no placar?')) return;
    hostRef.current.resetScores();
    sound.click();
  };

  const updatePointValues = (nextPoints: [number, number, number]) => {
    if (!room || !hostRef.current) return;
    hostRef.current.setPointValues(nextPoints);
  };

  const handleBackToLobby = () => {
    if (!room || !hostRef.current) return;
    hostRef.current.backToLobby();
    sound.click();
  };

  if (!room) {
    return (
      <div className="glass-panel" style={{ padding: 48, textAlign: 'center', margin: 'auto' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>🎯</div>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', margin: 0 }}>
          Abrindo sala do Jogo das 3 Pistas...
        </h2>
      </div>
    );
  }

  // ==================== PHASE 1: LOBBY ====================
  if (room.phase === 'lobby') {
    const isOnline = room.mode === 'online';

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, flex: 1 }}>
        {/* MODE SWITCHER BAR */}
        <div className="mode-switcher-grid">
          <button
            type="button"
            className={`mode-choice-card ${!isOnline ? 'active' : ''}`}
            onClick={() => handleSetMode('presencial')}
          >
            <div className="mode-choice-icon">🎤</div>
            <div style={{ flex: 1 }}>
              <div className="mode-choice-title">Modo Presencial (Falando na Sala)</div>
              <div className="mode-choice-desc">
                A TV mostra de qual <strong>pessoa ou grupo</strong> é a vez. A pessoa responde falando e a Apresentadora
                marca <strong>Acertou</strong> ou <strong>Errou</strong>!
              </div>
            </div>
            {!isOnline && <span className="mode-active-pill">Selecionado</span>}
          </button>

          <button
            type="button"
            className={`mode-choice-card ${isOnline ? 'active' : ''}`}
            onClick={() => handleSetMode('online')}
          >
            <div className="mode-choice-icon">📱</div>
            <div style={{ flex: 1 }}>
              <div className="mode-choice-title">Modo Online (Celulares por Turno)</div>
              <div className="mode-choice-desc">
                Todo mundo entra pelo <strong>QR Code</strong> no celular e o campo de resposta libera{' '}
                <strong>quando chegar a vez de cada pessoa</strong> digitar!
              </div>
            </div>
            {isOnline && <span className="mode-active-pill">Selecionado</span>}
          </button>
        </div>

        <div className={isOnline ? 'tribunal-lobby-grid' : 'presencial-lobby-wrap'}>
          {/* LEFT PANEL ONLY IN ONLINE MODE: QR CODE */}
          {isOnline && (
            <aside className="glass-panel qr-card">
              <div className="home-badge" style={{ marginBottom: 0 }}>
                📱 Entre pelo Celular
              </div>

              {qrDataUrl ? (
                <div className="qr-frame">
                  <img src={qrDataUrl} alt={`QR Code para entrar na sala ${room.code}`} />
                </div>
              ) : (
                <div className="qr-frame" style={{ width: 262, height: 262 }}>
                  Gerando QR Code...
                </div>
              )}

              <div>
                <div style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-muted)', marginBottom: 6 }}>
                  CÓDIGO DA SALA
                </div>
                <div className="room-code-display">{room.code}</div>
              </div>

              <div style={{ width: '100%' }}>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: 6 }}>
                  {isSupabaseMode ? 'Ou acesse pelo link no navegador:' : 'Acesse no navegador (mesmo Wi-Fi):'}
                </div>
                <div className="join-url-pill">{joinFullUrl}</div>
              </div>

              <button
                className="btn btn-ghost btn-mini"
                onClick={() => setShowNetworkConfig((v) => !v)}
                style={{ marginTop: 2 }}
              >
                <Wifi size={15} /> {showNetworkConfig ? 'Ocultar rede' : 'Trocar IP / Link do QR Code'}
              </button>

              {showNetworkConfig && (
                <div
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: 12,
                    borderRadius: 14,
                    background: 'rgba(0,0,0,0.34)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {networkInfo && networkInfo.ips.length > 0 && (
                    <div>
                      <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                        IPs detectados neste computador:
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                        {networkInfo.ips.map((entry) => {
                          const portStr = window.location.port || String(networkInfo.port);
                          const candidate = `${window.location.protocol}//${entry.ip}:${portStr}`;
                          return (
                            <button
                              key={entry.ip}
                              type="button"
                              className="btn btn-ghost btn-mini"
                              onClick={() => setCustomBaseUrl(candidate)}
                            >
                              {entry.name}: {entry.ip}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 4 }}>
                      Ou cole um link personalizado:
                    </div>
                    <input
                      className="text-input"
                      style={{ fontSize: '0.88rem', padding: '8px 10px' }}
                      placeholder="http://192.168.0.10:3000"
                      value={customBaseUrl}
                      onChange={(e) => setCustomBaseUrl(e.target.value)}
                    />
                  </div>
                </div>
              )}
            </aside>
          )}

          {/* MAIN SETUP PANEL: PARTICIPANTS / GROUPS & DECK CONTROLS */}
          <section className="glass-panel players-panel">
            <div>
              <div className="stage-header-row" style={{ marginBottom: 18 }}>
                <div>
                  <h1
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 'clamp(1.75rem, 2.8vw, 2.45rem)',
                      margin: '0 0 4px',
                    }}
                  >
                    {isOnline ? '📱 Sala Online — Ordem dos Turnos' : '🎤 Modo Presencial — Grupos ou Participantes'}
                  </h1>
                  <div style={{ color: 'var(--text-muted)', fontSize: '1.02rem' }}>
                    <Users size={18} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                    <strong>{room.players.length}</strong>{' '}
                    {room.players.length === 1 ? 'participante/grupo na fila' : 'participantes/grupos na fila'} ·
                    Pontuação: <strong style={{ color: 'var(--accent-gold)' }}>{pointValues.join(' / ')} pts</strong>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <select
                    className="select-input"
                    style={{ width: 'auto', padding: '9px 14px', fontSize: '0.92rem' }}
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setRoundIdx(0);
                    }}
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat === 'Todas' ? `Todas categorias (${pistas.length})` : cat}
                      </option>
                    ))}
                  </select>
                  <button className="btn btn-ghost" onClick={handleShuffle} title="Embaralhar desafios">
                    <Shuffle size={16} /> Embaralhar
                  </button>
                  <button className="btn btn-ghost" onClick={() => setShowPointConfig((v) => !v)}>
                    <Settings2 size={16} /> Pontos
                  </button>
                  <button className="btn btn-ghost" onClick={() => setShowManager(true)}>
                    <Database size={16} /> Pistas
                  </button>
                </div>
              </div>

              {showPointConfig && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 14,
                    background: 'rgba(0,0,0,0.32)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    marginBottom: 16,
                    flexWrap: 'wrap',
                  }}
                >
                  <span style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--accent-gold)' }}>
                    Pontos por Pista (1ª / 2ª / 3ª):
                  </span>
                  {[0, 1, 2].map((i) => (
                    <input
                      key={i}
                      type="number"
                      min={1}
                      max={100}
                      className="text-input"
                      style={{ width: 76, padding: '7px 8px', fontSize: '1rem', textAlign: 'center' }}
                      value={pointValues[i]}
                      onChange={(e) => {
                        const val = Math.max(1, Number(e.target.value) || 1);
                        const next: [number, number, number] = [...pointValues] as [number, number, number];
                        next[i] = val;
                        updatePointValues(next);
                      }}
                    />
                  ))}
                </div>
              )}

              {hostError && (
                <div className="error-banner" style={{ marginBottom: 14 }}>
                  {hostError}
                </div>
              )}

              {/* ADD GROUP / PARTICIPANT FORM */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAddGuest(guestName, guestAvatar, () => setGuestName(''));
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: 14,
                  borderRadius: 18,
                  background: 'rgba(0,0,0,0.26)',
                  border: '1px solid var(--border)',
                  marginBottom: 18,
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontWeight: 800, fontSize: '0.95rem', color: 'var(--accent-gold)' }}>
                  <UserPlus size={16} style={{ verticalAlign: 'text-bottom', marginRight: 5 }} />
                  {isOnline ? 'Sem celular (fala na vez):' : 'Adicionar Grupo ou Pessoa:'}
                </span>
                <input
                  className="text-input"
                  style={{ flex: 1, minWidth: 180, fontSize: '1rem', padding: '10px 14px' }}
                  placeholder={isOnline ? 'Ex: Vó Maria' : 'Ex: Grupo 1, Time da Tia Lu, Carlos...'}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  maxLength={24}
                />
                <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  {GROUP_AVATARS.map((av) => (
                    <button
                      key={av}
                      type="button"
                      className={`btn btn-mini ${guestAvatar === av ? 'btn-gold' : 'btn-ghost'}`}
                      onClick={() => setGuestAvatar(av)}
                    >
                      {av}
                    </button>
                  ))}
                </div>
                <button type="submit" className="btn btn-gold">
                  <Plus size={18} /> Adicionar
                </button>
              </form>

              {/* PARTICIPANTS GRID */}
              {room.players.length === 0 ? (
                <div
                  style={{
                    padding: '42px 20px',
                    textAlign: 'center',
                    borderRadius: 22,
                    border: '2px dashed var(--border)',
                    background: 'rgba(0,0,0,0.16)',
                  }}
                >
                  <div style={{ fontSize: '3rem', marginBottom: 10 }}>{isOnline ? '📲' : '🎤'}</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.65rem', marginBottom: 8 }}>
                    {isOnline
                      ? 'Aponte a câmera do celular para o QR Code!'
                      : 'Cadastre os grupos ou participantes acima!'}
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '1.02rem', marginBottom: 18 }}>
                    {isOnline
                      ? 'Cada pessoa que entrar pelo celular entra automaticamente na fila de turnos.'
                      : 'Você pode jogar em equipes (Grupo 1 x Grupo 2) ou individualmente (um por vez).'}
                  </div>
                  {!isOnline && (
                    <button className="btn btn-gold" onClick={handleAddDefaultGroups}>
                      <Plus size={18} /> Criar Grupo 1 e Grupo 2 rapidinho
                    </button>
                  )}
                </div>
              ) : (
                <div className="players-grid">
                  {room.players.map((p, idx) => (
                    <div key={p.id} className={`player-chip-card ${!p.connected && !p.isGuest ? 'offline' : ''}`}>
                      <span className="player-avatar-lg">{p.avatar}</span>
                      <div style={{ minWidth: 0 }}>
                        <div className="player-chip-name" title={p.name}>
                          {p.name}
                        </div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          <strong>{idx + 1}º na vez</strong> ·{' '}
                          {p.isGuest ? '🎤 Falando' : p.connected ? '🟢 Celular' : '🟡 Offline'}
                        </div>
                      </div>
                      <button
                        className="player-remove-btn"
                        onClick={() => handleRemovePlayer(p.id)}
                        title={`Remover ${p.name}`}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="host-controls-dock">
              <div style={{ color: 'var(--text-muted)', fontSize: '0.96rem' }}>
                {isOnline
                  ? '💡 No Modo Online, o teclado do celular só libera para quem estiver na vez!'
                  : '💡 No Modo Presencial, a TV mostra de quem é a vez e você controla Acertou / Errou!'}
              </div>

              <button
                className="btn btn-gold btn-xl pulse-glow"
                disabled={filteredPistas.length === 0 || room.players.length === 0}
                onClick={() => startRoundAtIndex(roundIdx, false)}
              >
                {isOnline ? <Smartphone size={22} /> : <Mic size={22} />}
                Começar 3 Pistas! <ArrowRight size={22} />
              </button>
            </div>
          </section>
        </div>

        {showManager && (
          <PistasManagerModal pistas={pistas} onClose={() => setShowManager(false)} onRefresh={onRefreshPistas} />
        )}
      </div>
    );
  }

  // ==================== PHASE 2: PLAYING STAGE (PROJECTOR) ====================
  const isOnline = room.mode === 'online';
  const currentChallenge = room.challenge;
  const leaderPoints = Math.max(0, ...room.players.map((p) => p.points || 0));
  const pendingGuess = room.pendingGuess;
  const turnIsPhonePlayer = isOnline && currentTurnPlayer && !currentTurnPlayer.isGuest;

  const nextActionLabel =
    step === 0
      ? 'Revelar 1ª Pista'
      : step === 1
      ? 'Revelar 2ª Pista'
      : step === 2
      ? 'Revelar 3ª Pista'
      : step === 3
      ? 'Revelar Resposta!'
      : 'Próxima Rodada';

  return (
    <div className="pistas-layout">
      {/* MAIN PROJECTOR STAGE */}
      <section className="glass-panel pistas-stage">
        {/* Stage Header */}
        <div className="stage-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className="round-badge">
              <Sparkles size={20} />
              Rodada {room.roundNumber} de {filteredPistas.length}
            </div>
            {currentChallenge && <span className="category-badge">🏷️ {currentChallenge.category}</span>}
            <span className="category-badge">
              {isOnline ? '📱 Modo Online' : '🎤 Modo Presencial'}
            </span>
            {isOnline && (
              <button
                className="btn btn-ghost btn-mini"
                onClick={() => setShowQrModal(true)}
                title="Mostrar QR Code para entrar pelo celular"
              >
                <QrCode size={16} /> Sala <strong>{room.code}</strong>
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {step >= 1 && step <= 3 && (
              <div className="points-value-banner pulse-glow">
                <Trophy size={22} /> Valendo {currentPointsValue} pts
              </div>
            )}
            <button className="btn btn-ghost btn-mini" onClick={handleShuffle} title="Embaralhar desafios">
              <Shuffle size={15} />
            </button>
            <button className="btn btn-ghost btn-mini" onClick={() => setShowManager(true)}>
              <Database size={15} /> Pistas
            </button>
            <button className="btn btn-ghost btn-mini" onClick={handleBackToLobby}>
              <Users size={15} /> Lobby / Modo
            </button>
          </div>
        </div>

        {/* TURN SPOTLIGHT BANNER (VISIBLE DURING CLUES 1..3) */}
        {step >= 1 && step <= 3 && currentTurnPlayer && !room.roundWinner && (
          <div className="turn-spotlight-banner">
            <div className="turn-spotlight-info">
              <span className="turn-spotlight-avatar">{currentTurnPlayer.avatar}</span>
              <div>
                <div className="turn-spotlight-kicker">
                  {turnIsPhonePlayer ? '📱 VEZ DE DIGITAR NO CELULAR' : '🎤 AGORA É A VEZ DE'}
                </div>
                <div className="turn-spotlight-name">{currentTurnPlayer.name}</div>
              </div>
            </div>

            {/* PRESENCIAL (OR VERBAL GUEST) BIG HOST DECISION BUTTONS */}
            {!turnIsPhonePlayer ? (
              <div className="turn-spotlight-actions">
                <button
                  className="btn btn-success btn-lg"
                  onClick={() => handleAwardPlayer(currentTurnPlayer, 'voice')}
                >
                  <CheckCircle2 size={22} /> {currentTurnPlayer.name} Acertou! (+{currentPointsValue} pts)
                </button>
                <button
                  className="btn btn-danger btn-lg"
                  onClick={() => handleMarkWrong(true)}
                  title="Toca a buzina, passa a vez e avança para a próxima pista"
                >
                  <XCircle size={22} /> {step < 3 ? 'Errou → Próxima Pista' : 'Errou → Revelar Resposta'}
                </button>
                {room.players.length > 1 && (
                  <button
                    className="btn btn-ghost btn-mini"
                    onClick={() => handleMarkWrong(false)}
                    title="Passar a vez para o próximo sem mudar de pista"
                  >
                    <RefreshCw size={15} /> Só passar vez
                  </button>
                )}
              </div>
            ) : (
              /* ONLINE ACTIVE PLAYER CONTROLS */
              <div className="turn-spotlight-actions">
                <button
                  className="btn btn-success"
                  onClick={() => handleAwardPlayer(currentTurnPlayer, 'voice')}
                  title="Caso a pessoa tenha acertado falando"
                >
                  <CheckCircle2 size={18} /> Acertou (+{currentPointsValue} pts)
                </button>
                <button
                  className="btn btn-danger"
                  onClick={() => handleMarkWrong(true)}
                  title="Passar a vez e avançar pista"
                >
                  <XCircle size={18} /> {step < 3 ? 'Passar & Próx. Pista' : 'Encerrar Rodada'}
                </button>
                {room.players.length > 1 && (
                  <button
                    className="btn btn-ghost btn-mini"
                    onClick={() => handleMarkWrong(false)}
                    title="Passar a vez para a próxima pessoa na mesma pista"
                  >
                    <RefreshCw size={15} /> Só passar vez
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* ONLINE PENDING GUESS REVIEW CARD (WHEN PLAYER TYPED A NON-EXACT ANSWER) */}
        {isOnline && pendingGuess && step >= 1 && step <= 3 && !room.roundWinner && (
          <div className="pending-guess-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <span style={{ fontSize: '2.1rem' }}>{pendingGuess.playerAvatar}</span>
              <div>
                <div style={{ fontSize: '0.86rem', fontWeight: 800, color: 'var(--accent-gold)', letterSpacing: '0.06em' }}>
                  📱 RESPOSTA ENVIADA POR {pendingGuess.playerName.toUpperCase()} (PISTA {pendingGuess.clueStep})
                </div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.9rem', lineHeight: 1.15 }}>
                  "{pendingGuess.text}"
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                className="btn btn-success btn-lg"
                onClick={() => {
                  const p = room.players.find((pl) => pl.id === pendingGuess.playerId);
                  if (p) {
                    const pts = pointValues[Math.max(0, Math.min(2, pendingGuess.clueStep - 1))] || pointValues[2];
                    handleAwardPlayer(p, 'phone', pts, pendingGuess.id);
                  }
                }}
              >
                <Check size={20} /> Aceitar (+{pointValues[Math.max(0, Math.min(2, pendingGuess.clueStep - 1))]} pts)
              </button>
              <button className="btn btn-danger btn-lg" onClick={() => handleMarkWrong(true)}>
                <XCircle size={20} /> Errada → Passar Vez e Próx. Pista
              </button>
              {room.players.length > 1 && (
                <button className="btn btn-ghost" onClick={() => handleMarkWrong(false)}>
                  Errada (só passar vez)
                </button>
              )}
            </div>
          </div>
        )}

        {/* Stage Body */}
        {!currentChallenge ? (
          <div className="round-intro-box">
            <div className="round-intro-number">Sem pistas!</div>
            <p className="round-intro-hint">Adicione desafios clicando em "Pistas" para começar.</p>
          </div>
        ) : step === 0 ? (
          <div className="round-intro-box" key={`intro-${currentChallenge.id}`}>
            <div className="home-badge">
              {isOnline ? `📱 3 Pistas Online · Sala ${room.code}` : '🎤 3 Pistas Presencial'}
            </div>
            <div className="round-intro-number">RODADA {room.roundNumber}</div>
            {currentTurnPlayer && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  padding: '12px 24px',
                  borderRadius: 999,
                  background: 'rgba(255,209,59,0.2)',
                  border: '2px solid var(--accent-gold)',
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.55rem',
                  marginBottom: 16,
                }}
              >
                <span>Começa com:</span>
                <span>{currentTurnPlayer.avatar}</span>
                <strong style={{ color: 'var(--accent-gold)' }}>{currentTurnPlayer.name}</strong>
              </div>
            )}
            <p className="round-intro-hint">
              Categoria: <strong style={{ color: 'var(--accent-gold)' }}>{currentChallenge.category}</strong>
              <br />
              1ª pista = <strong>{pointValues[0]} pts</strong> · 2ª = <strong>{pointValues[1]} pts</strong> · 3ª ={' '}
              <strong>{pointValues[2]} pts</strong>
            </p>
            <button className="btn btn-gold btn-xl pulse-glow" onClick={handleNextStep}>
              Revelar 1ª Pista <ArrowRight size={24} />
            </button>
          </div>
        ) : (
          <div className="clues-stack" key={`clues-${currentChallenge.id}`}>
            {[0, 1, 2].map((idx) => {
              const clueNum = idx + 1;
              const isRevealed = step >= clueNum;
              const isActive = step === clueNum;
              return (
                <div
                  key={clueNum}
                  className={`clue-card ${isRevealed ? 'revealed' : 'locked'} ${isActive ? 'active' : ''}`}
                >
                  <div className="clue-number-pill">
                    <span className="clue-num-label">PISTA {clueNum}</span>
                    <span className="clue-pts-label">{pointValues[idx]} pts</span>
                  </div>
                  <div style={{ flex: 1 }}>
                    {isRevealed ? (
                      <div className="clue-text">{currentChallenge.clues[idx]}</div>
                    ) : (
                      <div className="clue-placeholder">Aguardando comando da Apresentadora...</div>
                    )}
                  </div>
                </div>
              );
            })}

            {/* PREVIOUS GUESSES HISTORY STRIP (ONLINE MODE) */}
            {isOnline && room.guesses.length > 0 && (
              <div className="live-guesses-box">
                <div className="live-guesses-header">
                  <span>📝 Tentativas da rodada ({room.guesses.length})</span>
                </div>
                <div className="live-guesses-list">
                  {room.guesses.slice(0, 6).map((g) => (
                    <div key={g.id} className={`guess-pill ${g.isCorrect ? 'correct' : ''}`}>
                      <span className="guess-author">
                        {g.playerAvatar} {g.playerName}
                      </span>
                      <span className="guess-word">
                        {g.status === 'passed' ? '(passou a vez)' : `"${g.text}"`}
                      </span>
                      <span className="guess-clue-tag">Pista {g.clueStep}</span>
                      {g.isCorrect && <span className="guess-hit-badge">✅ ACERTOU!</span>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* ANSWER BANNER */}
            {step === 4 && (
              <div className="answer-banner">
                <div className="answer-label">✨ Resposta Correta ✨</div>
                <div className="answer-value">{currentChallenge.answer}</div>
                {room.roundWinner ? (
                  <div style={{ marginTop: 8, fontWeight: 800, fontSize: '1.3rem' }}>
                    🎉 {room.roundWinner.playerAvatar} {room.roundWinner.playerName} ACERTOU{' '}
                    {room.roundWinner.via === 'phone' ? 'pelo celular 📱' : 'falando 🎤'} e ganhou +
                    {room.roundWinner.points} pontos!
                  </div>
                ) : (
                  <div style={{ marginTop: 8, fontWeight: 700, fontSize: '1.1rem', opacity: 0.9 }}>
                    😅 Ninguém acertou desta vez! Vamos para a próxima rodada!
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Host Control Dock */}
        <div className="host-controls-dock">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-ghost" onClick={handlePrevStep} disabled={step === 0 && roundIdx === 0}>
              <ArrowLeft size={18} /> Voltar
            </button>
            <button
              className="btn btn-danger"
              onClick={() => sound.buzzer()}
              title="Tocar buzina"
            >
              <Volume2 size={18} /> Buzina
            </button>
            <span className="keyboard-hint">
              Teclado: <kbd>→</kbd> avançar · <kbd>←</kbd> voltar · <kbd>X</kbd> errou/passar
            </span>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {step > 0 && step < 4 && (
              <button
                className="btn btn-ghost"
                onClick={() => {
                  hostRef.current?.setStep(4);
                  sound.correct();
                  fireCelebration(theme);
                }}
              >
                Pular p/ Resposta
              </button>
            )}
            <button className="btn btn-gold btn-lg" onClick={handleNextStep} disabled={!currentChallenge}>
              {nextActionLabel} <ArrowRight size={20} />
            </button>
          </div>
        </div>
      </section>

      {/* LIVE SCOREBOARD & TURN ORDER SIDEBAR */}
      <aside className="glass-panel scoreboard-panel">
        <div className="scoreboard-title">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <Trophy size={22} /> Placar ({room.players.length})
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              className="btn btn-ghost btn-mini"
              onClick={() => setShowPointConfig((v) => !v)}
              title="Configurar pontuação"
            >
              <Settings2 size={15} />
            </button>
            <button className="btn btn-ghost btn-mini" onClick={handleResetScores} title="Zerar placar">
              <RotateCcw size={15} />
            </button>
          </div>
        </div>

        {showPointConfig && (
          <div
            style={{
              padding: 12,
              borderRadius: 14,
              background: 'rgba(0,0,0,0.32)',
              border: '1px solid var(--border)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: '0.84rem', fontWeight: 800, color: 'var(--accent-gold)' }}>
              Pontos por Pista (1ª / 2ª / 3ª)
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
              {[0, 1, 2].map((i) => (
                <input
                  key={i}
                  type="number"
                  min={1}
                  max={100}
                  className="text-input"
                  style={{ padding: '6px 8px', fontSize: '0.98rem', textAlign: 'center' }}
                  value={pointValues[i]}
                  onChange={(e) => {
                    const val = Math.max(1, Number(e.target.value) || 1);
                    const next: [number, number, number] = [...pointValues] as [number, number, number];
                    next[i] = val;
                    updatePointValues(next);
                  }}
                />
              ))}
            </div>
          </div>
        )}

        <div className="teams-list">
          {room.players.map((p) => {
            const pts = p.points || 0;
            const isLeading = leaderPoints > 0 && pts === leaderPoints;
            const isCurrentTurn = p.id === room.currentTurnPlayerId && step < 4;
            return (
              <div
                key={p.id}
                className="team-row"
                style={
                  isCurrentTurn
                    ? {
                        borderColor: 'var(--accent-gold)',
                        background: 'rgba(255, 209, 59, 0.14)',
                        boxShadow: '0 0 18px rgba(255, 209, 59, 0.2)',
                      }
                    : undefined
                }
              >
                <div className="team-row-top">
                  <div className="team-name-wrap">
                    <span style={{ fontSize: '1.35rem', lineHeight: 1 }}>{p.avatar}</span>
                    <span className="team-name" title={p.name}>
                      {isLeading ? '👑 ' : ''}
                      {p.name}
                    </span>
                  </div>
                  <span className="team-points">{pts}</span>
                </div>

                {isCurrentTurn && (
                  <div
                    style={{
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      color: 'var(--accent-gold)',
                      letterSpacing: '0.05em',
                    }}
                  >
                    🎯 VEZ ATUAL
                  </div>
                )}

                <div className="team-actions">
                  <button
                    className="btn btn-success btn-award"
                    disabled={step === 0}
                    onClick={() => handleAwardPlayer(p, 'voice')}
                    title={step === 0 ? 'Revele a 1ª pista para pontuar' : `Dar +${currentPointsValue} pontos`}
                  >
                    <CheckCircle2 size={15} /> +{currentPointsValue}
                  </button>
                  {!isCurrentTurn && (
                    <button
                      className="btn btn-ghost btn-mini"
                      onClick={() => handleSetTurn(p.id)}
                      title={`Passar a vez para ${p.name}`}
                    >
                      Vez
                    </button>
                  )}
                  <button
                    className="btn btn-ghost btn-mini"
                    onClick={() => handleAdjustPoints(p.id, 1)}
                    title="+1 ponto manual"
                  >
                    <Plus size={14} />
                  </button>
                  <button
                    className="btn btn-ghost btn-mini"
                    onClick={() => handleAdjustPoints(p.id, -1)}
                    title="-1 ponto manual"
                  >
                    <Minus size={14} />
                  </button>
                  {room.players.length > 1 && (
                    <button
                      className="btn btn-danger btn-mini"
                      onClick={() => handleRemovePlayer(p.id)}
                      title="Remover participante"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAddGuest(sidebarGuestName, '🏆', () => setSidebarGuestName(''));
          }}
          style={{ display: 'flex', gap: 8 }}
        >
          <input
            className="text-input"
            style={{ fontSize: '0.92rem', padding: '10px 12px' }}
            placeholder="Novo grupo/participante..."
            value={sidebarGuestName}
            onChange={(e) => setSidebarGuestName(e.target.value)}
            maxLength={22}
          />
          <button type="submit" className="btn btn-gold icon-btn" title="Adicionar participante/grupo">
            <Plus size={18} />
          </button>
        </form>
      </aside>

      {/* QUICK QR MODAL FOR ONLINE MODE */}
      {showQrModal && (
        <div className="modal-overlay" onClick={() => setShowQrModal(false)}>
          <div className="modal-box" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">📱 Entrar na Sala {room.code}</h2>
              <button className="btn btn-ghost icon-btn" onClick={() => setShowQrModal(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ alignItems: 'center', textAlign: 'center' }}>
              {qrDataUrl && (
                <div className="qr-frame">
                  <img src={qrDataUrl} alt={`QR Code sala ${room.code}`} />
                </div>
              )}
              <div className="room-code-display">{room.code}</div>
              <div className="join-url-pill">{joinFullUrl}</div>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem' }}>
                Qualquer familiar pode entrar pelo celular mesmo com o jogo já em andamento!
              </p>
            </div>
          </div>
        </div>
      )}

      {showManager && (
        <PistasManagerModal pistas={pistas} onClose={() => setShowManager(false)} onRefresh={onRefreshPistas} />
      )}
    </div>
  );
};
