require('dotenv').config();
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const { Server } = require('socket.io');
const { Chess } = require('chess.js');

const PLAYERS_DIR_FILE = path.join(os.tmpdir(), 'crownchess_players_directory.json');
const playersDirectory = new Map();
try {
  if (fs.existsSync(PLAYERS_DIR_FILE)) {
    const raw = JSON.parse(fs.readFileSync(PLAYERS_DIR_FILE, 'utf8'));
    if (Array.isArray(raw)) {
      for (const p of raw) {
        if (p?.uid && !String(p.uid).startsWith('guest_')) playersDirectory.set(p.uid, p);
      }
    }
  }
} catch {}

const FRIENDS_DIR_FILE = path.join(os.tmpdir(), 'crownchess_friends_directory.json');
const friendsDirectory = new Map(); // uid -> Set<uid>
try {
  if (fs.existsSync(FRIENDS_DIR_FILE)) {
    const rawF = JSON.parse(fs.readFileSync(FRIENDS_DIR_FILE, 'utf8'));
    if (rawF && typeof rawF === 'object') {
      for (const [k, arr] of Object.entries(rawF)) {
        if (Array.isArray(arr)) friendsDirectory.set(k, new Set(arr));
      }
    }
  }
} catch {}

function saveFriendshipPair(uidA, uidB) {
  if (!uidA || !uidB || uidA === uidB) return;
  if (String(uidA).startsWith('guest_') || String(uidB).startsWith('guest_')) return;
  if (!friendsDirectory.has(uidA)) friendsDirectory.set(uidA, new Set());
  if (!friendsDirectory.has(uidB)) friendsDirectory.set(uidB, new Set());
  friendsDirectory.get(uidA).add(uidB);
  friendsDirectory.get(uidB).add(uidA);
  try {
    const obj = {};
    for (const [k, s] of friendsDirectory.entries()) obj[k] = [...s];
    fs.writeFileSync(FRIENDS_DIR_FILE, JSON.stringify(obj));
  } catch {}
}

function savePlayerToDirectory(player) {
  if (!player?.uid || String(player.uid).startsWith('guest_')) return;
  const entry = {
    uid: String(player.uid),
    username: String(player.username || 'Chess Player'),
    email: player.email ? String(player.email) : '',
    elo: Number(player.elo || 400),
    photoURL: player.photoURL || null,
    skillLabel: player.skillLabel || 'Player',
    bio: player.bio || '',
    country: player.country || '🇮🇳 India',
    avatarEmoji: player.avatarEmoji || '♟️',
    updatedAt: Date.now(),
  };
  playersDirectory.set(entry.uid, entry);
  try {
    fs.writeFileSync(PLAYERS_DIR_FILE, JSON.stringify([...playersDirectory.values()].slice(0, 500)));
  } catch {}
}

const {
  stockfishWorker,
  cpToWinPercent,
  moveAccuracyFromWinLoss,
  formatEvalDisplay,
} = require('./stockfishEngine');
const {
  classifyMove,
  inspectMoveContext,
  buildDeterministicExplanation,
  pvUciToSanList,
} = require('./tacticalMotifs');
const {
  checkOllamaHealth,
  explainMoveWithOllama,
  askCoachQuestion,
} = require('./ollamaCoach');
const { getArticles } = require('./articlesData');
const { registerMatchmaking } = require('./matchmaking');
const nativeFetch = globalThis.fetch ? globalThis.fetch.bind(globalThis) : null;

async function fetchLiveChessHeadlines() {
  if (!nativeFetch) return [];
  const out = [];
  // Fetch live Chess.com RSS headlines (real updated chess news)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2800);
    const res = await nativeFetch('https://www.chess.com/rss/news', { signal: controller.signal });
    clearTimeout(timer);
    if (res.ok) {
      const xml = await res.text();
      const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
      for (const block of items.slice(0, 4)) {
        const titleMatch = block.match(/<title><!\[CDATA\[([\s\S]*?)\]\]><\/title>|<title>([\s\S]*?)<\/title>/);
        const descMatch = block.match(/<description><!\[CDATA\[([\s\S]*?)\]\]><\/description>|<description>([\s\S]*?)<\/description>/);
        const rawTitle = (titleMatch?.[1] || titleMatch?.[2] || '').trim();
        const rawDesc = (descMatch?.[1] || descMatch?.[2] || '').replace(/<[^>]+>/g, '').trim();
        if (rawTitle) {
          out.push({
            id: `live_${Buffer.from(rawTitle).toString('base64').slice(0, 10)}`,
            category: 'Live Chess News',
            title: `${rawTitle} 🔥`,
            subtitle: rawDesc ? `${rawDesc.slice(0, 120)}...` : 'Taaza world chess update—seedha live feed se!',
            readTime: '2 min read',
            author: 'Live Chess Wire',
            date: 'Live Today',
            accent: '#38BDF8',
            fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
            highlightSquares: ['c4', 'f7', 'e4', 'e5'],
            summary: `${rawDesc || rawTitle}\n\n(Hinglish Takeaway: World chess circuit me har naye event aur top GM games se openings aur endgame ideas seekhna sabse tez rating boost deta hai!)`,
            sections: [
              {
                heading: 'Is News Se Kya Seekhein?',
                body: 'Top tournament games me players time management aur sharp tactical calculation par sabse zyada focus karte hain. Tum bhi apni next Blitz/Rapid game me center control aur early king safety try karo!',
              },
            ],
          });
        }
      }
    }
  } catch {}
  return out;
}

const PORT = Number(process.env.PORT) || 4000;
const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] },
});
registerMatchmaking(io, savePlayerToDirectory);

app.get('/api/health', async (_req, res) => {
  const ollama = await checkOllamaHealth();
  res.json({
    ok: true,
    engine: 'Stockfish 16 NNUE WASM',
    ollama,
    timestamp: Date.now(),
  });
});

app.post('/api/players/register', (req, res) => {
  const body = req.body || {};
  if (!body.uid || String(body.uid).startsWith('guest_')) {
    return res.json({ ok: true, skipped: true });
  }
  savePlayerToDirectory(body);
  res.json({ ok: true, count: playersDirectory.size });
});

app.get('/api/players/search', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const excludeUid = String(req.query.excludeUid || '');
  const list = [...playersDirectory.values()]
    .filter((p) => {
      if (!p?.uid || p.uid === excludeUid) return false;
      if (!q) return true;
      return (
        String(p.username || '').toLowerCase().includes(q) ||
        String(p.email || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
    .slice(0, 25)
    .map(({ email, ...publicFields }) => publicFields);
  res.json({ players: list });
});

app.post('/api/friends/accept', (req, res) => {
  const { uidA, uidB } = req.body || {};
  if (!uidA || !uidB) return res.status(400).json({ error: 'uidA and uidB required' });
  saveFriendshipPair(String(uidA), String(uidB));
  res.json({
    ok: true,
    friendsA: [...(friendsDirectory.get(String(uidA)) || [])],
    friendsB: [...(friendsDirectory.get(String(uidB)) || [])],
  });
});

app.get('/api/friends/list', (req, res) => {
  const uid = String(req.query.uid || '');
  if (!uid) return res.json({ friendUids: [], players: [] });
  const ids = [...(friendsDirectory.get(uid) || [])];
  const players = ids
    .map((id) => playersDirectory.get(id))
    .filter(Boolean)
    .map(({ email, ...pub }) => pub);
  res.json({ friendUids: ids, players });
});

app.get('/api/articles', async (req, res) => {
  const refresh = Number(req.query.refresh || 0);
  const curated = getArticles(refresh);
  const liveNews = await fetchLiveChessHeadlines();
  // Interleave live world chess headlines with rotating Gen-Z Hinglish Gyaan articles
  const combined = [];
  const maxLen = Math.max(curated.length, liveNews.length);
  for (let i = 0; i < maxLen; i++) {
    if (liveNews[i]) combined.push(liveNews[i]);
    if (curated[i]) combined.push(curated[i]);
  }
  res.json({ articles: combined.slice(0, 8), refreshedAt: Date.now() });
});

app.post('/api/bot-move', async (req, res) => {
  try {
    const { fen, elo = 1200 } = req.body || {};
    if (!fen) return res.status(400).json({ error: 'fen is required' });
    const bestUci = await stockfishWorker.chooseBotMove(fen, elo);
    const evalRes = await stockfishWorker.evaluate(fen, { depth: 8, multiPv: 1, movetimeMs: 140 });
    res.json({
      uci: bestUci,
      evalCp: evalRes.evalCp,
      mateIn: evalRes.mateIn,
      evalDisplay: formatEvalDisplay(evalRes.evalCp, evalRes.mateIn),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Bot move failed' });
  }
});

app.post('/api/evaluate', async (req, res) => {
  try {
    const { fen, depth = 11 } = req.body || {};
    if (!fen) return res.status(400).json({ error: 'fen is required' });
    const evalRes = await stockfishWorker.evaluate(fen, { depth, multiPv: 2 });
    res.json({
      ...evalRes,
      evalDisplay: formatEvalDisplay(evalRes.evalCp, evalRes.mateIn),
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Evaluation failed' });
  }
});

app.post('/api/analyze-move', async (req, res) => {
  try {
    const { fenBefore, move, ply = 1, useOllama = true } = req.body || {};
    if (!fenBefore || !move) {
      return res.status(400).json({ error: 'fenBefore and move are required' });
    }

    const beforeEval = await stockfishWorker.evaluate(fenBefore, { depth: 11, multiPv: 2 });
    const context = inspectMoveContext(fenBefore, move, beforeEval.bestUci);
    if (!context) {
      return res.status(400).json({ error: 'Invalid move for given FEN' });
    }

    const afterEval = await stockfishWorker.evaluate(context.fenAfter, { depth: 11, multiPv: 1 });
    const moverSign = context.turn === 'w' ? 1 : -1;
    const evalBeforeMover = beforeEval.evalCp * moverSign;
    const evalAfterMover = afterEval.evalCp * moverSign;
    const cpLoss = context.givesCheckmate ? 0 : Math.max(0, evalBeforeMover - evalAfterMover);
    const effectiveBestUci = context.givesCheckmate ? context.uci : beforeEval.bestUci;
    const effectiveBestSan = context.givesCheckmate ? context.san : context.bestSan;

    const secondLine = beforeEval.pvLines[1];
    const isOnlyGoodMove =
      Boolean(secondLine) &&
      (beforeEval.evalCp - secondLine.evalCp) * moverSign >= 120;

    const classification = classifyMove({
      cpLoss,
      playedUci: context.uci,
      bestUci: effectiveBestUci,
      isSacrifice: context.isMaterialSacrifice,
      givesMate: context.givesCheckmate,
      isOnlyGoodMove,
      ply,
      evalAfterMover,
    });

    const evalDisplay = formatEvalDisplay(afterEval.evalCp, afterEval.mateIn);
    const fallback = buildDeterministicExplanation({
      context,
      classification,
      cpLoss,
      evalAfterDisplay: evalDisplay,
      bestMoveSan: effectiveBestSan,
      bestMoveUci: effectiveBestUci,
      fenBefore,
      oppReplyUci: afterEval.bestUci,
      bestPvUci: beforeEval.pvLines?.[0]?.pv || [],
      afterPvUci: afterEval.pvLines?.[0]?.pv || [],
      ply,
    });

    const explanation = useOllama
      ? await explainMoveWithOllama({
          fenBefore,
          playedSan: context.san,
          bestSan: context.bestSan,
          classification,
          evalDisplay,
          motifs: context.motifs,
          oppPlan: fallback.whatItDoes,
          bestPvLine: beforeEval.pvLines?.[0]?.pv || [],
          fallback,
        })
      : { ...fallback, source: 'engine-tactical' };

    res.json({
      ply,
      turn: context.turn,
      san: context.san,
      uci: context.uci,
      from: context.from,
      to: context.to,
      bestUci: beforeEval.bestUci,
      bestSan: context.bestSan,
      evalCp: afterEval.evalCp,
      mateIn: afterEval.mateIn,
      evalDisplay,
      cpLoss,
      classification,
      motifs: context.motifs,
      explanation,
      fenBefore,
      fenAfter: context.fenAfter,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Move analysis failed' });
  }
});

app.post('/api/analyze-match', async (req, res) => {
  try {
    const { moves = [], initialFen, enrichWithOllama = true, playerColor = 'w', opponentName = 'Opponent' } = req.body || {};
    if (!Array.isArray(moves) || moves.length === 0) {
      return res.status(400).json({ error: 'moves array is required' });
    }

    const chess = initialFen ? new Chess(initialFen) : new Chess();
    const depth = Number(process.env.STOCKFISH_DEPTH) || 10;
    const perPlyMs = moves.length > 36 ? 70 : 100;
    const analysis = [];
    const whiteAccList = [];
    const blackAccList = [];
    const counts = {
      w: { Brilliant: 0, Great: 0, Best: 0, Book: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0 },
      b: { Brilliant: 0, Great: 0, Best: 0, Book: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0 },
    };

    let prevEval = await stockfishWorker.evaluate(chess.fen(), { depth, multiPv: 2, movetimeMs: perPlyMs });

    for (let i = 0; i < moves.length; i++) {
      const rawMove = typeof moves[i] === 'string' ? moves[i] : moves[i].san || moves[i].uci;
      const fenBefore = chess.fen();
      const context = inspectMoveContext(fenBefore, rawMove, prevEval.bestUci);
      if (!context) break;

      // Advance main chess state
      chess.move(context.san);
      const afterEval = await stockfishWorker.evaluate(context.fenAfter, { depth, multiPv: 2, movetimeMs: perPlyMs });

      const moverSign = context.turn === 'w' ? 1 : -1;
      const evalBeforeMover = prevEval.evalCp * moverSign;
      const evalAfterMover = afterEval.evalCp * moverSign;
      const cpLoss = context.givesCheckmate ? 0 : Math.max(0, evalBeforeMover - evalAfterMover);
      const effectiveBestUci = context.givesCheckmate ? context.uci : prevEval.bestUci;
      const effectiveBestSan = context.givesCheckmate ? context.san : context.bestSan;

      const winBefore = cpToWinPercent(evalBeforeMover);
      const winAfter = cpToWinPercent(evalAfterMover);
      const moveAcc = context.givesCheckmate ? 100 : moveAccuracyFromWinLoss(Math.max(0, winBefore - winAfter));

      if (context.turn === 'w') whiteAccList.push(moveAcc);
      else blackAccList.push(moveAcc);

      const secondLine = prevEval.pvLines[1];
      const isOnlyGoodMove =
        Boolean(secondLine) &&
        (prevEval.evalCp - secondLine.evalCp) * moverSign >= 120;

      const classification = classifyMove({
        cpLoss,
        playedUci: context.uci,
        bestUci: effectiveBestUci,
        isSacrifice: context.isMaterialSacrifice,
        givesMate: context.givesCheckmate,
        isOnlyGoodMove,
        ply: i + 1,
        evalAfterMover,
      });

      counts[context.turn][classification] = (counts[context.turn][classification] || 0) + 1;
      const evalDisplay = formatEvalDisplay(afterEval.evalCp, afterEval.mateIn);
      const isUserMove = context.turn === playerColor;
      const fallback = buildDeterministicExplanation({
        context,
        classification,
        cpLoss,
        evalAfterDisplay: evalDisplay,
        bestMoveSan: effectiveBestSan,
        bestMoveUci: effectiveBestUci,
        fenBefore,
        oppReplyUci: afterEval.bestUci,
        bestPvUci: prevEval.pvLines?.[0]?.pv || [],
        afterPvUci: afterEval.pvLines?.[0]?.pv || [],
        ply: i + 1,
        isUserMove,
        opponentName,
      });

      analysis.push({
        ply: i + 1,
        moveNumber: Math.floor(i / 2) + 1,
        turn: context.turn,
        san: context.san,
        uci: context.uci,
        from: context.from,
        to: context.to,
        bestUci: effectiveBestUci,
        bestSan: effectiveBestSan,
        bestPv: prevEval.pvLines?.[0]?.pv || [],
        evalCp: afterEval.evalCp,
        mateIn: afterEval.mateIn,
        evalDisplay,
        cpLoss,
        accuracy: Number(moveAcc.toFixed(1)),
        classification,
        motifs: context.motifs,
        explanation: { ...fallback, source: 'engine-tactical' },
        fenBefore,
        fenAfter: context.fenAfter,
      });

      prevEval = afterEval;
    }

    // Enrich turning points with Gemini 2.5 Flash (cloud) or local Ollama when available
    if (enrichWithOllama) {
      const hasGemini = Boolean(process.env.GEMINI_API_KEY);
      const ollamaStatus = hasGemini ? { online: true } : await checkOllamaHealth();
      if (hasGemini || ollamaStatus.online) {
        const keyIndices = analysis
          .map((item, idx) => ({ item, idx }))
          .filter(({ item }) =>
            ['Brilliant', 'Blunder', 'Mistake', 'Inaccuracy', 'Great'].includes(item.classification) ||
            item.motifs?.includes('Checkmate')
          )
          .slice(0, 12);

        for (let b = 0; b < keyIndices.length; b += 4) {
          const chunk = keyIndices.slice(b, b + 4);
          await Promise.all(
            chunk.map(async ({ item, idx }) => {
              analysis[idx].explanation = await explainMoveWithOllama({
                fenBefore: item.fenBefore,
                playedSan: item.san,
                bestSan: item.bestSan,
                classification: item.classification,
                evalDisplay: item.evalDisplay,
                motifs: item.motifs,
                oppPlan: item.explanation.whatItDoes,
                bestPvLine: item.bestPv || [],
                fallback: item.explanation,
                isUserMove: item.turn === playerColor,
                playerColor,
                opponentName,
              });
            })
          );
        }
      }
    }

    const avg = (arr) => (arr.length ? Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1)) : 0);

    res.json({
      whiteAccuracy: avg(whiteAccList),
      blackAccuracy: avg(blackAccList),
      counts,
      brilliantMoves: analysis.filter((m) => m.classification === 'Brilliant'),
      moves: analysis,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Match analysis failed' });
  }
});

app.post('/api/ask-coach', async (req, res) => {
  try {
    const {
      fen,
      fenBefore,
      playedSan,
      question,
      bestSan,
      evalDisplay,
      motifs,
      whyPlayed,
      whatItDoes,
      classification,
    } = req.body || {};
    if (!fen || !question) {
      return res.status(400).json({ error: 'fen and question are required' });
    }

    const activeFen = fenBefore || fen;
    const activeChess = new Chess(activeFen);
    const activeTurn = activeChess.turn();
    const [sfActive, sfCurrent] = await Promise.all([
      stockfishWorker.evaluate(activeFen, { depth: 12, multiPv: 2 }),
      fen && fen !== activeFen
        ? stockfishWorker.evaluate(fen, { depth: 11, multiPv: 2 })
        : Promise.resolve(null),
    ]);

    const bestPvSan = pvUciToSanList(activeFen, sfActive.pvLines?.[0]?.pv || [], 4);
    const oppPvSan = sfCurrent ? pvUciToSanList(fen, sfCurrent.pvLines?.[0]?.pv || [], 4) : [];

    // Derive true Stockfish best move SAN + continuation
    let verifiedBestSan = sfActive.bestUci || bestSan || null;
    let verifiedBestPurpose = '';
    if (sfActive.bestUci) {
      try {
        const tmp = new Chess(activeFen);
        const m = tmp.move({
          from: sfActive.bestUci.slice(0, 2),
          to: sfActive.bestUci.slice(2, 4),
          promotion: sfActive.bestUci[4] || undefined,
        });
        if (m) {
          verifiedBestSan = m.san;
          verifiedBestPurpose = `${m.san} (${m.captured ? `captures on ${m.to}` : `improves piece to ${m.to}`})`;
        }
      } catch {}
    }

    const verifiedEval = formatEvalDisplay(sfCurrent?.evalCp ?? sfActive.evalCp, sfCurrent?.mateIn ?? sfActive.mateIn);

    // Inspect any specific moves mentioned in the user's question (e.g. Qxh2, Rxh2, Bg6, Kc8)
    const mentionedMoves = [];
    const tokens = String(question).match(/\b([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|O-O-O|O-O)\b/g) || [];
    for (const rawTok of tokens.slice(0, 3)) {
      for (const tryFen of [activeFen, fen]) {
        try {
          const testC = new Chess(tryFen);
          const mv = testC.move(rawTok);
          if (mv) {
            const afterSf = await stockfishWorker.evaluate(testC.fen(), { depth: 10, multiPv: 1 });
            const refLine = pvUciToSanList(testC.fen(), afterSf.pvLines?.[0]?.pv || [], 3);
            let refutationSan = refLine[0] || afterSf.bestUci || '';
            const swing = (afterSf.evalCp - sfActive.evalCp) * (testC.turn() === 'w' ? -1 : 1);
            mentionedMoves.push({
              san: mv.san,
              evalAfterDisplay: formatEvalDisplay(afterSf.evalCp, afterSf.mateIn),
              refutationSan,
              refLine,
              isBlunder: swing < -140,
              swingCp: swing,
            });
            break;
          }
        } catch {}
      }
    }

    const result = await askCoachQuestion({
      fen,
      fenBefore: activeFen,
      playedSan,
      turnColor: activeTurn,
      question,
      bestSan: verifiedBestSan,
      suggestedBestSan: bestSan || verifiedBestSan,
      bestPurpose: verifiedBestPurpose,
      evalDisplay: verifiedEval || evalDisplay,
      motifs,
      whyPlayed,
      whatItDoes,
      classification,
      bestPvSan,
      oppPvSan,
      mentionedMoves,
    });
    res.json({
      ...result,
      verifiedBestSan,
      verifiedEval,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Coach failed' });
  }
});

function getLocalLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

server.listen(PORT, '0.0.0.0', async () => {
  const ips = getLocalLanIps();
  const ollama = await checkOllamaHealth();
  console.log(`\n♟️  Chess Companion Server listening on port ${PORT}`);
  console.log(`   Local:   http://localhost:${PORT}`);
  for (const ip of ips) {
    console.log(`   LAN:     http://${ip}:${PORT}`);
  }
  console.log(`   Ollama:  ${ollama.online ? `ONLINE (${ollama.model})` : 'OFFLINE (engine fallback active)'}\n`);
});
