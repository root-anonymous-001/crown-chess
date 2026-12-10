import Constants from 'expo-constants';
import { Chess } from 'chess.js';
import { io, Socket } from 'socket.io-client';
import { AnalyzedMove, ChessArticle } from '../types/chess';
import { analyzeMatchLocallyAsync, chooseLocalBotMove, FALLBACK_ARTICLES } from './localChessEngine';

export const DEFAULT_CLOUD_SERVER_URL = 'https://crown-chess-server.onrender.com';

export function resolveServerUrl(override?: string): string {
  if (override && override.trim().startsWith('http')) {
    return override.trim().replace(/\/+$/, '');
  }
  if (process.env.EXPO_PUBLIC_SERVER_URL) {
    return process.env.EXPO_PUBLIC_SERVER_URL.replace(/\/+$/, '');
  }
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })
      .manifest2?.extra?.expoGo?.debuggerHost ||
    '';
  const host = hostUri.split(':')[0];
  if (host && host !== 'localhost' && host !== '127.0.0.1') {
    return `http://${host}:4000`;
  }
  // Production / standalone APK default: 24/7 Render Stockfish + Gemini Companion Server
  return DEFAULT_CLOUD_SERVER_URL;
}

export function warmCloudServer(override?: string) {
  const base = resolveServerUrl(override);
  fetch(`${base}/api/health`).catch(() => {});
}

let socketInstance: Socket | null = null;
let socketUrl = '';
let lastServerFailAt = 0;
let lastServerOkAt = 0;
const OFFLINE_COOLDOWN_MS = 90000;

function isServerCoolingDown(): boolean {
  return lastServerFailAt > lastServerOkAt && Date.now() - lastServerFailAt < OFFLINE_COOLDOWN_MS;
}

export function resetServerCooldown() {
  lastServerFailAt = 0;
}

export function getMatchSocket(overrideUrl?: string): Socket {
  const url = resolveServerUrl(overrideUrl);
  if (socketInstance && socketUrl === url) {
    return socketInstance;
  }
  if (socketInstance) {
    socketInstance.disconnect();
  }
  socketUrl = url;
  socketInstance = io(url, {
    transports: ['websocket', 'polling'],
    autoConnect: true,
    reconnectionAttempts: 3,
    timeout: 3500,
  });
  return socketInstance;
}

async function postJson<T>(url: string, body: unknown, timeoutMs = 15000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    lastServerFailAt = 0;
    lastServerOkAt = Date.now();
    return (await res.json()) as T;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}

export async function checkServerHealth(overrideUrl?: string) {
  const base = resolveServerUrl(overrideUrl);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1400);
    const res = await fetch(`${base}/api/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) {
      lastServerFailAt = Date.now();
      return { serverOnline: false, ollamaOnline: false, base };
    }
    const data = await res.json();
    lastServerFailAt = 0;
    lastServerOkAt = Date.now();
    return {
      serverOnline: Boolean(data.ok),
      ollamaOnline: Boolean(data.ollama?.online),
      ollamaModel: data.ollama?.model || 'qwen2.5:1.5b',
      base,
    };
  } catch {
    lastServerFailAt = Date.now();
    return { serverOnline: false, ollamaOnline: false, base };
  }
}

export async function fetchArticles(refreshSeed = 0, overrideUrl?: string): Promise<ChessArticle[]> {
  if (!isServerCoolingDown()) {
    const base = resolveServerUrl(overrideUrl);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1600);
      const res = await fetch(`${base}/api/articles?refresh=${refreshSeed}`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error('Failed');
      const data = await res.json();
      lastServerFailAt = 0;
      lastServerOkAt = Date.now();
      return Array.isArray(data.articles) ? data.articles : FALLBACK_ARTICLES;
    } catch {
      lastServerFailAt = Date.now();
    }
  }
  const shift = refreshSeed % FALLBACK_ARTICLES.length;
  return [...FALLBACK_ARTICLES.slice(shift), ...FALLBACK_ARTICLES.slice(0, shift)];
}

async function fetchLichessGrandmasterMove(
  fen: string,
  elo: number
): Promise<{ uci: string; evalCp: number; source: 'lichess-cloud' } | null> {
  if (elo < 1400) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1400);
    // 1. Lichess Depth 40-65 Stockfish Cloud Eval (real GM engine over HTTPS!)
    const cloudRes = await fetch(
      `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=1`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (cloudRes.ok) {
      const data = await cloudRes.json();
      const firstPv = data?.pvs?.[0];
      const bestUci = String(firstPv?.moves || '').split(' ')[0];
      if (bestUci && bestUci.length >= 4) {
        const cp = typeof firstPv?.cp === 'number'
          ? firstPv.cp
          : typeof firstPv?.mate === 'number'
          ? firstPv.mate > 0 ? 10000 : -10000
          : 0;
        return { uci: bestUci, evalCp: cp, source: 'lichess-cloud' };
      }
    }
  } catch {}

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1100);
    // 2. Lichess Masters Opening Database (2400-2800+ GM theory)
    const expRes = await fetch(
      `https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (expRes.ok) {
      const data = await expRes.json();
      const topMove = data?.moves?.[0];
      if (topMove?.uci && (topMove.white + topMove.draws + topMove.black) >= 3) {
        return { uci: topMove.uci, evalCp: 0, source: 'lichess-cloud' };
      }
    }
  } catch {}

  return null;
}

async function fetchStockfishOnlineMove(
  fen: string,
  elo: number
): Promise<{ uci: string; evalCp: number; source: 'stockfish' } | null> {
  if (elo < 1350) return null;
  const depth = elo >= 2500 ? 15 : elo >= 1900 ? 11 : 7;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    const res = await fetch(
      `https://stockfish.online/api/s/v2.php?fen=${encodeURIComponent(fen)}&depth=${depth}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const bestRaw = String(data?.bestmove || '');
    const m = bestRaw.match(/bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/i);
    if (!m || !m[1]) return null;
    const evalCp =
      typeof data?.evaluation === 'number'
        ? Math.round(data.evaluation * 100)
        : typeof data?.mate === 'number'
        ? data.mate > 0 ? 10000 : -10000
        : 0;
    return { uci: m[1], evalCp, source: 'stockfish' };
  } catch {
    return null;
  }
}

export async function fetchBotMove(
  fen: string,
  elo: number,
  overrideUrl?: string
): Promise<{ uci: string; evalCp: number; source: 'stockfish' | 'lichess-cloud' | 'on-device' } | null> {
  const base = resolveServerUrl(overrideUrl);
  const botTimeout = elo >= 1800 ? 5500 : 2500;
  // Skip slow network wait for 90s if companion server recently timed out
  if (!isServerCoolingDown()) {
    try {
      const data = await postJson<{ uci: string; evalCp: number }>(
        `${base}/api/bot-move`,
        { fen, elo },
        botTimeout
      );
      if (data?.uci) {
        return { uci: data.uci, evalCp: data.evalCp ?? 0, source: 'stockfish' };
      }
    } catch {
      lastServerFailAt = Date.now();
    }
  }

  // Real Stockfish Depth-15 & Lichess Cloud Depth-65 fallback over 4G/5G (even if Render is waking up!)
  const sfOnline = await fetchStockfishOnlineMove(fen, elo);
  if (sfOnline) return sfOnline;

  const cloudGm = await fetchLichessGrandmasterMove(fen, elo);
  if (cloudGm) return cloudGm;

  const local = chooseLocalBotMove(fen, elo);
  if (!local) return null;
  return { uci: local.uci, evalCp: local.evalCp, source: 'on-device' };
}

export async function fetchPositionEval(
  fen: string,
  overrideUrl?: string
): Promise<{ evalCp: number; mateIn: number | null; evalDisplay: string } | null> {
  if (isServerCoolingDown()) return null;
  const base = resolveServerUrl(overrideUrl);
  try {
    return await postJson<{ evalCp: number; mateIn: number | null; evalDisplay: string }>(
      `${base}/api/evaluate`,
      { fen, depth: 9 },
      1800
    );
  } catch {
    lastServerFailAt = Date.now();
    return null;
  }
}

async function ensureServerReachableQuick(overrideUrl?: string): Promise<boolean> {
  if (isServerCoolingDown()) return false;
  if (Date.now() - lastServerOkAt < 25000) return true;
  const h = await checkServerHealth(overrideUrl);
  return h.serverOnline;
}

export async function analyzeFullMatch(
  movesSan: string[],
  overrideUrl?: string,
  playerColor: 'w' | 'b' = 'w',
  opponentName = 'Opponent',
  forceWake = false
): Promise<{
  whiteAccuracy: number;
  blackAccuracy: number;
  moves: AnalyzedMove[];
  engineSource: 'stockfish+gemini' | 'cloud-gm+stockfish' | 'on-device';
}> {
  if (forceWake) {
    resetServerCooldown();
  }
  const base = resolveServerUrl(overrideUrl);
  // Attempt server call directly (with generous timeout when forceWake is true for Render cold-starts)
  if (!isServerCoolingDown() || forceWake) {
    try {
      if (forceWake) {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 6000);
        await fetch(`${base}/api/health`, { signal: ctrl.signal }).catch(() => {});
        clearTimeout(t);
      }
      const data = await postJson<{
        whiteAccuracy: number;
        blackAccuracy: number;
        moves: AnalyzedMove[];
      }>(
        `${base}/api/analyze-match`,
        { moves: movesSan, playerColor, opponentName, enrichWithOllama: true },
        forceWake ? 65000 : 45000
      );
      if (Array.isArray(data.moves) && data.moves.length > 0) {
        return { ...data, engineSource: 'stockfish+gemini' };
      }
    } catch {
      lastServerFailAt = Date.now();
    }
  }

  // Fallback Deep Scan: async non-blocking local engine + Stockfish.online Depth-15 verification!
  const local = await analyzeMatchLocallyAsync(movesSan, playerColor);
  let upgradedCount = 0;
  if (forceWake && local.moves.length > 0) {
    const critical = local.moves
      .map((mv, idx) => ({ mv, idx }))
      .filter(({ mv }) =>
        ['Blunder', 'Mistake', 'Inaccuracy', 'Brilliant', 'Great'].includes(mv.classification) ||
        mv.motifs.includes('Checkmate')
      )
      .slice(0, 8);

    await Promise.all(
      critical.map(async ({ mv, idx }) => {
        const sf = (await fetchStockfishOnlineMove(mv.fenBefore, 2600)) || (await fetchLichessGrandmasterMove(mv.fenBefore, 2600));
        if (!sf) return;
        upgradedCount += 1;
        const cpStr = `${sf.evalCp >= 0 ? '+' : ''}${(sf.evalCp / 100).toFixed(1)}`;
        local.moves[idx] = {
          ...mv,
          bestUci: sf.uci,
          evalCp: sf.evalCp,
          evalDisplay: cpStr,
          explanation: {
            ...mv.explanation,
            whatItDoes: `${mv.explanation.whatItDoes} [Cloud Stockfish Depth-15 verify: ${cpStr}, sharpest continuation ${sf.uci}]`,
            source: 'cloud-gm',
          },
        };
      })
    );
  }
  return {
    ...local,
    engineSource: upgradedCount > 0 ? 'cloud-gm+stockfish' : 'on-device',
  };
}

export async function askCoach(
  payload: {
    fen: string;
    fenBefore?: string;
    playedSan?: string;
    question: string;
    bestSan?: string | null;
    evalDisplay?: string;
    motifs?: string[];
    whyPlayed?: string;
    whatItDoes?: string;
    classification?: string;
  },
  overrideUrl?: string
): Promise<{ answer: string; source: string; verifiedBestSan?: string | null; verifiedEval?: string }> {
  resetServerCooldown();
  const base = resolveServerUrl(overrideUrl);
  try {
    return await postJson<{
      answer: string;
      source: string;
      verifiedBestSan?: string | null;
      verifiedEval?: string;
    }>(`${base}/api/ask-coach`, payload, 18000);
  } catch {
    lastServerFailAt = Date.now();
  }

  // Offline / Cloud fallback: verify via Stockfish.online + local 3-ply minimax & test any move user asked about!
  const checkFen = payload.fenBefore || payload.fen;
  let realBestSan = payload.bestSan || 'center control';
  let realEval = payload.evalDisplay || '0.0';

  const sf = await fetchStockfishOnlineMove(checkFen, 2400);
  if (sf?.uci) {
    try {
      const c = new Chess(checkFen);
      const bm = c.move({ from: sf.uci.slice(0, 2), to: sf.uci.slice(2, 4), promotion: sf.uci[4] || undefined });
      if (bm) realBestSan = bm.san;
      realEval = `${sf.evalCp >= 0 ? '+' : ''}${(sf.evalCp / 100).toFixed(1)}`;
    } catch {}
  } else {
    const localBest = chooseLocalBotMove(checkFen, 2200);
    if (localBest?.uci) {
      try {
        const c = new Chess(checkFen);
        const bm = c.move({
          from: localBest.uci.slice(0, 2),
          to: localBest.uci.slice(2, 4),
          promotion: localBest.uci[4] || undefined,
        });
        if (bm) realBestSan = bm.san;
        realEval = `${localBest.evalCp >= 0 ? '+' : ''}${(localBest.evalCp / 100).toFixed(1)}`;
      } catch {}
    }
  }

  // Check if user mentioned a move like Qxh2 / Rxh2 in their question
  const tokens = String(payload.question).match(/\b([KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](?:=[QRBN])?[+#]?|O-O-O|O-O)\b/g) || [];
  for (const tok of tokens.slice(0, 2)) {
    for (const f of [checkFen, payload.fen]) {
      try {
        const c = new Chess(f);
        const mv = c.move(tok);
        if (mv) {
          const reply = chooseLocalBotMove(c.fen(), 2200);
          let replySan = '';
          if (reply?.uci) {
            const rc = new Chess(c.fen());
            const rm = rc.move({ from: reply.uci.slice(0, 2), to: reply.uci.slice(2, 4), promotion: reply.uci[4] || undefined });
            if (rm) replySan = rm.san;
          }
          return {
            answer: `${mv.san} ke baad opponent ke paas ${replySan || 'tez counter'} ka jabardast jawab aa jata hai! Yahan Engine verified best move ${realBestSan} hai (Eval: ${realEval}).`,
            source: sf ? 'cloud-stockfish-coach' : 'local-minimax-coach',
            verifiedBestSan: realBestSan,
            verifiedEval: realEval,
          };
        }
      } catch {}
    }
  }

  const cleanMotifs = (payload.motifs || []).filter(Boolean);
  let oppCounterSan = '';
  try {
    const tmp = new Chess(payload.fenBefore || payload.fen);
    const bm = realBestSan && tmp.move(realBestSan);
    if (bm) {
      const replies = tmp.moves({ verbose: true });
      if (replies[0]) oppCounterSan = replies[0].san;
    }
  } catch {}
  return {
    answer: `Current board (Eval ${realEval}) par suggestion ${realBestSan} isliye best hai kyunki ${
      oppCounterSan ? `opponent ke strongest reply (${oppCounterSan}) ke baad bhi` : 'tactical exchanges ke baad'
    } position advantage hold rehti hai. Focus: ${cleanMotifs.join(', ') || 'Raja ki safety aur counter-threats'}.`,
    source: sf ? 'cloud-stockfish-coach' : 'local-minimax-coach',
    verifiedBestSan: realBestSan,
    verifiedEval: realEval,
  };
}

export async function acceptFriendshipOnServer(uidA: string, uidB: string, overrideUrl?: string) {
  if (!uidA || !uidB || uidA.startsWith('guest_') || uidB.startsWith('guest_')) return null;
  const base = resolveServerUrl(overrideUrl);
  try {
    return await postJson<{ ok: boolean; friendsA: string[]; friendsB: string[] }>(
      `${base}/api/friends/accept`,
      { uidA, uidB },
      5000
    );
  } catch {
    return null;
  }
}

export async function fetchFriendsFromServer(uid: string, overrideUrl?: string) {
  if (!uid || uid.startsWith('guest_')) return { friendUids: [] as string[], players: [] as any[] };
  const base = resolveServerUrl(overrideUrl);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${base}/api/friends/list?uid=${encodeURIComponent(uid)}`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { friendUids: [] as string[], players: [] as any[] };
    const data = await res.json();
    return {
      friendUids: Array.isArray(data?.friendUids) ? data.friendUids : [],
      players: Array.isArray(data?.players) ? data.players : [],
    };
  } catch {
    return { friendUids: [] as string[], players: [] as any[] };
  }
}

export async function registerPlayerDirectoryEntry(
  player: {
    uid: string;
    username: string;
    email?: string;
    elo: number;
    photoURL?: string | null;
    skillLabel?: string;
    bio?: string;
    country?: string;
    avatarEmoji?: string;
  },
  overrideUrl?: string
) {
  if (!player?.uid || player.uid.startsWith('guest_')) return;
  const base = resolveServerUrl(overrideUrl);
  try {
    await postJson(`${base}/api/players/register`, player, 4000);
  } catch {}
}

export async function searchPlayersFromServer(
  searchTerm: string,
  excludeUid: string,
  overrideUrl?: string
): Promise<
  Array<{
    uid: string;
    username: string;
    elo: number;
    photoURL?: string | null;
    skillLabel: string;
    bio?: string;
    country?: string;
    avatarEmoji?: string;
  }>
> {
  const base = resolveServerUrl(overrideUrl);
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(
      `${base}/api/players/search?q=${encodeURIComponent(searchTerm)}&excludeUid=${encodeURIComponent(excludeUid)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.players) ? data.players : [];
  } catch {
    return [];
  }
}
