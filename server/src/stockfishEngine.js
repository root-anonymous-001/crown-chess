const path = require('path');
const { Chess } = require('chess.js');

const STOCKFISH_JS = path.resolve(
  __dirname,
  '../node_modules/stockfish/src/stockfish-nnue-16-single.js'
);
const STOCKFISH_WASM = path.resolve(
  __dirname,
  '../node_modules/stockfish/src/stockfish-nnue-16-single.wasm'
);

class StockfishWorker {
  constructor() {
    this.engine = null;
    this.initPromise = null;
    this.listeners = [];
    this.queue = Promise.resolve();
  }

  ensureStarted() {
    if (this.engine) return Promise.resolve(this.engine);
    if (this.initPromise) return this.initPromise;

    this.initPromise = new Promise((resolve, reject) => {
      try {
        const savedFetch = globalThis.fetch;
        const initFactory = require(STOCKFISH_JS);
        const enginePromise = initFactory()({
          locateFile: (file) => (file.includes('.wasm') ? STOCKFISH_WASM : STOCKFISH_JS),
        });
        if (savedFetch && !globalThis.fetch) {
          globalThis.fetch = savedFetch;
        }
        enginePromise
          .then((sf) => {
            if (savedFetch && !globalThis.fetch) {
              globalThis.fetch = savedFetch;
            }
            this.engine = sf;
            let readyResolved = false;

            sf.addMessageListener((rawLine) => {
              const line = String(rawLine || '').trim();
              if (!line) return;
              if (line === 'uciok') {
                this.send('isready');
              } else if (line === 'readyok' && !readyResolved) {
                readyResolved = true;
                resolve(sf);
              }
              for (const fn of [...this.listeners]) {
                fn(line);
              }
            });

            this.send('uci');
            setTimeout(() => {
              if (!readyResolved) {
                readyResolved = true;
                resolve(sf);
              }
            }, 3000);
          })
          .catch(reject);
      } catch (err) {
        reject(err);
      }
    });

    return this.initPromise;
  }

  send(cmd) {
    if (!this.engine) return;
    if (this.engine.__IS_SINGLE_THREADED__ || typeof this.engine.onCustomMessage === 'function') {
      this.engine.onCustomMessage(cmd);
    } else if (typeof this.engine.postMessage === 'function') {
      this.engine.postMessage(cmd, true);
    }
  }

  runLocked(taskFn) {
    const next = this.queue.then(() => taskFn(), () => taskFn());
    this.queue = next.catch(() => {});
    return next;
  }

  async evaluate(fen, { depth = 10, multiPv = 2, movetimeMs = null } = {}) {
    return this.runLocked(async () => {
      await this.ensureStarted();
      const chess = new Chess(fen);
      if (chess.isGameOver()) {
        if (chess.isCheckmate()) {
          const whiteWins = chess.turn() === 'b';
          return {
            evalCp: whiteWins ? 10000 : -10000,
            mateIn: 0,
            bestUci: null,
            pvLines: [],
          };
        }
        return { evalCp: 0, mateIn: null, bestUci: null, pvLines: [] };
      }

      const sideToMove = chess.turn();
      const sign = sideToMove === 'w' ? 1 : -1;

      return new Promise((resolve) => {
        const pvMap = new Map();
        let bestUci = null;
        let done = false;

        const finish = () => {
          if (done) return;
          done = true;
          this.listeners = this.listeners.filter((l) => l !== onLine);
          clearTimeout(timeout);

          const pvLines = [...pvMap.values()].sort((a, b) => a.multipv - b.multipv);
          const top = pvLines[0] || { evalCp: 0, mateIn: null, uci: bestUci };
          resolve({
            evalCp: top.evalCp,
            mateIn: top.mateIn,
            bestUci: bestUci || top.uci || null,
            pvLines,
          });
        };

        const onLine = (line) => {
          if (line.startsWith('info ') && line.includes(' pv ')) {
            const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
            const multipv = mpvMatch ? Number(mpvMatch[1]) : 1;
            const cpMatch = line.match(/\bscore cp\s+(-?\d+)/);
            const mateMatch = line.match(/\bscore mate\s+(-?\d+)/);
            const pvMatch = line.match(/\bpv\s+(.+)$/);
            const pvTokens = pvMatch ? pvMatch[1].trim().split(/\s+/) : [];

            let evalCp = 0;
            let mateIn = null;
            if (mateMatch) {
              const rawMate = Number(mateMatch[1]);
              mateIn = rawMate * sign;
              evalCp = (rawMate > 0 ? 1 : -1) * sign * (10000 - Math.abs(rawMate) * 10);
            } else if (cpMatch) {
              evalCp = Number(cpMatch[1]) * sign;
            }

            if (pvTokens.length > 0) {
              pvMap.set(multipv, {
                multipv,
                uci: pvTokens[0],
                pv: pvTokens.slice(0, 6),
                evalCp,
                mateIn,
              });
            }
          } else if (line.startsWith('bestmove ')) {
            const parts = line.split(/\s+/);
            if (parts[1] && parts[1] !== '(none)') {
              bestUci = parts[1];
            }
            finish();
          }
        };

        const timeout = setTimeout(() => {
          this.send('stop');
          setTimeout(finish, 150);
        }, movetimeMs ? movetimeMs + 1500 : 4500);

        this.listeners.push(onLine);
        this.send('setoption name UCI_LimitStrength value false');
        this.send(`setoption name MultiPV value ${Math.max(1, multiPv)}`);
        this.send(`position fen ${fen}`);
        if (movetimeMs) {
          this.send(`go movetime ${movetimeMs}`);
        } else {
          this.send(`go depth ${depth}`);
        }
      });
    });
  }

  async chooseBotMove(fen, elo = 1200) {
    const clampedElo = Math.max(200, Math.min(3000, Number(elo) || 1200));
    const chess = new Chess(fen);
    const legalMoves = chess.moves({ verbose: true });
    if (legalMoves.length === 0) return null;

    if (clampedElo < 1320) {
      const normalized = (clampedElo - 200) / (1320 - 200);
      const blunderChance = Math.max(0.06, 0.55 - normalized * 0.49);
      if (Math.random() < blunderChance) {
        const captures = legalMoves.filter((m) => m.captured || m.san.includes('+'));
        const pool = captures.length > 0 && Math.random() < 0.45 ? captures : legalMoves;
        const pick = pool[Math.floor(Math.random() * pool.length)];
        return `${pick.from}${pick.to}${pick.promotion || ''}`;
      }

      const depth = clampedElo < 500 ? 2 : clampedElo < 900 ? 4 : 6;
      const evalRes = await this.evaluate(fen, { depth, multiPv: 4, movetimeMs: 220 });
      const lines = evalRes.pvLines;
      if (lines.length > 0) {
        const maxIdx =
          clampedElo < 500 ? Math.min(3, lines.length) : clampedElo < 900 ? Math.min(2, lines.length) : 1;
        const chosen = lines[Math.floor(Math.random() * maxIdx)];
        if (chosen?.uci) return chosen.uci;
      }
      const fallback = legalMoves[0];
      return `${fallback.from}${fallback.to}${fallback.promotion || ''}`;
    }

    return this.runLocked(async () => {
      await this.ensureStarted();
      return new Promise((resolve) => {
        let bestUci = null;
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          this.listeners = this.listeners.filter((l) => l !== onLine);
          clearTimeout(timeout);
          if (!bestUci && legalMoves.length > 0) {
            const m = legalMoves[0];
            bestUci = `${m.from}${m.to}${m.promotion || ''}`;
          }
          resolve(bestUci);
        };
        const onLine = (line) => {
          if (line.startsWith('bestmove ')) {
            const parts = line.split(/\s+/);
            if (parts[1] && parts[1] !== '(none)') bestUci = parts[1];
            finish();
          }
        };

        const movetime = clampedElo >= 2600 ? 1800 : clampedElo >= 2000 ? 1050 : 480;
        const timeout = setTimeout(() => {
          this.send('stop');
          setTimeout(finish, 120);
        }, movetime + 2200);

        this.listeners.push(onLine);
        this.send('setoption name MultiPV value 1');
        if (clampedElo >= 2750) {
          this.send('setoption name UCI_LimitStrength value false');
          this.send('setoption name Skill Level value 20');
        } else {
          this.send('setoption name UCI_LimitStrength value true');
          this.send(`setoption name UCI_Elo value ${Math.round(clampedElo)}`);
        }
        this.send(`position fen ${fen}`);
        this.send(`go movetime ${movetime}`);
      });
    });
  }
}

function cpToWinPercent(cp) {
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

function moveAccuracyFromWinLoss(winLoss) {
  const loss = Math.max(0, winLoss);
  const raw = 103.1668 * Math.exp(-0.04354 * loss) - 3.1669;
  return Math.max(0, Math.min(100, raw));
}

function formatEvalDisplay(evalCp, mateIn) {
  if (mateIn !== null && mateIn !== undefined) {
    if (mateIn === 0) return 'Mate';
    return mateIn > 0 ? `#${mateIn}` : `-#${Math.abs(mateIn)}`;
  }
  const pawns = (evalCp / 100).toFixed(1);
  return evalCp >= 0 ? `+${pawns}` : `${pawns}`;
}

const stockfishWorker = new StockfishWorker();

module.exports = {
  stockfishWorker,
  cpToWinPercent,
  moveAccuracyFromWinLoss,
  formatEvalDisplay,
};
