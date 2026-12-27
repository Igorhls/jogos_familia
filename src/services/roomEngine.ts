import type {
  AnyRoomState,
  PistaChallenge,
  PistasGuess,
  PistasMode,
  PistasRoomState,
  PistasRoundWinner,
  RoomPlayer,
  ThemeMode,
  TribunalQuestion,
  TribunalResults,
  TribunalRoomState,
  TribunalStanding,
} from '../types';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

export function normalizeAnswer(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function isGuessMatch(guessText: string, answerText: string): boolean {
  const g = normalizeAnswer(guessText);
  const a = normalizeAnswer(answerText);
  if (!g || !a) return false;
  if (g === a) return true;
  const stripArticle = (s: string) => s.replace(/^(O|A|OS|AS|UM|UMA|UNS|UMAS)\s+/, '');
  if (stripArticle(g) === stripArticle(a)) return true;
  if (a.length >= 4 && (g === `${a}S` || `${g}S` === a)) return true;
  return false;
}

export interface InternalTribunalRoom {
  gameType: 'tribunal';
  code: string;
  theme: ThemeMode;
  phase: 'lobby' | 'voting' | 'results' | 'finished';
  roundNumber: number;
  targetRounds: number;
  showScores: boolean;
  currentQuestion: TribunalQuestion | null;
  players: RoomPlayer[];
  votes: Record<string, string>;
  lastResults: TribunalResults | null;
  history: Array<{
    roundNumber: number;
    questionText: string;
    winnerIds: string[];
    voteCounts: Record<string, number>;
  }>;
}

export interface InternalPistasRoom {
  gameType: 'pistas';
  code: string;
  theme: ThemeMode;
  mode: PistasMode;
  presenterName: string;
  controllerConnected: boolean;
  phase: 'lobby' | 'playing' | 'finished';
  roundNumber: number;
  step: 0 | 1 | 2 | 3 | 4;
  pointValues: [number, number, number];
  targetPoints: number;
  showScores: boolean;
  turnIndex: number;
  roundStartTurnIndex: number;
  pendingGuess: PistasGuess | null;
  challenge: PistaChallenge | null;
  players: RoomPlayer[];
  guesses: PistasGuess[];
  roundWinner: PistasRoundWinner | null;
}

export type InternalRoom = InternalTribunalRoom | InternalPistasRoom;

export function createInternalTribunalRoom(theme: ThemeMode, code = generateRoomCode()): InternalTribunalRoom {
  return {
    gameType: 'tribunal',
    code,
    theme,
    phase: 'lobby',
    roundNumber: 0,
    targetRounds: 10,
    showScores: true,
    currentQuestion: null,
    players: [],
    votes: {},
    lastResults: null,
    history: [],
  };
}

export function createInternalPistasRoom(
  theme: ThemeMode,
  mode: PistasMode = 'presencial',
  code = generateRoomCode()
): InternalPistasRoom {
  return {
    gameType: 'pistas',
    code,
    theme,
    mode,
    presenterName: 'Apresentador(a)',
    controllerConnected: false,
    phase: 'lobby',
    roundNumber: 0,
    step: 0,
    pointValues: [10, 6, 3],
    targetPoints: 50,
    showScores: true,
    turnIndex: 0,
    roundStartTurnIndex: 0,
    pendingGuess: null,
    challenge: null,
    players: [],
    guesses: [],
    roundWinner: null,
  };
}

export function getSafeTurnIndex(room: InternalPistasRoom): number {
  if (room.players.length === 0) return 0;
  return ((room.turnIndex % room.players.length) + room.players.length) % room.players.length;
}

export function buildTribunalResults(room: InternalTribunalRoom): TribunalResults {
  const counts = new Map<string, number>();
  const votersByTarget = new Map<string, Array<{ id: string; name: string; avatar: string }>>();

  for (const player of room.players) {
    counts.set(player.id, 0);
    votersByTarget.set(player.id, []);
  }

  const votePairs: TribunalResults['votePairs'] = [];
  for (const [voterId, targetId] of Object.entries(room.votes)) {
    const voter = room.players.find((p) => p.id === voterId);
    const target = room.players.find((p) => p.id === targetId);
    if (!voter || !target) continue;

    counts.set(targetId, (counts.get(targetId) || 0) + 1);
    votersByTarget.get(targetId)!.push({ id: voter.id, name: voter.name, avatar: voter.avatar });
    votePairs.push({
      voter: { id: voter.id, name: voter.name, avatar: voter.avatar },
      target: { id: target.id, name: target.name, avatar: target.avatar },
    });
  }

  const totalVotes = votePairs.length;
  const ranking = room.players
    .map((p) => {
      const voteCount = counts.get(p.id) || 0;
      const voters = votersByTarget.get(p.id) || [];
      return {
        player: { id: p.id, name: p.name, avatar: p.avatar, isGuest: Boolean(p.isGuest) },
        votes: voteCount,
        percentage: totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0,
        voters,
      };
    })
    .filter((entry) => entry.votes > 0)
    .sort((a, b) => b.votes - a.votes || a.player.name.localeCompare(b.player.name));

  const maxVotes = ranking[0]?.votes || 0;
  const winners = maxVotes > 0 ? ranking.filter((r) => r.votes === maxVotes).map((r) => r.player) : [];

  return { totalVotes, winners, ranking, votePairs };
}

export function buildTribunalStandings(room: InternalTribunalRoom): TribunalStanding[] {
  const history = Array.isArray(room.history) ? room.history : [];
  const map = new Map<string, TribunalStanding>();

  for (const p of room.players) {
    map.set(p.id, {
      player: { id: p.id, name: p.name, avatar: p.avatar, isGuest: Boolean(p.isGuest) },
      wins: 0,
      totalVotesReceived: 0,
      titles: [],
    });
  }

  for (const item of history) {
    for (const wId of item.winnerIds) {
      const entry = map.get(wId);
      if (entry) {
        entry.wins += 1;
        entry.titles.push(item.questionText);
      }
    }
    for (const [pId, count] of Object.entries(item.voteCounts || {})) {
      const entry = map.get(pId);
      if (entry) entry.totalVotesReceived += count;
    }
  }

  return Array.from(map.values()).sort(
    (a, b) =>
      b.wins - a.wins ||
      b.totalVotesReceived - a.totalVotesReceived ||
      a.player.name.localeCompare(b.player.name)
  );
}

export function serializeRoom(room: InternalRoom, forHost = false): AnyRoomState {
  if (room.gameType === 'tribunal') {
    const activeVoters = room.players.filter((p) => !p.isGuest);
    const votedPlayerIds = Object.keys(room.votes);
    const state: TribunalRoomState = {
      gameType: 'tribunal',
      code: room.code,
      theme: room.theme,
      phase: room.phase,
      roundNumber: room.roundNumber,
      targetRounds: typeof room.targetRounds === 'number' ? room.targetRounds : 10,
      showScores: room.showScores !== false,
      currentQuestion: room.currentQuestion,
      players: room.players.map((p) => ({ ...p })),
      votedPlayerIds,
      totalVoters: activeVoters.length,
      totalVoted: votedPlayerIds.length,
      results: room.phase === 'results' ? room.lastResults : null,
      standings: buildTribunalStandings(room),
    };
    return state;
  }

  const safeTurnIdx = getSafeTurnIndex(room);
  const currentTurnPlayer = room.players[safeTurnIdx] || null;
  const revealedClues = room.challenge ? room.challenge.clues.slice(0, Math.min(room.step, 3)) : [];

  const state: PistasRoomState = {
    gameType: 'pistas',
    code: room.code,
    theme: room.theme,
    mode: room.mode,
    presenterName: room.presenterName || 'Apresentador(a)',
    controllerConnected: Boolean(room.controllerConnected),
    phase: room.phase,
    roundNumber: room.roundNumber,
    step: room.step,
    pointValues: [...room.pointValues] as [number, number, number],
    targetPoints: typeof room.targetPoints === 'number' ? room.targetPoints : 50,
    showScores: room.showScores !== false,
    turnIndex: safeTurnIdx,
    currentTurnPlayerId: currentTurnPlayer ? currentTurnPlayer.id : null,
    pendingGuess: room.pendingGuess,
    challenge: room.challenge
      ? {
          id: room.challenge.id,
          category: room.challenge.category,
          clues: forHost ? [...room.challenge.clues] : revealedClues,
          answer: forHost || room.step === 4 ? room.challenge.answer : null,
        }
      : null,
    players: room.players.map((p) => ({ ...p, points: p.points || 0 })),
    guesses: [...room.guesses],
    roundWinner: room.roundWinner,
  };
  return state;
}

// ==================== MUTATIONS ====================

export function applyPlayerJoin(
  room: InternalRoom,
  payload: { name: string; avatar?: string; playerId?: string }
): {
  ok: boolean;
  error?: string;
  isNew?: boolean;
  player?: { id: string; name: string; avatar: string };
  myVote?: string | null;
} {
  const cleanName = String(payload.name || '').trim().slice(0, 24);
  if (!cleanName) return { ok: false, error: 'Digite seu nome para entrar!' };

  let existing = payload.playerId
    ? room.players.find((p) => p.id === payload.playerId && !p.isGuest)
    : undefined;

  if (!existing) {
    const sameName = room.players.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
    if (sameName) {
      if (!sameName.connected && !sameName.isGuest) {
        existing = sameName;
      } else {
        return {
          ok: false,
          error: 'Já tem alguém com esse nome na sala! Coloque seu sobrenome ou apelido.',
        };
      }
    }
  }

  if (existing) {
    existing.connected = true;
    existing.name = cleanName;
    if (payload.avatar) existing.avatar = payload.avatar;
    const myVote = room.gameType === 'tribunal' ? room.votes[existing.id] || null : null;
    return {
      ok: true,
      isNew: false,
      player: { id: existing.id, name: existing.name, avatar: existing.avatar },
      myVote,
    };
  }

  const newPlayer: RoomPlayer = {
    id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: cleanName,
    avatar: payload.avatar || '😄',
    connected: true,
    isGuest: false,
    points: 0,
  };
  room.players.push(newPlayer);
  return {
    ok: true,
    isNew: true,
    player: { id: newPlayer.id, name: newPlayer.name, avatar: newPlayer.avatar },
    myVote: null,
  };
}

export function applyAddGuest(
  room: InternalRoom,
  name: string,
  avatar: string
): { ok: boolean; error?: string; player?: RoomPlayer } {
  const cleanName = String(name || '').trim().slice(0, 24);
  if (!cleanName) return { ok: false, error: 'Digite um nome.' };
  if (room.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
    return { ok: false, error: 'Já existe alguém com esse nome na sala.' };
  }
  const guest: RoomPlayer = {
    id: `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: cleanName,
    avatar: avatar || '🌟',
    connected: true,
    isGuest: true,
    points: 0,
  };
  room.players.push(guest);
  return { ok: true, player: guest };
}

export function applyRemovePlayer(room: InternalRoom, playerId: string) {
  room.players = room.players.filter((p) => p.id !== playerId);
  if (room.gameType === 'tribunal') {
    delete room.votes[playerId];
    for (const [voterId, targetId] of Object.entries(room.votes)) {
      if (targetId === playerId) delete room.votes[voterId];
    }
    if (room.phase === 'results') {
      room.lastResults = buildTribunalResults(room);
    }
  } else {
    if (room.pendingGuess?.playerId === playerId) room.pendingGuess = null;
    room.turnIndex = room.players.length > 0 ? getSafeTurnIndex(room) : 0;
  }
}

export function applyTribunalVote(
  room: InternalTribunalRoom,
  playerId: string,
  targetPlayerId: string
): { ok: boolean; error?: string; wasNewVote?: boolean; targetPlayerId?: string } {
  if (room.phase !== 'voting') return { ok: false, error: 'A votação não está aberta agora.' };
  const voter = room.players.find((p) => p.id === playerId && !p.isGuest);
  const target = room.players.find((p) => p.id === targetPlayerId);
  if (!voter || !target) return { ok: false, error: 'Participante inválido.' };
  const wasNewVote = !room.votes[voter.id];
  room.votes[voter.id] = target.id;
  return { ok: true, wasNewVote, targetPlayerId: target.id };
}

export function applyPistasGuess(
  room: InternalPistasRoom,
  playerId: string,
  text: string
): { ok: boolean; error?: string; isCorrect?: boolean; guess?: PistasGuess } {
  if (room.mode !== 'online') {
    return { ok: false, error: 'O jogo está no Modo Presencial (respostas falando na sala)!' };
  }
  if (room.phase !== 'playing' || room.step < 1 || room.step > 3 || !room.challenge) {
    return { ok: false, error: 'Aguarde a Apresentadora revelar uma pista!' };
  }
  if (room.roundWinner) return { ok: false, error: 'Esta rodada já foi encerrada!' };

  const activePlayer = room.players[getSafeTurnIndex(room)];
  if (!activePlayer || activePlayer.id !== playerId) {
    return {
      ok: false,
      error: activePlayer ? `Aguarde sua vez! Agora é a vez de ${activePlayer.name}.` : 'Não é sua vez agora.',
    };
  }
  if (room.pendingGuess && room.pendingGuess.playerId === playerId) {
    return { ok: false, error: 'Sua resposta já foi enviada! Aguarde a Apresentadora confirmar.' };
  }

  const cleanGuess = String(text || '').trim().slice(0, 60);
  if (!cleanGuess) return { ok: false, error: 'Digite sua resposta antes de enviar!' };

  const isCorrect = isGuessMatch(cleanGuess, room.challenge.answer);
  const guessEntry: PistasGuess = {
    id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    playerAvatar: activePlayer.avatar,
    text: cleanGuess,
    clueStep: room.step,
    isCorrect,
    status: isCorrect ? 'accepted' : 'pending',
    timestamp: Date.now(),
  };

  room.guesses.unshift(guessEntry);

  if (isCorrect) {
    const earned = room.pointValues[room.step - 1] || 3;
    activePlayer.points = (activePlayer.points || 0) + earned;
    room.roundWinner = {
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      playerAvatar: activePlayer.avatar,
      points: earned,
      via: 'phone',
    };
    room.pendingGuess = null;
    room.step = 4;
  } else {
    room.pendingGuess = guessEntry;
  }

  return { ok: true, isCorrect, guess: guessEntry };
}

export function applyPistasPlayerPass(
  room: InternalPistasRoom,
  playerId: string
): { ok: boolean; error?: string } {
  if (room.mode !== 'online' || room.phase !== 'playing' || room.step < 1 || room.step > 3 || room.roundWinner) {
    return { ok: false, error: 'Não é possível passar agora.' };
  }
  const activePlayer = room.players[getSafeTurnIndex(room)];
  if (!activePlayer || activePlayer.id !== playerId) {
    return { ok: false, error: 'Não é sua vez.' };
  }

  room.guesses.unshift({
    id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    playerAvatar: activePlayer.avatar,
    text: 'Passou a vez',
    clueStep: room.step,
    isCorrect: false,
    status: 'passed',
    timestamp: Date.now(),
  });
  room.pendingGuess = null;
  room.turnIndex = (getSafeTurnIndex(room) + 1) % room.players.length;
  if (room.step < 4) {
    room.step = (room.step + 1) as 0 | 1 | 2 | 3 | 4;
  }
  return { ok: true };
}
