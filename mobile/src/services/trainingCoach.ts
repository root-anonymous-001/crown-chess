import { MatchRecord } from '../types/chess';

export interface PersonalTrainingReport {
  gamesScanned: number;
  avgAccuracy: number;
  weakestArea: string;
  coachAdviceHinglish: string;
  recommendedTrainerElo: number;
}

export function buildPersonalTrainingReport(
  matches: MatchRecord[],
  currentElo: number
): PersonalTrainingReport {
  if (!matches || matches.length === 0) {
    return {
      gamesScanned: 0,
      avgAccuracy: 0,
      weakestArea: 'Opening Center & Development',
      coachAdviceHinglish:
        'Abhi apna pehla match khelo! Har game ke baad AI tumhari galtiyan yaad rakh ke personalized training plan banayega.',
      recommendedTrainerElo: Math.max(400, Math.min(2600, currentElo + 150)),
    };
  }

  const sample = matches.slice(0, 12);
  let accSum = 0;
  let blunderSum = 0;
  let mistakeSum = 0;
  let openingMistakes = 0;
  let hangingPieces = 0;
  let wins = 0;

  for (const m of sample) {
    const myAcc = m.playerColor === 'w' ? m.whiteAccuracy : m.blackAccuracy;
    accSum += myAcc || 55;
    if (m.result === 'win') wins++;
    const side = m.playerColor;
    for (const mv of m.analyzedMoves || []) {
      if (mv.turn !== side) continue;
      if (mv.classification === 'Blunder') blunderSum++;
      if (mv.classification === 'Mistake') mistakeSum++;
      if (mv.ply <= 12 && (mv.classification === 'Blunder' || mv.classification === 'Mistake')) {
        openingMistakes++;
      }
      if ((mv.motifs || []).some((mt) => mt.toLowerCase().includes('undefended'))) {
        hangingPieces++;
      }
    }
  }

  const avgAccuracy = Math.round(accSum / sample.length);
  const winRate = wins / sample.length;

  let weakestArea = 'Middlegame Tactical Vision';
  let coachAdviceHinglish =
    `Pichle ${sample.length} games me avg accuracy ${avgAccuracy}% rahi. Har move ke baad opponent ke Checks, Captures, Threats scan karo—seedha +200 Elo jump milega!`;

  if (hangingPieces >= 2) {
    weakestArea = 'Leaving Pieces Undefended';
    coachAdviceHinglish =
      `Trainer Alert: Pichle ${sample.length} games me ${hangingPieces} baar tune mohre bina support ke chhode hain. Move chalne se pehle check kar ki tera piece defended hai ya nahi!`;
  } else if (openingMistakes >= 2) {
    weakestArea = 'Opening Theory & Center Control';
    coachAdviceHinglish =
      `Trainer Alert: Early moves (ply 1–12) me ${openingMistakes} galtiyan pakdi gayi hain. Center pawns + Knights pehle nikalo aur jaldi Castle karo!`;
  } else if (blunderSum >= 3) {
    weakestArea = 'Blunder Prevention Under Pressure';
    coachAdviceHinglish =
      `Pichle ${sample.length} matches me ${blunderSum} blunders aur ${mistakeSum} mistakes track hui hain. Puzzles mode me Roz 5 GM combinations solve karo!`;
  }

  const recommendedTrainerElo = Math.max(
    400,
    Math.min(3000, Math.round((currentElo + (winRate >= 0.65 ? 250 : 100)) / 50) * 50)
  );

  return {
    gamesScanned: sample.length,
    avgAccuracy,
    weakestArea,
    coachAdviceHinglish,
    recommendedTrainerElo,
  };
}
