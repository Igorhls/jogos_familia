import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Gavel, LogOut, Send, SkipForward, Sparkles, Trophy } from 'lucide-react';
import type { AnyRoomState, PistasRoomState, ThemeMode, TribunalRoomState } from '../types';
import { createMobilePlayerClient, type MobilePlayerController } from '../services/roomClient';
import { StageBackdrop } from './StageBackdrop';

interface Props {
  initialRoomCode?: string;
}

const AVATARS = ['😄', '😎', '🥳', '🎅', '🤶', '🤩', '😜', '🤠', '👑', '🦊', '🐶', '🌟'];

interface SavedPlayerSession {
  code: string;
  playerId: string;
  name: string;
  avatar: string;
}

export const TribunalMobilePlayer: React.FC<Props> = ({ initialRoomCode = '' }) => {
  const [codeInput, setCodeInput] = useState(initialRoomCode.toUpperCase());
  const [nameInput, setNameInput] = useState('');
  const [avatar, setAvatar] = useState('😄');

  const [player, setPlayer] = useState<{ id: string; name: string; avatar: string } | null>(null);
  const [room, setRoom] = useState<AnyRoomState | null>(null);

  // Tribunal states
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [confirmedTargetId, setConfirmedTargetId] = useState<string | null>(null);
  const [changingVote, setChangingVote] = useState(false);

  // 3 Pistas states
  const [guessInput, setGuessInput] = useState('');
  const [sendingGuess, setSendingGuess] = useState(false);

  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');
  const [kickedMsg, setKickedMsg] = useState('');
  const clientRef = useRef<MobilePlayerController | null>(null);

  const theme: ThemeMode = room?.theme || 'auditorio';

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    const attemptAutoRejoin = async (controller: MobilePlayerController) => {
      try {
        const raw = sessionStorage.getItem('jogo_familia_player_session');
        if (!raw) return;
        const saved: SavedPlayerSession = JSON.parse(raw);
        if (initialRoomCode && saved.code !== initialRoomCode.toUpperCase()) return;
        const resp = await controller.join({
          code: saved.code,
          name: saved.name,
          avatar: saved.avatar,
          playerId: saved.playerId,
        });
        if (resp?.ok && resp.player && resp.state) {
          setPlayer(resp.player);
          setRoom(resp.state);
          setCodeInput(resp.state.code);
          setNameInput(resp.player.name);
          setAvatar(resp.player.avatar);
          if (resp.myVote) {
            setConfirmedTargetId(resp.myVote);
            setSelectedTargetId(resp.myVote);
          }
        } else {
          sessionStorage.removeItem('jogo_familia_player_session');
        }
      } catch {
        // ignore
      }
    };

    const controller = createMobilePlayerClient({
      onState: (nextState) => {
        setRoom((prev) => {
          if (prev && prev.roundNumber !== nextState.roundNumber) {
            setSelectedTargetId(null);
            setConfirmedTargetId(null);
            setChangingVote(false);
            setGuessInput('');
            setError('');
          }
          if (
            prev &&
            prev.gameType === 'pistas' &&
            nextState.gameType === 'pistas' &&
            (prev.step !== nextState.step || prev.currentTurnPlayerId !== nextState.currentTurnPlayerId)
          ) {
            setError('');
          }
          return nextState;
        });
      },
      onKicked: () => {
        sessionStorage.removeItem('jogo_familia_player_session');
        setPlayer(null);
        setRoom(null);
        setConfirmedTargetId(null);
        setSelectedTargetId(null);
        setGuessInput('');
        setKickedMsg('Você foi removido da sala pela Apresentadora. Você pode entrar novamente se quiser.');
      },
      onReady: () => {
        if (clientRef.current) {
          attemptAutoRejoin(clientRef.current);
        }
      },
    });
    clientRef.current = controller;

    return () => {
      controller.destroy();
      clientRef.current = null;
    };
  }, [initialRoomCode]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientRef.current) return;
    const cleanCode = codeInput.trim().toUpperCase();
    const cleanName = nameInput.trim();
    if (!cleanCode) {
      setError('Digite o código de 4 letras que aparece na TV!');
      return;
    }
    if (!cleanName) {
      setError('Digite seu nome para entrar na brincadeira!');
      return;
    }
    setJoining(true);
    setError('');
    setKickedMsg('');

    const resp = await clientRef.current.join({ code: cleanCode, name: cleanName, avatar });
    setJoining(false);
    if (!resp?.ok || !resp.player || !resp.state) {
      setError(resp?.error || 'Não foi possível entrar na sala.');
      return;
    }
    setPlayer(resp.player);
    setRoom(resp.state);
    setConfirmedTargetId(resp.myVote || null);
    setSelectedTargetId(resp.myVote || null);
    const session: SavedPlayerSession = {
      code: resp.state.code,
      playerId: resp.player.id,
      name: resp.player.name,
      avatar: resp.player.avatar,
    };
    sessionStorage.setItem('jogo_familia_player_session', JSON.stringify(session));
  };

  const handleConfirmVote = async () => {
    if (!room || room.gameType !== 'tribunal' || !player || !selectedTargetId || !clientRef.current) return;
    setError('');
    const resp = await clientRef.current.vote({
      code: room.code,
      playerId: player.id,
      targetPlayerId: selectedTargetId,
    });
    if (!resp?.ok) {
      setError(resp?.error || 'Erro ao enviar voto.');
    } else {
      setConfirmedTargetId(resp.targetPlayerId || selectedTargetId);
      setChangingVote(false);
    }
  };

  const handleSubmitGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!room || room.gameType !== 'pistas' || !player || !clientRef.current) return;
    const clean = guessInput.trim();
    if (!clean) {
      setError('Digite o que você acha que é antes de enviar!');
      return;
    }
    setSendingGuess(true);
    setError('');

    const resp = await clientRef.current.submitGuess({ code: room.code, playerId: player.id, text: clean });
    setSendingGuess(false);
    if (!resp?.ok) {
      setError(resp?.error || 'Não foi possível enviar a resposta.');
      return;
    }
    setGuessInput('');
  };

  const handlePassTurn = async () => {
    if (!room || room.gameType !== 'pistas' || !player || !clientRef.current) return;
    setError('');
    const resp = await clientRef.current.passTurn({ code: room.code, playerId: player.id });
    if (!resp?.ok && resp?.error) {
      setError(resp.error);
    }
  };

  const handleLeave = () => {
    clientRef.current?.leave();
    sessionStorage.removeItem('jogo_familia_player_session');
    setPlayer(null);
    setRoom(null);
    setConfirmedTargetId(null);
    setSelectedTargetId(null);
    setGuessInput('');
  };

  const myPlayerRecord = room?.players.find((p) => p.id === player?.id);

  return (
    <div className="stage-root" data-theme={theme}>
      <StageBackdrop theme={theme} />

      <main className="mobile-root">
        {/* TOP MINI BAR WHEN JOINED */}
        {player && room && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginBottom: 14,
              padding: '10px 14px',
              borderRadius: 16,
              background: 'rgba(0,0,0,0.34)',
              border: '1px solid var(--border)',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, minWidth: 0 }}>
              <span style={{ fontSize: '1.5rem' }}>{player.avatar}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {player.name}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              {room.gameType === 'pistas' && (
                <span
                  style={{
                    fontSize: '0.84rem',
                    fontWeight: 800,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'rgba(34,229,139,0.2)',
                    color: '#a7f3d0',
                  }}
                >
                  {room.showScores || room.phase === 'finished'
                    ? `🏆 ${myPlayerRecord?.points || 0} pts`
                    : '🫣 Placar secreto'}
                </span>
              )}
              <span
                style={{
                  fontSize: '0.84rem',
                  fontWeight: 800,
                  padding: '4px 10px',
                  borderRadius: 999,
                  background: 'rgba(255,209,59,0.2)',
                  color: 'var(--accent-gold)',
                }}
              >
                {room.code}
              </span>
              <button className="btn btn-ghost btn-mini" onClick={handleLeave} title="Sair da sala">
                <LogOut size={15} />
              </button>
            </div>
          </div>
        )}

        {/* SCREEN 1: JOIN ROOM */}
        {!player || !room ? (
          <div className="mobile-card" style={{ marginTop: 'auto', marginBottom: 'auto' }}>
            <div style={{ textAlign: 'center', fontSize: '3rem', marginBottom: 4 }}>🎉</div>
            <h1 className="mobile-title">Noite de Jogos</h1>
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', marginTop: 0, marginBottom: 22 }}>
              Digite o código da TV, seu nome e escolha um emoji para jogar!
            </p>

            {kickedMsg && (
              <div className="error-banner" style={{ marginBottom: 14 }}>
                {kickedMsg}
              </div>
            )}
            {error && (
              <div className="error-banner" style={{ marginBottom: 14 }}>
                {error}
              </div>
            )}

            <form onSubmit={handleJoin} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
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
                <label className="field-label">Seu Nome ou Apelido</label>
                <input
                  className="text-input"
                  placeholder="Ex: Tio Carlos, Malu, Vó Ana..."
                  maxLength={24}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  autoComplete="name"
                />
              </div>

              <div>
                <label className="field-label">Escolha seu Emoji</label>
                <div className="avatar-picker-grid">
                  {AVATARS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      className={`avatar-option ${avatar === em ? 'selected' : ''}`}
                      onClick={() => setAvatar(em)}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <button type="submit" className="btn btn-gold btn-xl" disabled={joining} style={{ width: '100%', marginTop: 6 }}>
                <Sparkles size={22} /> {joining ? 'Entrando...' : 'ENTRAR NA SALA'}
              </button>
            </form>
          </div>
        ) : room.gameType === 'pistas' ? (
          <PistasMobileContent
            room={room}
            player={player}
            guessInput={guessInput}
            setGuessInput={setGuessInput}
            sendingGuess={sendingGuess}
            error={error}
            onSubmitGuess={handleSubmitGuess}
            onPassTurn={handlePassTurn}
          />
        ) : (
          <TribunalMobileContent
            room={room}
            player={player}
            selectedTargetId={selectedTargetId}
            setSelectedTargetId={setSelectedTargetId}
            confirmedTargetId={confirmedTargetId}
            changingVote={changingVote}
            setChangingVote={setChangingVote}
            error={error}
            onConfirmVote={handleConfirmVote}
          />
        )}
      </main>
    </div>
  );
};

/* =====================================================================
   MOBILE CONTENT — JOGO DAS 3 PISTAS (POR TURNOS!)
   ===================================================================== */
interface PistasMobileProps {
  room: PistasRoomState;
  player: { id: string; name: string; avatar: string };
  guessInput: string;
  setGuessInput: (v: string) => void;
  sendingGuess: boolean;
  error: string;
  onSubmitGuess: (e: React.FormEvent) => void;
  onPassTurn: () => void;
}

const PistasMobileContent: React.FC<PistasMobileProps> = ({
  room,
  player,
  guessInput,
  setGuessInput,
  sendingGuess,
  error,
  onSubmitGuess,
  onPassTurn,
}) => {
  const activeTurnPlayer = room.players.find((p) => p.id === room.currentTurnPlayerId) || null;
  const isMyTurn = room.currentTurnPlayerId === player.id;

  if (room.phase === 'lobby') {
    return (
      <div className="mobile-card" style={{ textAlign: 'center', marginTop: 'auto', marginBottom: 'auto' }}>
        <div style={{ fontSize: '4rem', marginBottom: 8 }}>🎯</div>
        <h1 className="mobile-title">Jogo das 3 Pistas</h1>
        <p style={{ fontSize: '1.12rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Você entrou na sala, <strong>{player.name}</strong>!
          <br />
          Olhe para a TV 📺 — quando chegar a <strong>sua vez</strong>, o campo para digitar a resposta vai liberar aqui!
        </p>
        <div
          style={{
            marginTop: 20,
            padding: '12px 16px',
            borderRadius: 16,
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid var(--border)',
            fontWeight: 700,
          }}
        >
          🎉 {room.players.length} {room.players.length === 1 ? 'participante na sala' : 'participantes na sala'}
        </div>
      </div>
    );
  }

  if (room.phase === 'finished') {
    const finalBoard = [...room.players].sort((a, b) => (b.points || 0) - (a.points || 0));
    const topPts = finalBoard[0]?.points || 0;
    const champions = finalBoard.filter((p) => (p.points || 0) === topPts);
    const iAmChamp = champions.some((c) => c.id === player.id);

    return (
      <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'center' }}>
        <div style={{ fontSize: '3.6rem' }}>{iAmChamp ? '👑🏆👑' : '🏆'}</div>
        <h1 className="mobile-title">{iAmChamp ? 'VOCÊ É CAMPEÃO!' : 'Fim de Jogo!'}</h1>
        <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.65rem', color: 'var(--accent-gold)' }}>
          {champions.map((c) => `${c.avatar} ${c.name}`).join(' & ')}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left', marginTop: 6 }}>
          {finalBoard.map((p, idx) => (
            <div
              key={p.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: 12,
                background: idx === 0 ? 'rgba(255,209,59,0.2)' : 'rgba(255,255,255,0.06)',
                border: idx === 0 ? '1px solid var(--accent-gold)' : '1px solid var(--border)',
                fontWeight: p.id === player.id || idx === 0 ? 800 : 600,
              }}
            >
              <span>
                {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}º`} {p.avatar} {p.name}
              </span>
              <span style={{ color: 'var(--accent-gold)' }}>{p.points || 0} pts</span>
            </div>
          ))}
        </div>
        <div style={{ color: 'var(--text-muted)', fontSize: '0.94rem' }}>
          Olhe o pódio completo na TV 📺
        </div>
      </div>
    );
  }

  const currentPts =
    room.step === 1 ? room.pointValues[0] : room.step === 2 ? room.pointValues[1] : room.pointValues[2];

  const sortedBoard = [...room.players].sort((a, b) => (b.points || 0) - (a.points || 0)).slice(0, 5);

  // Step 0: Round Intro
  if (room.step === 0) {
    return (
      <div className="mobile-card" style={{ textAlign: 'center', marginTop: 'auto', marginBottom: 'auto' }}>
        <div className="home-badge" style={{ marginBottom: 10 }}>
          🎯 Rodada {room.roundNumber}
        </div>
        <h1 className="mobile-title" style={{ fontSize: '2.3rem' }}>
          {isMyTurn ? 'Você começa!' : 'Prepare-se!'}
        </h1>
        {room.challenge?.category && (
          <div style={{ fontSize: '1.12rem', fontWeight: 700, marginBottom: 10 }}>
            Categoria: <span style={{ color: 'var(--accent-gold)' }}>{room.challenge.category}</span>
          </div>
        )}
        <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem', lineHeight: 1.5 }}>
          {isMyTurn ? (
            <>
              🔥 Fique pronto! A <strong>1ª Pista</strong> ({room.pointValues[0]} pts) será a sua vez!
            </>
          ) : (
            <>
              Quem começa esta rodada é{' '}
              <strong style={{ color: 'var(--accent-gold)' }}>
                {activeTurnPlayer?.avatar} {activeTurnPlayer?.name}
              </strong>
              .
            </>
          )}
        </p>
      </div>
    );
  }

  // Step 4: Answer Revealed
  if (room.step === 4) {
    const iWon = room.roundWinner?.playerId === player.id;
    return (
      <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ textAlign: 'center' }}>
          <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--accent-gold)', letterSpacing: '0.1em' }}>
            ✨ RESPOSTA DA RODADA {room.roundNumber} ✨
          </div>
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '2.3rem',
              color: 'var(--accent-success)',
              marginTop: 6,
              lineHeight: 1.1,
            }}
          >
            {room.challenge?.answer}
          </div>

          {room.roundWinner ? (
            <div
              className="success-banner"
              style={{
                marginTop: 14,
                fontSize: '1.08rem',
                background: iWon ? 'rgba(34,229,139,0.32)' : 'rgba(255,209,59,0.18)',
                borderColor: iWon ? '#22e58b' : 'var(--accent-gold)',
                color: '#ffffff',
              }}
            >
              {iWon
                ? `🎉 VOCÊ ACERTOU! +${room.roundWinner.points} pontos!`
                : `🏆 ${room.roundWinner.playerAvatar} ${room.roundWinner.playerName} ganhou +${room.roundWinner.points} pts!`}
            </div>
          ) : (
            <div style={{ marginTop: 10, color: 'var(--text-muted)', fontWeight: 700 }}>
              😅 Ninguém acertou desta vez!
            </div>
          )}
        </div>

        {room.showScores ? (
          <div
            style={{
              padding: 14,
              borderRadius: 18,
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid var(--border)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontWeight: 800,
                color: 'var(--accent-gold)',
                marginBottom: 10,
              }}
            >
              <Trophy size={17} /> Placar Geral
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {sortedBoard.map((p, idx) => (
                <div
                  key={p.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontWeight: p.id === player.id ? 800 : 600,
                    color: p.id === player.id ? 'var(--accent-gold)' : '#fff',
                  }}
                >
                  <span>
                    {idx === 0 && (p.points || 0) > 0 ? '👑 ' : `${idx + 1}. `}
                    {p.avatar} {p.name}
                  </span>
                  <span>{p.points || 0} pts</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div
            style={{
              padding: 14,
              borderRadius: 18,
              background: 'rgba(255,255,255,0.06)',
              border: '1px solid var(--border)',
              textAlign: 'center',
              color: 'var(--text-muted)',
              fontWeight: 700,
            }}
          >
            🫣 Placar secreto! Quem será que está ganhando? Só no Pódio Final!
          </div>
        )}

        <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.95rem' }}>
          Aguarde a Apresentadora passar para a próxima rodada na TV 📺
        </div>
      </div>
    );
  }

  // Steps 1..3: Turn-Based Active Round!
  const myPendingGuess = room.pendingGuess?.playerId === player.id ? room.pendingGuess : null;

  return (
    <div className="mobile-card" style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span
          style={{
            padding: '5px 12px',
            borderRadius: 999,
            background: 'rgba(255,255,255,0.12)',
            fontWeight: 800,
            fontSize: '0.86rem',
          }}
        >
          Rodada {room.roundNumber} · {room.challenge?.category}
        </span>
        <span
          style={{
            padding: '6px 12px',
            borderRadius: 999,
            background: 'var(--accent-gold)',
            color: '#1f1200',
            fontWeight: 800,
            fontSize: '0.9rem',
          }}
        >
          🏆 Valendo {currentPts} pts
        </span>
      </div>

      {/* Revealed Clues */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {(room.challenge?.clues || []).map((clue, idx) => {
          const clueNum = idx + 1;
          const isCurrent = clueNum === room.step;
          return (
            <div
              key={clueNum}
              style={{
                padding: '13px 15px',
                borderRadius: 16,
                background: isCurrent ? 'rgba(255,209,59,0.18)' : 'rgba(255,255,255,0.07)',
                border: isCurrent ? '2px solid var(--accent-gold)' : '1px solid var(--border)',
              }}
            >
              <div
                style={{
                  fontSize: '0.78rem',
                  fontWeight: 800,
                  color: isCurrent ? 'var(--accent-gold)' : 'var(--text-muted)',
                  marginBottom: 4,
                  textTransform: 'uppercase',
                }}
              >
                Pista {clueNum} ({room.pointValues[idx]} pts)
              </div>
              <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.25rem', lineHeight: 1.25 }}>{clue}</div>
            </div>
          );
        })}
      </div>

      {error && <div className="error-banner">{error}</div>}

      {/* MODE / TURN INTERACTION AREA */}
      {room.mode === 'presencial' ? (
        <div
          style={{
            marginTop: 'auto',
            padding: '18px 16px',
            borderRadius: 18,
            background: isMyTurn ? 'rgba(255,209,59,0.22)' : 'rgba(0,0,0,0.3)',
            border: isMyTurn ? '2px solid var(--accent-gold)' : '1px solid var(--border)',
            textAlign: 'center',
          }}
        >
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.45rem', color: 'var(--accent-gold)' }}>
            {isMyTurn
              ? '🎤 É A SUA VEZ! Responda falando!'
              : `🎤 Vez de ${activeTurnPlayer?.avatar || ''} ${activeTurnPlayer?.name || ''}`}
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.94rem', marginTop: 4 }}>
            Jogo no Modo Presencial (respostas faladas na sala).
          </div>
        </div>
      ) : isMyTurn ? (
        myPendingGuess ? (
          <div
            style={{
              marginTop: 'auto',
              padding: '20px 16px',
              borderRadius: 18,
              background: 'rgba(0, 217, 255, 0.14)',
              border: '2px solid rgba(0, 217, 255, 0.5)',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: '2rem', marginBottom: 6 }}>📨</div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.35rem', color: '#d6f8ff' }}>
              Resposta "{myPendingGuess.text}" enviada!
            </div>
            <div style={{ color: 'var(--text-muted)', fontSize: '0.95rem', marginTop: 6 }}>
              Aguardando a Apresentadora confirmar na TV...
            </div>
          </div>
        ) : (
          <form
            onSubmit={onSubmitGuess}
            style={{
              marginTop: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              padding: 14,
              borderRadius: 18,
              background: 'rgba(255, 209, 59, 0.14)',
              border: '2px solid var(--accent-gold)',
            }}
          >
            <div
              style={{
                textAlign: 'center',
                fontFamily: 'var(--font-display)',
                fontSize: '1.35rem',
                color: 'var(--accent-gold)',
              }}
            >
              🎯 É A SUA VEZ! Digite sua resposta:
            </div>
            <input
              className="text-input"
              style={{ fontSize: '1.25rem', padding: '14px 16px' }}
              placeholder="Escreva aqui o que você acha..."
              maxLength={60}
              value={guessInput}
              onChange={(e) => setGuessInput(e.target.value)}
              autoComplete="off"
              autoFocus
            />
            <button
              type="submit"
              className="btn btn-gold btn-xl"
              style={{ width: '100%' }}
              disabled={sendingGuess || !guessInput.trim()}
            >
              <Send size={22} /> {sendingGuess ? 'Enviando...' : 'ENVIAR RESPOSTA'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={onPassTurn}>
              <SkipForward size={17} /> Não sei / Passar a vez
            </button>
          </form>
        )
      ) : (
        <div
          style={{
            marginTop: 'auto',
            padding: '20px 16px',
            borderRadius: 18,
            background: 'rgba(0,0,0,0.32)',
            border: '1px solid var(--border)',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '2.2rem', marginBottom: 4 }}>{activeTurnPlayer?.avatar || '⏳'}</div>
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.4rem', color: 'var(--accent-gold)' }}>
            Aguarde sua vez!
          </div>
          <div style={{ color: 'var(--text-muted)', fontSize: '1rem', marginTop: 4 }}>
            Agora é a vez de <strong>{activeTurnPlayer?.name || 'outro jogador'}</strong> responder...
          </div>
        </div>
      )}
    </div>
  );
};

/* =====================================================================
   MOBILE CONTENT — TRIBUNAL DA JUSTIÇA DA FAMÍLIA
   ===================================================================== */
interface TribunalMobileProps {
  room: TribunalRoomState;
  player: { id: string; name: string; avatar: string };
  selectedTargetId: string | null;
  setSelectedTargetId: (id: string | null) => void;
  confirmedTargetId: string | null;
  changingVote: boolean;
  setChangingVote: (v: boolean) => void;
  error: string;
  onConfirmVote: () => void;
}

const TribunalMobileContent: React.FC<TribunalMobileProps> = ({
  room,
  player,
  selectedTargetId,
  setSelectedTargetId,
  confirmedTargetId,
  changingVote,
  setChangingVote,
  error,
  onConfirmVote,
}) => {
  const confirmedTarget = room.players.find((p) => p.id === confirmedTargetId);

  if (room.phase === 'lobby') {
    return (
      <div className="mobile-card" style={{ textAlign: 'center', marginTop: 'auto', marginBottom: 'auto' }}>
        <div style={{ fontSize: '4rem', marginBottom: 8 }}>{player.avatar}</div>
        <h1 className="mobile-title">Você está na sala!</h1>
        <p style={{ fontSize: '1.15rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          Olhe para a tela da TV 📺
          <br />A Apresentadora já vai iniciar o julgamento!
        </p>
        <div
          style={{
            marginTop: 20,
            padding: '12px 16px',
            borderRadius: 16,
            background: 'rgba(255,255,255,0.08)',
            border: '1px solid var(--border)',
            fontWeight: 700,
          }}
        >
          🎉 {room.players.length} {room.players.length === 1 ? 'familiar conectado' : 'familiares conectados'}
        </div>
      </div>
    );
  }

  if (room.phase === 'voting') {
    return (
      <div className="mobile-card" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        <div style={{ textAlign: 'center', marginBottom: 10 }}>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 12px',
              borderRadius: 999,
              background: 'rgba(255,209,59,0.2)',
              color: 'var(--accent-gold)',
              fontWeight: 800,
              fontSize: '0.85rem',
            }}
          >
            <Gavel size={15} /> JULGAMENTO #{room.roundNumber}
          </span>
          <h2
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '1.65rem',
              lineHeight: 1.2,
              margin: '12px 0 4px',
            }}
          >
            {room.currentQuestion?.text}
          </h2>
        </div>

        {error && (
          <div className="error-banner" style={{ marginBottom: 10 }}>
            {error}
          </div>
        )}

        {confirmedTargetId && !changingVote ? (
          <div
            style={{
              margin: 'auto 0',
              textAlign: 'center',
              padding: '28px 14px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <CheckCircle2 size={62} color="#22e58b" />
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.85rem', color: 'var(--accent-success)' }}>
              Voto Registrado!
            </div>
            {confirmedTarget && (
              <div
                style={{
                  padding: '12px 20px',
                  borderRadius: 16,
                  background: 'rgba(255,255,255,0.1)',
                  border: '1px solid var(--border)',
                  fontSize: '1.2rem',
                  fontWeight: 800,
                }}
              >
                Você votou em: {confirmedTarget.avatar} {confirmedTarget.name}
              </div>
            )}
            <p style={{ color: 'var(--text-muted)', fontSize: '1.05rem', margin: '4px 0 12px' }}>
              🤫 Segredo guardado! Aguarde a revelação na TV...
              <br />({room.totalVoted} de {room.totalVoters} já votaram)
            </p>
            <button className="btn btn-ghost" onClick={() => setChangingVote(true)}>
              Trocar meu voto
            </button>
          </div>
        ) : (
          <>
            <p style={{ textAlign: 'center', color: 'var(--text-muted)', margin: '0 0 6px', fontSize: '0.96rem' }}>
              Toque no nome de quem você escolhe:
            </p>

            <div className="vote-options-grid">
              {room.players.map((candidate) => {
                const isSelected = selectedTargetId === candidate.id;
                return (
                  <button
                    key={candidate.id}
                    type="button"
                    className={`vote-option-btn ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedTargetId(candidate.id)}
                  >
                    <span className="vote-option-avatar">{candidate.avatar}</span>
                    <span>{candidate.name}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <button
                className="btn btn-success btn-xl"
                style={{ width: '100%' }}
                disabled={!selectedTargetId}
                onClick={onConfirmVote}
              >
                <CheckCircle2 size={24} /> CONFIRMAR VOTO
              </button>
              {changingVote && (
                <button className="btn btn-ghost" onClick={() => setChangingVote(false)}>
                  Cancelar
                </button>
              )}
            </div>
          </>
        )}
      </div>
    );
  }

  // Finished Podium
  if (room.phase === 'finished') {
    const standings = room.standings || [];
    const topWins = standings[0]?.wins || 0;
    const champs = topWins > 0 ? standings.filter((s) => s.wins === topWins) : standings.slice(0, 1);

    return (
      <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 14, textAlign: 'center' }}>
        <div style={{ fontSize: '3.6rem' }}>👑🏆👑</div>
        <h1 className="mobile-title">Pódio do Tribunal!</h1>
        {champs.length > 0 && (
          <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.65rem', color: 'var(--accent-gold)' }}>
            {champs.map((c) => `${c.player.avatar} ${c.player.name}`).join(' & ')}
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left', marginTop: 4 }}>
          {standings.map((s, idx) => (
            <div
              key={s.player.id}
              style={{
                padding: '10px 12px',
                borderRadius: 12,
                background: idx === 0 ? 'rgba(255,209,59,0.2)' : 'rgba(255,255,255,0.06)',
                border: idx === 0 ? '1px solid var(--accent-gold)' : '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800 }}>
                <span>
                  {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}º`} {s.player.avatar}{' '}
                  {s.player.name}
                </span>
                <span style={{ color: 'var(--accent-gold)' }}>
                  {s.wins} {s.wins === 1 ? 'título' : 'títulos'}
                </span>
              </div>
              {s.titles.length > 0 && (
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: 4 }}>
                  {s.titles.join(' · ')}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  // Results
  return (
    <div className="mobile-card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: '0.88rem', fontWeight: 800, color: 'var(--accent-gold)', letterSpacing: '0.08em' }}>
          👑 VEREDITO DO TRIBUNAL
        </div>
        <div style={{ fontSize: '1rem', color: 'var(--text-muted)', marginTop: 4 }}>{room.currentQuestion?.text}</div>
        {room.results && room.results.winners.length > 0 && (
          <div
            style={{
              fontFamily: 'var(--font-display)',
              fontSize: '2.1rem',
              color: 'var(--accent-gold)',
              marginTop: 10,
            }}
          >
            {room.results.winners.map((w) => `${w.avatar} ${w.name}`).join(' & ')}
          </div>
        )}
      </div>

      {room.results && room.results.ranking.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {room.results.ranking.map((entry) => (
            <div
              key={entry.player.id}
              style={{
                padding: '12px 14px',
                borderRadius: 16,
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, marginBottom: 6 }}>
                <span>
                  {entry.player.avatar} {entry.player.name}
                </span>
                <span style={{ color: 'var(--accent-gold)' }}>
                  {entry.votes} {entry.votes === 1 ? 'voto' : 'votos'}
                </span>
              </div>
              <div style={{ fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                Votado por: {entry.voters.map((v) => `${v.avatar} ${v.name}`).join(', ')}
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.95rem', marginTop: 4 }}>
        Aguarde a Apresentadora iniciar a próxima pergunta na TV 📺
      </div>
    </div>
  );
};
