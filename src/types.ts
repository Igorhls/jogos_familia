export type ThemeMode = 'auditorio' | 'natal';
export type GameType = 'tribunal' | 'pistas';
export type PistasMode = 'presencial' | 'online';

export interface PistaChallenge {
  id: string;
  category: string;
  clues: [string, string, string];
  answer: string;
}

export interface TribunalQuestion {
  id: string;
  category: string;
  text: string;
}

export interface RoomPlayer {
  id: string;
  name: string;
  avatar: string;
  connected: boolean;
  isGuest?: boolean;
  points?: number;
}

export interface RankingEntry {
  player: {
    id: string;
    name: string;
    avatar: string;
    isGuest?: boolean;
  };
  votes: number;
  percentage: number;
  voters: Array<{
    id: string;
    name: string;
    avatar: string;
  }>;
}

export interface VotePair {
  voter: { id: string; name: string; avatar: string };
  target: { id: string; name: string; avatar: string };
}

export interface TribunalResults {
  totalVotes: number;
  winners: Array<{ id: string; name: string; avatar: string; isGuest?: boolean }>;
  ranking: RankingEntry[];
  votePairs: VotePair[];
}

export interface TribunalRoomState {
  gameType: 'tribunal';
  code: string;
  theme: ThemeMode;
  phase: 'lobby' | 'voting' | 'results';
  roundNumber: number;
  currentQuestion: TribunalQuestion | null;
  players: RoomPlayer[];
  votedPlayerIds: string[];
  totalVoters: number;
  totalVoted: number;
  results: TribunalResults | null;
}

export interface PistasGuess {
  id: string;
  playerId: string;
  playerName: string;
  playerAvatar: string;
  text: string;
  clueStep: number;
  isCorrect: boolean;
  status?: 'pending' | 'accepted' | 'rejected' | 'passed';
  timestamp: number;
}

export interface PistasRoundWinner {
  playerId: string;
  playerName: string;
  playerAvatar: string;
  points: number;
  via: 'phone' | 'voice';
}

export interface PistasRoomState {
  gameType: 'pistas';
  code: string;
  theme: ThemeMode;
  mode: PistasMode;
  phase: 'lobby' | 'playing';
  roundNumber: number;
  step: 0 | 1 | 2 | 3 | 4;
  pointValues: [number, number, number];
  turnIndex: number;
  currentTurnPlayerId: string | null;
  pendingGuess: PistasGuess | null;
  challenge: {
    id: string;
    category: string;
    clues: string[];
    answer: string | null;
  } | null;
  players: RoomPlayer[];
  guesses: PistasGuess[];
  roundWinner: PistasRoundWinner | null;
}

export type AnyRoomState = TribunalRoomState | PistasRoomState;
export type RoomState = TribunalRoomState;

export interface NetworkInfo {
  port: number;
  primaryIp: string;
  ips: Array<{ name: string; ip: string; priority: number }>;
}
