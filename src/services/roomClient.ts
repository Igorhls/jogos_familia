import type { RealtimeChannel } from '@supabase/supabase-js';
import { isSupabaseMode, supabase } from '../lib/supabase';
import { getSocket } from '../utils/socket';
import type {
  AnyRoomState,
  ControllerAction,
  PistaChallenge,
  PistasMode,
  PistasRoomState,
  RoomPlayer,
  ThemeMode,
  TribunalQuestion,
  TribunalRoomState,
} from '../types';
import {
  applyAddGuest,
  applyPistasGuess,
  applyPistasPlayerPass,
  applyPlayerJoin,
  applyRemovePlayer,
  applyTribunalVote,
  buildTribunalResults,
  createInternalPistasRoom,
  createInternalTribunalRoom,
  getSafeTurnIndex,
  serializeRoom,
  type InternalPistasRoom,
  type InternalRoom,
  type InternalTribunalRoom,
} from './roomEngine';

// =====================================================================
// HOST SESSION INTERFACE (Works on Supabase Realtime OR Local Socket.IO)
// =====================================================================

export interface HostCallbacks<T extends AnyRoomState> {
  onState: (state: T) => void;
  onPlayerJoined?: () => void;
  onVoteReceived?: () => void;
  onNewGuess?: () => void;
  onCorrectGuess?: () => void;
  onPlayerPassed?: () => void;
  onControllerAction?: (action: ControllerAction) => void;
}

export interface TribunalHostController {
  setTheme: (theme: ThemeMode) => void;
  setTargetRounds: (targetRounds: number) => void;
  setShowScores: (showScores: boolean) => void;
  addGuest: (name: string, avatar: string) => Promise<{ ok: boolean; error?: string; player?: RoomPlayer }>;
  removePlayer: (playerId: string) => void;
  startRound: (question: TribunalQuestion) => Promise<{ ok: boolean; error?: string }>;
  revealResults: () => Promise<{ ok: boolean; error?: string }>;
  finishGame: () => void;
  newMatch: () => void;
  backToLobby: () => void;
  destroy: () => void;
}

export interface PistasHostController {
  setTheme: (theme: ThemeMode) => void;
  setMode: (mode: PistasMode) => void;
  setPresenterName: (name: string) => void;
  setPointValues: (pointValues: [number, number, number]) => void;
  setTargetPoints: (targetPoints: number) => void;
  setShowScores: (showScores: boolean) => void;
  addGuest: (name: string, avatar: string) => Promise<{ ok: boolean; error?: string; player?: RoomPlayer }>;
  removePlayer: (playerId: string) => void;
  startRound: (params: {
    roundNumber: number;
    challenge: PistaChallenge;
    advanceStarter?: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  setStep: (step: 0 | 1 | 2 | 3 | 4) => void;
  setTurn: (playerId: string) => void;
  markWrong: (advanceClue: boolean) => void;
  awardPlayer: (params: {
    playerId: string;
    points: number;
    via: 'voice' | 'phone';
    guessId?: string;
  }) => void;
  adjustPoints: (playerId: string, delta: number) => void;
  resetScores: () => void;
  finishGame: () => void;
  newMatch: () => void;
  backToLobby: () => void;
  destroy: () => void;
}

const SB_ROOM_STORAGE_PREFIX = 'jogo_familia_sb_room_';

function saveSbRoom(room: InternalRoom) {
  try {
    sessionStorage.setItem(`${SB_ROOM_STORAGE_PREFIX}${room.gameType}`, JSON.stringify(room));
  } catch {
    // ignore
  }
}

function loadSbRoom<T extends InternalRoom>(gameType: 'tribunal' | 'pistas'): T | null {
  try {
    const raw = sessionStorage.getItem(`${SB_ROOM_STORAGE_PREFIX}${gameType}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.gameType === gameType && parsed.code) return parsed as T;
  } catch {
    // ignore
  }
  return null;
}

function setupSupabaseHostChannel<T extends InternalRoom>(
  room: T,
  callbacks: HostCallbacks<AnyRoomState>
): {
  channel: RealtimeChannel;
  broadcastState: () => void;
  broadcastKicked: (playerId: string) => void;
  destroy: () => void;
} {
  const client = supabase!;
  const channel = client.channel(`room:${room.code}`, {
    config: {
      broadcast: { self: false },
      presence: { key: 'host' },
    },
  });

  let subscribed = false;

  const broadcastState = () => {
    saveSbRoom(room);
    const fullState = serializeRoom(room, true);
    callbacks.onState(fullState);
    if (subscribed) {
      channel
        .send({
          type: 'broadcast',
          event: 'room:state',
          payload: serializeRoom(room, false),
        })
        .catch(() => {});
      if (room.gameType === 'pistas') {
        channel
          .send({
            type: 'broadcast',
            event: 'controller:state',
            payload: fullState,
          })
          .catch(() => {});
      }
    }
  };

  const sendAck = (reqId: string, payload: Record<string, unknown>) => {
    if (!reqId) return;
    channel
      .send({
        type: 'broadcast',
        event: 'cmd:ack',
        payload: { reqId, ...payload },
      })
      .catch(() => {});
  };

  const broadcastKicked = (playerId: string) => {
    if (subscribed) {
      channel
        .send({
          type: 'broadcast',
          event: 'player:kicked',
          payload: { playerId },
        })
        .catch(() => {});
    }
  };

  channel.on('broadcast', { event: 'player:join' }, ({ payload }) => {
    const { reqId, name, avatar, playerId } = payload || {};
    const result = applyPlayerJoin(room, { name, avatar, playerId });
    if (result.ok) {
      if (result.isNew) callbacks.onPlayerJoined?.();
      sendAck(reqId, {
        ok: true,
        player: result.player,
        myVote: result.myVote ?? null,
        state: serializeRoom(room, false),
      });
      broadcastState();
    } else {
      sendAck(reqId, { ok: false, error: result.error });
    }
  });

  channel.on('broadcast', { event: 'player:vote' }, ({ payload }) => {
    const { reqId, playerId, targetPlayerId } = payload || {};
    if (room.gameType !== 'tribunal') {
      sendAck(reqId, { ok: false, error: 'Sala inválida.' });
      return;
    }
    const result = applyTribunalVote(room, playerId, targetPlayerId);
    if (result.ok) {
      if (result.wasNewVote) callbacks.onVoteReceived?.();
      sendAck(reqId, { ok: true, targetPlayerId: result.targetPlayerId });
      broadcastState();
    } else {
      sendAck(reqId, { ok: false, error: result.error });
    }
  });

  channel.on('broadcast', { event: 'pistas:submit_guess' }, ({ payload }) => {
    const { reqId, playerId, text } = payload || {};
    if (room.gameType !== 'pistas') {
      sendAck(reqId, { ok: false, error: 'Sala inválida.' });
      return;
    }
    const result = applyPistasGuess(room, playerId, text);
    if (result.ok) {
      if (result.isCorrect) callbacks.onCorrectGuess?.();
      else callbacks.onNewGuess?.();
      sendAck(reqId, { ok: true, isCorrect: result.isCorrect, guess: result.guess });
      broadcastState();
    } else {
      sendAck(reqId, { ok: false, error: result.error });
    }
  });

  channel.on('broadcast', { event: 'pistas:player_pass' }, ({ payload }) => {
    const { reqId, playerId } = payload || {};
    if (room.gameType !== 'pistas') {
      sendAck(reqId, { ok: false, error: 'Sala inválida.' });
      return;
    }
    const result = applyPistasPlayerPass(room, playerId);
    if (result.ok) {
      callbacks.onPlayerPassed?.();
      sendAck(reqId, { ok: true });
      broadcastState();
    } else {
      sendAck(reqId, { ok: false, error: result.error });
    }
  });

  channel.on('broadcast', { event: 'controller:connect' }, ({ payload }) => {
    const { reqId } = payload || {};
    if (room.gameType !== 'pistas') {
      sendAck(reqId, { ok: false, error: 'Esta sala não é do Jogo das 3 Pistas.' });
      return;
    }
    room.controllerConnected = true;
    const fullState = serializeRoom(room, true);
    sendAck(reqId, { ok: true, state: fullState });
    broadcastState();
  });

  channel.on('broadcast', { event: 'controller:action' }, ({ payload }) => {
    const { reqId, action } = payload || {};
    if (room.gameType !== 'pistas' || !action) {
      sendAck(reqId, { ok: false, error: 'Comando inválido.' });
      return;
    }
    callbacks.onControllerAction?.(action as ControllerAction);
    sendAck(reqId, { ok: true });
  });

  // Track online/offline status via Presence
  channel.on('presence', { event: 'sync' }, () => {
    const state = channel.presenceState<Record<string, unknown>>();
    const onlineIds = new Set<string>();
    let hasController = false;
    for (const entries of Object.values(state)) {
      for (const entry of entries) {
        if (typeof entry.playerId === 'string') {
          onlineIds.add(entry.playerId);
        }
        if (entry.role === 'controller') {
          hasController = true;
        }
      }
    }
    let changed = false;
    if (room.gameType === 'pistas' && room.controllerConnected !== hasController) {
      room.controllerConnected = hasController;
      changed = true;
    }
    for (const p of room.players) {
      if (p.isGuest) continue;
      const shouldBeOnline = onlineIds.has(p.id);
      if (p.connected !== shouldBeOnline) {
        p.connected = shouldBeOnline;
        changed = true;
      }
    }
    if (changed) {
      broadcastState();
    }
  });

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      subscribed = true;
      channel.track({ role: 'host', code: room.code }).catch(() => {});
      broadcastState();
    }
  });

  // Immediate local render so Host doesn't wait for network
  callbacks.onState(serializeRoom(room, true));

  return {
    channel,
    broadcastState,
    broadcastKicked,
    destroy: () => {
      subscribed = false;
      client.removeChannel(channel);
    },
  };
}

// =====================================================================
// TRIBUNAL HOST CONTROLLER
// =====================================================================

export function createTribunalHost(
  initialTheme: ThemeMode,
  callbacks: HostCallbacks<TribunalRoomState>
): TribunalHostController {
  if (isSupabaseMode && supabase) {
    const restored = loadSbRoom<InternalTribunalRoom>('tribunal');
    const room = restored || createInternalTribunalRoom(initialTheme);
    room.theme = initialTheme;

    const host = setupSupabaseHostChannel(room, callbacks as HostCallbacks<AnyRoomState>);

    return {
      setTheme: (theme) => {
        room.theme = theme;
        host.broadcastState();
      },
      setTargetRounds: (targetRounds) => {
        room.targetRounds = Math.max(0, Math.min(100, Math.floor(Number(targetRounds) || 0)));
        host.broadcastState();
      },
      setShowScores: (showScores) => {
        room.showScores = Boolean(showScores);
        host.broadcastState();
      },
      addGuest: async (name, avatar) => {
        const res = applyAddGuest(room, name, avatar);
        if (res.ok) host.broadcastState();
        return res;
      },
      removePlayer: (playerId) => {
        applyRemovePlayer(room, playerId);
        host.broadcastKicked(playerId);
        host.broadcastState();
      },
      startRound: async (question) => {
        if (room.players.length < 2) {
          return { ok: false, error: 'É preciso pelo menos 2 participantes na sala!' };
        }
        const cleanText = String(question?.text || '').trim();
        if (!cleanText) return { ok: false, error: 'Selecione uma pergunta.' };
        room.roundNumber += 1;
        room.currentQuestion = {
          id: question.id || `custom_${Date.now()}`,
          text: cleanText,
          category: question.category || 'familia',
        };
        room.votes = {};
        room.lastResults = null;
        room.phase = 'voting';
        host.broadcastState();
        return { ok: true };
      },
      revealResults: async () => {
        const res = buildTribunalResults(room);
        room.lastResults = res;
        room.phase = 'results';
        if (!Array.isArray(room.history)) room.history = [];
        const voteCounts: Record<string, number> = {};
        for (const entry of res.ranking) {
          voteCounts[entry.player.id] = entry.votes;
        }
        room.history = room.history.filter((h) => h.roundNumber !== room.roundNumber);
        room.history.push({
          roundNumber: room.roundNumber,
          questionText: room.currentQuestion?.text || `Rodada ${room.roundNumber}`,
          winnerIds: res.winners.map((w) => w.id),
          voteCounts,
        });
        host.broadcastState();
        return { ok: true };
      },
      finishGame: () => {
        room.phase = 'finished';
        host.broadcastState();
      },
      newMatch: () => {
        room.roundNumber = 0;
        room.votes = {};
        room.lastResults = null;
        room.currentQuestion = null;
        room.history = [];
        room.phase = 'lobby';
        host.broadcastState();
      },
      backToLobby: () => {
        room.phase = 'lobby';
        room.votes = {};
        room.lastResults = null;
        host.broadcastState();
      },
      destroy: () => host.destroy(),
    };
  }

  // Local Socket.IO mode
  const socket = getSocket();
  let roomCode = '';

  const onState = (nextState: AnyRoomState) => {
    if (nextState.gameType === 'tribunal') {
      roomCode = nextState.code;
      callbacks.onState(nextState);
    }
  };
  const onJoined = () => callbacks.onPlayerJoined?.();
  const onVote = () => callbacks.onVoteReceived?.();

  socket.on('room:state', onState);
  socket.on('host:player_joined', onJoined);
  socket.on('host:vote_received', onVote);

  const savedCode = sessionStorage.getItem('jogo_familia_host_room');
  const createFresh = () => {
    socket.emit('host:create_room', { theme: initialTheme }, (resp: { ok: boolean; state?: TribunalRoomState }) => {
      if (resp?.ok && resp.state) {
        roomCode = resp.state.code;
        sessionStorage.setItem('jogo_familia_host_room', roomCode);
        callbacks.onState(resp.state);
      }
    });
  };

  if (savedCode) {
    socket.emit('host:rejoin_room', { code: savedCode }, (resp: { ok: boolean; state?: TribunalRoomState }) => {
      if (resp?.ok && resp.state) {
        roomCode = resp.state.code;
        callbacks.onState(resp.state);
      } else {
        createFresh();
      }
    });
  } else {
    createFresh();
  }

  return {
    setTheme: (theme) => {
      if (roomCode) socket.emit('host:set_theme', { code: roomCode, theme });
    },
    setTargetRounds: (targetRounds) => {
      if (roomCode) socket.emit('host:set_target_rounds', { code: roomCode, targetRounds });
    },
    setShowScores: (showScores) => {
      if (roomCode) socket.emit('host:set_show_scores', { code: roomCode, showScores });
    },
    addGuest: (name, avatar) =>
      new Promise((resolve) => {
        socket.emit('host:add_guest', { code: roomCode, name, avatar }, resolve);
      }),
    removePlayer: (playerId) => {
      if (roomCode) socket.emit('host:remove_player', { code: roomCode, playerId });
    },
    startRound: (question) =>
      new Promise((resolve) => {
        socket.emit('host:start_round', { code: roomCode, question }, resolve);
      }),
    revealResults: () =>
      new Promise((resolve) => {
        socket.emit('host:reveal_results', { code: roomCode }, resolve);
      }),
    finishGame: () => {
      if (roomCode) socket.emit('host:finish_game', { code: roomCode });
    },
    newMatch: () => {
      if (roomCode) socket.emit('host:new_match', { code: roomCode });
    },
    backToLobby: () => {
      if (roomCode) socket.emit('host:back_to_lobby', { code: roomCode });
    },
    destroy: () => {
      socket.off('room:state', onState);
      socket.off('host:player_joined', onJoined);
      socket.off('host:vote_received', onVote);
    },
  };
}

// =====================================================================
// 3 PISTAS HOST CONTROLLER
// =====================================================================

export function createPistasHost(
  initialTheme: ThemeMode,
  callbacks: HostCallbacks<PistasRoomState>
): PistasHostController {
  if (isSupabaseMode && supabase) {
    const restored = loadSbRoom<InternalPistasRoom>('pistas');
    const room = restored || createInternalPistasRoom(initialTheme, 'presencial');
    room.theme = initialTheme;

    const host = setupSupabaseHostChannel(room, callbacks as HostCallbacks<AnyRoomState>);

    return {
      setTheme: (theme) => {
        room.theme = theme;
        host.broadcastState();
      },
      setMode: (mode) => {
        room.mode = mode;
        room.pendingGuess = null;
        host.broadcastState();
      },
      setPresenterName: (name) => {
        room.presenterName = name.trim().slice(0, 28) || 'Apresentador(a)';
        host.broadcastState();
      },
      setPointValues: (pointValues) => {
        room.pointValues = pointValues.map((v) => Math.max(1, Number(v) || 1)) as [number, number, number];
        host.broadcastState();
      },
      setTargetPoints: (targetPoints) => {
        room.targetPoints = Math.max(0, Math.min(1000, Math.floor(Number(targetPoints) || 0)));
        host.broadcastState();
      },
      setShowScores: (showScores) => {
        room.showScores = Boolean(showScores);
        host.broadcastState();
      },
      addGuest: async (name, avatar) => {
        const res = applyAddGuest(room, name, avatar);
        if (res.ok) host.broadcastState();
        return res;
      },
      removePlayer: (playerId) => {
        applyRemovePlayer(room, playerId);
        host.broadcastKicked(playerId);
        host.broadcastState();
      },
      startRound: async ({ roundNumber, challenge, advanceStarter }) => {
        if (room.players.length === 0) {
          return { ok: false, error: 'Adicione pelo menos 1 participante ou grupo antes de começar!' };
        }
        if (advanceStarter && room.roundNumber > 0) {
          room.roundStartTurnIndex = (room.roundStartTurnIndex + 1) % room.players.length;
          room.turnIndex = room.roundStartTurnIndex;
        } else {
          room.turnIndex = getSafeTurnIndex(room);
          room.roundStartTurnIndex = room.turnIndex;
        }
        room.phase = 'playing';
        room.roundNumber = roundNumber;
        room.step = 0;
        room.challenge = { ...challenge };
        room.guesses = [];
        room.pendingGuess = null;
        room.roundWinner = null;
        host.broadcastState();
        return { ok: true };
      },
      setStep: (step) => {
        room.step = step;
        room.pendingGuess = null;
        host.broadcastState();
      },
      setTurn: (playerId) => {
        const idx = room.players.findIndex((p) => p.id === playerId);
        if (idx >= 0) {
          room.turnIndex = idx;
          room.pendingGuess = null;
          host.broadcastState();
        }
      },
      markWrong: (advanceClue) => {
        if (room.pendingGuess) {
          const existing = room.guesses.find((g) => g.id === room.pendingGuess!.id);
          if (existing) existing.status = 'rejected';
          room.pendingGuess = null;
        }
        if (room.players.length > 0) {
          room.turnIndex = (getSafeTurnIndex(room) + 1) % room.players.length;
        }
        if (advanceClue && room.step >= 1 && room.step < 4) {
          room.step = (room.step + 1) as 0 | 1 | 2 | 3 | 4;
        }
        host.broadcastState();
      },
      awardPlayer: ({ playerId, points, via, guessId }) => {
        const player = room.players.find((p) => p.id === playerId);
        if (!player) return;
        player.points = (player.points || 0) + points;
        if (guessId) {
          const g = room.guesses.find((item) => item.id === guessId);
          if (g) {
            g.isCorrect = true;
            g.status = 'accepted';
          }
        }
        room.pendingGuess = null;
        room.roundWinner = {
          playerId: player.id,
          playerName: player.name,
          playerAvatar: player.avatar,
          points,
          via,
        };
        if (room.step < 4) room.step = 4;
        host.broadcastState();
      },
      adjustPoints: (playerId, delta) => {
        const player = room.players.find((p) => p.id === playerId);
        if (!player) return;
        player.points = Math.max(0, (player.points || 0) + delta);
        host.broadcastState();
      },
      resetScores: () => {
        for (const p of room.players) p.points = 0;
        room.roundWinner = null;
        host.broadcastState();
      },
      finishGame: () => {
        room.phase = 'finished';
        room.pendingGuess = null;
        host.broadcastState();
      },
      newMatch: () => {
        for (const p of room.players) p.points = 0;
        room.roundNumber = 0;
        room.step = 0;
        room.turnIndex = 0;
        room.roundStartTurnIndex = 0;
        room.guesses = [];
        room.pendingGuess = null;
        room.roundWinner = null;
        room.challenge = null;
        room.phase = 'lobby';
        host.broadcastState();
      },
      backToLobby: () => {
        room.phase = 'lobby';
        room.pendingGuess = null;
        host.broadcastState();
      },
      destroy: () => host.destroy(),
    };
  }

  // Local Socket.IO mode
  const socket = getSocket();
  let roomCode = '';

  const onState = (nextState: AnyRoomState) => {
    if (nextState.gameType === 'pistas') {
      roomCode = nextState.code;
      callbacks.onState(nextState);
    }
  };
  const onJoined = () => callbacks.onPlayerJoined?.();
  const onNewGuess = () => callbacks.onNewGuess?.();
  const onCorrectGuess = () => callbacks.onCorrectGuess?.();
  const onPassed = () => callbacks.onPlayerPassed?.();
  const onCtrlAction = (action: ControllerAction) => callbacks.onControllerAction?.(action);

  socket.on('room:state', onState);
  socket.on('host:player_joined', onJoined);
  socket.on('pistas:new_guess', onNewGuess);
  socket.on('pistas:correct_guess', onCorrectGuess);
  socket.on('pistas:player_passed', onPassed);
  socket.on('host:controller_action', onCtrlAction);

  const savedCode = sessionStorage.getItem('jogo_familia_pistas_room');
  const createFresh = () => {
    socket.emit(
      'pistas:create_room',
      { theme: initialTheme, mode: 'presencial' },
      (resp: { ok: boolean; state?: PistasRoomState }) => {
        if (resp?.ok && resp.state) {
          roomCode = resp.state.code;
          sessionStorage.setItem('jogo_familia_pistas_room', roomCode);
          callbacks.onState(resp.state);
        }
      }
    );
  };

  if (savedCode) {
    socket.emit('pistas:rejoin_room', { code: savedCode }, (resp: { ok: boolean; state?: PistasRoomState }) => {
      if (resp?.ok && resp.state) {
        roomCode = resp.state.code;
        callbacks.onState(resp.state);
      } else {
        createFresh();
      }
    });
  } else {
    createFresh();
  }

  return {
    setTheme: (theme) => {
      if (roomCode) socket.emit('host:set_theme', { code: roomCode, theme });
    },
    setMode: (mode) => {
      if (roomCode) socket.emit('pistas:set_mode', { code: roomCode, mode });
    },
    setPresenterName: (name) => {
      if (roomCode) socket.emit('pistas:set_presenter_name', { code: roomCode, name });
    },
    setPointValues: (pointValues) => {
      if (roomCode) socket.emit('pistas:set_config', { code: roomCode, pointValues });
    },
    setTargetPoints: (targetPoints) => {
      if (roomCode) socket.emit('pistas:set_config', { code: roomCode, targetPoints });
    },
    setShowScores: (showScores) => {
      if (roomCode) socket.emit('pistas:set_config', { code: roomCode, showScores });
    },
    addGuest: (name, avatar) =>
      new Promise((resolve) => {
        socket.emit('host:add_guest', { code: roomCode, name, avatar }, resolve);
      }),
    removePlayer: (playerId) => {
      if (roomCode) socket.emit('host:remove_player', { code: roomCode, playerId });
    },
    startRound: ({ roundNumber, challenge, advanceStarter }) =>
      new Promise((resolve) => {
        socket.emit('pistas:start_round', { code: roomCode, roundNumber, challenge, advanceStarter }, resolve);
      }),
    setStep: (step) => {
      if (roomCode) socket.emit('pistas:set_step', { code: roomCode, step });
    },
    setTurn: (playerId) => {
      if (roomCode) socket.emit('pistas:set_turn', { code: roomCode, playerId });
    },
    markWrong: (advanceClue) => {
      if (roomCode) socket.emit('pistas:mark_wrong', { code: roomCode, advanceClue });
    },
    awardPlayer: ({ playerId, points, via, guessId }) => {
      if (roomCode) socket.emit('pistas:award_player', { code: roomCode, playerId, points, via, guessId });
    },
    adjustPoints: (playerId, delta) => {
      if (roomCode) socket.emit('pistas:adjust_points', { code: roomCode, playerId, delta });
    },
    resetScores: () => {
      if (roomCode) socket.emit('pistas:reset_scores', { code: roomCode });
    },
    finishGame: () => {
      if (roomCode) socket.emit('pistas:finish_game', { code: roomCode });
    },
    newMatch: () => {
      if (roomCode) socket.emit('pistas:new_match', { code: roomCode });
    },
    backToLobby: () => {
      if (roomCode) socket.emit('host:back_to_lobby', { code: roomCode });
    },
    destroy: () => {
      socket.off('room:state', onState);
      socket.off('host:player_joined', onJoined);
      socket.off('pistas:new_guess', onNewGuess);
      socket.off('pistas:correct_guess', onCorrectGuess);
      socket.off('pistas:player_passed', onPassed);
      socket.off('host:controller_action', onCtrlAction);
    },
  };
}

// =====================================================================
// MOBILE PLAYER CONTROLLER (Supabase Realtime OR Local Socket.IO)
// =====================================================================

export interface PlayerJoinResponse {
  ok: boolean;
  error?: string;
  player?: { id: string; name: string; avatar: string };
  myVote?: string | null;
  state?: AnyRoomState;
}

export interface MobilePlayerController {
  join: (params: { code: string; name: string; avatar: string; playerId?: string }) => Promise<PlayerJoinResponse>;
  vote: (params: {
    code: string;
    playerId: string;
    targetPlayerId: string;
  }) => Promise<{ ok: boolean; error?: string; targetPlayerId?: string }>;
  submitGuess: (params: {
    code: string;
    playerId: string;
    text: string;
  }) => Promise<{ ok: boolean; error?: string; isCorrect?: boolean }>;
  passTurn: (params: { code: string; playerId: string }) => Promise<{ ok: boolean; error?: string }>;
  leave: () => void;
  destroy: () => void;
}

export function createMobilePlayerClient(callbacks: {
  onState: (state: AnyRoomState) => void;
  onKicked: () => void;
  onReady?: () => void;
}): MobilePlayerController {
  if (isSupabaseMode && supabase) {
    const client = supabase;
    let activeChannel: RealtimeChannel | null = null;
    let activeCode = '';
    let activePlayerId = '';
    const pendingAcks = new Map<string, (payload: Record<string, unknown>) => void>();

    const cleanupChannel = () => {
      if (activeChannel) {
        client.removeChannel(activeChannel);
        activeChannel = null;
      }
      activeCode = '';
    };

    const ensureChannel = (code: string): Promise<RealtimeChannel> => {
      const normalized = code.trim().toUpperCase();
      if (activeChannel && activeCode === normalized) {
        return Promise.resolve(activeChannel);
      }
      cleanupChannel();

      return new Promise((resolve, reject) => {
        const ch = client.channel(`room:${normalized}`, {
          config: {
            broadcast: { self: false },
          },
        });

        ch.on('broadcast', { event: 'room:state' }, ({ payload }) => {
          if (payload && payload.code === normalized) {
            callbacks.onState(payload as AnyRoomState);
          }
        });

        ch.on('broadcast', { event: 'player:kicked' }, ({ payload }) => {
          if (payload?.playerId && payload.playerId === activePlayerId) {
            cleanupChannel();
            callbacks.onKicked();
          }
        });

        ch.on('broadcast', { event: 'cmd:ack' }, ({ payload }) => {
          const reqId = payload?.reqId;
          if (typeof reqId === 'string' && pendingAcks.has(reqId)) {
            const resolver = pendingAcks.get(reqId)!;
            pendingAcks.delete(reqId);
            resolver(payload);
          }
        });

        const timeout = setTimeout(() => {
          reject(new Error('Tempo esgotado ao conectar na sala. Verifique sua internet.'));
        }, 7000);

        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timeout);
            activeChannel = ch;
            activeCode = normalized;
            resolve(ch);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            clearTimeout(timeout);
            reject(new Error('Erro de conexão com o servidor em tempo real.'));
          }
        });
      });
    };

    const sendCommand = async <T extends { ok: boolean; error?: string }>(
      code: string,
      event: string,
      payload: Record<string, unknown>,
      timeoutMessage: string
    ): Promise<T> => {
      let ch: RealtimeChannel;
      try {
        ch = await ensureChannel(code);
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Erro de conexão.' } as T;
      }

      const reqId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

      return new Promise<T>((resolve) => {
        const timer = setTimeout(() => {
          pendingAcks.delete(reqId);
          resolve({ ok: false, error: timeoutMessage } as T);
        }, 4500);

        pendingAcks.set(reqId, (ack) => {
          clearTimeout(timer);
          resolve(ack as unknown as T);
        });

        ch.send({
          type: 'broadcast',
          event,
          payload: { ...payload, reqId },
        }).catch(() => {
          clearTimeout(timer);
          pendingAcks.delete(reqId);
          resolve({ ok: false, error: 'Falha ao enviar mensagem. Tente novamente.' } as T);
        });
      });
    };

    // Ready right away for auto-rejoin
    setTimeout(() => callbacks.onReady?.(), 0);

    return {
      join: async ({ code, name, avatar, playerId }) => {
        const normalized = code.trim().toUpperCase();
        const resp = await sendCommand<PlayerJoinResponse>(
          normalized,
          'player:join',
          { code: normalized, name, avatar, playerId },
          'Sala não encontrada! Confira o código de 4 letras na TV.'
        );
        if (resp.ok && resp.player) {
          activePlayerId = resp.player.id;
          activeChannel?.track({ playerId: resp.player.id, name: resp.player.name }).catch(() => {});
        } else {
          cleanupChannel();
        }
        return resp;
      },
      vote: ({ code, playerId, targetPlayerId }) =>
        sendCommand(code, 'player:vote', { playerId, targetPlayerId }, 'A TV não respondeu. Tente votar novamente.'),
      submitGuess: ({ code, playerId, text }) =>
        sendCommand(code, 'pistas:submit_guess', { playerId, text }, 'A TV não respondeu. Tente enviar novamente.'),
      passTurn: ({ code, playerId }) =>
        sendCommand(code, 'pistas:player_pass', { playerId }, 'A TV não respondeu. Tente novamente.'),
      leave: () => {
        activePlayerId = '';
        cleanupChannel();
      },
      destroy: () => {
        pendingAcks.clear();
        cleanupChannel();
      },
    };
  }

  // Local Socket.IO mode
  const socket = getSocket();

  const onRoomState = (state: AnyRoomState) => callbacks.onState(state);
  const onKicked = () => callbacks.onKicked();
  const onConnect = () => callbacks.onReady?.();

  socket.on('room:state', onRoomState);
  socket.on('player:kicked', onKicked);
  socket.on('connect', onConnect);
  if (socket.connected) {
    setTimeout(() => callbacks.onReady?.(), 0);
  }

  return {
    join: (params) =>
      new Promise((resolve) => {
        socket.emit('player:join', params, resolve);
      }),
    vote: (params) =>
      new Promise((resolve) => {
        socket.emit('player:vote', params, resolve);
      }),
    submitGuess: (params) =>
      new Promise((resolve) => {
        socket.emit('pistas:submit_guess', params, resolve);
      }),
    passTurn: (params) =>
      new Promise((resolve) => {
        socket.emit('pistas:player_pass', params, resolve);
      }),
    leave: () => {},
    destroy: () => {
      socket.off('room:state', onRoomState);
      socket.off('player:kicked', onKicked);
      socket.off('connect', onConnect);
    },
  };
}

// =====================================================================
// PRESENTER REMOTE CONTROLLER CLIENT (/controle/:code)
// =====================================================================

export interface PresenterControllerClient {
  connect: (code: string) => Promise<{ ok: boolean; error?: string; state?: PistasRoomState }>;
  sendAction: (code: string, action: ControllerAction) => Promise<{ ok: boolean; error?: string }>;
  disconnect: () => void;
}

export function createPresenterControllerClient(callbacks: {
  onState: (state: PistasRoomState) => void;
}): PresenterControllerClient {
  if (isSupabaseMode && supabase) {
    const client = supabase;
    let activeChannel: RealtimeChannel | null = null;
    let activeCode = '';
    const pendingAcks = new Map<string, (payload: Record<string, unknown>) => void>();

    const cleanup = () => {
      if (activeChannel) {
        client.removeChannel(activeChannel);
        activeChannel = null;
      }
      activeCode = '';
    };

    const ensureChannel = (code: string): Promise<RealtimeChannel> => {
      const normalized = code.trim().toUpperCase();
      if (activeChannel && activeCode === normalized) return Promise.resolve(activeChannel);
      cleanup();

      return new Promise((resolve, reject) => {
        const ch = client.channel(`room:${normalized}`, {
          config: { broadcast: { self: false } },
        });

        ch.on('broadcast', { event: 'controller:state' }, ({ payload }) => {
          if (payload && payload.gameType === 'pistas' && payload.code === normalized) {
            callbacks.onState(payload as PistasRoomState);
          }
        });

        ch.on('broadcast', { event: 'cmd:ack' }, ({ payload }) => {
          const reqId = payload?.reqId;
          if (typeof reqId === 'string' && pendingAcks.has(reqId)) {
            const resolver = pendingAcks.get(reqId)!;
            pendingAcks.delete(reqId);
            resolver(payload);
          }
        });

        const timeout = setTimeout(() => reject(new Error('Tempo esgotado ao conectar na TV.')), 7000);
        ch.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            clearTimeout(timeout);
            activeChannel = ch;
            activeCode = normalized;
            ch.track({ role: 'controller' }).catch(() => {});
            resolve(ch);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            clearTimeout(timeout);
            reject(new Error('Erro de conexão com a TV.'));
          }
        });
      });
    };

    const sendCmd = async <T extends { ok: boolean; error?: string }>(
      code: string,
      event: string,
      payload: Record<string, unknown>,
      timeoutMsg: string
    ): Promise<T> => {
      let ch: RealtimeChannel;
      try {
        ch = await ensureChannel(code);
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Erro de conexão.' } as T;
      }
      const reqId = `ctrl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      return new Promise<T>((resolve) => {
        const timer = setTimeout(() => {
          pendingAcks.delete(reqId);
          resolve({ ok: false, error: timeoutMsg } as T);
        }, 4500);
        pendingAcks.set(reqId, (ack) => {
          clearTimeout(timer);
          resolve(ack as unknown as T);
        });
        ch.send({ type: 'broadcast', event, payload: { ...payload, reqId } }).catch(() => {
          clearTimeout(timer);
          pendingAcks.delete(reqId);
          resolve({ ok: false, error: 'Falha ao enviar comando para a TV.' } as T);
        });
      });
    };

    return {
      connect: (code) =>
        sendCmd(code, 'controller:connect', {}, 'Sala não encontrada na TV! Confira o código de 4 letras.'),
      sendAction: (code, action) =>
        sendCmd(code, 'controller:action', { action }, 'A TV não respondeu ao comando.'),
      disconnect: () => {
        pendingAcks.clear();
        cleanup();
      },
    };
  }

  // Local Socket.IO mode
  const socket = getSocket();
  const onCtrlState = (state: PistasRoomState) => {
    if (state?.gameType === 'pistas') callbacks.onState(state);
  };
  socket.on('controller:state', onCtrlState);

  return {
    connect: (code) =>
      new Promise((resolve) => {
        socket.emit('controller:connect', { code }, resolve);
      }),
    sendAction: (code, action) =>
      new Promise((resolve) => {
        socket.emit('controller:action', { code, action }, resolve);
      }),
    disconnect: () => {
      socket.off('controller:state', onCtrlState);
    },
  };
}
