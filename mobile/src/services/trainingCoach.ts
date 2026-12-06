import { Chess, Square } from 'chess.js';
import { MatchRecord } from '../types/chess';
import { evaluateStaticCp } from './localChessEngine';

export interface PersonalTrainingReport {
  gamesScanned: number;
  avgAccuracy: number;
  weakestArea: string;
  coachAdviceHinglish: string;
  recommendedTrainerElo: number;
}

export interface JohnyCoachFeedback {
  tone: 'danger' | 'warning' | 'good';
  title: string;
  message: string;
  shouldPauseForUndo: boolean;
}

const PIECE_WORDS: Record<string, string> = {
  q: 'Queen',
  r: 'Rook',
  b: 'Bishop',
  n: 'Knight',
  p: 'Pawn',
};

/**
 * Chess.com Coach David style Socratic evaluator ("Johny the GM"):
 * Spots heavy tactical mistakes/hanging Queens or Rooks and asks indirect Hinglish
 * questions so the user discovers the threat themselves instead of being spoon-fed.
 */
export function evaluateJohnyTrainerMove(
  fenBefore: string,
  moveSan: string,
  fenAfter: string,
  playerColor: 'w' | 'b'
): JohnyCoachFeedback | null {
  try {
    const before = new Chess(fenBefore);
    const after = new Chess(fenAfter);
    const oppColor: 'w' | 'b' = playerColor === 'w' ? 'b' : 'w';
    const sign = playerColor === 'w' ? 1 : -1;

    if (after.isCheckmate()) {
      return {
        tone: 'good',
        title: 'Johny the GM • Checkmate!',
        message: 'Bawaal finish! Seedha Grandmaster-level calculation!',
        shouldPauseForUndo: false,
      };
    }

    // 1. Check if opponent now has an immediate Mate-in-1!
    const oppMoves = after.moves({ verbose: true });
    const oppHasMate = oppMoves.some((m) => m.san.includes('#'));
    if (oppHasMate) {
      return {
        tone: 'danger',
        title: 'Johny the GM • Ruko Zara!',
        message:
          'Ek minute socho—kya yahan tumhare King par koi seedha checkmate threat toh nahi khul gaya? Apna defense dobara check karo!',
        shouldPauseForUndo: true,
      };
    }

    // 2. Check if a major/minor piece of ours (Queen, Rook, Bishop, Knight) is hanging or attacked favorably!
    const board = after.board();
    const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];
    const VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };

    // Simulate opponent's strongest immediate capture
    let worstCaptureLoss = 0;
    let threatenedPieceType = '';
    for (const om of oppMoves) {
      if (!om.captured) continue;
      after.move(om);
      const valAfterCapture = evaluateStaticCp(after) * sign;
      // Check best recapture
      const recaps = after.moves({ verbose: true }).filter((rm) => rm.to === om.to);
      let bestAfterRecap = valAfterCapture;
      for (const rm of recaps) {
        after.move(rm);
        const rv = evaluateStaticCp(after) * sign;
        after.undo();
        if (rv > bestAfterRecap) bestAfterRecap = rv;
      }
      after.undo();

      const beforeMat = evaluateStaticCp(before) * sign;
      const drop = beforeMat - bestAfterRecap;
      if (drop > worstCaptureLoss && VAL[om.captured] >= 300) {
        worstCaptureLoss = drop;
        threatenedPieceType = om.captured;
      }
    }

    // Check if our Queen specifically is sitting under attack without sufficient protection
    let queenInDanger = false;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const sq = board[r][c];
        if (sq && sq.color === playerColor && sq.type === 'q') {
          const sqName = `${FILES[c]}${RANKS[r]}` as Square;
          if (after.isAttacked(sqName, oppColor)) {
            queenInDanger = true;
          }
        }
      }
    }

    if (worstCaptureLoss >= 220) {
      const targetWord = threatenedPieceType === 'q' || queenInDanger
        ? 'Queen'
        : PIECE_WORDS[threatenedPieceType] || 'important piece';
      return {
        tone: 'danger',
        title: 'Johny the GM • Khatra Alert!',
        message:
          targetWord === 'Queen'
            ? 'Arre ruko! Kya kahin yahan tumhari Queen par koi khatra toh nahi mandra raha? Ek baar saare opponent attacks check karo!'
            : `Wait a second! Kya ${moveSan} ke baad tumhare kisi ${targetWord} par heavy loss ka khatra toh nahi ban raha? Square dobara dekho!`,
        shouldPauseForUndo: true,
      };
    }

    // 3. Evaluate sudden eval collapse (missed tactic / big blunder)
    const beforeCp = evaluateStaticCp(before) * sign;
    const afterCp = evaluateStaticCp(after) * sign;
    if (beforeCp - afterCp >= 180) {
      return {
        tone: 'warning',
        title: 'Johny the GM • Rethink?',
        message:
          'Hmm… Johny ko lag raha hai is move se tumhara advantage haath se ja sakta hai. Kya koi aur active ya safer chaal dikh rahi hai?',
        shouldPauseForUndo: true,
      };
    }

    if (after.inCheck() || afterCp - beforeCp >= 90) {
      return {
        tone: 'good',
        title: 'Johny the GM • Zabardast!',
        message: 'Shabash! Bilkul Magnus/Gukesh style sharp pressure banaya hai!',
        shouldPauseForUndo: false,
      };
    }

    return null;
  } catch {
    return null;
  }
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
        'Main Johny the GM hoon! Chalo live practice game khelte hain—jahan heavy blunder ya Queen pe khatra aayega, main turant hint deke alert karunga!',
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
    `Johny Report: Pichle ${sample.length} games me avg accuracy ${avgAccuracy}% rahi. Live Trainer match me main har heavy mistake par tumhe khud sochne ka mauka dunga!`;

  if (hangingPieces >= 2) {
    weakestArea = 'Leaving Pieces Undefended';
    coachAdviceHinglish =
      `Johny Alert: Pichle ${sample.length} games me ${hangingPieces} baar mohre loose chhode hain. Practice match me Queen/Piece safety par full focus rakhna!`;
  } else if (openingMistakes >= 2) {
    weakestArea = 'Opening Theory & Center Control';
    coachAdviceHinglish =
      `Johny Alert: Early moves me ${openingMistakes} galtiyan pakdi gayi hain. Knights/Bishops jaldi nikalo aur Raja safe karo!`;
  } else if (blunderSum >= 3) {
    weakestArea = 'Blunder Prevention Under Pressure';
    coachAdviceHinglish =
      `Pichle ${sample.length} matches me ${blunderSum} blunders aur ${mistakeSum} mistakes track hui hain. Johny ke saath slow calculate karke khelo!`;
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
