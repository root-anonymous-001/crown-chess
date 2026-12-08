export type AppThemeMode = 'dark' | 'light';

export type BoardThemeId = 'chesscom' | 'bw' | 'walnut' | 'ocean' | 'emerald';

export type PieceStyleId = 'wooden_glass' | 'pure_wood' | 'classic';

export type TimeCategory = 'bullet' | 'blitz' | 'rapid' | 'bot';

export type MoveClassification =
  | 'Brilliant'
  | 'Great'
  | 'Best'
  | 'Book'
  | 'Good'
  | 'Inaccuracy'
  | 'Mistake'
  | 'Blunder';

export interface ModeStats {
  games: number;
  wins: number;
  losses: number;
  draws: number;
  rating: number;
  peakRating: number;
}

export interface PlacementTestRecord {
  claimedTierId: string;
  claimedLabel: string;
  claimedElo: number;
  passed: boolean;
  result: 'win' | 'loss' | 'draw';
  assignedTierId: string;
  assignedLabel: string;
  assignedElo: number;
  accuracy: number;
  movesCount: number;
  testedAt: number;
}

export interface DemotionRecord {
  fromTier: string;
  fromElo: number;
  toTier: string;
  toElo: number;
  reason: string;
  at: number;
}

export interface UserStats {
  totalGames: number;
  wins: number;
  losses: number;
  draws: number;
  currentStreak: number;
  bestStreak: number;
  brilliantCount: number;
  avgAccuracy: number;
  puzzlesSolved?: number;
  puzzleBestStreak?: number;
  byMode: Record<TimeCategory, ModeStats>;
}

export interface UserProfile {
  uid: string;
  username: string;
  email: string;
  photoURL: string | null;
  googlePhotoURL?: string | null;
  customAvatarChosen?: boolean;
  bio?: string;
  country?: string;
  avatarEmoji?: string;
  skillTierId: string;
  skillLabel: string;
  elo: number;
  onboarded: boolean;
  pendingPlacementTest?: {
    claimedTierId: string;
    claimedLabel: string;
    claimedElo: number;
  } | null;
  placementTest?: PlacementTestRecord | null;
  firstThreeResults: Array<'win' | 'loss' | 'draw'>;
  demotedToBeginner?: boolean;
  demotionHistory?: DemotionRecord[];
  friends: string[];
  createdAt: number;
  stats: UserStats;
}

export interface MoveExplanation {
  headline: string;
  whyPlayed: string;
  whatItDoes: string;
  tacticalNote: string;
  betterAlternative: string;
  source?: string;
}

export interface AnalyzedMove {
  ply: number;
  moveNumber: number;
  turn: 'w' | 'b';
  san: string;
  uci: string;
  from: string;
  to: string;
  bestUci: string | null;
  bestSan: string | null;
  evalCp: number;
  mateIn: number | null;
  evalDisplay: string;
  cpLoss: number;
  accuracy: number;
  classification: MoveClassification;
  motifs: string[];
  explanation: MoveExplanation;
  fenBefore: string;
  fenAfter: string;
}

export interface BrilliantMoment {
  id: string;
  matchId: string;
  san: string;
  fenBefore: string;
  fenAfter: string;
  from: string;
  to: string;
  opponentName: string;
  headline: string;
  createdAt: number;
}

export interface ClassificationCounts {
  Brilliant: number;
  Great: number;
  Best: number;
  Book: number;
  Good: number;
  Inaccuracy: number;
  Mistake: number;
  Blunder: number;
}

export interface MatchRecord {
  id: string;
  mode: TimeCategory;
  timeControl: string;
  isBot: boolean;
  isLocal1v1?: boolean;
  isPlacementTest?: boolean;
  isRated?: boolean;
  botElo?: number;
  playerColor: 'w' | 'b';
  opponentUid: string;
  opponentName: string;
  opponentElo: number;
  result: 'win' | 'loss' | 'draw';
  reason: string;
  eloBefore: number;
  eloAfter: number;
  eloDelta: number;
  whiteAccuracy: number;
  blackAccuracy: number;
  movesSan: string[];
  moveTimesMs?: number[];
  allPlyTimesMs?: number[];
  classificationCounts?: ClassificationCounts;
  pgn?: string;
  analyzedMoves?: AnalyzedMove[];
  brilliantMovesCount?: number;
  createdAt: number;
}

export interface AppNotification {
  id: string;
  type: 'friend_request' | 'match_challenge' | 'voice_request' | 'brilliant' | 'demotion' | 'system';
  title: string;
  body: string;
  fromUid?: string;
  fromName?: string;
  fromElo?: number;
  timeControl?: string;
  matchId?: string;
  status: 'pending' | 'accepted' | 'declined' | 'read' | 'unread';
  createdAt: number;
}

export interface ChatMessage {
  id: string;
  senderUid: string;
  text: string;
  createdAt: number;
  type?: 'text' | 'challenge';
  timeControl?: string;
}

export interface FriendContact {
  uid: string;
  username: string;
  elo: number;
  photoURL: string | null;
  skillLabel?: string;
  bio?: string;
  country?: string;
  avatarEmoji?: string;
}

export interface ChessArticle {
  id: string;
  category: string;
  title: string;
  subtitle: string;
  readTime: string;
  author: string;
  date: string;
  accent: string;
  fen: string;
  highlightSquares?: string[];
  summary: string;
  sections: { heading: string; body: string }[];
}
