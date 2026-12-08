export type GameMode = 'vs_ai' | 'local_2p' | 'online_2p';

export type AiDifficulty = 'easy' | 'medium' | 'hard';

export type GraphicsQuality = 'low' | 'medium' | 'high';

export type CameraAngle = 'broadcast' | 'angled' | 'top_down';

export type TableThemeId = 'classic_neon' | 'cyber_emerald' | 'solar_gold' | 'obsidian_ruby';

export type MalletStyleId = 'classic_pro' | 'cyber_ring' | 'blade_prism';

export type ArenaBackdropId = 'deep_grid' | 'star_vault' | 'pulse_ring';

export interface HockeySettings {
  graphicsQuality: GraphicsQuality;
  cameraAngle: CameraAngle;
  soundEnabled: boolean;
  musicEnabled: boolean;
  sfxVolume: number; // 0..1
  musicVolume: number; // 0..1
  targetScore: 5 | 7 | 10;
  matchTimerSeconds: 0 | 90 | 120 | 180;
}

export interface HockeyCustomization {
  tableTheme: TableThemeId;
  puckColor: string;
  malletStyle: MalletStyleId;
  glowIntensity: 'balanced' | 'vivid';
  arenaBackdrop: ArenaBackdropId;
}

export interface HockeyStats {
  matchesPlayed: number;
  wins: number;
  goalsScored: number;
  hardWins: number;
  cleanSheets: number;
  unlockedItems: string[];
}

export interface HockeySaveData {
  settings: HockeySettings;
  customization: HockeyCustomization;
  stats: HockeyStats;
}

export interface MatchLiveHud {
  scoreP1: number;
  scoreP2: number;
  targetScore: number;
  remainingSeconds: number | null;
  puckSpeed: number;
  goalBanner: { scorer: 1 | 2; scoreP1: number; scoreP2: number } | null;
  matchWinner: 1 | 2 | 'draw' | null;
  isPaused: boolean;
  countdownSeconds: number;
}

export interface OnlineRoomSnapshot {
  roomCode: string;
  playerRole: 1 | 2;
  connectedPlayers: number;
  opponentConnected: boolean;
  status: 'waiting' | 'countdown' | 'playing' | 'paused_disconnect' | 'finished';
  scoreP1: number;
  scoreP2: number;
  targetScore: number;
  remainingSeconds: number | null;
  winner: 1 | 2 | 'draw' | null;
  transportMode?: 'websocket' | 'p2p';
}
