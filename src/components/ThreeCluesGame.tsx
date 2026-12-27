import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  Flag,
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
import type {
  ControllerAction,
  NetworkInfo,
  PistaChallenge,
  PistasMode,
  PistasRoomState,
  RoomPlayer,
  ThemeMode,
} from '../types';
import { isSupabaseMode } from '../lib/supabase';
import { createPistasHost, type PistasHostController } from '../services/roomClient';
import { sound } from '../utils/sounds';
import { fireCelebration } from '../utils/confetti';
import { PistasManagerModal } from './PistasManagerModal';
import { GamePodium } from './GamePodium';

interface Props {
  theme: ThemeMode;
  pistas: PistaChallenge[];
  onRefreshPistas: () => Promise<void>;
}

const GROUP_AVATARS = ['🏆', '🔥', '⭐', '🎤', '🥳', '🎄', '👑', '😎'];

function shuffleIds(items: PistaChallenge[]): string[] {
  const ids = items.map((p) => p.id);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

export const ThreeCluesGame: React.FC<Props> = ({ theme, pistas, onRefreshPistas }) => {
  const [room, setRoom] = useState<PistasRoomState | null>(null);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [customBaseUrl, setCustomBaseUrl] = useState('');
  const [showNetworkConfig, setShowNetworkConfig] = useState(false);

  const [playerQrUrl, setPlayerQrUrl] = useState('');
  const [controllerQrUrl, setControllerQrUrl] = useState('');
  const [qrModalMode, setQrModalMode] = useState<'none' | 'player' | 'controller'>('none');

  const [deckOrder, setDeckOrder] = useState<string[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<string>('Todas');
  const [roundIdx, setRoundIdx] = useState(0);

  const [presenterDraft, setPresenterDraft] = useState('Apresentador(a)');
  const [showPointConfig, setShowPointConfig] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestAvatar, setGuestAvatar] = useState('🏆');
  const [sidebarGuestName, setSidebarGuestName] = useState('');
  const [hostError, setHostError] = useState('');
  const [showManager, setShowManager] = useState(false);

  const hostRef = useRef<PistasHostController | null>(null);
  const themeRef = useRef<ThemeMode>(theme);
  themeRef.current = theme;

  // Auto-shuffle deck whenever pistas list initially loads or category changes!
  useEffect(() => {
    if (pistas.length === 0) return;
    setDeckOrder((prev) => {
      const currentIds = new Set(pistas.map((p) => p.id));
      const kept = prev.filter((id) => currentIds.has(id));
      const newOnes = pistas.filter((p) => !kept.includes(p.id)).map((p) => p.id);
      if (kept.length === 0) {
        return shuffleIds(pistas);
      }
      // Put newly added pistas at the front or keep existing shuffled order
      return [...newOnes, ...kept];
    });
  }, [pistas]);

  // Fetch local network IP only when not in Supabase cloud mode
  useEffect(() => {
    if (isSupabaseMode) return;
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((info: NetworkInfo) => setNetworkInfo(info))
      .catch(() => {});
  }, []);

  // Sync theme to connected phones
  useEffect(() => {
    hostRef.current?.setTheme(theme);
  }, [theme]);

  // Compute join URLs for QR Codes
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

  const playerJoinUrl = room ? `${joinBaseUrl}/jogar/${room.code}` : '';
  const controllerJoinUrl = room ? `${joinBaseUrl}/controle/${room.code}` : '';

  useEffect(() => {
    if (!playerJoinUrl) return;
    QRCode.toDataURL(playerJoinUrl, {
      width: 300,
      margin: 1,
      color: { dark: '#140b2e', light: '#ffffff' },
    })
      .then(setPlayerQrUrl)
      .catch(() => {});
  }, [playerJoinUrl]);

  useEffect(() => {
    if (!controllerJoinUrl) return;
    QRCode.toDataURL(controllerJoinUrl, {
      width: 300,
      margin: 1,
      color: { dark: '#140b2e', light: '#ffffff' },
    })
      .then(setControllerQrUrl)
      .catch(() => {});
  }, [controllerJoinUrl]);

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

      let targetList = filteredPistas;
      let targetIdx = idx;

      // When finishing the full shuffled deck, re-shuffle automatically for a fresh cycle!
      if (idx >= filteredPistas.length && filteredPistas.length > 1) {
        const freshOrder = shuffleIds(pistas);
        setDeckOrder(freshOrder);
        const byId = new Map(filteredPistas.map((p) => [p.id, p]));
        targetList = freshOrder.map((id) => byId.get(id)).filter(Boolean) as PistaChallenge[];
        targetIdx = 0;
      }

      const safeIdx = ((targetIdx % targetList.length) + targetList.length) % targetList.length;
      const challenge = targetList[safeIdx];
      setRoundIdx(safeIdx);
      setHostError('');
      const resp = await hostRef.current.startRound({
        roundNumber: advanceStarter ? (room.roundNumber || 0) + 1 : (room.roundNumber || 1),
        challenge,
        advanceStarter,
      });
      if (!resp?.ok) {
        setHostError(resp?.error || 'Erro ao iniciar rodada.');
      } else {
        sound.nextRound();
      }
    },
    [room, filteredPistas, pistas]
  );

  const step = room?.step ?? 0;
  const pointValues = room?.pointValues ?? [10, 6, 3];
  const targetPoints = room?.targetPoints ?? 50;
  const showScores = room?.showScores !== false;
  const currentTurnPlayer = useMemo(() => {
    if (!room || !room.currentTurnPlayerId) return null;
    return room.players.find((p) => p.id === room.currentTurnPlayerId) || null;
  }, [room]);

  const championReached = useMemo(() => {
    if (!room || targetPoints <= 0) return null;
    const leaders = [...room.players]
      .filter((p) => (p.points || 0) >= targetPoints)
      .sort((a, b) => (b.points || 0) - (a.points || 0));
    return leaders[0] || null;
  }, [room, targetPoints]);

  const handleFinishGame = useCallback(() => {
    if (!hostRef.current) return;
    hostRef.current.finishGame();
  }, []);

  const handleNewMatch = useCallback(() => {
    if (!hostRef.current) return;
    setDeckOrder(shuffleIds(pistas));
    setRoundIdx(0);
    hostRef.current.newMatch();
    sound.click();
  }, [pistas]);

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
        fireCelebration(themeRef.current);
      }
    } else if (championReached) {
      handleFinishGame();
    } else {
      startRoundAtIndex(roundIdx + 1, true);
    }
  }, [room, step, roundIdx, startRoundAtIndex, championReached, handleFinishGame]);

  const handlePrevStep = useCallback(() => {
    if (!room || !hostRef.current || room.phase !== 'playing') return;
    if (step > 0) {
      hostRef.current.setStep((step - 1) as 0 | 1 | 2 | 3);
      sound.click();
    } else if (roundIdx > 0) {
      startRoundAtIndex(roundIdx - 1, false);
    }
  }, [room, step, roundIdx, startRoundAtIndex]);

  const handleMarkWrong = useCallback((advanceClue: boolean) => {
    if (!hostRef.current) return;
    sound.buzzer();
    hostRef.current.markWrong(advanceClue);
  }, []);

  const handleAwardPlayer = useCallback(
    (player: RoomPlayer, via: 'voice' | 'phone' = 'voice', customPoints?: number, guessId?: string) => {
      if (!hostRef.current) return;
      const pts = customPoints ?? (step === 1 ? pointValues[0] : step === 2 ? pointValues[1] : pointValues[2]);
      hostRef.current.awardPlayer({
        playerId: player.id,
        points: pts,
        via,
        guessId,
      });
      sound.correct();
      fireCelebration(themeRef.current);
    },
    [step, pointValues]
  );

  // Ref holding the latest action handler so the socket/Supabase callback never sees stale closures!
  const controllerActionHandlerRef = useRef<(action: ControllerAction) => void>(() => {});
  controllerActionHandlerRef.current = (action: ControllerAction) => {
    if (!hostRef.current) return;
    switch (action.type) {
      case 'set_presenter_name':
        setPresenterDraft(action.name);
        hostRef.current.setPresenterName(action.name);
        break;
      case 'set_mode':
        hostRef.current.setMode(action.mode);
        sound.click();
        break;
      case 'set_target_points':
        hostRef.current.setTargetPoints(action.targetPoints);
        sound.click();
        break;
      case 'set_show_scores':
        hostRef.current.setShowScores(action.showScores);
        sound.click();
        break;
      case 'finish_game':
        handleFinishGame();
        break;
      case 'new_match':
        handleNewMatch();
        break;
      case 'add_guest':
        hostRef.current.addGuest(action.name, action.avatar).then((res) => {
          if (res?.ok) sound.playerJoin();
        });
        break;
      case 'remove_player':
        hostRef.current.removePlayer(action.playerId);
        sound.click();
        break;
      case 'start_game':
        startRoundAtIndex(roundIdx, false);
        break;
      case 'next_round':
        startRoundAtIndex(roundIdx + 1, true);
        break;
      case 'next_step':
        handleNextStep();
        break;
      case 'prev_step':
        handlePrevStep();
        break;
      case 'mark_wrong':
        handleMarkWrong(action.advanceClue);
        break;
      case 'award_player': {
        const target =
          (action.playerId ? room?.players.find((p) => p.id === action.playerId) : currentTurnPlayer) || null;
        if (target) {
          handleAwardPlayer(target, action.via || 'voice', action.points, action.guessId);
        }
        break;
      }
      case 'set_turn':
        hostRef.current.setTurn(action.playerId);
        sound.click();
        break;
      case 'buzzer':
        sound.buzzer();
        break;
      case 'back_to_lobby':
        hostRef.current.backToLobby();
        sound.click();
        break;
      case 'refresh_pistas':
        onRefreshPistas().then(() => {
          if (action.prioritizeId) {
            setDeckOrder((prev) => {
              const filtered = prev.filter((id) => id !== action.prioritizeId);
              const insertAt = Math.min(roundIdx + 1, filtered.length);
              filtered.splice(insertAt, 0, action.prioritizeId!);
              return filtered;
            });
          }
        });
        break;
    }
  };

  // Connect Host Controller (Supabase Realtime OR local Socket.IO)
  useEffect(() => {
    const controller = createPistasHost(theme, {
      onState: (nextState) => {
        setRoom(nextState);
        if (nextState.presenterName) setPresenterDraft(nextState.presenterName);
      },
      onPlayerJoined: () => sound.playerJoin(),
      onNewGuess: () => sound.voteTick(),
      onCorrectGuess: () => {
        sound.correct();
        fireCelebration(themeRef.current);
      },
      onPlayerPassed: () => sound.buzzer(),
      onControllerAction: (action) => controllerActionHandlerRef.current(action),
    });
    hostRef.current = controller;

    return () => {
      controller.destroy();
      hostRef.current = null;
    };
  }, []);

  const handleSetTurn = (playerId: string) => {
    if (!room || !hostRef.current) return;
    hostRef.current.setTurn(playerId);
    sound.click();
  };

  const handleShuffle = () => {
    const freshOrder = shuffleIds(pistas);
    setDeckOrder(freshOrder);
    setRoundIdx(0);
    sound.click();
    if (room?.phase === 'playing' && hostRef.current && freshOrder.length > 0) {
      const first = filteredPistas.find((p) => p.id === freshOrder[0]) || filteredPistas[0];
      if (first) {
        hostRef.current.startRound({ roundNumber: (room.roundNumber || 0) + 1, challenge: first });
      }
    }
  };

  // Keyboard shortcuts during gameplay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showManager || qrModalMode !== 'none' || room?.phase !== 'playing') return;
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
  }, [showManager, qrModalMode, room?.phase, step, handleNextStep, handlePrevStep, handleMarkWrong, startRoundAtIndex, roundIdx]);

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

  const updateTargetPoints = (value: number) => {
    if (!room || !hostRef.current) return;
    hostRef.current.setTargetPoints(value);
    sound.click();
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
              <div className="mode-choice-title">Modo Presencial (Apresentador + Participantes)</div>
              <div className="mode-choice-desc">
                O <strong>Apresentador</strong> vê as respostas secretas no celular (ou comanda no PC) e os{' '}
                <strong>participantes/grupos</strong> respondem falando na sua vez!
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
                Todos os participantes entram pelo <strong>QR Code</strong> no celular e o campo de digitar libera{' '}
                <strong>na vez de cada pessoa</strong>!
              </div>
            </div>
            {isOnline && <span className="mode-active-pill">Selecionado</span>}
          </button>
        </div>

        <div className="tribunal-lobby-grid">
          {/* LEFT PANEL: IN PRESENCIAL -> APRESENTADOR REMOTE QR | IN ONLINE -> PLAYERS QR */}
          {!isOnline ? (
            <aside className="glass-panel qr-card" style={{ borderColor: 'var(--border-glow)' }}>
              <div className="home-badge" style={{ marginBottom: 0 }}>
                🎙️ 1. Apresentador(a) — Quem Comanda
              </div>

              <p style={{ margin: 0, fontSize: '0.94rem', color: 'var(--text-muted)', lineHeight: 1.45 }}>
                O Apresentador <strong>não joga</strong>: ele vê as <strong>respostas secretas</strong>, pode cadastrar
                pistas novas no celular e aperta <strong>Acertou / Errou</strong> enquanto a TV mostra só o jogo!
              </p>

              <div style={{ width: '100%', textAlign: 'left' }}>
                <label className="field-label">Nome do(a) Apresentador(a)</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="text-input"
                    style={{ fontSize: '1rem', padding: '10px 12px' }}
                    placeholder="Ex: Malu, Apresentadora..."
                    value={presenterDraft}
                    onChange={(e) => {
                      setPresenterDraft(e.target.value);
                      hostRef.current?.setPresenterName(e.target.value);
                    }}
                  />
                </div>
              </div>

              {controllerQrUrl ? (
                <div className="qr-frame" style={{ padding: 12 }}>
                  <img
                    src={controllerQrUrl}
                    alt={`QR Code do Apresentador para sala ${room.code}`}
                    style={{ width: 196, height: 196 }}
                  />
                </div>
              ) : (
                <div className="qr-frame" style={{ width: 220, height: 220 }}>
                  Gerando QR...
                </div>
              )}

              <div
                className={room.controllerConnected ? 'success-banner' : 'join-url-pill'}
                style={{ width: '100%', fontSize: '0.9rem' }}
              >
                {room.controllerConnected
                  ? '🟢 Celular do Apresentador conectado!'
                  : `📲 Escaneie no celular do Apresentador (Sala ${room.code})`}
              </div>

              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', wordBreak: 'break-all' }}>
                {controllerJoinUrl}
              </div>

              {!isSupabaseMode && (
                <button
                  className="btn btn-ghost btn-mini"
                  onClick={() => setShowNetworkConfig((v) => !v)}
                >
                  <Wifi size={14} /> {showNetworkConfig ? 'Ocultar rede' : 'Trocar IP'}
                </button>
              )}
            </aside>
          ) : (
            <aside className="glass-panel qr-card">
              <div className="home-badge" style={{ marginBottom: 0 }}>
                📱 Participantes — Entrem pelo Celular
              </div>

              {playerQrUrl ? (
                <div className="qr-frame">
                  <img src={playerQrUrl} alt={`QR Code para entrar na sala ${room.code}`} />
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
                <div className="join-url-pill">{playerJoinUrl}</div>
              </div>

              <button
                className="btn btn-ghost btn-mini"
                onClick={() => setQrModalMode('controller')}
                title="Abrir QR Code exclusivo do Apresentador"
              >
                🎙️ {room.controllerConnected ? '🟢 Controle do Apresentador conectado' : 'Conectar celular do Apresentador'}
              </button>

              {!isSupabaseMode && (
                <button
                  className="btn btn-ghost btn-mini"
                  onClick={() => setShowNetworkConfig((v) => !v)}
                >
                  <Wifi size={15} /> {showNetworkConfig ? 'Ocultar rede' : 'Trocar IP / Link'}
                </button>
              )}
            </aside>
          )}

          {/* RIGHT PANEL: PARTICIPANTS / GROUPS (QUEM VAI JOGAR!) */}
          <section className="glass-panel players-panel">
            <div>
              <div className="stage-header-row" style={{ marginBottom: 18 }}>
                <div>
                  <h1
                    style={{
                      fontFamily: 'var(--font-display)',
                      fontSize: 'clamp(1.7rem, 2.7vw, 2.4rem)',
                      margin: '0 0 4px',
                    }}
                  >
                    {isOnline ? '👥 Participantes na Fila de Turnos' : '👥 2. Participantes / Grupos (Quem Joga)'}
                  </h1>
                  <div style={{ color: 'var(--text-muted)', fontSize: '1.02rem' }}>
                    <Users size={18} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                    <strong>{room.players.length}</strong>{' '}
                    {room.players.length === 1 ? 'participante/grupo' : 'participantes/grupos'} · 🔀 Perguntas
                    sorteadas automaticamente ·{' '}
                    <strong style={{ color: 'var(--accent-gold)' }}>{pointValues.join(' / ')} pts</strong>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <select
                    className="select-input"
                    style={{ width: 'auto', padding: '9px 14px', fontSize: '0.92rem' }}
                    value={categoryFilter}
                    onChange={(e) => {
                      setCategoryFilter(e.target.value);
                      setDeckOrder(shuffleIds(pistas));
                      setRoundIdx(0);
                    }}
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat === 'Todas' ? `Todas categorias (${pistas.length})` : cat}
                      </option>
                    ))}
                  </select>
                  <button className="btn btn-ghost" onClick={handleShuffle} title="Sortear nova ordem">
                    <Shuffle size={16} /> Re-sortear
                  </button>
                  <button className="btn btn-ghost" onClick={() => setShowPointConfig((v) => !v)}>
                    <Settings2 size={16} /> Pontos
                  </button>
                  <button className="btn btn-ghost" onClick={() => setShowManager(true)}>
                    <Database size={16} /> Pistas
                  </button>
                </div>
              </div>

              {showNetworkConfig && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: 14,
                    background: 'rgba(0,0,0,0.34)',
                    border: '1px solid var(--border)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                    marginBottom: 14,
                  }}
                >
                  {networkInfo && networkInfo.ips.length > 0 && (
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
                  )}
                  <input
                    className="text-input"
                    style={{ fontSize: '0.88rem', padding: '8px 10px' }}
                    placeholder="Link personalizado (ex: http://192.168.0.10:3000)"
                    value={customBaseUrl}
                    onChange={(e) => setCustomBaseUrl(e.target.value)}
                  />
                </div>
              )}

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

              {/* TARGET POINTS (META PARA VENCER) */}
              <div className="goal-config-bar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                  <Flag size={18} color="var(--accent-gold)" />
                  <span style={{ color: 'var(--accent-gold)' }}>Meta para vencer o jogo:</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {[30, 50, 80, 100, 0].map((val) => (
                    <button
                      key={val}
                      type="button"
                      className={`btn btn-mini ${targetPoints === val ? 'btn-gold' : 'btn-ghost'}`}
                      onClick={() => updateTargetPoints(val)}
                    >
                      {val === 0 ? '∞ Livre' : `${val} pts`}
                    </button>
                  ))}
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    className="text-input"
                    style={{ width: 76, padding: '6px 8px', fontSize: '0.92rem', textAlign: 'center' }}
                    value={targetPoints}
                    onChange={(e) => hostRef.current?.setTargetPoints(Math.max(0, Number(e.target.value) || 0))}
                    title="Meta personalizada de pontos (0 = livre)"
                  />
                </div>
                <button
                  type="button"
                  className={`btn btn-mini ${showScores ? 'btn-ghost' : 'btn-primary'}`}
                  onClick={() => {
                    hostRef.current?.setShowScores(!showScores);
                    sound.click();
                  }}
                  title="Escolher se os pontos ficam visíveis durante a partida ou secretos até o Pódio Final"
                >
                  {showScores ? (
                    <>
                      <Eye size={15} /> Pontos visíveis na TV
                    </>
                  ) : (
                    <>
                      <EyeOff size={15} /> Pontos ocultos (só no Pódio!)
                    </>
                  )}
                </button>
              </div>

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
                  {isOnline ? 'Sem celular (fala na vez):' : 'Adicionar Participante ou Grupo:'}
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
                  <div style={{ fontSize: '3rem', marginBottom: 10 }}>{isOnline ? '📲' : '👥'}</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.6rem', marginBottom: 8 }}>
                    {isOnline
                      ? 'Aguardando os participantes entrarem pelo QR Code!'
                      : 'Cadastre aqui quem vai jogar (na TV ou pelo celular do Apresentador)!'}
                  </div>
                  <div style={{ color: 'var(--text-muted)', fontSize: '1rem', marginBottom: 18 }}>
                    {isOnline
                      ? 'Cada pessoa que entrar pelo celular entra na fila de turnos.'
                      : 'Não inclua o Apresentador aqui — apenas as pessoas ou grupos que vão adivinhar as pistas.'}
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
                          {p.isGuest ? '🎤 Participante' : p.connected ? '🟢 Celular' : '🟡 Offline'}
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
              <div style={{ color: 'var(--text-muted)', fontSize: '0.94rem' }}>
                {!isOnline && room.controllerConnected
                  ? '🟢 Tudo pronto! Você pode iniciar pela TV ou pelo celular do Apresentador.'
                  : !isOnline
                  ? '💡 Dica: escaneie o QR Code à esquerda no celular do Apresentador para ver as respostas só no telefone!'
                  : '💡 No Modo Online, o campo de resposta só libera no celular de quem estiver na vez!'}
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

        {qrModalMode === 'controller' && (
          <div className="modal-overlay" onClick={() => setQrModalMode('none')}>
            <div className="modal-box" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2 className="modal-title">🎙️ Controle do Apresentador</h2>
                <button className="btn btn-ghost icon-btn" onClick={() => setQrModalMode('none')}>
                  <X size={20} />
                </button>
              </div>
              <div className="modal-body" style={{ alignItems: 'center', textAlign: 'center' }}>
                {controllerQrUrl && (
                  <div className="qr-frame">
                    <img src={controllerQrUrl} alt="QR Code do Apresentador" />
                  </div>
                )}
                <div className="room-code-display">{room.code}</div>
                <div className="join-url-pill">{controllerJoinUrl}</div>
                <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem' }}>
                  Só o(a) Apresentador(a) deve escanear este QR Code — ele mostra as respostas secretas e os botões de
                  Acertou / Errou!
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==================== PHASE 3: FINISHED (PODIUM) ====================
  if (room.phase === 'finished') {
    const sortedEntries = [...room.players]
      .sort((a, b) => (b.points || 0) - (a.points || 0) || a.name.localeCompare(b.name))
      .map((p) => ({
        id: p.id,
        name: p.name,
        avatar: p.avatar,
        score: p.points || 0,
        scoreLabel: `${p.points || 0} pts`,
      }));

    return (
      <GamePodium
        theme={theme}
        title="Grande Campeão das 3 Pistas"
        subtitle={
          targetPoints > 0
            ? `Partida encerrada · Meta de ${targetPoints} pontos · ${room.roundNumber} rodadas jogadas`
            : `Partida encerrada após ${room.roundNumber} rodadas!`
        }
        entries={sortedEntries}
        onNewMatch={handleNewMatch}
        onBackToLobby={handleBackToLobby}
      />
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
      : championReached
      ? '🏆 Ver Pódio do Campeão!'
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
              Rodada {room.roundNumber}
            </div>
            {currentChallenge && <span className="category-badge">🏷️ {currentChallenge.category}</span>}
            <span className="category-badge">
              🎙️ {room.presenterName || 'Apresentador(a)'}
            </span>
            <button
              className={`btn btn-mini ${room.controllerConnected ? 'btn-success' : 'btn-ghost'}`}
              onClick={() => setQrModalMode('controller')}
              title="Conectar celular do Apresentador (vê as respostas secretas)"
            >
              🎙️ {room.controllerConnected ? 'Controle no celular' : 'QR Apresentador'}
            </button>
            {isOnline && (
              <button
                className="btn btn-ghost btn-mini"
                onClick={() => setQrModalMode('player')}
                title="Mostrar QR Code para participantes entrarem"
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
            <button className="btn btn-ghost btn-mini" onClick={handleShuffle} title="Sortear nova ordem">
              <Shuffle size={15} />
            </button>
            <button className="btn btn-ghost btn-mini" onClick={() => setShowManager(true)}>
              <Database size={15} /> Pistas
            </button>
            <button
              className="btn btn-danger btn-mini"
              onClick={handleFinishGame}
              title="Encerrar jogo agora e subir o Pódio com os vencedores"
            >
              <Flag size={15} /> Encerrar Jogo
            </button>
            <button className="btn btn-ghost btn-mini" onClick={handleBackToLobby}>
              <Users size={15} /> Lobby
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

            {/* If presenter remote is connected in Presencial mode, keep TV extra clean (with subtle fallback buttons!) */}
            {!turnIsPhonePlayer && room.controllerConnected ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span
                  style={{
                    padding: '8px 14px',
                    borderRadius: 999,
                    background: 'rgba(34,229,139,0.2)',
                    border: '1px solid rgba(34,229,139,0.5)',
                    fontWeight: 800,
                    fontSize: '0.92rem',
                    color: '#d6ffec',
                  }}
                >
                  🎙️ {room.presenterName} controlando pelo celular
                </span>
              </div>
            ) : !turnIsPhonePlayer ? (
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

        {/* ONLINE PENDING GUESS REVIEW CARD */}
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
          <div className="round-intro-box" key={`intro-${currentChallenge.id}-${room.roundNumber}`}>
            <div className="home-badge">
              {isOnline ? `📱 3 Pistas Online · Sala ${room.code}` : `🎤 3 Pistas Presencial · ${room.presenterName}`}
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
          <div className="clues-stack" key={`clues-${currentChallenge.id}-${room.roundNumber}`}>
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
                      <div className="clue-placeholder">Aguardando {room.presenterName}...</div>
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
                {championReached && (
                  <div
                    style={{
                      marginTop: 12,
                      padding: '10px 18px',
                      borderRadius: 14,
                      background: 'rgba(0,0,0,0.22)',
                      fontWeight: 800,
                      fontSize: '1.25rem',
                    }}
                  >
                    {showScores
                      ? `🏆 META DE ${targetPoints} PONTOS ATINGIDA POR ${championReached.avatar} ${championReached.name.toUpperCase()}!`
                      : `🏆 ALGUÉM ATINGIU A META DE ${targetPoints} PONTOS! HORA DE REVELAR O PÓDIO!`}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Host Control Dock (fallback on TV even if presenter is using phone) */}
        <div className="host-controls-dock">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-ghost" onClick={handlePrevStep} disabled={step === 0 && roundIdx === 0}>
              <ArrowLeft size={18} /> Voltar
            </button>
            <button className="btn btn-danger" onClick={() => sound.buzzer()} title="Tocar buzina">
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

        {targetPoints > 0 && (
          <div className="goal-sidebar-pill">
            <Flag size={15} /> Meta: <strong>{targetPoints} pts</strong>
            {!showScores && <span>· 🫣 Secreto</span>}
          </div>
        )}
        {!showScores && targetPoints === 0 && (
          <div className="goal-sidebar-pill">
            <EyeOff size={15} /> Placar secreto até o Pódio!
          </div>
        )}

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
                      {showScores && isLeading ? '👑 ' : ''}
                      {p.name}
                    </span>
                  </div>
                  <span className="team-points">
                    {showScores ? (
                      <>
                        {pts}
                        {targetPoints > 0 && (
                          <span style={{ fontSize: '0.88rem', opacity: 0.65, fontWeight: 700 }}>/{targetPoints}</span>
                        )}
                      </>
                    ) : (
                      <span style={{ fontSize: '1.15rem', opacity: 0.65 }}>🔒 ???</span>
                    )}
                  </span>
                </div>

                {showScores && targetPoints > 0 && (
                  <div className="mini-goal-track">
                    <div
                      className="mini-goal-fill"
                      style={{ width: `${Math.min(100, Math.round((pts / targetPoints) * 100))}%` }}
                    />
                  </div>
                )}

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

                {!room.controllerConnected && (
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
                )}
              </div>
            );
          })}
        </div>

        {!room.controllerConnected && (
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
        )}
      </aside>

      {/* QR MODALS (PARTICIPANTS OR PRESENTER CONTROLLER) */}
      {qrModalMode !== 'none' && (
        <div className="modal-overlay" onClick={() => setQrModalMode('none')}>
          <div className="modal-box" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 className="modal-title">
                {qrModalMode === 'controller'
                  ? `🎙️ Controle do Apresentador (${room.code})`
                  : `📱 Entrar como Participante (${room.code})`}
              </h2>
              <button className="btn btn-ghost icon-btn" onClick={() => setQrModalMode('none')}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body" style={{ alignItems: 'center', textAlign: 'center' }}>
              {(qrModalMode === 'controller' ? controllerQrUrl : playerQrUrl) && (
                <div className="qr-frame">
                  <img
                    src={qrModalMode === 'controller' ? controllerQrUrl : playerQrUrl}
                    alt={`QR Code sala ${room.code}`}
                  />
                </div>
              )}
              <div className="room-code-display">{room.code}</div>
              <div className="join-url-pill">
                {qrModalMode === 'controller' ? controllerJoinUrl : playerJoinUrl}
              </div>
              <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.95rem' }}>
                {qrModalMode === 'controller'
                  ? 'Exclusivo para o(a) Apresentador(a): mostra as respostas secretas no celular, cadastra novas pistas e controla Acertou / Errou enquanto o jogo roda limpo na TV!'
                  : 'Para os participantes digitarem o palpite pelo celular quando chegar a vez deles.'}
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
