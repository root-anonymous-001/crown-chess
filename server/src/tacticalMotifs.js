const { Chess } = require('chess.js');

const PIECE_VALUES = { p: 1, n: 3, b: 3.25, r: 5, q: 9, k: 0 };
const PIECE_NAMES = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const CENTER_SQUARES = new Set(['d4', 'd5', 'e4', 'e5']);
const EXTENDED_CENTER = new Set(['c3', 'c4', 'c5', 'c6', 'd3', 'd6', 'e3', 'e6', 'f3', 'f4', 'f5', 'f6']);

/**
 * Compute total material for both sides on a Chess instance.
 */
function getMaterialBalance(chess) {
  const board = chess.board();
  let white = 0;
  let black = 0;
  for (const row of board) {
    for (const sq of row) {
      if (!sq) continue;
      const val = PIECE_VALUES[sq.type] || 0;
      if (sq.color === 'w') white += val;
      else black += val;
    }
  }
  return { white, black, diff: Number((white - black).toFixed(2)) };
}

/**
 * Find pieces that are attacked and undefended (or attacked by a lower-value piece).
 */
function findTacticalTargets(chess, defenderColor) {
  const board = chess.board();
  const attackerColor = defenderColor === 'w' ? 'b' : 'w';
  const targets = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== defenderColor || piece.type === 'k') continue;
      const file = 'abcdefgh'[c];
      const rank = String(8 - r);
      const square = `${file}${rank}`;

      const attacked = chess.isAttacked(square, attackerColor);
      if (!attacked) continue;
      const defended = chess.isAttacked(square, defenderColor);
      if (!defended) {
        targets.push({
          square,
          piece: PIECE_NAMES[piece.type],
          value: PIECE_VALUES[piece.type],
          status: 'hanging',
        });
      }
    }
  }

  targets.sort((a, b) => b.value - a.value);
  return targets;
}

/**
 * Classify a move into Chess.com-style categories based on centipawn loss,
 * sacrifice detection, and checkmate/tactical impact.
 */
function classifyMove({
  cpLoss,
  playedUci,
  bestUci,
  isSacrifice = false,
  givesMate = false,
  isOnlyGoodMove = false,
  ply = 1,
  evalAfterMover = 0,
}) {
  if (givesMate && cpLoss <= 25) {
    return isSacrifice ? 'Brilliant' : 'Best';
  }
  if (ply <= 8 && cpLoss <= 25) {
    return 'Book';
  }
  if (isSacrifice && cpLoss <= 45 && evalAfterMover >= -50) {
    return 'Brilliant';
  }
  if (playedUci === bestUci || cpLoss <= 12) {
    if (isOnlyGoodMove) return 'Great';
    return 'Best';
  }
  if (cpLoss <= 30) return 'Great';
  if (cpLoss <= 65) return 'Good';
  if (cpLoss <= 130) return 'Inaccuracy';
  if (cpLoss <= 260) return 'Mistake';
  return 'Blunder';
}

/**
 * Analyze tactical details of a move from before-FEN and played move.
 */
function inspectMoveContext(fenBefore, moveSanOrUci, bestUci) {
  const before = new Chess(fenBefore);
  const turn = before.turn();
  const opp = turn === 'w' ? 'b' : 'w';
  const matBefore = getMaterialBalance(before);

  let playedMove = null;
  try {
    if (/^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(moveSanOrUci)) {
      playedMove = before.move({
        from: moveSanOrUci.slice(0, 2),
        to: moveSanOrUci.slice(2, 4),
        promotion: moveSanOrUci[4] || undefined,
      });
    } else {
      playedMove = before.move(moveSanOrUci);
    }
  } catch {
    return null;
  }

  if (!playedMove) return null;

  const after = before;
  const matAfter = getMaterialBalance(after);
  const movedPieceName = PIECE_NAMES[playedMove.piece];
  const capturedPieceName = playedMove.captured ? PIECE_NAMES[playedMove.captured] : null;
  const givesCheck = after.inCheck();
  const givesCheckmate = after.isCheckmate();
  const isCastle = playedMove.flags.includes('k') || playedMove.flags.includes('q');
  const isPromotion = Boolean(playedMove.promotion);

  // Check hanging pieces created or left behind
  const oppTargets = findTacticalTargets(after, opp);
  const ownTargets = findTacticalTargets(after, turn);

  // Check if mover put their own piece en prise (possible sacrifice or blunder)
  const movedSquareAttacked = after.isAttacked(playedMove.to, opp);
  const movedSquareDefended = after.isAttacked(playedMove.to, turn);
  const movedValue = PIECE_VALUES[playedMove.piece] || 0;
  const capturedValue = playedMove.captured ? PIECE_VALUES[playedMove.captured] || 0 : 0;
  const isMaterialSacrifice =
    movedSquareAttacked && (!movedSquareDefended || movedValue > capturedValue + 1.5);

  // Check what the best move would have been
  let bestSan = null;
  if (bestUci && /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(bestUci)) {
    try {
      const testBest = new Chess(fenBefore);
      const bm = testBest.move({
        from: bestUci.slice(0, 2),
        to: bestUci.slice(2, 4),
        promotion: bestUci[4] || undefined,
      });
      if (bm) bestSan = bm.san;
    } catch {
      bestSan = null;
    }
  }

  const motifs = [];
  if (givesCheckmate) motifs.push('Checkmate');
  else if (givesCheck) motifs.push('Check');
  if (isCastle) motifs.push('King Safety & Rook Activation');
  if (isPromotion) motifs.push(`Pawn Promotion to ${PIECE_NAMES[playedMove.promotion]}`);
  if (capturedPieceName) motifs.push(`Captures ${capturedPieceName}`);
  if (CENTER_SQUARES.has(playedMove.to)) motifs.push('Central Control');
  else if (EXTENDED_CENTER.has(playedMove.to)) motifs.push('Extended Center Influence');
  if (oppTargets.length >= 2) motifs.push('Double Attack / Multiple Targets');
  else if (oppTargets.length === 1) motifs.push(`Targets undefended ${oppTargets[0].piece} on ${oppTargets[0].square}`);
  if (ownTargets.length > 0) motifs.push(`Leaves ${ownTargets[0].piece} on ${ownTargets[0].square} undefended`);

  return {
    turn,
    san: playedMove.san,
    uci: `${playedMove.from}${playedMove.to}${playedMove.promotion || ''}`,
    from: playedMove.from,
    to: playedMove.to,
    movedPiece: movedPieceName,
    capturedPiece: capturedPieceName,
    givesCheck,
    givesCheckmate,
    isCastle,
    isPromotion,
    isMaterialSacrifice,
    bestSan,
    oppTargets,
    ownTargets,
    motifs,
    materialDiffBefore: matBefore.diff,
    materialDiffAfter: matAfter.diff,
    fenAfter: after.fen(),
  };
}

function describeUciMoveInHinglish(fen, uci) {
  if (!uci || uci.length < 4) return null;
  try {
    const c = new Chess(fen);
    const m = c.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci[4] || undefined,
    });
    if (!m) return null;
    const pName = PIECE_NAMES[m.piece];
    const cap = m.captured ? `${PIECE_NAMES[m.captured]} capture` : null;
    return {
      san: m.san,
      summary: c.isCheckmate()
        ? `${m.san} se seedha checkmate`
        : cap
        ? `${m.san} se ${m.to} par ${cap}${c.inCheck() ? ' + check' : ''}`
        : `${m.san} (${pName} ko ${m.to} par${c.inCheck() ? ' check ke saath' : ''})`,
    };
  } catch {
    return null;
  }
}

/**
 * Concrete plan-focused fallback explanation using Stockfish PV + opponent's top reply.
 */
function buildDeterministicExplanation({
  context,
  classification,
  cpLoss,
  evalAfterDisplay,
  bestMoveSan,
  bestMoveUci,
  fenBefore,
  oppReplyUci,
  isUserMove = true,
  opponentName = 'Opponent',
}) {
  const { san, movedPiece, capturedPiece, givesCheckmate, givesCheck, isCastle, oppTargets, ownTargets, motifs } = context;

  const whyParts = [];
  if (givesCheckmate) {
    whyParts.push(
      isUserMove
        ? `${san} ne seedha CHECKMATE thok diya—khel khatam!`
        : `${opponentName} ne ${san} se CHECKMATE kar diya—tumhara Raja trap ho gaya!`
    );
  } else if (isCastle) {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} ${san} se Raja safe kiya aur Rook activate kiya.`);
  } else if (capturedPiece) {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} ${san} se ${context.to} par rakha ${capturedPiece} kaat liya${givesCheck ? ' + check!' : '.'}`);
  } else {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} ${san} se ${movedPiece} ko ${context.to} par bheja${givesCheck ? ' (Raja pe seedha check!)' : '.'}`);
  }

  if (oppTargets.length >= 2) {
    whyParts.push(`Ek saath double attack: ${oppTargets.map((t) => `${t.piece} (${t.square})`).join(' aur ')} khatre me!`);
  } else if (oppTargets.length === 1) {
    whyParts.push(`${oppTargets[0].square} par bina support ke ${oppTargets[0].piece} par seedha dabav ban gaya.`);
  }

  const oppReplyInfo = describeUciMoveInHinglish(context.fenAfter, oppReplyUci);
  const bestInfo = describeUciMoveInHinglish(fenBefore, bestMoveUci);

  const oppPlanText = oppReplyInfo
    ? isUserMove
      ? `Opponent ab ${oppReplyInfo.summary} khelne ka plan kar raha hai.`
      : `Tumhare liye agla best plan: ${oppReplyInfo.summary}.`
    : '';

  let verdict = '';
  if (!isUserMove) {
    if (givesCheckmate) {
      verdict = `Defense toot gayi! ${opponentName} ne yahan mate deliver kar diya. Agli baar king safety aur back-rank threats pehle scan karo.`;
    } else if (['Blunder', 'Mistake', 'Inaccuracy'].includes(classification)) {
      verdict = `Mauka mil gaya!! ${opponentName} ne yahan galti ki (${evalAfterDisplay})—Mikhail Tal ki tarah sharp attack se isko punish karo! ${oppPlanText}`;
    } else {
      verdict = `Strong response from ${opponentName} (${evalAfterDisplay}). Magnus Carlsen mindset rakho aur solid defense hold karo. ${oppPlanText}`;
    }
  } else if (classification === 'Brilliant') {
    verdict = `Mikhail Tal style brilliance!! Risk lekar bhi ${san} ne poora board hila diya (${evalAfterDisplay})! ${oppPlanText}`;
  } else if (classification === 'Best' || classification === 'Great' || classification === 'Book') {
    verdict = `Carlsen & Gukesh level accuracy (${evalAfterDisplay})! Sahi plan aur tight prophylaxis. ${oppPlanText}`;
  } else if (classification === 'Good') {
    verdict = `Solid practical chaal (${evalAfterDisplay}). ${oppPlanText} ${
      bestInfo && bestInfo.san !== san ? `Waise ${bestInfo.summary} khelte toh aur maza aata.` : ''
    }`;
  } else {
    const roast =
      classification === 'Blunder'
        ? 'Ruko boss! Yahan heavy calculation slip ho gayi—'
        : 'Chhoti si tactical slip ho gayi—';
    const issue =
      ownTargets.length > 0
        ? `${ownTargets[0].square} par apna ${ownTargets[0].piece} loose chhut gaya`
        : `opponent ko ${(cpLoss / 100).toFixed(1)} pawn ka free edge mil gaya`;
    verdict = `${roast} (${evalAfterDisplay}): ${issue}. ${oppPlanText} ${
      bestInfo && bestInfo.san !== san ? `Champion fix: ${bestInfo.summary} khelna chahiye tha.` : ''
    }`;
  }

  return {
    headline: isUserMove ? `Your Move (${classification}): ${san}` : `${opponentName} (${classification}): ${san}`,
    whyPlayed: whyParts.join(' '),
    whatItDoes: verdict.trim(),
    tacticalNote: motifs.length > 0 ? motifs.join(' • ') : 'Positional maneuvering',
    betterAlternative: !isUserMove
      ? oppReplyInfo
        ? `Your best counter: ${oppReplyInfo.summary}`
        : 'Stay solid & guard threats!'
      : bestInfo && bestInfo.san !== san
      ? `Champion move: ${bestInfo.summary}`
      : bestMoveSan && bestMoveSan !== san
      ? `Champion move: ${bestMoveSan}`
      : 'Top World-Champion chaal!',
  };
}

module.exports = {
  getMaterialBalance,
  findTacticalTargets,
  classifyMove,
  inspectMoveContext,
  buildDeterministicExplanation,
};
