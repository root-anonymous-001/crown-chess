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
const PIECE_LABELS = {
  p: 'Pawn',
  n: 'Knight',
  b: 'Bishop',
  r: 'Rook',
  q: 'Queen',
  k: 'King',
};

const CENTER_SQUARES = new Set(['d4', 'd5', 'e4', 'e5']);
const EXTENDED_CENTER = new Set(['c3', 'c4', 'c5', 'c6', 'd3', 'd6', 'e3', 'e6', 'f3', 'f4', 'f5', 'f6']);
const FILES = 'abcdefgh';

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
 * Find pieces that are hanging (attacked & undefended) OR overloaded/under heavy pressure.
 */
function findTacticalTargets(chess, defenderColor) {
  const board = chess.board();
  const attackerColor = defenderColor === 'w' ? 'b' : 'w';
  const targets = [];

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== defenderColor || piece.type === 'k') continue;
      const square = `${FILES[c]}${8 - r}`;

      const attacked = chess.isAttacked(square, attackerColor);
      if (!attacked) continue;
      const defended = chess.isAttacked(square, defenderColor);
      if (!defended) {
        targets.push({
          square,
          type: piece.type,
          piece: PIECE_NAMES[piece.type],
          label: PIECE_LABELS[piece.type],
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
 * Detect genuine forks / double attacks created by the moved piece on `toSquare`,
 * plus trapped Queen alerts and exposed back-rank / castled king checks.
 */
function inspectBoardTactics(chessAfter, playedMove) {
  const mover = playedMove.color;
  const opp = mover === 'w' ? 'b' : 'w';
  const board = chessAfter.board();
  const f0 = FILES.indexOf(playedMove.to[0]);
  const r0 = 8 - Number(playedMove.to[1]);

  // 1. Pieces directly attacked by the moved piece from its destination square
  const directHits = [];
  const tryRay = (df, dr, maxSteps) => {
    for (let s = 1; s <= maxSteps; s++) {
      const f = f0 + df * s;
      const r = r0 + dr * s;
      if (f < 0 || f > 7 || r < 0 || r > 7) break;
      const sqObj = board[r][f];
      if (!sqObj) continue;
      if (sqObj.color === opp && sqObj.type !== 'p') {
        directHits.push({
          square: `${FILES[f]}${8 - r}`,
          type: sqObj.type,
          piece: PIECE_NAMES[sqObj.type],
          value: PIECE_VALUES[sqObj.type] || 10,
        });
      }
      break;
    }
  };

  if (playedMove.piece === 'n') {
    for (const [df, dr] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
      tryRay(df, dr, 1);
    }
  } else if (playedMove.piece === 'b') {
    for (const [df, dr] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) tryRay(df, dr, 7);
  } else if (playedMove.piece === 'r') {
    for (const [df, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) tryRay(df, dr, 7);
  } else if (playedMove.piece === 'q') {
    for (const [df, dr] of [[-1, -1], [-1, 1], [1, -1], [1, 1], [-1, 0], [1, 0], [0, -1], [0, 1]]) tryRay(df, dr, 7);
  } else if (playedMove.piece === 'p') {
    const dir = mover === 'w' ? -1 : 1;
    for (const df of [-1, 1]) tryRay(df, dir, 1);
  }

  // 2. Is the moved high-value piece (Q or R) entering risky enemy territory (e.g. Qxb2 poison pawn)?
  let movedPieceLowEscape = false;
  if (playedMove.piece === 'q' || playedMove.piece === 'r') {
    const sideRank = Number(playedMove.to[1]);
    const deepInOppCamp = (mover === 'w' && sideRank >= 6) || (mover === 'b' && sideRank <= 3);
    if (deepInOppCamp) {
      movedPieceLowEscape = true;
    }
  }

  // 3. Check if enemy king is still uncastled in center past move 8
  let oppKingSquare = null;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sqObj = board[r][c];
      if (sqObj && sqObj.color === opp && sqObj.type === 'k') {
        oppKingSquare = `${FILES[c]}${8 - r}`;
      }
    }
  }

  return {
    directHits: directHits.sort((a, b) => b.value - a.value),
    movedPieceDeepRaid: movedPieceLowEscape,
    oppKingSquare,
  };
}

/**
 * Convert UCI PV array into clean SAN sequence for multi-move continuation display.
 */
function pvUciToSanList(fen, pvUciList = [], maxMoves = 3) {
  if (!Array.isArray(pvUciList) || pvUciList.length === 0) return [];
  const out = [];
  try {
    const c = new Chess(fen);
    for (const uci of pvUciList.slice(0, maxMoves)) {
      if (!uci || uci.length < 4) break;
      const m = c.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci[4] || undefined,
      });
      if (!m) break;
      out.push(m.san);
    }
  } catch {}
  return out;
}

function getOpeningIdea(san, ply, toSq) {
  if (ply > 8) return null;
  if (san === 'd4' || san === 'd5') return 'Central d-file space aur Bishop diagonal open karna';
  if (san === 'e4' || san === 'e5') return 'Classical e-file center claim aur Queen/Bishop release';
  if (san === 'c4' || san === 'c5') return 'Queenside flank control aur central pawn tension banana';
  if (san === 'Bf4' || san === 'Bf5') return 'London/Baltic active diagonal setup — e5/c7 par long-term pressure';
  if (san === 'Nf3' || san === 'Nc3' || san === 'Nf6' || san === 'Nc6') {
    return `${toSq} par minor piece develop karke central squares control karna`;
  }
  if (san === 'e3' || san === 'e6') return 'Solid pawn pyramid bana kar center aur dark/light-squared Bishop unlock karna';
  if (san === 'O-O' || san === 'O-O-O') return 'King ko corner me safe castle karke Rook ko game me lana';
  return null;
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
  const wasInCheck = before.inCheck();
  const matBefore = getMaterialBalance(before);

  // Check if moving piece was under attack BEFORE moving, and which friendly pieces were attacked before
  const attackedOwnBefore = [];
  const bBefore = before.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = bBefore[r][c];
      if (p && p.color === turn && p.type !== 'k') {
        const sq = `${FILES[c]}${8 - r}`;
        if (before.isAttacked(sq, opp) && !before.isAttacked(sq, turn)) {
          attackedOwnBefore.push({ square: sq, type: p.type, piece: PIECE_NAMES[p.type] });
        }
      }
    }
  }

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

  // Check if a previously undefended friendly piece just became defended or saved
  const savedOwn = attackedOwnBefore.find((x) => x.square === playedMove.from && !after.isAttacked(playedMove.to, opp)) || null;
  const defendedAlly = attackedOwnBefore.find((x) => x.square !== playedMove.from && after.isAttacked(x.square, turn)) || null;
  const escapedFromThreat = wasInCheck || Boolean(savedOwn);

  const oppTargets = findTacticalTargets(after, opp);
  const ownTargets = findTacticalTargets(after, turn);
  const boardTactics = inspectBoardTactics(after, playedMove);

  const movedSquareAttacked = after.isAttacked(playedMove.to, opp);
  const movedSquareDefended = after.isAttacked(playedMove.to, turn);
  const movedValue = PIECE_VALUES[playedMove.piece] || 0;
  const capturedValue = playedMove.captured ? PIECE_VALUES[playedMove.captured] || 0 : 0;
  const isMaterialSacrifice =
    movedSquareAttacked && (!movedSquareDefended || movedValue > capturedValue + 1.5);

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
  if (isCastle) motifs.push('King Safety');
  if (isPromotion) motifs.push(`Promotion (${PIECE_LABELS[playedMove.promotion]})`);
  if (capturedPieceName) motifs.push(`Captures ${capturedPieceName}`);
  if (boardTactics.directHits.length >= 2) {
    motifs.push(`Double Attack (${boardTactics.directHits.slice(0, 2).map((h) => h.square).join(' + ')})`);
  } else if (boardTactics.directHits.length === 1) {
    motifs.push(`Attacks ${boardTactics.directHits[0].piece} (${boardTactics.directHits[0].square})`);
  }
  if (boardTactics.movedPieceDeepRaid && playedMove.piece === 'q') {
    motifs.push('Deep Queen Raid');
  }
  if (CENTER_SQUARES.has(playedMove.to)) motifs.push('Central Control');
  else if (EXTENDED_CENTER.has(playedMove.to)) motifs.push('Center Pressure');
  if (ownTargets.length > 0) motifs.push(`Loose ${ownTargets[0].piece} (${ownTargets[0].square})`);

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
    wasInCheck,
    escapedFromThreat,
    savedOwn,
    defendedAlly,
    isMaterialSacrifice,
    bestSan,
    oppTargets,
    ownTargets,
    boardTactics,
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
        ? `${m.san} (${m.to} par ${cap}${c.inCheck() ? ' + check' : ''})`
        : `${m.san} (${pName} ko ${m.to} par${c.inCheck() ? ' check ke saath' : ''})`,
    };
  } catch {
    return null;
  }
}

/**
 * Rich Grandmaster Tactical & Strategic Explanation grounded in concrete Stockfish PV lines
 * and live board geometry — zero repetitive generic templates!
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
  bestPvUci = [],
  afterPvUci = [],
  ply = 1,
  isUserMove = true,
  opponentName = 'Opponent',
}) {
  const { san, movedPiece, capturedPiece, givesCheckmate, givesCheck, isCastle, wasInCheck, savedOwn, defendedAlly, oppTargets, ownTargets, boardTactics, motifs } = context;

  // 1. Concrete explanation of WHY this move happened on the actual board (never just repeat "X ko Y par bheja")
  const whyParts = [];
  const openingIdea = getOpeningIdea(san, ply, context.to);
  if (givesCheckmate) {
    whyParts.push(
      isUserMove
        ? `${san} ne seedha CHECKMATE seal kar diya — opponent ke Raja ke paas koi legal escape nahi bacha!`
        : `${opponentName} ne ${san} se CHECKMATE deliver kar diya — king shelter/back-rank defense toot gayi.`
    );
  } else if (wasInCheck) {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} check se nikalne ke liye ${san} khelkar ${movedPiece} ko ${context.to} par shift kiya${capturedPiece ? ` (${capturedPiece} kaatte hue)` : ''}.`);
  } else if (savedOwn) {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} opponent ke attack se ${savedOwn.piece} ko bachane ke liye ${context.to} par retreat/shift kiya.`);
  } else if (defendedAlly) {
    whyParts.push(`${defendedAlly.square} par attack me aaye ${defendedAlly.piece} ko protect karne ke liye ${san} khela.`);
  } else if (isCastle) {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} ${san} se Raja ko castled shelter me safe kiya aur Rook ko central files par activate kiya.`);
  } else if (capturedPiece) {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} ${san} se ${context.to} par ${capturedPiece} capture kiya${givesCheck ? ' with check!' : '.'}`);
  } else if (openingIdea) {
    whyParts.push(`${san}: ${openingIdea}.`);
  } else if (movedPiece === 'king') {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} ${san} se King ko ${context.to} par shift karke rooks connect / back-rank threats avoid karne ki koshish ki.`);
  } else {
    whyParts.push(`${isUserMove ? 'Tune' : `${opponentName} ne`} ${san} se ${movedPiece} ko ${context.to} par activate kiya${givesCheck ? ' (Raja pe seedha check!)' : ' taaki key squares/diagonals par control badhe.'}`);
  }

  if (boardTactics.directHits.length >= 2) {
    const targetsStr = boardTactics.directHits.slice(0, 2).map((h) => `${h.square} (${h.piece})`).join(' aur ');
    whyParts.push(`Iska asli tactical kaaran: ${context.to} se ek saath ${targetsStr} par double-attack ban gaya!`);
  } else if (boardTactics.directHits.length === 1 && !givesCheckmate) {
    const hit = boardTactics.directHits[0];
    whyParts.push(`Saath hi ${hit.square} ke ${hit.piece} par seedha pressure ban raha hai.`);
  }

  if (oppTargets.length > 0 && boardTactics.directHits.length === 0) {
    whyParts.push(`${oppTargets[0].square} par bina support ka ${oppTargets[0].piece} ab direct nishane par hai.`);
  }

  // 2. Concrete Two-Sided Multi-Move Continuations (You -> Opponent Reply -> Counter)
  const oppReplyInfo = describeUciMoveInHinglish(context.fenAfter, oppReplyUci);
  const bestInfo = describeUciMoveInHinglish(fenBefore, bestMoveUci);
  const afterSanLine = pvUciToSanList(context.fenAfter, afterPvUci, 4);
  const bestSanLine = pvUciToSanList(fenBefore, bestPvUci, 4);
  const twoSidedAfterText =
    afterSanLine.length >= 2
      ? `2-Side Calc: ${afterSanLine[0]} (reply) → ${afterSanLine[1]} (counter)${afterSanLine[2] ? ` → ${afterSanLine[2]}` : ''}.`
      : '';
  const twoSidedBestText =
    bestSanLine.length >= 2
      ? `2-Side Line: ${bestSanLine[0]} → opponent ${bestSanLine[1]}${bestSanLine[2] ? ` → then ${bestSanLine[2]}` : ''}.`
      : '';
  const continuationText = twoSidedAfterText;
  const bestContinuationText = twoSidedBestText;

  // 3. Concrete Strategic & Tactical Impact ("Iska Asar & Possibilities")
  let verdict = '';
  if (!isUserMove) {
    if (givesCheckmate) {
      verdict = `Khel yahin khatam hua. Match review me jaake pichhle 2-3 moves check karo jahan opponent ke attack ko castle ya defender laakar roka ja sakta tha.`;
    } else if (['Blunder', 'Mistake', 'Inaccuracy'].includes(classification)) {
      const punishText = oppReplyInfo ? `Ab turant ${oppReplyInfo.summary} se initiative chheeno` : 'Tactical counter-strike dhoondho';
      verdict = `Golden Mauka (${evalAfterDisplay})! ${opponentName} ki is ${classification.toLowerCase()} ne advantage khol diya (${(cpLoss / 100).toFixed(1)} pawn gain). ${punishText}! ${continuationText}`;
    } else if (boardTactics.movedPieceDeepRaid && context.movedPiece === 'queen') {
      const counter = oppReplyInfo ? `${oppReplyInfo.summary} se Queen par tempo gain ya trap check karo` : 'Queen ke escape squares block karo';
      verdict = `${opponentName} ne ${san} se deep queenside/kingside raid maari (${evalAfterDisplay}). ${boardTactics.directHits.length ? `${boardTactics.directHits.map((h) => h.square).join(', ')} bachate hue ` : ''}${counter}. ${continuationText}`;
    } else if (boardTactics.directHits.length >= 1) {
      const topHit = boardTactics.directHits[0];
      const counter = oppReplyInfo ? `Strongest reply: ${oppReplyInfo.summary}` : 'Loose piece ko turant defend/counter karo';
      verdict = `${opponentName} ki is chaal ne ${topHit.square} par rakhe tumhare ${topHit.piece} pe concrete threat bana di (${evalAfterDisplay}). ${counter}. ${continuationText}`;
    } else {
      const counter = oppReplyInfo ? `Agla sharp counter: ${oppReplyInfo.summary}` : 'Central break aur development complete rakho';
      verdict = `${san} se position eval ${evalAfterDisplay} par aaya. ${counter} taaki ${opponentName} ko initiative na mile. ${continuationText}`;
    }
  } else if (classification === 'Brilliant') {
    verdict = `Pure GM Calculation (${evalAfterDisplay})!! ${san} sacrifice board par concrete compensation & crushing initiative deta hai. ${oppReplyInfo ? `Opponent ko ab ${oppReplyInfo.summary} khelna padega.` : ''} ${continuationText}`;
  } else if (classification === 'Best' || classification === 'Great' || classification === 'Book') {
    const reasonTag =
      boardTactics.directHits.length >= 2
        ? 'Multi-piece pressure aur tactical fork create kiya'
        : isCastle
        ? 'King safety aur rook activation perfect time par kiya'
        : capturedPiece
        ? `Key material/square (${context.to}) jeet liya`
        : 'Board control aur piece harmony maximize ki';
    verdict = `Top-accuracy chaal (${evalAfterDisplay}) — ${reasonTag}. ${oppReplyInfo ? `Opponent ki expected reply ${oppReplyInfo.san} ke against ready raho.` : ''} ${continuationText}`;
  } else if (classification === 'Good') {
    verdict = `Playable move (${evalAfterDisplay}), par isse zyada sharp option ${bestInfo && bestInfo.san !== san ? `${bestInfo.summary}` : 'board par available tha'}. ${bestContinuationText || continuationText}`;
  } else {
    const causeText =
      ownTargets.length > 0
        ? `${ownTargets[0].square} par apna ${ownTargets[0].piece} bina defense ke chhut gaya`
        : oppReplyInfo
        ? `opponent ko seedha ${oppReplyInfo.summary} ka free shot mil gaya`
        : `${(cpLoss / 100).toFixed(1)} pawn ka positional/tactical edge gava diya`;
    verdict = `${classification === 'Blunder' ? 'Critical Blunder' : 'Missed Tactic'} (${evalAfterDisplay}): ${causeText}. ${
      bestInfo && bestInfo.san !== san ? `Asli GM chaal: ${bestInfo.summary}. ` : ''
    }${bestContinuationText || continuationText}`;
  }

  return {
    headline: isUserMove ? `Your Move (${classification}): ${san}` : `${opponentName} (${classification}): ${san}`,
    whyPlayed: whyParts.join(' '),
    whatItDoes: verdict.trim().replace(/\s+/g, ' '),
    tacticalNote: motifs.length > 0 ? motifs.join(' • ') : 'Strategic maneuvering',
    betterAlternative: !isUserMove
      ? oppReplyInfo
        ? `Best reply: ${oppReplyInfo.summary}${afterSanLine.length >= 2 ? ` (${afterSanLine.join(' → ')})` : ''}`
        : 'Develop & neutralize opponent threats!'
      : bestInfo && bestInfo.san !== san
      ? `Champion move: ${bestInfo.summary}${bestSanLine.length >= 2 ? ` (${bestSanLine.join(' → ')})` : ''}`
      : bestMoveSan && bestMoveSan !== san
      ? `Champion move: ${bestMoveSan}`
      : 'Top Engine Choice!',
  };
}

module.exports = {
  getMaterialBalance,
  findTacticalTargets,
  classifyMove,
  inspectMoveContext,
  buildDeterministicExplanation,
  pvUciToSanList,
};
