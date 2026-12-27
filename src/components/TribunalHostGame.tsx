import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowRight,
  Check,
  Database,
  Eye,
  EyeOff,
  Flag,
  Gavel,
  Plus,
  Shuffle,
  SkipForward,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import type { NetworkInfo, RoomState, ThemeMode, TribunalQuestion } from '../types';
import { isSupabaseMode } from '../lib/supabase';
import { createTribunalHost, type TribunalHostController } from '../services/roomClient';
import { sound } from '../utils/sounds';
import { fireCelebration } from '../utils/confetti';
import { PerguntasManagerModal } from './PerguntasManagerModal';
import { GamePodium } from './GamePodium';

interface Props {
  theme: ThemeMode;
  perguntas: TribunalQuestion[];
  onRefreshPerguntas: () => Promise<void>;
}

const GUEST_AVATARS = ['👵', '👴', '🧒', '🌟', '🎅', '🥳'];

export const TribunalHostGame: React.FC<Props> = ({ theme, perguntas, onRefreshPerguntas }) => {
  const [room, setRoom] = useState<RoomState | null>(null);
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [customBaseUrl, setCustomBaseUrl] = useState<string>('');
  const [showNetworkConfig, setShowNetworkConfig] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const [categoryFilter, setCategoryFilter] = useState<string>('todas');
  const [usedIds, setUsedIds] = useState<string[]>([]);
  const [questionQueue, setQuestionQueue] = useState<TribunalQuestion[]>([]);
  const [showManager, setShowManager] = useState(false);

  const [showGuestForm, setShowGuestForm] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [guestAvatar, setGuestAvatar] = useState('👵');
  const [hostError, setHostError] = useState('');

  // Short dramatic suspense moment right before revealing results
  const [revealingSuspense, setRevealingSuspense] = useState(false);
  const hostRef = useRef<TribunalHostController | null>(null);

  // Fetch LAN network info only in local Wi-Fi mode
  useEffect(() => {
    if (isSupabaseMode) return;
    fetch('/api/network-info')
      .then((r) => r.json())
      .then((info: NetworkInfo) => setNetworkInfo(info))
      .catch(() => {});
  }, []);

  // Build & auto-shuffle question queue when perguntas or categoryFilter changes
  useEffect(() => {
    const filtered =
      categoryFilter === 'todas'
        ? [...perguntas]
        : perguntas.filter((q) => q.category === categoryFilter);
    for (let i = filtered.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [filtered[i], filtered[j]] = [filtered[j], filtered[i]];
    }
    setQuestionQueue(filtered);
  }, [perguntas, categoryFilter]);

  // Connect Host Controller (Supabase Realtime OR local Socket.IO)
  useEffect(() => {
    const controller = createTribunalHost(theme, {
      onState: (nextState) => setRoom(nextState),
      onPlayerJoined: () => sound.playerJoin(),
      onVoteReceived: () => sound.voteTick(),
    });
    hostRef.current = controller;

    return () => {
      controller.destroy();
      hostRef.current = null;
    };
  }, []);

  // Sync theme to connected phones whenever Host switches Auditório / Natal
  useEffect(() => {
    hostRef.current?.setTheme(theme);
  }, [theme]);

  // Compute join URL for phones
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

  // Generate QR Code image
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

  const pickNextQuestion = (): TribunalQuestion | null => {
    const unused = questionQueue.filter((q) => !usedIds.includes(q.id));
    if (unused.length > 0) return unused[0];
    if (questionQueue.length > 0) {
      setUsedIds([]);
      return questionQueue[0];
    }
    return null;
  };

  const startRoundWithQuestion = async (question: TribunalQuestion | null) => {
    if (!room || !hostRef.current) return;
    if (!question) {
      setHostError('Não há perguntas disponíveis nesta categoria.');
      return;
    }
    if (room.players.length < 2) {
      setHostError('Aguarde pelo menos 2 participantes entrarem na sala para começar!');
      return;
    }
    setHostError('');
    setRevealingSuspense(false);
    const resp = await hostRef.current.startRound(question);
    if (!resp?.ok) {
      setHostError(resp?.error || 'Não foi possível iniciar a rodada.');
    } else {
      setUsedIds((prev) => (prev.includes(question.id) ? prev : [...prev, question.id]));
      sound.gavel();
    }
  };

  const handleShuffleDeck = () => {
    setQuestionQueue((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    });
    setUsedIds([]);
    sound.click();
  };

  const handleRevealResults = () => {
    if (!room || !hostRef.current) return;
    setRevealingSuspense(true);
    sound.drumroll();
    setTimeout(async () => {
      const resp = await hostRef.current?.revealResults();
      setRevealingSuspense(false);
      if (resp?.ok) {
        sound.winner();
        fireCelebration(theme);
      }
    }, 1050);
  };

  const handleBackToLobby = () => {
    if (!room || !hostRef.current) return;
    setRevealingSuspense(false);
    hostRef.current.backToLobby();
    sound.click();
  };

  const handleFinishGame = () => {
    if (!room || !hostRef.current) return;
    setRevealingSuspense(false);
    hostRef.current.finishGame();
  };

  const handleNewMatch = () => {
    if (!room || !hostRef.current) return;
    setUsedIds([]);
    hostRef.current.newMatch();
    sound.click();
  };

  const handleAddGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || !hostRef.current || !guestName.trim()) return;
    const resp = await hostRef.current.addGuest(guestName.trim(), guestAvatar);
    if (!resp?.ok) {
      setHostError(resp?.error || 'Erro ao adicionar participante.');
    } else {
      setGuestName('');
      setHostError('');
      sound.playerJoin();
    }
  };

  const handleRemovePlayer = (playerId: string) => {
    if (!room || !hostRef.current) return;
    hostRef.current.removePlayer(playerId);
    sound.click();
  };

  if (!room) {
    return (
      <div className="glass-panel" style={{ padding: 48, textAlign: 'center', margin: 'auto' }}>
        <div style={{ fontSize: '2.5rem', marginBottom: 12 }}>⚖️</div>
        <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '2rem', margin: 0 }}>
          Abrindo sala do Tribunal da Família...
        </h2>
      </div>
    );
  }

  // ==================== PHASE 1: LOBBY ====================
  if (room.phase === 'lobby') {
    return (
      <div className="tribunal-lobby-grid">
        {/* LEFT: QR CODE & ROOM CODE */}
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
              {isSupabaseMode ? 'Ou acesse pelo link no navegador:' : 'Ou acesse no navegador (mesmo Wi-Fi):'}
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
                  Ou cole um link personalizado (ex: túnel online):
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

        {/* RIGHT: PARTICIPANTS & START CONTROLS */}
        <section className="glass-panel players-panel">
          <div>
            <div className="stage-header-row" style={{ marginBottom: 18 }}>
              <div>
                <h1
                  style={{
                    fontFamily: 'var(--font-display)',
                    fontSize: 'clamp(1.8rem, 3vw, 2.6rem)',
                    margin: '0 0 4px',
                  }}
                >
                  ⚖️ Tribunal da Justiça da Família
                </h1>
                <div style={{ color: 'var(--text-muted)', fontSize: '1.05rem' }}>
                  <Users size={18} style={{ verticalAlign: 'text-bottom', marginRight: 6 }} />
                  <strong>{room.players.length}</strong>{' '}
                  {room.players.length === 1 ? 'participante na sala' : 'participantes na sala'}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <select
                  className="select-input"
                  style={{ width: 'auto', padding: '9px 14px', fontSize: '0.92rem' }}
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="todas">Todas as perguntas ({perguntas.length})</option>
                  <option value="familia">👨‍👩‍👧‍👦 Só Família</option>
                  <option value="natal">🎄 Especial de Natal</option>
                  <option value="personalizada">✨ Personalizadas</option>
                </select>
                <button className="btn btn-ghost" onClick={handleShuffleDeck} title="Embaralhar perguntas">
                  <Shuffle size={16} /> Embaralhar
                </button>
                <button className="btn btn-ghost" onClick={() => setShowManager(true)}>
                  <Database size={16} /> Perguntas
                </button>
              </div>
            </div>

            {hostError && (
              <div className="error-banner" style={{ marginBottom: 14 }}>
                {hostError}
              </div>
            )}

            {/* TARGET ROUNDS CONFIG */}
            <div className="goal-config-bar">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800 }}>
                <Flag size={18} color="var(--accent-gold)" />
                <span style={{ color: 'var(--accent-gold)' }}>Rodadas para encerrar e ver o Pódio:</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                {[5, 10, 15, 0].map((val) => (
                  <button
                    key={val}
                    type="button"
                    className={`btn btn-mini ${room.targetRounds === val ? 'btn-gold' : 'btn-ghost'}`}
                    onClick={() => {
                      hostRef.current?.setTargetRounds(val);
                      sound.click();
                    }}
                  >
                    {val === 0 ? '∞ Livre' : `${val} rodadas`}
                  </button>
                ))}
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="text-input"
                  style={{ width: 70, padding: '6px 8px', fontSize: '0.92rem', textAlign: 'center' }}
                  value={room.targetRounds}
                  onChange={(e) => hostRef.current?.setTargetRounds(Math.max(0, Number(e.target.value) || 0))}
                  title="Quantidade personalizada de rodadas (0 = livre)"
                />
              </div>
              <button
                type="button"
                className={`btn btn-mini ${room.showScores ? 'btn-ghost' : 'btn-primary'}`}
                onClick={() => {
                  hostRef.current?.setShowScores(!room.showScores);
                  sound.click();
                }}
                title="Escolher se a contagem de votos/pontos aparece durante o jogo ou fica oculta até o Pódio"
              >
                {room.showScores ? (
                  <>
                    <Eye size={15} /> Pontos/votos visíveis
                  </>
                ) : (
                  <>
                    <EyeOff size={15} /> Pontos ocultos até o Pódio
                  </>
                )}
              </button>
            </div>

            {room.players.length === 0 ? (
              <div
                style={{
                  padding: '54px 20px',
                  textAlign: 'center',
                  borderRadius: 22,
                  border: '2px dashed var(--border)',
                  background: 'rgba(0,0,0,0.16)',
                }}
              >
                <div style={{ fontSize: '3.2rem', marginBottom: 10 }}>📲</div>
                <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.7rem', marginBottom: 6 }}>
                  Aponte a câmera do celular para o QR Code!
                </div>
                <div style={{ color: 'var(--text-muted)', fontSize: '1.08rem' }}>
                  Assim que cada familiar digitar o nome, ele aparece aqui na tela em tempo real.
                </div>
              </div>
            ) : (
              <div className="players-grid">
                {room.players.map((p) => (
                  <div key={p.id} className={`player-chip-card ${!p.connected && !p.isGuest ? 'offline' : ''}`}>
                    <span className="player-avatar-lg">{p.avatar}</span>
                    <div style={{ minWidth: 0 }}>
                      <div className="player-chip-name" title={p.name}>
                        {p.name}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {p.isGuest ? 'Sem celular (recebe votos)' : p.connected ? '🟢 Conectado' : '🟡 Reconectando...'}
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

          {/* Bottom Controls */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {showGuestForm && (
              <form
                onSubmit={handleAddGuest}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: 12,
                  borderRadius: 16,
                  background: 'rgba(0,0,0,0.28)',
                  border: '1px solid var(--border)',
                  flexWrap: 'wrap',
                }}
              >
                <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>Sem celular (entra como opção de voto):</span>
                <input
                  className="text-input"
                  style={{ flex: 1, minWidth: 160, fontSize: '0.96rem', padding: '9px 12px' }}
                  placeholder="Ex: Vó Maria"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 4 }}>
                  {GUEST_AVATARS.map((av) => (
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
                <button type="submit" className="btn btn-gold btn-mini">
                  <Plus size={16} /> Adicionar
                </button>
              </form>
            )}

            <div className="host-controls-dock">
              <button className="btn btn-ghost" onClick={() => setShowGuestForm((v) => !v)}>
                <UserPlus size={18} /> {showGuestForm ? 'Fechar' : 'Adicionar alguém sem celular'}
              </button>

              <button
                className="btn btn-gold btn-xl pulse-glow"
                disabled={room.players.length < 2}
                onClick={() => startRoundWithQuestion(pickNextQuestion())}
              >
                <Gavel size={24} /> Iniciar Julgamento! <ArrowRight size={22} />
              </button>
            </div>
          </div>
        </section>

        {showManager && (
          <PerguntasManagerModal
            perguntas={perguntas}
            onClose={() => setShowManager(false)}
            onRefresh={onRefreshPerguntas}
            onSelectNow={room.players.length >= 2 ? (q) => startRoundWithQuestion(q) : undefined}
          />
        )}
      </div>
    );
  }

  // ==================== PHASE 2: VOTING ====================
  if (room.phase === 'voting') {
    const progressPct =
      room.totalVoters > 0 ? Math.min(100, Math.round((room.totalVoted / room.totalVoters) * 100)) : 0;
    const allVoted = room.totalVoters > 0 && room.totalVoted >= room.totalVoters;
    const phoneVoters = room.players.filter((p) => !p.isGuest);

    return (
      <section className="glass-panel tribunal-stage">
        <div className="stage-header-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="round-badge">
              <Gavel size={20} /> Julgamento #{room.roundNumber}
              {room.targetRounds > 0 ? ` de ${room.targetRounds}` : ''}
            </span>
            <span className="category-badge">Sala: {room.code}</span>
          </div>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-ghost" onClick={() => setShowManager(true)}>
              <Database size={16} /> Trocar / Escolher Pergunta
            </button>
            {room.roundNumber > 1 && (
              <button className="btn btn-danger" onClick={handleFinishGame} title="Encerrar jogo e mostrar o Pódio Final">
                <Flag size={16} /> Encerrar Jogo
              </button>
            )}
            <button className="btn btn-ghost" onClick={handleBackToLobby}>
              <Users size={16} /> Lobby ({room.players.length})
            </button>
          </div>
        </div>

        {revealingSuspense ? (
          <div className="round-intro-box">
            <div style={{ fontSize: '4.5rem', marginBottom: 10 }}>🥁⚖️🥁</div>
            <div className="round-intro-number">O TRIBUNAL DECIDIU...</div>
            <p className="round-intro-hint">Preparando o veredito e revelando quem votou em quem!</p>
          </div>
        ) : (
          <>
            <div className="question-hero-card">
              <div className="home-badge" style={{ marginBottom: 8 }}>
                📱 Votem agora pelo celular!
              </div>
              <h1 className="question-hero-text">{room.currentQuestion?.text}</h1>
            </div>

            <div className="vote-progress-panel">
              <div className="vote-counter-big">
                {allVoted
                  ? `🎉 Todos os ${room.totalVoters} já votaram!`
                  : `${room.totalVoted} de ${room.totalVoters} já votaram`}
              </div>

              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progressPct}%` }} />
              </div>

              <div className="voter-status-strip">
                {phoneVoters.map((p) => {
                  const hasVoted = room.votedPlayerIds.includes(p.id);
                  return (
                    <div key={p.id} className={`voter-pill ${hasVoted ? 'voted' : ''}`}>
                      <span>{p.avatar}</span>
                      <span>{p.name}</span>
                      {hasVoted ? <Check size={17} /> : <span style={{ opacity: 0.55 }}>⏳</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )}

        <div className="host-controls-dock">
          <button
            className="btn btn-ghost"
            disabled={revealingSuspense}
            onClick={() => startRoundWithQuestion(pickNextQuestion())}
          >
            <SkipForward size={18} /> Pular Pergunta
          </button>

          <button
            className={`btn btn-xl ${allVoted ? 'btn-gold pulse-glow' : 'btn-primary'}`}
            disabled={revealingSuspense || room.totalVoted === 0}
            onClick={handleRevealResults}
          >
            <Gavel size={22} />{' '}
            {allVoted ? 'Revelar Veredito!' : `Encerrar e Revelar (${room.totalVoted} votos)`}
          </button>
        </div>

        {showManager && (
          <PerguntasManagerModal
            perguntas={perguntas}
            onClose={() => setShowManager(false)}
            onRefresh={onRefreshPerguntas}
            onSelectNow={(q) => startRoundWithQuestion(q)}
          />
        )}
      </section>
    );
  }

  // ==================== PHASE 4: FINISHED (PODIUM) ====================
  if (room.phase === 'finished') {
    const entries = (room.standings || []).map((s) => ({
      id: s.player.id,
      name: s.player.name,
      avatar: s.player.avatar,
      score: s.wins,
      scoreLabel: `${s.wins} ${s.wins === 1 ? 'título' : 'títulos'}`,
      subLabel: `${s.totalVotesReceived} votos no total`,
      badges: s.titles,
    }));

    return (
      <GamePodium
        theme={theme}
        title="Grande Campeão da Resenha da Família"
        subtitle={`Tribunal encerrado após ${room.roundNumber} ${room.roundNumber === 1 ? 'julgamento' : 'julgamentos'}!`}
        entries={entries}
        onNewMatch={handleNewMatch}
        onBackToLobby={handleBackToLobby}
      />
    );
  }

  // ==================== PHASE 3: RESULTS REVEAL ====================
  const results = room.results;
  const winnerIds = new Set(results?.winners.map((w) => w.id) || []);
  const isTie = (results?.winners.length || 0) > 1;
  const reachedTargetRounds = room.targetRounds > 0 && room.roundNumber >= room.targetRounds;

  return (
    <section className="glass-panel tribunal-stage">
      <div className="stage-header-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="round-badge">
            🏆 Veredito #{room.roundNumber}
            {room.targetRounds > 0 ? ` de ${room.targetRounds}` : ''}
          </span>
          <span className="category-badge">{room.currentQuestion?.text}</span>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-ghost" onClick={() => setShowManager(true)}>
            <Database size={16} /> Escolher Pergunta
          </button>
          <button className="btn btn-danger" onClick={handleFinishGame} title="Encerrar jogo agora e subir o Pódio Final">
            <Flag size={16} /> Encerrar Jogo
          </button>
          <button className="btn btn-ghost" onClick={handleBackToLobby}>
            <Users size={16} /> Lobby
          </button>
        </div>
      </div>

      {/* WINNER SPOTLIGHT */}
      {results && results.winners.length > 0 ? (
        <div className="winner-spotlight">
          <div className="winner-crown-label">
            {isTie ? '👑 EMPATE NO TRIBUNAL DA FAMÍLIA! 👑' : '👑 O VEREDITO DA FAMÍLIA É... 👑'}
          </div>
          <div className="winner-names">
            {results.winners.map((w) => `${w.avatar} ${w.name}`).join('  &  ')}
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '1.15rem', fontWeight: 700 }}>
            {results.ranking[0]?.votes} {results.ranking[0]?.votes === 1 ? 'voto' : 'votos'} ({results.ranking[0]?.percentage}
            % dos {results.totalVotes} votos)
          </div>
        </div>
      ) : (
        <div className="winner-spotlight">
          <div className="winner-names">Nenhum voto registrado 😅</div>
        </div>
      )}

      {/* BAR CHART + OPEN "QUEM VOTOU EM QUEM" */}
      {results && results.ranking.length > 0 && (
        <div className="results-ranking-list">
          {results.ranking.map((entry, idx) => {
            const isWinner = winnerIds.has(entry.player.id);
            return (
              <div
                key={entry.player.id}
                className={`result-bar-card ${isWinner ? 'is-winner' : ''}`}
                style={{ animationDelay: `${idx * 90}ms` }}
              >
                <div className="result-bar-header">
                  <div className="result-nominee">
                    <span>{isWinner ? '👑' : `#${idx + 1}`}</span>
                    <span style={{ fontSize: '2rem' }}>{entry.player.avatar}</span>
                    <span>{entry.player.name}</span>
                  </div>
                  {room.showScores && (
                    <div className="result-vote-count">
                      {entry.votes} {entry.votes === 1 ? 'voto' : 'votos'}{' '}
                      <span style={{ fontSize: '1.05rem', opacity: 0.78 }}>({entry.percentage}%)</span>
                    </div>
                  )}
                </div>

                <div className="result-bar-track">
                  <div className="result-bar-fill" style={{ width: `${Math.max(entry.percentage, 4)}%` }} />
                </div>

                {/* QUEM VOTOU EM QUEM — OPEN FOR LAUGHS */}
                <div className="voters-reveal-row">
                  <span className="voters-reveal-label">👆 Votado por:</span>
                  {entry.voters.map((voter) => (
                    <span key={voter.id} className="voter-reveal-chip">
                      <span>{voter.avatar}</span>
                      <span>{voter.name}</span>
                    </span>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className="host-controls-dock">
        <button className="btn btn-ghost" onClick={handleBackToLobby}>
          <Users size={18} /> Voltar ao Lobby (Entrar mais gente)
        </button>

        {reachedTargetRounds ? (
          <button className="btn btn-gold btn-xl pulse-glow" onClick={handleFinishGame}>
            🏆 Ver Pódio Final do Tribunal! <ArrowRight size={22} />
          </button>
        ) : (
          <button
            className="btn btn-gold btn-xl pulse-glow"
            onClick={() => startRoundWithQuestion(pickNextQuestion())}
          >
            Próxima Pergunta <ArrowRight size={22} />
          </button>
        )}
      </div>

      {showManager && (
        <PerguntasManagerModal
          perguntas={perguntas}
          onClose={() => setShowManager(false)}
          onRefresh={onRefreshPerguntas}
          onSelectNow={(q) => startRoundWithQuestion(q)}
        />
      )}
    </section>
  );
};
