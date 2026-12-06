import { BoardThemeId, PieceStyleId, TimeCategory, UserStats } from '../types/chess';

export interface SkillTier {
  id: string;
  label: string;
  elo: number;
  tagline: string;
  badgeColor: string;
}

export const SKILL_TIERS: SkillTier[] = [
  { id: 'beginner', label: 'Beginner', elo: 200, tagline: 'Just learning how pieces move', badgeColor: '#60A5FA' },
  { id: 'novice', label: 'Novice', elo: 300, tagline: 'Knows basic rules & captures', badgeColor: '#34D399' },
  { id: 'intermediate', label: 'Intermediate', elo: 400, tagline: 'Spots simple forks & checkmates', badgeColor: '#22C55E' },
  { id: 'advanced', label: 'Advanced', elo: 700, tagline: 'Plays openings & tactics (Placement Test)', badgeColor: '#A3E635' },
  { id: 'club', label: 'Club Player', elo: 1050, tagline: 'Calculates combos & endgames (Placement Test)', badgeColor: '#FBBF24' },
  { id: 'expert', label: 'Expert', elo: 1400, tagline: 'Strong tactical vision (Placement Test)', badgeColor: '#F59E0B' },
  { id: 'cm', label: 'Candidate Master', elo: 1800, tagline: 'Sharp positional mastery (Placement Test)', badgeColor: '#FB923C' },
  { id: 'fm', label: 'FIDE Master', elo: 2200, tagline: 'Tournament killer instinct (Placement Test)', badgeColor: '#F43F5E' },
  { id: 'im', label: 'International Master', elo: 2600, tagline: 'Deep calculation & prep (Placement Test)', badgeColor: '#C084FC' },
  { id: 'gm', label: 'Grandmaster', elo: 3000, tagline: 'Peak chess precision (Placement Test)', badgeColor: '#EAB308' },
];

export interface TimeControlOption {
  id: string;
  label: string;
  category: Exclude<TimeCategory, 'bot'>;
  baseSeconds: number;
  incrementSeconds: number;
}

export const TIME_CONTROLS: TimeControlOption[] = [
  { id: '1+0', label: '1 min', category: 'bullet', baseSeconds: 60, incrementSeconds: 0 },
  { id: '2+1', label: '2 | 1', category: 'bullet', baseSeconds: 120, incrementSeconds: 1 },
  { id: '3+0', label: '3 min', category: 'blitz', baseSeconds: 180, incrementSeconds: 0 },
  { id: '3+2', label: '3 | 2', category: 'blitz', baseSeconds: 180, incrementSeconds: 2 },
  { id: '5+0', label: '5 min', category: 'blitz', baseSeconds: 300, incrementSeconds: 0 },
  { id: '10+0', label: '10 min', category: 'rapid', baseSeconds: 600, incrementSeconds: 0 },
  { id: '15+10', label: '15 | 10', category: 'rapid', baseSeconds: 900, incrementSeconds: 10 },
];

export interface BoardTheme {
  id: BoardThemeId;
  name: string;
  light: string;
  dark: string;
  highlight: string;
  selected: string;
  check: string;
  frame: string;
  frameRim: string;
  slabSide: string;
  coordLight: string;
  coordDark: string;
}

export const BOARD_THEMES: Record<BoardThemeId, BoardTheme> = {
  chesscom: {
    id: 'chesscom',
    name: 'Chess.com Green',
    light: '#EEEED2',
    dark: '#769656',
    highlight: 'rgba(246, 246, 105, 0.58)',
    selected: 'rgba(186, 202, 43, 0.78)',
    check: 'rgba(239, 68, 68, 0.75)',
    frame: '#3B4C2B',
    frameRim: '#BFA15F',
    slabSide: '#232E19',
    coordLight: '#769656',
    coordDark: '#EEEED2',
  },
  bw: {
    id: 'bw',
    name: 'Black & White',
    light: '#F3F4F6',
    dark: '#374151',
    highlight: 'rgba(250, 204, 21, 0.45)',
    selected: 'rgba(56, 189, 248, 0.55)',
    check: 'rgba(239, 68, 68, 0.75)',
    frame: '#1F2937',
    frameRim: '#D1D5DB',
    slabSide: '#0F172A',
    coordLight: '#374151',
    coordDark: '#F3F4F6',
  },
  walnut: {
    id: 'walnut',
    name: 'Royal Walnut',
    light: '#EAD3B1',
    dark: '#8C5832',
    highlight: 'rgba(253, 224, 71, 0.48)',
    selected: 'rgba(217, 119, 6, 0.58)',
    check: 'rgba(220, 38, 38, 0.75)',
    frame: '#5C371C',
    frameRim: '#D4AF37',
    slabSide: '#321B0B',
    coordLight: '#8C5832',
    coordDark: '#EAD3B1',
  },
  ocean: {
    id: 'ocean',
    name: 'Ocean Slate',
    light: '#DEE3E6',
    dark: '#4B7399',
    highlight: 'rgba(125, 211, 252, 0.55)',
    selected: 'rgba(56, 189, 248, 0.65)',
    check: 'rgba(239, 68, 68, 0.75)',
    frame: '#2D4863',
    frameRim: '#93C5FD',
    slabSide: '#182838',
    coordLight: '#4B7399',
    coordDark: '#DEE3E6',
  },
  emerald: {
    id: 'emerald',
    name: 'Emerald Crystal',
    light: '#E3F2EC',
    dark: '#2D6A5B',
    highlight: 'rgba(167, 243, 208, 0.55)',
    selected: 'rgba(16, 185, 129, 0.65)',
    check: 'rgba(239, 68, 68, 0.75)',
    frame: '#1B4339',
    frameRim: '#EAB308',
    slabSide: '#0E2620',
    coordLight: '#2D6A5B',
    coordDark: '#E3F2EC',
  },
};

export const PIECE_STYLES: { id: PieceStyleId; name: string; description: string }[] = [
  { id: 'wooden_glass', name: 'Crystal Glass', description: 'Faceted diamond & sapphire glass over carved wood base' },
  { id: 'pure_wood', name: 'Royal Wooden', description: 'Handcrafted Maple & Rosewood lathe rings' },
  { id: 'classic', name: 'Neo Staunton', description: 'Tournament fan-favorite clean modern Staunton' },
];

export const CLASSIFICATION_META: Record<
  string,
  { symbol: string; color: string; bg: string }
> = {
  Brilliant: { symbol: '!!', color: '#22D3EE', bg: 'rgba(34, 211, 238, 0.18)' },
  Great: { symbol: '!', color: '#60A5FA', bg: 'rgba(96, 165, 250, 0.18)' },
  Best: { symbol: '★', color: '#4ADE80', bg: 'rgba(74, 222, 128, 0.18)' },
  Book: { symbol: '📖', color: '#D4A373', bg: 'rgba(212, 163, 115, 0.18)' },
  Good: { symbol: '✓', color: '#A3E635', bg: 'rgba(163, 230, 53, 0.18)' },
  Inaccuracy: { symbol: '?!', color: '#FACC15', bg: 'rgba(250, 204, 21, 0.18)' },
  Mistake: { symbol: '?', color: '#FB923C', bg: 'rgba(251, 146, 60, 0.18)' },
  Blunder: { symbol: '??', color: '#F87171', bg: 'rgba(248, 113, 113, 0.18)' },
};

export function createInitialStats(startingElo: number): UserStats {
  const mk = () => ({
    games: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    rating: startingElo,
    peakRating: startingElo,
  });
  return {
    totalGames: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    currentStreak: 0,
    bestStreak: 0,
    brilliantCount: 0,
    avgAccuracy: 0,
    puzzlesSolved: 0,
    puzzleBestStreak: 0,
    byMode: {
      bullet: mk(),
      blitz: mk(),
      rapid: mk(),
      bot: mk(),
    },
  };
}

export function getSkillTierForElo(elo: number): SkillTier {
  let chosen = SKILL_TIERS[0];
  for (const t of SKILL_TIERS) {
    if (elo >= t.elo) chosen = t;
  }
  return chosen;
}

export function getBotLabelForElo(elo: number): string {
  if (elo < 300) return 'Beginner Bot';
  if (elo < 550) return 'Novice Bot';
  if (elo < 900) return 'Intermediate Bot';
  if (elo < 1300) return 'Club Bot';
  if (elo < 1700) return 'Expert Bot';
  if (elo < 2100) return 'CM Bot';
  if (elo < 2500) return 'Master Bot';
  if (elo < 2850) return 'IM Bot';
  return 'Grandmaster Bot';
}
