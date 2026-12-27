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

export interface TribunalStanding {
  player: { id: string; name: string; avatar: string; isGuest?: boolean };
  wins: number;
  totalVotesReceived: number;
  titles: string[];
}

export interface TribunalRoomState {
  gameType: 'tribunal';
  code: string;
  theme: ThemeMode;
  phase: 'lobby' | 'voting' | 'results' | 'finished';
  roundNumber: number;
  targetRounds: number; // 0 = livre/infinito
  showScores: boolean;
  currentQuestion: TribunalQuestion | null;
  players: RoomPlayer[];
  votedPlayerIds: string[];
  totalVoters: number;
  totalVoted: number;
  results: TribunalResults | null;
  standings: TribunalStanding[];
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
  presenterName: string;
  controllerConnected: boolean;
  phase: 'lobby' | 'playing' | 'finished';
  roundNumber: number;
  step: 0 | 1 | 2 | 3 | 4;
  pointValues: [number, number, number];
  targetPoints: number; // 0 = livre/infinito
  showScores: boolean;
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

export type ControllerAction =
  | { type: 'set_presenter_name'; name: string }
  | { type: 'set_mode'; mode: PistasMode }
  | { type: 'set_target_points'; targetPoints: number }
  | { type: 'set_show_scores'; showScores: boolean }
  | { type: 'add_guest'; name: string; avatar: string }
  | { type: 'remove_player'; playerId: string }
  | { type: 'start_game' }
  | { type: 'next_step' }
  | { type: 'prev_step' }
  | { type: 'next_round' }
  | { type: 'finish_game' }
  | { type: 'new_match' }
  | { type: 'award_player'; playerId?: string; points?: number; via?: 'voice' | 'phone'; guessId?: string }
  | { type: 'mark_wrong'; advanceClue: boolean }
  | { type: 'set_turn'; playerId: string }
  | { type: 'buzzer' }
  | { type: 'back_to_lobby' }
  | { type: 'refresh_pistas'; prioritizeId?: string };

export type AnyRoomState = TribunalRoomState | PistasRoomState;
export type RoomState = TribunalRoomState;

export interface NetworkInfo {
  port: number;
  primaryIp: string;
  ips: Array<{ name: string; ip: string; priority: number }>;
}
