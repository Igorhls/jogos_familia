import express from 'express';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import { Server } from 'socket.io';
import {
  getPistas,
  addPista,
  updatePista,
  deletePista,
  resetPistas,
  getPerguntas,
  addPergunta,
  updatePergunta,
  deletePergunta,
  resetPerguntas,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

app.use(cors());
app.use(express.json());

function getLocalNetworkIps() {
  const interfaces = os.networkInterfaces();
  const candidates = [];

  for (const [name, addrs] of Object.entries(interfaces)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      const lower = name.toLowerCase();
      let priority = 50;
      if (lower.includes('wi-fi') || lower.includes('wifi') || lower.includes('wlan') || lower.includes('wireless')) {
        priority = 100;
      } else if (lower.includes('ethernet') || lower.includes('en0') || lower.includes('eth')) {
        priority = 80;
      }
      if (
        lower.includes('wsl') ||
        lower.includes('hyper-v') ||
        lower.includes('vethernet') ||
        lower.includes('docker') ||
        lower.includes('virtual') ||
        lower.includes('vmware') ||
        lower.includes('tailscale') ||
        lower.includes('zerotier') ||
        lower.includes('vpn')
      ) {
        priority = 10;
      }
      if (addr.address.startsWith('192.168.')) priority += 15;
      else if (addr.address.startsWith('10.')) priority += 10;

      candidates.push({ name, ip: addr.address, priority });
    }
  }

  candidates.sort((a, b) => b.priority - a.priority);
  return candidates;
}

function normalizeAnswer(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isGuessMatch(guessText, answerText) {
  const g = normalizeAnswer(guessText);
  const a = normalizeAnswer(answerText);
  if (!g || !a) return false;
  if (g === a) return true;
  const stripArticle = (s) => s.replace(/^(O|A|OS|AS|UM|UMA|UNS|UMAS)\s+/, '');
  if (stripArticle(g) === stripArticle(a)) return true;
  if (a.length >= 4 && (g === `${a}S` || `${g}S` === a)) return true;
  return false;
}

// --- REST API ---

app.get('/api/network-info', (_req, res) => {
  const ips = getLocalNetworkIps();
  const primaryIp = ips[0]?.ip || 'localhost';
  res.json({
    port: PORT,
    primaryIp,
    ips,
  });
});

// 3 Pistas CRUD
app.get('/api/pistas', (_req, res) => {
  res.json(getPistas());
});

app.post('/api/pistas', (req, res) => {
  const { category, clues, answer } = req.body || {};
  if (!Array.isArray(clues) || clues.length !== 3 || clues.some((c) => !String(c).trim()) || !String(answer || '').trim()) {
    return res.status(400).json({ error: 'Preencha as 3 pistas e a resposta correta.' });
  }
  const created = addPista({ category, clues, answer });
  res.status(201).json(created);
});

app.put('/api/pistas/:id', (req, res) => {
  const { category, clues, answer } = req.body || {};
  if (!Array.isArray(clues) || clues.length !== 3 || clues.some((c) => !String(c).trim()) || !String(answer || '').trim()) {
    return res.status(400).json({ error: 'Preencha as 3 pistas e a resposta correta.' });
  }
  const updated = updatePista(req.params.id, { category, clues, answer });
  if (!updated) return res.status(404).json({ error: 'Pista não encontrada.' });
  res.json(updated);
});

app.delete('/api/pistas/:id', (req, res) => {
  const ok = deletePista(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Pista não encontrada.' });
  res.json({ ok: true });
});

app.post('/api/pistas/reset', (_req, res) => {
  res.json(resetPistas());
});

// Tribunal Perguntas CRUD
app.get('/api/perguntas', (_req, res) => {
  res.json(getPerguntas());
});

app.post('/api/perguntas', (req, res) => {
  const { text, category } = req.body || {};
  if (!String(text || '').trim()) {
    return res.status(400).json({ error: 'Digite o texto da pergunta.' });
  }
  const created = addPergunta({ text, category });
  res.status(201).json(created);
});

app.put('/api/perguntas/:id', (req, res) => {
  const { text, category } = req.body || {};
  if (!String(text || '').trim()) {
    return res.status(400).json({ error: 'Digite o texto da pergunta.' });
  }
  const updated = updatePergunta(req.params.id, { text, category });
  if (!updated) return res.status(404).json({ error: 'Pergunta não encontrada.' });
  res.json(updated);
});

app.delete('/api/perguntas/:id', (req, res) => {
  const ok = deletePergunta(req.params.id);
  if (!ok) return res.status(404).json({ error: 'Pergunta não encontrada.' });
  res.json({ ok: true });
});

app.post('/api/perguntas/reset', (_req, res) => {
  res.json(resetPerguntas());
});

// --- REAL-TIME ROOMS (TRIBUNAL + 3 PISTAS) ---

const rooms = new Map();
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

function generateRoomCode() {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `F${Date.now().toString(36).slice(-3).toUpperCase()}`;
}

function buildTribunalResults(room) {
  const counts = new Map();
  const votersByTarget = new Map();

  for (const player of room.players) {
    counts.set(player.id, 0);
    votersByTarget.set(player.id, []);
  }

  const votePairs = [];
  for (const [voterId, targetId] of Object.entries(room.votes)) {
    const voter = room.players.find((p) => p.id === voterId);
    const target = room.players.find((p) => p.id === targetId);
    if (!voter || !target) continue;

    counts.set(targetId, (counts.get(targetId) || 0) + 1);
    votersByTarget.get(targetId).push({
      id: voter.id,
      name: voter.name,
      avatar: voter.avatar,
    });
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

  return {
    totalVotes,
    winners,
    ranking,
    votePairs,
  };
}

function buildTribunalStandings(room) {
  const history = Array.isArray(room.history) ? room.history : [];
  const map = new Map();
  for (const p of room.players) {
    map.set(p.id, {
      player: { id: p.id, name: p.name, avatar: p.avatar, isGuest: Boolean(p.isGuest) },
      wins: 0,
      totalVotesReceived: 0,
      titles: [],
    });
  }
  for (const item of history) {
    for (const wId of item.winnerIds || []) {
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

function serializeTribunalRoom(room) {
  const activeVoters = room.players.filter((p) => !p.isGuest);
  const votedPlayerIds = Object.keys(room.votes);

  return {
    gameType: 'tribunal',
    code: room.code,
    theme: room.theme,
    phase: room.phase,
    roundNumber: room.roundNumber,
    targetRounds: typeof room.targetRounds === 'number' ? room.targetRounds : 10,
    showScores: room.showScores !== false,
    currentQuestion: room.currentQuestion,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      isGuest: Boolean(p.isGuest),
    })),
    votedPlayerIds,
    totalVoters: activeVoters.length,
    totalVoted: votedPlayerIds.length,
    results: room.phase === 'results' ? room.lastResults : null,
    standings: buildTribunalStandings(room),
  };
}

function getSafeTurnIndex(room) {
  if (room.players.length === 0) return 0;
  return ((room.pistas.turnIndex % room.players.length) + room.players.length) % room.players.length;
}

function serializePistasRoom(room, forHost = false) {
  const ps = room.pistas;
  const challenge = ps.challenge;
  const revealedClues = challenge ? challenge.clues.slice(0, Math.min(ps.step, 3)) : [];
  const safeTurnIdx = getSafeTurnIndex(room);
  const currentTurnPlayer = room.players[safeTurnIdx] || null;

  return {
    gameType: 'pistas',
    code: room.code,
    theme: room.theme,
    mode: ps.mode, // 'presencial' | 'online'
    presenterName: ps.presenterName || 'Apresentador(a)',
    controllerConnected: Boolean(room.controllerSocketId),
    phase: ps.phase, // 'lobby' | 'playing'
    roundNumber: ps.roundNumber,
    step: ps.step, // 0 | 1 | 2 | 3 | 4
    pointValues: ps.pointValues,
    targetPoints: typeof ps.targetPoints === 'number' ? ps.targetPoints : 50,
    showScores: ps.showScores !== false,
    turnIndex: safeTurnIdx,
    currentTurnPlayerId: currentTurnPlayer ? currentTurnPlayer.id : null,
    pendingGuess: ps.pendingGuess,
    challenge: challenge
      ? {
          id: challenge.id,
          category: challenge.category,
          clues: forHost ? challenge.clues : revealedClues,
          answer: forHost || ps.step === 4 ? challenge.answer : null,
        }
      : null,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      connected: p.connected,
      isGuest: Boolean(p.isGuest),
      points: p.points || 0,
    })),
    guesses: ps.guesses,
    roundWinner: ps.roundWinner,
  };
}

function broadcastRoom(room) {
  if (room.gameType === 'pistas') {
    const playerState = serializePistasRoom(room, false);
    const hostState = serializePistasRoom(room, true);
    io.to(room.code).emit('room:state', playerState);
    if (room.hostSocketId) {
      io.to(room.hostSocketId).emit('room:state', hostState);
    }
    if (room.controllerSocketId) {
      io.to(room.controllerSocketId).emit('controller:state', hostState);
    }
    return;
  }
  io.to(room.code).emit('room:state', serializeTribunalRoom(room));
}

io.on('connection', (socket) => {
  // ======================== TRIBUNAL HOST EVENTS ========================
  socket.on('host:create_room', ({ theme } = {}, callback) => {
    const code = generateRoomCode();
    const room = {
      gameType: 'tribunal',
      code,
      hostSocketId: socket.id,
      theme: theme === 'natal' ? 'natal' : 'auditorio',
      phase: 'lobby',
      roundNumber: 0,
      targetRounds: 10,
      showScores: true,
      currentQuestion: null,
      players: [],
      votes: {},
      lastResults: null,
      history: [],
      createdAt: Date.now(),
    };
    if (socket.data.roomCode && socket.data.roomCode !== code) socket.leave(socket.data.roomCode);
    rooms.set(code, room);
    socket.join(code);
    socket.data.role = 'host';
    socket.data.roomCode = code;
    const state = serializeTribunalRoom(room);
    if (typeof callback === 'function') callback({ ok: true, state });
    broadcastRoom(room);
  });

  socket.on('host:rejoin_room', ({ code }, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room || room.gameType !== 'tribunal') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    if (socket.data.roomCode && socket.data.roomCode !== normalized) socket.leave(socket.data.roomCode);
    room.hostSocketId = socket.id;
    socket.join(normalized);
    socket.data.role = 'host';
    socket.data.roomCode = normalized;
    const state = serializeTribunalRoom(room);
    if (typeof callback === 'function') callback({ ok: true, state });
    broadcastRoom(room);
  });

  socket.on('host:set_theme', ({ code, theme }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return;
    room.theme = theme === 'natal' ? 'natal' : 'auditorio';
    broadcastRoom(room);
  });

  socket.on('host:add_guest', ({ code, name, avatar }, callback) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    const cleanName = String(name || '').trim().slice(0, 24);
    if (!cleanName) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Digite um nome.' });
      return;
    }
    if (room.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Já existe alguém com esse nome na sala.' });
      return;
    }
    const guest = {
      id: `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      avatar: avatar || '🌟',
      socketId: null,
      connected: true,
      isGuest: true,
      points: 0,
    };
    room.players.push(guest);
    broadcastRoom(room);
    if (typeof callback === 'function') callback({ ok: true, player: guest });
  });

  socket.on('host:remove_player', ({ code, playerId }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return;
    const removedIdx = room.players.findIndex((p) => p.id === playerId);
    const removed = removedIdx >= 0 ? room.players[removedIdx] : null;
    room.players = room.players.filter((p) => p.id !== playerId);

    if (room.gameType === 'tribunal') {
      delete room.votes[playerId];
      for (const [voterId, targetId] of Object.entries(room.votes)) {
        if (targetId === playerId) delete room.votes[voterId];
      }
      if (room.phase === 'results') {
        room.lastResults = buildTribunalResults(room);
      }
    } else if (room.gameType === 'pistas') {
      if (room.pistas.pendingGuess?.playerId === playerId) {
        room.pistas.pendingGuess = null;
      }
      if (room.players.length > 0) {
        room.pistas.turnIndex = getSafeTurnIndex(room);
      } else {
        room.pistas.turnIndex = 0;
      }
    }

    if (removed?.socketId) {
      io.to(removed.socketId).emit('player:kicked');
    }
    broadcastRoom(room);
  });

  socket.on('host:start_round', ({ code, question }, callback) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'tribunal') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    if (room.players.length < 2) {
      if (typeof callback === 'function') callback({ ok: false, error: 'É preciso pelo menos 2 participantes na sala!' });
      return;
    }
    const cleanText = String(question?.text || question || '').trim();
    if (!cleanText) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Selecione uma pergunta.' });
      return;
    }
    room.roundNumber += 1;
    room.currentQuestion = {
      id: question?.id || `custom_${Date.now()}`,
      text: cleanText,
      category: question?.category || 'familia',
    };
    room.votes = {};
    room.lastResults = null;
    room.phase = 'voting';
    broadcastRoom(room);
    if (typeof callback === 'function') callback({ ok: true });
  });

  socket.on('host:reveal_results', ({ code }, callback) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'tribunal') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    const res = buildTribunalResults(room);
    room.lastResults = res;
    room.phase = 'results';
    if (!Array.isArray(room.history)) room.history = [];
    const voteCounts = {};
    for (const entry of res.ranking) voteCounts[entry.player.id] = entry.votes;
    room.history = room.history.filter((h) => h.roundNumber !== room.roundNumber);
    room.history.push({
      roundNumber: room.roundNumber,
      questionText: room.currentQuestion?.text || `Rodada ${room.roundNumber}`,
      winnerIds: res.winners.map((w) => w.id),
      voteCounts,
    });
    broadcastRoom(room);
    if (typeof callback === 'function') callback({ ok: true, results: room.lastResults });
  });

  socket.on('host:set_target_rounds', ({ code, targetRounds }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'tribunal') return;
    room.targetRounds = Math.max(0, Math.min(100, Math.floor(Number(targetRounds) || 0)));
    broadcastRoom(room);
  });

  socket.on('host:set_show_scores', ({ code, showScores }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'tribunal') return;
    room.showScores = Boolean(showScores);
    broadcastRoom(room);
  });

  socket.on('host:finish_game', ({ code }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'tribunal') return;
    room.phase = 'finished';
    broadcastRoom(room);
  });

  socket.on('host:new_match', ({ code }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'tribunal') return;
    room.roundNumber = 0;
    room.votes = {};
    room.lastResults = null;
    room.currentQuestion = null;
    room.history = [];
    room.phase = 'lobby';
    broadcastRoom(room);
  });

  socket.on('host:back_to_lobby', ({ code }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room) return;
    if (room.gameType === 'tribunal') {
      room.phase = 'lobby';
      room.votes = {};
      room.lastResults = null;
    } else if (room.gameType === 'pistas') {
      room.pistas.phase = 'lobby';
      room.pistas.pendingGuess = null;
    }
    broadcastRoom(room);
  });

  // ======================== 3 PISTAS HOST EVENTS ========================
  socket.on('pistas:create_room', ({ theme, mode } = {}, callback) => {
    const code = generateRoomCode();
    const room = {
      gameType: 'pistas',
      code,
      hostSocketId: socket.id,
      controllerSocketId: null,
      theme: theme === 'natal' ? 'natal' : 'auditorio',
      players: [],
      pistas: {
        mode: mode === 'online' ? 'online' : 'presencial',
        presenterName: 'Apresentador(a)',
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
        guesses: [],
        roundWinner: null,
      },
      createdAt: Date.now(),
    };
    if (socket.data.roomCode && socket.data.roomCode !== code) socket.leave(socket.data.roomCode);
    rooms.set(code, room);
    socket.join(code);
    socket.data.role = 'host';
    socket.data.roomCode = code;
    const state = serializePistasRoom(room, true);
    if (typeof callback === 'function') callback({ ok: true, state });
    broadcastRoom(room);
  });

  socket.on('pistas:rejoin_room', ({ code }, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room || room.gameType !== 'pistas') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    if (socket.data.roomCode && socket.data.roomCode !== normalized) socket.leave(socket.data.roomCode);
    room.hostSocketId = socket.id;
    socket.join(normalized);
    socket.data.role = 'host';
    socket.data.roomCode = normalized;
    const state = serializePistasRoom(room, true);
    if (typeof callback === 'function') callback({ ok: true, state });
    broadcastRoom(room);
  });

  socket.on('pistas:set_mode', ({ code, mode }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    room.pistas.mode = mode === 'online' ? 'online' : 'presencial';
    room.pistas.pendingGuess = null;
    broadcastRoom(room);
  });

  socket.on('pistas:set_presenter_name', ({ code, name }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    room.pistas.presenterName = String(name || '').trim().slice(0, 28) || 'Apresentador(a)';
    broadcastRoom(room);
  });

  socket.on('controller:connect', ({ code }, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room || room.gameType !== 'pistas') {
      if (typeof callback === 'function') {
        callback({ ok: false, error: 'Sala das 3 Pistas não encontrada! Confira o código na TV.' });
      }
      return;
    }
    room.controllerSocketId = socket.id;
    socket.join(normalized);
    socket.data.role = 'controller';
    socket.data.roomCode = normalized;
    const hostState = serializePistasRoom(room, true);
    if (typeof callback === 'function') callback({ ok: true, state: hostState });
    broadcastRoom(room);
  });

  socket.on('controller:action', ({ code, action }, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room || room.gameType !== 'pistas' || !room.hostSocketId) {
      if (typeof callback === 'function') callback({ ok: false, error: 'TV desconectada.' });
      return;
    }
    io.to(room.hostSocketId).emit('host:controller_action', action);
    if (typeof callback === 'function') callback({ ok: true });
  });

  socket.on('pistas:set_config', ({ code, pointValues, targetPoints, showScores }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    if (Array.isArray(pointValues) && pointValues.length === 3) {
      room.pistas.pointValues = pointValues.map((v) => Math.max(1, Number(v) || 1));
    }
    if (typeof targetPoints === 'number') {
      room.pistas.targetPoints = Math.max(0, Math.min(1000, Math.floor(targetPoints)));
    }
    if (typeof showScores === 'boolean') {
      room.pistas.showScores = showScores;
    }
    broadcastRoom(room);
  });

  socket.on('pistas:finish_game', ({ code }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    room.pistas.phase = 'finished';
    room.pistas.pendingGuess = null;
    broadcastRoom(room);
  });

  socket.on('pistas:new_match', ({ code }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    for (const p of room.players) p.points = 0;
    room.pistas.roundNumber = 0;
    room.pistas.step = 0;
    room.pistas.turnIndex = 0;
    room.pistas.roundStartTurnIndex = 0;
    room.pistas.guesses = [];
    room.pistas.pendingGuess = null;
    room.pistas.roundWinner = null;
    room.pistas.challenge = null;
    room.pistas.phase = 'lobby';
    broadcastRoom(room);
  });

  socket.on('pistas:start_round', ({ code, roundNumber, challenge, advanceStarter }, callback) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    if (!challenge || !Array.isArray(challenge.clues) || !challenge.answer) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Desafio inválido.' });
      return;
    }
    if (room.players.length === 0) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: 'Adicione pelo menos 1 participante ou grupo antes de começar!' });
      }
      return;
    }

    if (advanceStarter && room.pistas.roundNumber > 0) {
      room.pistas.roundStartTurnIndex = (room.pistas.roundStartTurnIndex + 1) % room.players.length;
      room.pistas.turnIndex = room.pistas.roundStartTurnIndex;
    } else {
      room.pistas.turnIndex = getSafeTurnIndex(room);
      room.pistas.roundStartTurnIndex = room.pistas.turnIndex;
    }

    room.pistas.phase = 'playing';
    room.pistas.roundNumber = Number(roundNumber) || room.pistas.roundNumber + 1;
    room.pistas.step = 0;
    room.pistas.challenge = {
      id: challenge.id,
      category: challenge.category || 'Clássico',
      clues: challenge.clues,
      answer: challenge.answer,
    };
    room.pistas.guesses = [];
    room.pistas.pendingGuess = null;
    room.pistas.roundWinner = null;
    broadcastRoom(room);
    if (typeof callback === 'function') callback({ ok: true });
  });

  socket.on('pistas:set_step', ({ code, step }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    const clamped = Math.max(0, Math.min(4, Number(step) || 0));
    room.pistas.step = clamped;
    room.pistas.pendingGuess = null;
    broadcastRoom(room);
  });

  // Set turn to a specific player (or rotate to next)
  socket.on('pistas:set_turn', ({ code, playerId }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx >= 0) {
      room.pistas.turnIndex = idx;
      room.pistas.pendingGuess = null;
      broadcastRoom(room);
    }
  });

  // Pass turn to next person/group, optionally advancing to the next clue
  socket.on('pistas:mark_wrong', ({ code, advanceClue = true }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    const ps = room.pistas;

    if (ps.pendingGuess) {
      const existing = ps.guesses.find((g) => g.id === ps.pendingGuess.id);
      if (existing) existing.status = 'rejected';
      ps.pendingGuess = null;
    }

    if (room.players.length > 0) {
      ps.turnIndex = (getSafeTurnIndex(room) + 1) % room.players.length;
    }

    if (advanceClue && ps.step >= 1 && ps.step < 4) {
      ps.step = ps.step + 1;
    }

    broadcastRoom(room);
  });

  socket.on('pistas:award_player', ({ code, playerId, points, via, guessId }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    const targetId = playerId || room.players[getSafeTurnIndex(room)]?.id;
    const player = room.players.find((p) => p.id === targetId);
    if (!player) return;

    const pts = Number(points) || room.pistas.pointValues[Math.max(0, Math.min(2, room.pistas.step - 1))] || 3;
    player.points = (player.points || 0) + pts;

    if (guessId) {
      const g = room.pistas.guesses.find((item) => item.id === guessId);
      if (g) {
        g.isCorrect = true;
        g.status = 'accepted';
      }
    }
    room.pistas.pendingGuess = null;

    room.pistas.roundWinner = {
      playerId: player.id,
      playerName: player.name,
      playerAvatar: player.avatar,
      points: pts,
      via: via === 'phone' ? 'phone' : 'voice',
    };
    if (room.pistas.step < 4) {
      room.pistas.step = 4;
    }
    broadcastRoom(room);
  });

  socket.on('pistas:adjust_points', ({ code, playerId, delta }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    const player = room.players.find((p) => p.id === playerId);
    if (!player) return;
    player.points = Math.max(0, (player.points || 0) + (Number(delta) || 0));
    broadcastRoom(room);
  });

  socket.on('pistas:reset_scores', ({ code }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || room.gameType !== 'pistas') return;
    for (const p of room.players) {
      p.points = 0;
    }
    room.pistas.roundWinner = null;
    broadcastRoom(room);
  });

  // ======================== SHARED PLAYER EVENTS ========================
  socket.on('player:join', ({ code, name, avatar, playerId }, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: 'Sala não encontrada! Confira o código na TV.' });
      }
      return;
    }

    const cleanName = String(name || '').trim().slice(0, 24);
    if (!cleanName) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: 'Digite seu nome para entrar!' });
      }
      return;
    }

    let existing = playerId ? room.players.find((p) => p.id === playerId && !p.isGuest) : null;
    if (!existing) {
      const sameName = room.players.find((p) => p.name.toLowerCase() === cleanName.toLowerCase());
      if (sameName) {
        if (!sameName.connected && !sameName.isGuest) {
          existing = sameName;
        } else {
          if (typeof callback === 'function') {
            callback({ ok: false, error: 'Já tem alguém com esse nome na sala! Coloque seu sobrenome ou apelido.' });
          }
          return;
        }
      }
    }

    const getPlayerSerialized = () =>
      room.gameType === 'pistas' ? serializePistasRoom(room, false) : serializeTribunalRoom(room);

    if (existing) {
      existing.socketId = socket.id;
      existing.connected = true;
      existing.name = cleanName;
      if (avatar) existing.avatar = avatar;
      socket.join(normalized);
      socket.data.role = 'player';
      socket.data.roomCode = normalized;
      socket.data.playerId = existing.id;

      const myVote = room.gameType === 'tribunal' ? room.votes[existing.id] || null : null;
      if (typeof callback === 'function') {
        callback({
          ok: true,
          player: { id: existing.id, name: existing.name, avatar: existing.avatar },
          myVote,
          state: getPlayerSerialized(),
        });
      }
      broadcastRoom(room);
      return;
    }

    const newPlayer = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      avatar: avatar || '😄',
      socketId: socket.id,
      connected: true,
      isGuest: false,
      points: 0,
    };
    room.players.push(newPlayer);
    socket.join(normalized);
    socket.data.role = 'player';
    socket.data.roomCode = normalized;
    socket.data.playerId = newPlayer.id;

    if (typeof callback === 'function') {
      callback({
        ok: true,
        player: { id: newPlayer.id, name: newPlayer.name, avatar: newPlayer.avatar },
        myVote: null,
        state: getPlayerSerialized(),
      });
    }
    if (room.hostSocketId) {
      io.to(room.hostSocketId).emit('host:player_joined', {
        id: newPlayer.id,
        name: newPlayer.name,
        avatar: newPlayer.avatar,
      });
    }
    broadcastRoom(room);
  });

  // Tribunal vote
  socket.on('player:vote', ({ code, playerId, targetPlayerId }, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room || room.gameType !== 'tribunal') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    if (room.phase !== 'voting') {
      if (typeof callback === 'function') callback({ ok: false, error: 'A votação não está aberta agora.' });
      return;
    }
    const voter = room.players.find((p) => p.id === playerId && !p.isGuest);
    const target = room.players.find((p) => p.id === targetPlayerId);
    if (!voter || !target) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Participante inválido.' });
      return;
    }

    const wasNewVote = !room.votes[voter.id];
    room.votes[voter.id] = target.id;
    if (wasNewVote && room.hostSocketId) {
      io.to(room.hostSocketId).emit('host:vote_received', { voterId: voter.id });
    }
    broadcastRoom(room);
    if (typeof callback === 'function') callback({ ok: true, targetPlayerId: target.id });
  });

  // 3 Pistas Online: active turn player submits their guess
  socket.on('pistas:submit_guess', ({ code, playerId, text }, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room || room.gameType !== 'pistas') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    const ps = room.pistas;
    if (ps.mode !== 'online') {
      if (typeof callback === 'function') {
        callback({ ok: false, error: 'O jogo está no Modo Presencial (respostas falando na sala)!' });
      }
      return;
    }
    if (ps.phase !== 'playing' || ps.step < 1 || ps.step > 3 || !ps.challenge) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Aguarde a Apresentadora revelar uma pista!' });
      return;
    }
    if (ps.roundWinner) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Esta rodada já foi encerrada!' });
      return;
    }

    const activePlayer = room.players[getSafeTurnIndex(room)];
    if (!activePlayer || activePlayer.id !== playerId) {
      if (typeof callback === 'function') {
        callback({
          ok: false,
          error: activePlayer ? `Aguarde sua vez! Agora é a vez de ${activePlayer.name}.` : 'Não é sua vez agora.',
        });
      }
      return;
    }

    if (ps.pendingGuess && ps.pendingGuess.playerId === playerId) {
      if (typeof callback === 'function') {
        callback({ ok: false, error: 'Sua resposta já foi enviada! Aguarde a Apresentadora confirmar.' });
      }
      return;
    }

    const cleanGuess = String(text || '').trim().slice(0, 60);
    if (!cleanGuess) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Digite sua resposta antes de enviar!' });
      return;
    }

    const isCorrect = isGuessMatch(cleanGuess, ps.challenge.answer);
    const guessEntry = {
      id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      playerAvatar: activePlayer.avatar,
      text: cleanGuess,
      clueStep: ps.step,
      isCorrect,
      status: isCorrect ? 'accepted' : 'pending',
      timestamp: Date.now(),
    };

    ps.guesses.unshift(guessEntry);

    if (isCorrect) {
      const earned = ps.pointValues[ps.step - 1] || 3;
      activePlayer.points = (activePlayer.points || 0) + earned;
      ps.roundWinner = {
        playerId: activePlayer.id,
        playerName: activePlayer.name,
        playerAvatar: activePlayer.avatar,
        points: earned,
        via: 'phone',
      };
      ps.pendingGuess = null;
      ps.step = 4;

      if (room.hostSocketId) {
        io.to(room.hostSocketId).emit('pistas:correct_guess', {
          guess: guessEntry,
          winner: ps.roundWinner,
        });
      }
    } else {
      ps.pendingGuess = guessEntry;
      if (room.hostSocketId) {
        io.to(room.hostSocketId).emit('pistas:new_guess', { guess: guessEntry });
      }
    }

    broadcastRoom(room);
    if (typeof callback === 'function') {
      callback({ ok: true, isCorrect, guess: guessEntry });
    }
  });

  // 3 Pistas Online: active turn player chooses to pass ("Pular / Não sei")
  socket.on('pistas:player_pass', ({ code, playerId }, callback) => {
    const normalized = String(code || '').trim().toUpperCase();
    const room = rooms.get(normalized);
    if (!room || room.gameType !== 'pistas') {
      if (typeof callback === 'function') callback({ ok: false, error: 'Sala não encontrada.' });
      return;
    }
    const ps = room.pistas;
    if (ps.mode !== 'online' || ps.phase !== 'playing' || ps.step < 1 || ps.step > 3 || ps.roundWinner) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Não é possível passar agora.' });
      return;
    }
    const activePlayer = room.players[getSafeTurnIndex(room)];
    if (!activePlayer || activePlayer.id !== playerId) {
      if (typeof callback === 'function') callback({ ok: false, error: 'Não é sua vez.' });
      return;
    }

    const passEntry = {
      id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      playerAvatar: activePlayer.avatar,
      text: 'Passou a vez',
      clueStep: ps.step,
      isCorrect: false,
      status: 'passed',
      timestamp: Date.now(),
    };
    ps.guesses.unshift(passEntry);
    ps.pendingGuess = null;
    ps.turnIndex = (getSafeTurnIndex(room) + 1) % room.players.length;
    if (ps.step < 4) {
      ps.step = ps.step + 1;
    }

    if (room.hostSocketId) {
      io.to(room.hostSocketId).emit('pistas:player_passed', {
        playerName: activePlayer.name,
        nextStep: ps.step,
      });
    }
    broadcastRoom(room);
    if (typeof callback === 'function') callback({ ok: true });
  });

  socket.on('disconnect', () => {
    const { role, roomCode, playerId } = socket.data || {};
    if (role === 'controller' && roomCode) {
      const room = rooms.get(roomCode);
      if (room && room.controllerSocketId === socket.id) {
        room.controllerSocketId = null;
        broadcastRoom(room);
      }
      return;
    }
    if (role === 'player' && roomCode && playerId) {
      const room = rooms.get(roomCode);
      if (room) {
        const player = room.players.find((p) => p.id === playerId);
        if (player && player.socketId === socket.id) {
          player.connected = false;
          broadcastRoom(room);
        }
      }
    }
  });
});

// Serve built frontend if dist/ exists
const distPath = path.join(__dirname, '..', 'dist');
if (fs.existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return res.status(404).json({ error: 'Not found' });
    }
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

httpServer.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalNetworkIps();
  const primary = ips[0]?.ip || 'localhost';
  console.log('');
  console.log('======================================================');
  console.log('   🎉 NOITE DE JOGOS EM FAMÍLIA - SERVIDOR ATIVO 🎉   ');
  console.log('======================================================');
  console.log(`  TV / Projetor (neste PC):  http://localhost:${PORT}`);
  console.log(`  Celulares (mesmo Wi-Fi):   http://${primary}:${PORT}/jogar`);
  if (ips.length > 1) {
    console.log('  Outros IPs encontrados:');
    for (const entry of ips.slice(1, 4)) {
      console.log(`    - ${entry.name}: http://${entry.ip}:${PORT}/jogar`);
    }
  }
  console.log('======================================================');
  console.log('');
});
