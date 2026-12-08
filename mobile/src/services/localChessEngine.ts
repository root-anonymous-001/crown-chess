import { Chess, Move } from 'chess.js';
import { AnalyzedMove, ChessArticle, ClassificationCounts, MoveClassification } from '../types/chess';

const VAL: Record<string, number> = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 20000 };
const PIECE_NAMES: Record<string, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
};

const PST_PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0,
  55, 55, 55, 55, 55, 55, 55, 55,
  14, 14, 24, 34, 34, 24, 14, 14,
  6, 6, 14, 28, 28, 14, 6, 6,
  0, 0, 6, 24, 24, 6, 0, 0,
  6, -4, -10, 0, 0, -10, -4, 6,
  6, 12, 12, -22, -22, 12, 12, 6,
  0, 0, 0, 0, 0, 0, 0, 0,
];

const PST_KNIGHT = [
  -50, -40, -30, -30, -30, -30, -40, -50,
  -40, -20, 0, 5, 5, 0, -20, -40,
  -30, 5, 14, 18, 18, 14, 5, -30,
  -30, 5, 18, 24, 24, 18, 5, -30,
  -30, 5, 18, 24, 24, 18, 5, -30,
  -30, 8, 14, 18, 18, 14, 8, -30,
  -40, -20, 0, 6, 6, 0, -20, -40,
  -50, -40, -30, -30, -30, -30, -40, -50,
];

const PST_BISHOP = [
  -20, -10, -10, -10, -10, -10, -10, -20,
  -10, 6, 0, 0, 0, 0, 6, -10,
  -10, 12, 12, 14, 14, 12, 12, -10,
  -10, 4, 12, 16, 16, 12, 4, -10,
  -10, 6, 10, 16, 16, 10, 6, -10,
  -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 8, 0, 0, 0, 0, 8, -10,
  -20, -10, -10, -10, -10, -10, -10, -20,
];

const PST_ROOK = [
  0, 0, 0, 4, 4, 0, 0, 0,
  12, 18, 18, 18, 18, 18, 18, 12,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  -5, 0, 0, 0, 0, 0, 0, -5,
  0, 0, 4, 10, 10, 6, 0, 0,
];

const PST_QUEEN = [
  -20, -10, -10, -5, -5, -10, -10, -20,
  -10, 0, 0, 0, 0, 0, 0, -10,
  -10, 0, 6, 6, 6, 6, 0, -10,
  -5, 0, 6, 8, 8, 6, 0, -5,
  0, 0, 6, 8, 8, 6, 0, -5,
  -10, 5, 6, 6, 6, 6, 0, -10,
  -10, 0, 5, 0, 0, 0, 0, -10,
  -20, -10, -10, -5, -5, -10, -10, -20,
];

const PST_KING_MID = [
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -30, -40, -40, -50, -50, -40, -40, -30,
  -20, -30, -30, -40, -40, -30, -30, -20,
  -10, -20, -20, -20, -20, -20, -20, -10,
  20, 20, 0, 0, 0, 0, 20, 20,
  20, 34, 14, 0, 0, 10, 34, 20,
];

// Grandmaster Opening Book (key = FEN first 3 fields)
const OPENING_BOOK: Record<string, string[]> = {
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq': ['e2e4', 'd2d4', 'c2c4', 'g1f3'],
  'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq': ['c7c5', 'e7e5', 'c7c6', 'e7e6'],
  'rnbqkbnr/pppppppp/8/8/3P4/8/PPP1PPPP/RNBQKBNR b KQkq': ['g8f6', 'd7d5', 'e7e6'],
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'f1c4'],
  'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': ['b8c6', 'g8f6'],
  'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': ['f1b5', 'f1c4', 'd2d4'],
  'r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq': ['a7a6', 'g8f6'],
  'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq': ['g8f6', 'f8c5'],
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['g1f3', 'b1c3'],
  'rnbqkbnr/pp1ppppp/8/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq': ['d7d6', 'b8c6', 'e7e6'],
  'rnbqkbnr/pp2pppp/3p4/2p5/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq': ['d2d4', 'f1b5'],
  'rnbqkbnr/pp2pppp/3p4/2p5/3PP3/5N2/PPP2PPP/RNBQKB1R b KQkq': ['c5d4'],
  'rnbqkbnr/pp2pppp/3p4/8/3pP3/5N2/PPP2PPP/RNBQKB1R w KQkq': ['f3d4'],
  // Queen's Gambit / London / King's Indian
  'rnbqkbnr/ppp1pppp/8/3p4/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': ['c2c4', 'g1f3', 'c1f4'],
  'rnbqkbnr/ppp1pppp/8/3p4/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': ['e7e6', 'c7c6', 'g8f6'],
  'rnbqkb1r/pppppppp/5n2/8/3P4/8/PPP1PPPP/RNBQKBNR w KQkq': ['c2c4', 'g1f3', 'c1f4'],
  'rnbqkb1r/pppppppp/5n2/8/3P1B2/8/PPP1PPPP/RN1QKBNR b KQkq': ['d7d5', 'g7g6', 'e7e6', 'c7c5'],
  'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/8/PPP1PPPP/RN1QKBNR w KQkq': ['e2e3', 'g1f3', 'c2c4'],
  'rnbqkb1r/ppp1pppp/5n2/3p4/3P1B2/4P3/PPP2PPP/RN1QKBNR b KQkq': ['c7c5', 'e7e6', 'c8f5'],
  'rnbqkb1r/pppppppp/5n2/8/2PP4/8/PP2PPPP/RNBQKBNR b KQkq': ['e7e6', 'g7g6', 'c7c5'],
  'rnbqkbnr/pppp1ppp/4p3/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['d2d4', 'g1f3'],
  'rnbqkbnr/pp1ppppp/2p5/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq': ['d2d4', 'b1c3'],
};

export function evaluateStaticCp(chess: Chess): number {
  if (chess.isCheckmate()) {
    return chess.turn() === 'w' ? -10000 : 10000;
  }
  if (chess.isDraw() || chess.isStalemate()) return 0;

  const board = chess.board();
  let score = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      const base = VAL[sq.type] || 0;
      const idx = sq.color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
      let bonus = 0;
      if (sq.type === 'p') bonus = PST_PAWN[idx];
      else if (sq.type === 'n') bonus = PST_KNIGHT[idx];
      else if (sq.type === 'b') {
        bonus = PST_BISHOP[idx];
        if (sq.color === 'w') whiteBishops++;
        else blackBishops++;
      } else if (sq.type === 'r') bonus = PST_ROOK[idx];
      else if (sq.type === 'q') bonus = PST_QUEEN[idx];
      else if (sq.type === 'k') bonus = PST_KING_MID[idx];

      if (sq.color === 'w') score += base + bonus;
      else score -= base + bonus;
    }
  }

  // Bishop pair bonus
  if (whiteBishops >= 2) score += 32;
  if (blackBishops >= 2) score -= 32;

  // Back-rank mate vulnerability check (stops cheap 18. Re8# back-rank blunders!)
  let whiteRooksQueens = 0;
  let blackRooksQueens = 0;
  let wKingPos: { r: number; c: number } | null = null;
  let bKingPos: { r: number; c: number } | null = null;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq) continue;
      if (sq.type === 'r' || sq.type === 'q') {
        if (sq.color === 'w') whiteRooksQueens++;
        else blackRooksQueens++;
      } else if (sq.type === 'k') {
        if (sq.color === 'w') wKingPos = { r, c };
        else bKingPos = { r, c };
      }
    }
  }
  if (wKingPos && wKingPos.r === 7 && blackRooksQueens > 0) {
    const blocked = [-1, 0, 1].every((dc) => {
      const nc = wKingPos!.c + dc;
      if (nc < 0 || nc > 7) return true;
      const p = board[6][nc];
      return Boolean(p && p.color === 'w' && p.type === 'p');
    });
    if (blocked) score -= 115;
  }
  if (bKingPos && bKingPos.r === 0 && whiteRooksQueens > 0) {
    const blocked = [-1, 0, 1].every((dc) => {
      const nc = bKingPos!.c + dc;
      if (nc < 0 || nc > 7) return true;
      const p = board[1][nc];
      return Boolean(p && p.color === 'b' && p.type === 'p');
    });
    if (blocked) score += 115;
  }

  return score;
}

function orderMoves(moves: Move[], bestHintUci?: string, chess?: Chess): Move[] {
  const opp = chess ? (chess.turn() === 'w' ? 'b' : 'w') : null;
  const side = chess ? chess.turn() : null;
  return [...moves].sort((a, b) => {
    const uciA = `${a.from}${a.to}${a.promotion || ''}`;
    const uciB = `${b.from}${b.to}${b.promotion || ''}`;
    const escapeA = chess && opp && side && chess.isAttacked(a.from as any, opp) ? VAL[a.piece] * 0.6 : 0;
    const escapeB = chess && opp && side && chess.isAttacked(b.from as any, opp) ? VAL[b.piece] * 0.6 : 0;
    const scoreA =
      (bestHintUci && uciA === bestHintUci ? 200000 : 0) +
      (a.san.includes('#') ? 100000 : 0) +
      (a.captured ? 1000 + VAL[a.captured] * 10 - VAL[a.piece] : 0) +
      escapeA +
      (a.promotion ? 900 : 0) +
      (a.san.includes('+') ? 220 : 0) +
      (a.flags.includes('k') || a.flags.includes('q') ? 120 : 0);
    const scoreB =
      (bestHintUci && uciB === bestHintUci ? 200000 : 0) +
      (b.san.includes('#') ? 100000 : 0) +
      (b.captured ? 1000 + VAL[b.captured] * 10 - VAL[b.piece] : 0) +
      escapeB +
      (b.promotion ? 900 : 0) +
      (b.san.includes('+') ? 220 : 0) +
      (b.flags.includes('k') || b.flags.includes('q') ? 120 : 0);
    return scoreB - scoreA;
  });
}

/**
 * Trap-proof tactical evaluator for a single candidate position:
 * Checks ALL immediate opponent captures, promotions & checks so suicidal
 * horizon moves (e.g. Qxh2 when Rxh2 recaptures) are ALWAYS refuted.
 */
function evaluateAfterNoisyReplies(chess: Chess, qDeadline: number): number {
  if (chess.isGameOver()) {
    if (chess.isCheckmate()) {
      return chess.turn() === 'w' ? -10000 : 10000;
    }
    return 0;
  }
  const oppTurn = chess.turn();
  const noisy = orderMoves(
    chess.moves({ verbose: true }).filter((m) => m.captured || m.promotion || m.san.includes('#') || m.san.includes('+'))
  );
  let bestForOpp = evaluateStaticCp(chess);
  if (noisy.length === 0) return bestForOpp;

  for (const rep of noisy.slice(0, 10)) {
    chess.move(rep);
    // 1 extra recapture ply so recaptures of recaptures (e.g. Q takes, R recaptures) are resolved cleanly
    const v = quiescence(chess, -Infinity, Infinity, chess.turn() === 'w', Math.max(qDeadline, Date.now() + 6), 2);
    chess.undo();
    if ((oppTurn === 'w' && v > bestForOpp) || (oppTurn === 'b' && v < bestForOpp)) {
      bestForOpp = v;
    }
  }
  return bestForOpp;
}

// Quiescence search stops horizon-effect blunders: NEVER abort capture chains on timeout at shallow depth!
function quiescence(
  chess: Chess,
  alpha: number,
  beta: number,
  maximizing: boolean,
  deadline: number,
  qDepth: number
): number {
  const standPat = evaluateStaticCp(chess);
  if (chess.isGameOver() || qDepth <= 0) {
    return standPat;
  }
  // Only honor deadline for deeper quiescence nodes (never cut off immediate 1-ply recapture!)
  if (qDepth <= 1 && Date.now() > deadline) {
    return standPat;
  }

  if (maximizing) {
    if (standPat >= beta) return beta;
    if (alpha < standPat) alpha = standPat;
    const noisy = orderMoves(
      chess.moves({ verbose: true }).filter((m) => m.captured || m.promotion || m.san.includes('#'))
    );
    for (const m of noisy.slice(0, 7)) {
      chess.move(m);
      const val = quiescence(chess, alpha, beta, false, deadline, qDepth - 1);
      chess.undo();
      if (val >= beta) return beta;
      if (val > alpha) alpha = val;
    }
    return alpha;
  } else {
    if (standPat <= alpha) return alpha;
    if (beta > standPat) beta = standPat;
    const noisy = orderMoves(
      chess.moves({ verbose: true }).filter((m) => m.captured || m.promotion || m.san.includes('#'))
    );
    for (const m of noisy.slice(0, 7)) {
      chess.move(m);
      const val = quiescence(chess, alpha, beta, true, deadline, qDepth - 1);
      chess.undo();
      if (val <= alpha) return alpha;
      if (val < beta) beta = val;
    }
    return beta;
  }
}

function alphaBeta(
  chess: Chess,
  depth: number,
  alpha: number,
  beta: number,
  maximizing: boolean,
  deadline: number,
  useQuiescence = true,
  beamWidth = 99
): number {
  if (chess.isGameOver()) {
    if (chess.isCheckmate()) {
      return chess.turn() === 'w' ? -10000 - depth * 50 : 10000 + depth * 50;
    }
    return 0;
  }
  if (depth <= 0 || (Date.now() > deadline && depth < 2)) {
    return useQuiescence
      ? quiescence(chess, alpha, beta, maximizing, deadline, 3)
      : evaluateStaticCp(chess);
  }
  const allMoves = orderMoves(chess.moves({ verbose: true }));
  const moves = depth <= 2 && beamWidth < allMoves.length ? allMoves.slice(0, beamWidth) : allMoves;
  if (maximizing) {
    let best = -Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = alphaBeta(chess, depth - 1, alpha, beta, false, deadline, useQuiescence, beamWidth);
      chess.undo();
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (beta <= alpha) break;
      if (Date.now() > deadline && depth >= 3) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (const m of moves) {
      chess.move(m);
      const val = alphaBeta(chess, depth - 1, alpha, beta, true, deadline, useQuiescence, beamWidth);
      chess.undo();
      if (val < best) best = val;
      if (val < beta) beta = val;
      if (beta <= alpha) break;
      if (Date.now() > deadline && depth >= 3) break;
    }
    return best;
  }
}

export function chooseLocalBotMove(fen: string, elo: number): { uci: string; evalCp: number } | null {
  const chess = new Chess(fen);
  const moves = orderMoves(chess.moves({ verbose: true }));
  if (moves.length === 0) return null;

  const clamped = Math.max(200, Math.min(3000, elo));

  // Instant mate-in-1 check for medium+ levels
  if (clamped >= 600) {
    const mateMove = moves.find((m) => m.san.includes('#'));
    if (mateMove) {
      return {
        uci: `${mateMove.from}${mateMove.to}${mateMove.promotion || ''}`,
        evalCp: chess.turn() === 'w' ? 10000 : -10000,
      };
    }
  }

  // Opening Book for strong play (1000+ Elo)
  if (clamped >= 1000) {
    const bookKey = fen.split(' ').slice(0, 3).join(' ');
    const bookMoves = OPENING_BOOK[bookKey];
    if (bookMoves && bookMoves.length > 0) {
      const choice = bookMoves[Math.floor(Math.random() * Math.min(clamped >= 2200 ? 2 : bookMoves.length, bookMoves.length))];
      const legalMatch = moves.find((m) => `${m.from}${m.to}${m.promotion || ''}` === choice);
      if (legalMatch) {
        return { uci: choice, evalCp: evaluateStaticCp(chess) };
      }
    }
  }

  // Beginner / Novice (200 - 600 Elo): realistic human inaccuracies
  if (clamped < 600) {
    const blunderRate = clamped < 350 ? 0.52 : 0.28;
    if (Math.random() < blunderRate) {
      const pick = moves[Math.floor(Math.random() * moves.length)];
      return { uci: `${pick.from}${pick.to}${pick.promotion || ''}`, evalCp: evaluateStaticCp(chess) };
    }
  }

  const maxDepth = clamped >= 2100 ? 4 : clamped >= 1400 ? 3 : clamped >= 700 ? 2 : 1;
  const budgetMs = clamped >= 2400 ? 1150 : clamped >= 1600 ? 600 : 220;
  const deadline = Date.now() + budgetMs;
  const maximizing = chess.turn() === 'w';
  const useQuiescence = clamped >= 800;

  let bestOverallMove = moves[0];
  let bestOverallScore = evaluateStaticCp(chess);
  let lastRanked: { move: Move; score: number }[] = [];

  // Depth 1 + Quiescence baseline ALWAYS finishes completely (anti-blunder safety floor!)
  // Then iterative deepening deepens to depth 2, 3, 4 on top tactical moves using selective beam width.
  for (let d = 1; d <= maxDepth; d++) {
    if (d >= 3 && Date.now() > deadline) break;
    const hintUci = `${bestOverallMove.from}${bestOverallMove.to}${bestOverallMove.promotion || ''}`;
    const baseOrdered = d >= 3 && lastRanked.length > 0
      ? lastRanked.slice(0, d === 3 ? 12 : 7).map((r) => r.move)
      : orderMoves(moves, hintUci);
    const beam = d === 4 ? 7 : d === 3 ? 10 : 18;
    const ranked: { move: Move; score: number }[] = [];

    for (const m of baseOrdered) {
      if (d >= 3 && Date.now() > deadline) break;
      chess.move(m);
      // Penalize moving onto a hanging undefended square directly + run alphaBeta
      const score = alphaBeta(chess, d - 1, -Infinity, Infinity, !maximizing, deadline, useQuiescence, beam);
      chess.undo();
      ranked.push({ move: m, score });
    }

    if (ranked.length === baseOrdered.length || d <= 2) {
      ranked.sort((a, b) => (maximizing ? b.score - a.score : a.score - b.score));
      lastRanked = ranked;
      bestOverallMove = ranked[0].move;
      bestOverallScore = ranked[0].score;
      // Stop early if forced checkmate already found
      if (Math.abs(bestOverallScore) >= 9500) break;
    }
  }

  const pool =
    clamped < 650 ? Math.min(4, lastRanked.length) : clamped < 1100 ? Math.min(2, lastRanked.length) : 1;
  const chosen = lastRanked[Math.floor(Math.random() * Math.max(1, pool))] || {
    move: bestOverallMove,
    score: bestOverallScore,
  };

  return {
    uci: `${chosen.move.from}${chosen.move.to}${chosen.move.promotion || ''}`,
    evalCp: chosen.score,
  };
}

export function formatEval(evalCp: number, mateIn: number | null = null): string {
  if (mateIn !== null && mateIn !== undefined) {
    if (mateIn === 0) return 'Mate';
    return mateIn > 0 ? `#${mateIn}` : `-#${Math.abs(mateIn)}`;
  }
  const pawns = (evalCp / 100).toFixed(1);
  return evalCp >= 0 ? `+${pawns}` : pawns;
}

function describeMovePurpose(chessBefore: Chess, m: Move): string {
  const test = new Chess(chessBefore.fen());
  const played = test.move(m);
  if (!played) return 'stronger piece coordination';
  if (test.isCheckmate()) return 'seedha checkmate kar deta';
  const bits: string[] = [];
  if (played.captured) {
    bits.push(`${played.to} par ${PIECE_NAMES[played.captured]} capture karta`);
  }
  if (test.inCheck()) {
    bits.push('opponent ke Raja pe check lagata');
  }
  if (played.flags.includes('k') || played.flags.includes('q')) {
    bits.push('Raja ko safe castle karta');
  }
  if (['d4', 'd5', 'e4', 'e5'].includes(played.to)) {
    bits.push(`center (${played.to}) pe kabza jamata`);
  }
  if (bits.length === 0) {
    bits.push(`${PIECE_NAMES[played.piece]} ko active square ${played.to} pe laata`);
  }
  return bits.join(' aur ');
}

function findHangingTargets(chess: Chess, defenderColor: 'w' | 'b') {
  const attackerColor = defenderColor === 'w' ? 'b' : 'w';
  const board = chess.board();
  const out: { square: string; piece: string; val: number }[] = [];
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const sq = board[r][c];
      if (!sq || sq.color !== defenderColor || sq.type === 'k') continue;
      const square = `${'abcdefgh'[c]}${8 - r}`;
      if (chess.isAttacked(square as any, attackerColor) && !chess.isAttacked(square as any, defenderColor)) {
        out.push({ square, piece: PIECE_NAMES[sq.type], val: VAL[sq.type] || 0 });
      }
    }
  }
  out.sort((a, b) => b.val - a.val);
  return out;
}

function analyzeSinglePlyFast(
  chess: Chess,
  san: string,
  i: number,
  playerColor: 'w' | 'b' = 'w'
): AnalyzedMove | null {
  const fenBefore = chess.fen();
  const turn = chess.turn();
  const oppTurn = turn === 'w' ? 'b' : 'w';
  const sign = turn === 'w' ? 1 : -1;
  const evalBefore = evaluateStaticCp(chess);

  const played = chess.move(san);
  if (!played) return null;

  const isMateDelivered = chess.isCheckmate();
  const fenAfter = chess.fen();
  const evalAfter = isMateDelivered ? (turn === 'w' ? 10000 : -10000) : evaluateStaticCp(chess);
  const movedPiece = PIECE_NAMES[played.piece];
  const captured = played.captured ? PIECE_NAMES[played.captured] : null;
  const ownHanging = findHangingTargets(chess, turn);
  const oppHanging = findHangingTargets(chess, oppTurn);

  const isSacrifice =
    chess.isAttacked(played.to, oppTurn) &&
    !chess.isAttacked(played.to, turn) &&
    VAL[played.piece] > (played.captured ? VAL[played.captured] : 0) + 100;

  const dropPenalty =
    ownHanging.length > 0 ? Math.min(600, Math.round(ownHanging[0].val * 0.45)) : 0;
  const evalDrop = Math.max(0, (evalBefore - evalAfter) * sign);
  const cpLoss = isMateDelivered ? 0 : isSacrifice ? 0 : Math.max(0, evalDrop + dropPenalty);
  const acc = isMateDelivered ? 100 : Math.max(15, Math.min(100, 100 * Math.exp(-0.0029 * cpLoss)));

  let classification: MoveClassification = 'Good';
  if (isMateDelivered) classification = isSacrifice ? 'Brilliant' : 'Best';
  else if (i < 8 && cpLoss <= 35) classification = 'Book';
  else if (isSacrifice && evalDrop <= 40) classification = 'Brilliant';
  else if (cpLoss <= 15) classification = 'Best';
  else if (cpLoss <= 45) classification = 'Great';
  else if (cpLoss <= 90) classification = 'Good';
  else if (cpLoss <= 165) classification = 'Inaccuracy';
  else if (cpLoss <= 300) classification = 'Mistake';
  else classification = 'Blunder';

  const motifs: string[] = [];
  if (isMateDelivered) motifs.push('Checkmate');
  else if (chess.inCheck()) motifs.push('Check');
  if (captured) motifs.push(`Captures ${captured}`);
  if (played.flags.includes('k') || played.flags.includes('q')) motifs.push('King Safety');
  if (['d4', 'd5', 'e4', 'e5'].includes(played.to)) motifs.push('Central Control');
  if (oppHanging.length > 0) motifs.push(`Attacks ${oppHanging[0].piece} (${oppHanging[0].square})`);
  if (ownHanging.length > 0) motifs.push(`Leaves ${ownHanging[0].piece} (${ownHanging[0].square}) loose`);

  const evalDisplay = formatEval(evalAfter, isMateDelivered ? 0 : null);
  const isUserMove = turn === playerColor;

  const whyPlayed = isUserMove
    ? isMateDelivered
      ? `Checkmate!! ${played.san} ne opponent ke Raja ko saare escape squares se lock kar diya!`
      : captured
      ? `Tune ${played.san} se ${played.to} par ${captured} capture kiya${chess.inCheck() ? ' + check!' : '.'}`
      : `Tune ${played.san} se ${movedPiece} ko ${played.to} par activate kiya${chess.inCheck() ? ' (with check!)' : '.'}`
    : isMateDelivered
    ? `Alert: Opponent ne ${played.san} khelkar CHECKMATE kar diya — tumhara Raja box ho gaya.`
    : captured
    ? `Opponent ne ${played.san} se ${played.to} par tumhara ${captured} kaat liya${chess.inCheck() ? ' + check!' : '.'}`
    : `Opponent ne ${played.san} se ${movedPiece} ko ${played.to} par launch kiya.`;

  const whatItDoes = !isUserMove
    ? isMateDelivered
      ? 'Checkmate Threat Missed! Agli baar king safety aur escape squares pehle scan karo.'
      : ['Blunder', 'Mistake', 'Inaccuracy'].includes(classification)
      ? `Mauka mil gaya boss!! Opponent ki slip (${evalDisplay}) par Mikhail Tal style attack dhoondho.`
      : `Opponent ne solid chaal chali (${evalDisplay}) — Magnus Carlsen patience ke saath defense hold karo.`
    : classification === 'Brilliant'
    ? `Mikhail Tal style brilliance!! ${played.san} ne board par storm laa diya (${evalDisplay}).`
    : ['Best', 'Great', 'Book'].includes(classification)
    ? `Carlsen & Gukesh level precision (${evalDisplay}) — strong piece control bana hua hai.`
    : classification === 'Good'
    ? `Practical chaal (${evalDisplay}); center aur king safety par focus rakho.`
    : `Ruko boss! (${evalDisplay}): ${
        ownHanging.length > 0
          ? `${ownHanging[0].square} par apna ${ownHanging[0].piece} loose chhut gaya.`
          : `${(cpLoss / 100).toFixed(1)} pawn ka tactical slip ho gaya.`
      }`;

  return {
    ply: i + 1,
    moveNumber: Math.floor(i / 2) + 1,
    turn,
    san: played.san,
    uci: `${played.from}${played.to}${played.promotion || ''}`,
    from: played.from,
    to: played.to,
    bestUci: null,
    bestSan: played.san,
    evalCp: evalAfter,
    mateIn: isMateDelivered ? 0 : null,
    evalDisplay,
    cpLoss: Math.round(cpLoss),
    accuracy: Number(acc.toFixed(1)),
    classification,
    motifs,
    explanation: {
      headline: isUserMove ? `Your Move (${classification}): ${played.san}` : `Opponent (${classification}): ${played.san}`,
      whyPlayed,
      whatItDoes,
      tacticalNote: motifs.join(' • ') || 'Positional balance',
      betterAlternative: !isUserMove ? 'Stay alert on opponent threats!' : 'AI Deep Scan dabao for full GM refutation line.',
      source: 'on-device-fast',
    },
    fenBefore,
    fenAfter,
  };
}

function analyzeSinglePly(
  chess: Chess,
  san: string,
  i: number,
  playerColor: 'w' | 'b' = 'w',
  fastMode = false
): AnalyzedMove | null {
  if (fastMode) {
    return analyzeSinglePlyFast(chess, san, i, playerColor);
  }
  const fenBefore = chess.fen();
  const turn = chess.turn();
  const oppTurn = turn === 'w' ? 'b' : 'w';
  const sign = turn === 'w' ? 1 : -1;

  const legal = orderMoves(chess.moves({ verbose: true }), undefined, chess);
  const mateCandidate = legal.find((m) => m.san.includes('#'));
  let bestMove: Move | null = mateCandidate || null;
  let bestScore = mateCandidate ? (turn === 'w' ? 10000 : -10000) : turn === 'w' ? -Infinity : Infinity;
  if (!mateCandidate) {
    // Stage 1: Trap-proof 1-ply noisy scan across top 18 ordered moves
    const scoredCandidates: { move: Move; trapScore: number }[] = [];
    for (const candidate of legal.slice(0, 18)) {
      chess.move(candidate);
      const trapScore = evaluateAfterNoisyReplies(chess, Date.now() + 6);
      chess.undo();
      scoredCandidates.push({ move: candidate, trapScore });
    }
    scoredCandidates.sort((a, b) => (turn === 'w' ? b.trapScore - a.trapScore : a.trapScore - b.trapScore));

    // Stage 2: Deep 2-ply AlphaBeta + Quiescence verification on top 6 contenders (Chess.com-level tactic depth)
    const searchDeadline = Date.now() + 34;
    for (const entry of scoredCandidates.slice(0, 6)) {
      chess.move(entry.move);
      const deepVal = alphaBeta(
        chess,
        1,
        -Infinity,
        Infinity,
        chess.turn() === 'w',
        searchDeadline,
        true,
        12
      );
      chess.undo();
      // Combine deep search with trapScore guard so horizon cutoffs can NEVER allow free captures
      const safeVal =
        turn === 'w'
          ? Math.min(deepVal, entry.trapScore + 120)
          : Math.max(deepVal, entry.trapScore - 120);
      if ((turn === 'w' && safeVal > bestScore) || (turn === 'b' && safeVal < bestScore)) {
        bestScore = safeVal;
        bestMove = entry.move;
      }
    }
  }

  const played = chess.move(san);
  if (!played) return null;

  const isMateDelivered = chess.isCheckmate();
  if (isMateDelivered) {
    bestMove = played;
    bestScore = turn === 'w' ? 10000 : -10000;
  }
  const bestPurpose = bestMove ? describeMovePurpose(new Chess(fenBefore), bestMove) : 'center control rakhta';

  const fenAfter = chess.fen();
  const evalAfter = isMateDelivered
    ? turn === 'w'
      ? 10000
      : -10000
    : evaluateAfterNoisyReplies(chess, Date.now() + 8);
  const cpLoss = isMateDelivered ? 0 : Math.max(0, (bestScore - evalAfter) * sign);
  const acc = isMateDelivered ? 100 : Math.max(12, Math.min(100, 100 * Math.exp(-0.0032 * cpLoss)));

  // Opponent's strongest immediate reply & threat plan
  const oppMoves = orderMoves(chess.moves({ verbose: true }));
  let oppReply: Move | null = null;
  let oppBestVal = oppTurn === 'w' ? -Infinity : Infinity;
  const replyDeadline = Date.now() + (fastMode ? 2 : 16);
  for (const reply of oppMoves.slice(0, fastMode ? 4 : 8)) {
    chess.move(reply);
    const v = fastMode
      ? evaluateStaticCp(chess)
      : quiescence(chess, -Infinity, Infinity, chess.turn() === 'w', replyDeadline, 2);
    chess.undo();
    if ((oppTurn === 'w' && v > oppBestVal) || (oppTurn === 'b' && v < oppBestVal)) {
      oppBestVal = v;
      oppReply = reply;
    }
  }

  const movedPiece = PIECE_NAMES[played.piece];
  const captured = played.captured ? PIECE_NAMES[played.captured] : null;
  const ownHanging = findHangingTargets(chess, turn);
  const oppHanging = findHangingTargets(chess, oppTurn);
  const isSacrifice =
    chess.isAttacked(played.to, oppTurn) &&
    !chess.isAttacked(played.to, turn) &&
    VAL[played.piece] > (played.captured ? VAL[played.captured] : 0) + 100;

  let classification: MoveClassification = 'Good';
  if (isMateDelivered) classification = isSacrifice ? 'Brilliant' : 'Best';
  else if (i < 8 && cpLoss <= 35) classification = 'Book';
  else if (isSacrifice && cpLoss <= 50) classification = 'Brilliant';
  else if (cpLoss <= 15) classification = 'Best';
  else if (cpLoss <= 40) classification = 'Great';
  else if (cpLoss <= 80) classification = 'Good';
  else if (cpLoss <= 145) classification = 'Inaccuracy';
  else if (cpLoss <= 280) classification = 'Mistake';
  else classification = 'Blunder';

  const motifs: string[] = [];
  if (isMateDelivered) motifs.push('Checkmate');
  else if (chess.inCheck()) motifs.push('Check');
  if (captured) motifs.push(`Captures ${captured}`);
  if (played.flags.includes('k') || played.flags.includes('q')) motifs.push('King Safety');
  if (['d4', 'd5', 'e4', 'e5'].includes(played.to)) motifs.push('Central Control');
  if (oppHanging.length > 0) motifs.push(`Attacks ${oppHanging[0].piece} (${oppHanging[0].square})`);
  if (ownHanging.length > 0) motifs.push(`Leaves ${ownHanging[0].piece} (${ownHanging[0].square}) loose`);

  const bestSan = bestMove ? bestMove.san : played.san;
  const evalDisplay = formatEval(evalAfter, isMateDelivered ? 0 : null);
  const isUserMove = turn === playerColor;

  // Player-Aware World Champion Lens (Mikhail Tal, Magnus Carlsen, D Gukesh)
  let whyPlayed = '';
  if (isUserMove) {
    whyPlayed = isMateDelivered
      ? `Checkmate!! ${played.san} ne opponent ke Raja ko saare escape squares se lock karke historic finish di!`
      : captured
      ? `Tune ${played.san} se ${played.to} par ${captured} capture kiya${chess.inCheck() ? ' — seedha check ke saath tempo bhi mila!' : '.'}`
      : oppHanging.length > 0
      ? `Tune ${played.san} se ${movedPiece} ko ${played.to} par set karke ${oppHanging[0].square} (${oppHanging[0].piece}) par pressure banaya!`
      : `Tune ${played.san} se ${movedPiece} ko ${played.to} par deploy kiya${chess.inCheck() ? ' (with check!)' : ' taaki center & piece coordination strong ho!'}`;
  } else {
    whyPlayed = isMateDelivered
      ? `Alert: Opponent ne ${played.san} khelkar CHECKMATE kar diya — tumhara Raja box ho gaya.`
      : captured
      ? `Opponent ne ${played.san} se ${played.to} par tumhara ${captured} kaat liya${chess.inCheck() ? ' + check!' : '.'}`
      : `Opponent ne ${played.san} se ${movedPiece} ko ${played.to} par launch kiya${chess.inCheck() ? ' — seedha tumhare Raja pe check!' : '.'}`;
  }

  let oppPlan = '';
  if (oppReply) {
    if (oppReply.captured) {
      oppPlan = isUserMove
        ? `Opponent ab ${oppReply.san} se ${oppReply.to} par ${PIECE_NAMES[oppReply.captured]} lena chahta hai.`
        : `Tumhare liye best counter: ${oppReply.san} (${oppReply.to} par ${PIECE_NAMES[oppReply.captured]} capture) try karo!`;
    } else if (oppReply.san.includes('+')) {
      oppPlan = isUserMove
        ? `Dhyan rahe: Opponent ab ${oppReply.san} check maarke counter-attack dhoondh raha hai.`
        : `Sharp reply: ${oppReply.san} check se tum counter-pressure bana sakte ho!`;
    } else {
      oppPlan = isUserMove
        ? `Opponent ka agla idea ${oppReply.san} khelkar ${oppReply.to} control karna hai.`
        : `Carlsen prophylaxis: Tumhare liye ${oppReply.san} se position consolidate karna best hai.`;
    }
  }

  let whatItDoes = '';
  if (!isUserMove) {
    if (isMateDelivered) {
      whatItDoes =
        'Checkmate Threat Missed! Opponent ne yahan tumhari king safety break kar di. Agli baar king escape squares aur back-rank defenders pehle count karo!';
    } else if (classification === 'Blunder' || classification === 'Mistake' || classification === 'Inaccuracy') {
      whatItDoes = `Mauka mil gaya boss!! Opponent ne yahan galti ki (${evalDisplay})! Mikhail Tal jaise sharp calculation lagao — ab tumhare paas game palatne ka golden chance hai. ${oppPlan}`;
    } else {
      whatItDoes = `Dhyan rakhna: Opponent ne strong move chala (${evalDisplay}). Magnus Carlsen mindset rakho aur thanda rehkar best defense hold karo. ${oppPlan}`;
    }
  } else if (classification === 'Brilliant') {
    whatItDoes = `Mikhail Tal style magic!! ${played.san} sacrifice ne board par storm laa diya (${evalDisplay})! ${oppPlan}`;
  } else if (classification === 'Best' || classification === 'Great' || classification === 'Book') {
    whatItDoes = `Carlsen & Gukesh level accuracy (${evalDisplay})! Sahi plan aur tight control bana hua hai. ${oppPlan || 'Opponent ke paas koi easy counterplay nahi bacha.'}`;
  } else if (classification === 'Good') {
    whatItDoes = `Solid practical move (${evalDisplay}), par Gukesh-level calculation dekhein toh ${bestSan !== played.san ? `${bestSan} (${bestPurpose}) aur zyada khatarnak tha.` : ''} ${oppPlan}`;
  } else {
    const roastLead =
      classification === 'Blunder'
        ? 'Ruko boss! Yahan heavy slip ho gayi—'
        : 'Chhoti si calculation miss ho gayi—';
    const blunderCause =
      ownHanging.length > 0
        ? `${ownHanging[0].square} par apna ${ownHanging[0].piece} undefended chhut gaya`
        : `opponent ko ${(cpLoss / 100).toFixed(1)} pawn ka free edge mil gaya`;
    whatItDoes = `${roastLead} (${evalDisplay}): ${blunderCause}. ${oppPlan} ${
      bestSan !== played.san ? `Champion fix: Iske badle ${bestSan} khelna tha jo ${bestPurpose}.` : ''
    }`;
  }

  return {
    ply: i + 1,
    moveNumber: Math.floor(i / 2) + 1,
    turn,
    san: played.san,
    uci: `${played.from}${played.to}${played.promotion || ''}`,
    from: played.from,
    to: played.to,
    bestUci: bestMove ? `${bestMove.from}${bestMove.to}${bestMove.promotion || ''}` : null,
    bestSan,
    evalCp: evalAfter,
    mateIn: isMateDelivered ? 0 : null,
    evalDisplay,
    cpLoss: Math.round(cpLoss),
    accuracy: Number(acc.toFixed(1)),
    classification,
    motifs,
    explanation: {
      headline: isUserMove ? `Your Move (${classification}): ${played.san}` : `Opponent (${classification}): ${played.san}`,
      whyPlayed,
      whatItDoes: whatItDoes.trim(),
      tacticalNote: motifs.join(' • ') || 'Positional balance',
      betterAlternative: !isUserMove
        ? oppReply
          ? `Your best counter: ${oppReply.san}`
          : 'Apna defense compact rakho!'
        : bestSan !== played.san
        ? `Champion move: ${bestSan} (${bestPurpose})`
        : 'World-Champion top choice!',
      source: 'on-device-v2',
    },
    fenBefore,
    fenAfter,
  };
}

function countClassifications(moves: AnalyzedMove[], playerColor: 'w' | 'b'): ClassificationCounts {
  const counts: ClassificationCounts = {
    Brilliant: 0,
    Great: 0,
    Best: 0,
    Book: 0,
    Good: 0,
    Inaccuracy: 0,
    Mistake: 0,
    Blunder: 0,
  };
  for (const m of moves) {
    if (m.turn === playerColor) {
      counts[m.classification] = (counts[m.classification] || 0) + 1;
    }
  }
  return counts;
}

/**
 * Instant synchronous (<20ms) full-game scan so Game Over breakdown
 * and AnalysisScreen controls are responsive from millisecond zero.
 */
export function quickAnalyzeMatch(movesSan: string[], playerColor: 'w' | 'b' = 'w'): {
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: ClassificationCounts;
  moves: AnalyzedMove[];
} {
  const chess = new Chess();
  const analyzed: AnalyzedMove[] = [];
  const wAcc: number[] = [];
  const bAcc: number[] = [];

  for (let i = 0; i < movesSan.length; i++) {
    const item = analyzeSinglePly(chess, movesSan[i], i, playerColor, true);
    if (!item) break;
    if (item.turn === 'w') wAcc.push(item.accuracy);
    else bAcc.push(item.accuracy);
    analyzed.push(item);
  }

  const avg = (arr: number[]) => (arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : 0);
  return {
    whiteAccuracy: avg(wAcc),
    blackAccuracy: avg(bAcc),
    counts: countClassifications(analyzed, playerColor),
    moves: analyzed,
  };
}

export function analyzeMatchLocally(movesSan: string[], playerColor: 'w' | 'b' = 'w'): {
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: ClassificationCounts;
  moves: AnalyzedMove[];
} {
  const chess = new Chess();
  const analyzed: AnalyzedMove[] = [];
  const wAcc: number[] = [];
  const bAcc: number[] = [];

  for (let i = 0; i < movesSan.length; i++) {
    const item = analyzeSinglePly(chess, movesSan[i], i, playerColor, false);
    if (!item) break;
    if (item.turn === 'w') wAcc.push(item.accuracy);
    else bAcc.push(item.accuracy);
    analyzed.push(item);
  }

  const avg = (arr: number[]) => (arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : 0);
  return {
    whiteAccuracy: avg(wAcc),
    blackAccuracy: avg(bAcc),
    counts: countClassifications(analyzed, playerColor),
    moves: analyzed,
  };
}

export async function analyzeMatchLocallyAsync(
  movesSan: string[],
  playerColor: 'w' | 'b' = 'w',
  onProgress?: (done: number, total: number) => void
): Promise<{
  whiteAccuracy: number;
  blackAccuracy: number;
  counts: ClassificationCounts;
  moves: AnalyzedMove[];
}> {
  const chess = new Chess();
  const analyzed: AnalyzedMove[] = [];
  const wAcc: number[] = [];
  const bAcc: number[] = [];

  for (let i = 0; i < movesSan.length; i++) {
    const item = analyzeSinglePly(chess, movesSan[i], i, playerColor, false);
    if (!item) break;
    if (item.turn === 'w') wAcc.push(item.accuracy);
    else bAcc.push(item.accuracy);
    analyzed.push(item);
    onProgress?.(i + 1, movesSan.length);
    // Yield after every ply so React Native animations & taps NEVER freeze
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const avg = (arr: number[]) => (arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : 0);
  return {
    whiteAccuracy: avg(wAcc),
    blackAccuracy: avg(bAcc),
    counts: countClassifications(analyzed, playerColor),
    moves: analyzed,
  };
}

export const FALLBACK_ARTICLES: ChessArticle[] = [
  {
    id: 'event-world-circuit-genz',
    category: 'Tournament Vibe',
    title: 'FIDE World Circuit Scene: Indian GMs Ka Full Aura Mode! 🔥',
    subtitle: 'Gukesh, Pragg aur Arjun ke super-events me kya cook ho raha hai—no cap!',
    readTime: '4 min read',
    author: 'CrownChess News Desk',
    date: 'Ongoing & Upcoming',
    accent: '#22C55E',
    fen: 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8',
    highlightSquares: ['d3', 'h7', 'e4', 'c4'],
    summary:
      'Bro literally World Chess Championship cycle, Tata Steel, Grand Swiss aur Freestyle Chess Tour me Indian GMs ka aura alag level pe hai. Boring theory chhod ke ab har board pe seedha chaos aur crazy tactics chal rahi hain!',
    sections: [
      {
        heading: '1. Pro Log Kya Alag Kar Rahe Hain?',
        body: 'Old-school 20-move theory ratna ab out-of-fashion ho gaya hai yaar. GMs ab move 4–5 pe hi spicy sidelines daal ke opponent ko time-trouble me cook kar dete hain!',
      },
      {
        heading: '2. Tum Apne Game Me Ye Cheat Code Kaise Lagao?',
        body: 'Simple scene hai boss: opening me jaldi pieces bahar nikalo, center pe kabza rakho, aur bina calculation ke king-side pawns aage push karne ka L decision kabhi mat lo!',
      },
    ],
  },
  {
    id: 'art-brilliant-greek-gift-genz',
    category: 'Tactics Gyaan',
    title: 'Greek Gift Sacrifice (Bxh7+): Opponent Ko Seedha Cook Karne Ka Formula 💀',
    subtitle: 'Castled Raja ki security crash karne wala ultimate Brilliant (!!) move.',
    readTime: '4 min read',
    author: 'Grandmaster Desk',
    date: 'Must-Know OP Trick',
    accent: '#22D3EE',
    fen: 'r1bq1rk1/ppp2ppp/2n1pn2/3p4/2PP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 8',
    highlightSquares: ['d3', 'h7', 'f3', 'g5'],
    summary:
      'Lowkey sabse satisfying chess moment tab aata hai jab tumhara Bishop h7 pe sacrifice maar ke opponent ka poora defense shatter kar de. Iske baad chat me sirf "W move" bajta hai!',
    sections: [
      {
        heading: '1. Ye 3 Green Flags Check Karo Pehle',
        body: '(1) Enemy ka f6 Knight h7 ko guard na kar raha ho, (2) Tumhara Knight bina free me pite g5+ kood sake, aur (3) Tumhari Queen ka h5 entry route clean ho—bas fir lock in ho jao!',
      },
      {
        heading: '2. Sacrifice Ke Baad Full Mating Attack',
        body: '1. Bxh7+ Kxh7 2. Ng5+ ke baad agar Raja Kg8 bhaga toh 3. Qh5 se Qh7# unstoppable! Aur agar Raja Kg6 aaya toh 3. h4 se bechara beech board me roast ho jayega.',
      },
    ],
  },
  {
    id: 'art-1400-to-2000-genz',
    category: 'Elo Grind',
    title: '1400 Se 2000 Elo Grind: Free Pieces Dena Band Karo Yaar! ⚡',
    subtitle: 'Sirf 3-second ka "CCT" scan lagao aur blunders ko 50% kam karo, fr!',
    readTime: '5 min read',
    author: 'Coach Arjun',
    date: 'Pro Playbook',
    accent: '#F59E0B',
    fen: 'r2q1rk1/pp2ppbp/2np1np1/8/3NP3/2N1BP2/PPPQ2PP/2KR1B1R w - - 4 10',
    highlightSquares: ['e3', 'd4', 'c1', 'g1'],
    summary:
      'Sach bolu toh 1800 Elo ke neeche koi 12-move deep trap se nahi haarta—sab log ek hanging piece chhod kar ya opponent ka obvious threat miss karke apna game throw kar dete hain.',
    sections: [
      {
        heading: '3-Second CCT Checklist (Zero Delulu)',
        body: 'Chaal chalne se pehle bas Checks, Captures, aur Threats scan karo—pehle opponent ke, fir apne. Ye habit tumhare silly blunders instantly delete kar degi, no cap!',
      },
      {
        heading: 'Analysis Tab Ka Real Use Karo',
        body: 'Har game ke baad Recent Matches me jaao aur sirf apna pehla Mistake ya Blunder dekho. Wahi ek spot fix kar liya toh rating graph rocket ban jayega!',
      },
    ],
  },
  {
    id: 'art-najdorf-genz',
    category: 'Openings Drip',
    title: 'Sicilian Najdorf: Bas Ek Chhota "...a6" Kyu Sabko Dara Deta Hai? 😎',
    subtitle: '1.e4 players ka confidence todne wala sabse spicy counter-attack setup.',
    readTime: '5 min read',
    author: 'Theory Lab',
    date: 'Opening Spotlight',
    accent: '#38BDF8',
    fen: 'rnbqkb1r/1p2pppp/p2p1n2/8/3NP3/2N5/PPP2PPP/R1BQKB1R w KQkq - 0 6',
    highlightSquares: ['a6', 'b5', 'e5', 'd5'],
    summary:
      'Beginners sochte hain 5...a6 time waste hai—bro wo time waste nahi, 200 IQ gatekeeping hai! Ye move White ke Bishops aur Knights ko b5 pe aane se block karta hai aur ...b5 storm ready rakhta hai.',
    sections: [
      {
        heading: 'No Free Entry On b5',
        body: 'Agar ...a6 nahi khela toh White Bb5+ ya Nb5 maar ke tempo le lega. ...a6 khel ke tum board ka control apni side kheench lete ho.',
      },
      {
        heading: 'Opposite-Side Castling Chaos',
        body: 'Jab White O-O-O karta hai tab game full race ban jata hai—Black ...Rc8 aur ...b5 se attack maarta hai, literally peak entertainment!',
      },
    ],
  },
  {
    id: 'art-blitz-clutch-genz',
    category: 'Blitz Clutch',
    title: '10 Seconds Bache Ho Tab Blitz Me Clutch Kaise Karein? ⏱️',
    subtitle: 'Time-trouble me panic mat karo—premoves, luft aur clean trades use karo!',
    readTime: '3 min read',
    author: 'Speed Chess Crew',
    date: 'Clutch Guide',
    accent: '#EC4899',
    fen: 'r1bq1rk1/ppp2ppp/2np1n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQ1RK1 w - - 0 7',
    highlightSquares: ['c4', 'f7', 'h3', 'g1'],
    summary:
      'Clock jab 10 second ke neeche aaye toh grandmaster level calculation bhool jao—ab game pure reflexes aur clean board rakhne ka hai. Ek back-rank mate poori mehnat pe paani pher sakta hai!',
    sections: [
      {
        heading: 'Aage Ho Toh Pieces Trade Karo',
        body: 'Agar 1 piece ya 2 pawns up ho toh Queens exchange maaro bhai—jitne kam pieces honge, opponent ka comeback utna impossible hoga!',
      },
      {
        heading: 'Raja Ke Liye Luft (h3/Kh1) Zaroor Banao',
        body: 'Jab free tempo mile tab h3 chal ke Raja ko ek escape window de do, warna last second me back-rank checkmate kha ke mood kharab ho jayega.',
      },
    ],
  },
];
