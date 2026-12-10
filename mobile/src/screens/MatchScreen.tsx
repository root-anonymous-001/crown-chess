import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chess, Move } from 'chess.js';
import { Ionicons } from '@expo/vector-icons';
import { AudioModule } from 'expo-audio';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import {
  BOARD_THEMES,
  getBotLabelForElo,
  PIECE_STYLES,
} from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchBotMove,
  fetchPositionEval,
  getMatchSocket,
} from '../services/apiService';
import {
  completePlacementTest,
  computeEloDelta,
  finishFirestoreOnlineMatch,
  joinGlobalFirestoreMatchmaking,
  OnlineChatMessage,
  pushFirestoreOnlineMove,
  pushFirestoreOnlineVoiceSignal,
  recordMatchChatMessage,
  resignFirestoreOnlineMatch,
  saveMatchAndUpdateStats,
  sendFirestoreOnlineChat,
  sendFirestoreOnlineHeartbeat,
  sendNotification,
  subscribeFirestoreOnlineMatch,
  updateFirestoreOnlineVoice,
  updateMatchAnalysisInStore,
} from '../services/firestoreService';
import { analyzeMatchLocallyAsync, evaluateStaticCp, quickAnalyzeMatch } from '../services/localChessEngine';
import { evaluateJohnyTrainerMove, JohnyCoachFeedback } from '../services/trainingCoach';
import { playChessEffect, SoundEffectType } from '../services/soundService';
import {
  BoardThemeId,
  ClassificationCounts,
  MatchRecord,
  PieceStyleId,
  PlacementTestRecord,
  TimeCategory,
} from '../types/chess';
import { InterstitialAdModal } from '../components/AdBannerSlot';
import { BoardHitEffect, ChessBoardView } from '../components/ChessBoardView';
import { ChessPieceSvg } from '../components/ChessPieceSvg';
import { EvaluationBar } from '../components/EvaluationBar';
import { GameOverCelebrationModal } from '../components/GameOverCelebrationModal';
import { WebRtcVoiceBridge } from '../components/WebRtcVoiceBridge';

export type MatchRouteParams = {
  mode: 'bot' | 'online' | 'local1v1';
  timeControl: string;
  category: TimeCategory;
  botElo?: number;
  playerColor?: 'w' | 'b';
  preferredColor?: 'random' | 'w' | 'b';
  isRated?: boolean;
  eloRange?: 'any' | '100' | '250';
  isPlacementTest?: boolean;
  isTrainerMode?: boolean;
  autoFlip?: boolean;
};

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec < 10 ? '0' : ''}${sec}`;
}

const START_COUNTS: Record<'q' | 'r' | 'b' | 'n' | 'p', number> = { q: 1, r: 2, b: 2, n: 2, p: 8 };
const PIECE_VALS: Record<'q' | 'r' | 'b' | 'n' | 'p', number> = { q: 9, r: 5, b: 3, n: 3, p: 1 };

function computeCapturedPieces(fen: string): {
  capturedByWhite: Array<'q' | 'r' | 'b' | 'n' | 'p'>;
  capturedByBlack: Array<'q' | 'r' | 'b' | 'n' | 'p'>;
  whiteLead: number;
} {
  try {
    const c = new Chess(fen);
    const curW: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
    const curB: Record<string, number> = { q: 0, r: 0, b: 0, n: 0, p: 0 };
    for (const row of c.board()) {
      for (const sq of row) {
        if (!sq || sq.type === 'k') continue;
        if (sq.color === 'w') curW[sq.type] = (curW[sq.type] || 0) + 1;
        else curB[sq.type] = (curB[sq.type] || 0) + 1;
      }
    }
    const order: Array<'q' | 'r' | 'b' | 'n' | 'p'> = ['q', 'r', 'b', 'n', 'p'];
    const capturedByWhite: Array<'q' | 'r' | 'b' | 'n' | 'p'> = [];
    const capturedByBlack: Array<'q' | 'r' | 'b' | 'n' | 'p'> = [];
    let whiteScore = 0;
    let blackScore = 0;
    for (const t of order) {
      const lostB = Math.max(0, START_COUNTS[t] - (curB[t] || 0));
      for (let i = 0; i < lostB; i++) {
        capturedByWhite.push(t);
        whiteScore += PIECE_VALS[t];
      }
      const lostW = Math.max(0, START_COUNTS[t] - (curW[t] || 0));
      for (let i = 0; i < lostW; i++) {
        capturedByBlack.push(t);
        blackScore += PIECE_VALS[t];
      }
    }
    return { capturedByWhite, capturedByBlack, whiteLead: whiteScore - blackScore };
  } catch {
    return { capturedByWhite: [], capturedByBlack: [], whiteLead: 0 };
  }
}

export function MatchScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<{ Match: MatchRouteParams }, 'Match'>>();
  const { userProfile, refreshProfile } = useAuth();

  const pendingTest = userProfile?.pendingPlacementTest;
  const isPlacementTest = Boolean(route.params?.isPlacementTest || pendingTest);
  const isTrainerMode = Boolean(route.params?.isTrainerMode);

  const params: MatchRouteParams = route.params || {
    mode: 'bot',
    timeControl: '5+0',
    category: 'bot',
    botElo: pendingTest?.claimedElo || 1000,
    isPlacementTest,
  };
  const isLocal1v1 = !isPlacementTest && params.mode === 'local1v1';
  const [autoFlip1v1, setAutoFlip1v1] = useState(Boolean(params.autoFlip));

  const { width } = useWindowDimensions();
  const {
    palette,
    boardTheme,
    pieceStyle,
    is3DMode,
    soundEnabled,
    hapticsEnabled,
    evalBarEnabled,
    serverUrlOverride,
    updatePref,
  } = useTheme();

  const [baseMinStr, incStr] = (params.timeControl || '5+0').split('+');
  const baseMs = (Number(baseMinStr) || 5) * 60 * 1000;
  const incMs = (Number(incStr) || 0) * 1000;

  const chessRef = useRef(new Chess());
  const [fen, setFen] = useState(chessRef.current.fen());
  const [movesSan, setMovesSan] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [hitEffect, setHitEffect] = useState<BoardHitEffect | null>(null);

  const [myColor, setMyColor] = useState<'w' | 'b'>(params.playerColor || 'w');
  const [flipped, setFlipped] = useState((params.playerColor || 'w') === 'b');
  const [isBotActive, setIsBotActive] = useState(isPlacementTest || params.mode === 'bot');
  const initialBotElo = isPlacementTest
    ? pendingTest?.claimedElo || params.botElo || 700
    : params.botElo || 1000;
  const [botElo, setBotElo] = useState(initialBotElo);
  const [opponentName, setOpponentName] = useState(
    isPlacementTest
      ? `Placement Examiner (${initialBotElo})`
      : isTrainerMode
      ? `Johny the GM (${initialBotElo})`
      : isLocal1v1
      ? 'Player 2 (Black)'
      : params.mode === 'bot'
      ? `${getBotLabelForElo(initialBotElo)} (${initialBotElo})`
      : 'Searching...'
  );
  const [johnyFeedback, setJohnyFeedback] = useState<JohnyCoachFeedback | null>(null);
  const [trainerPaused, setTrainerPaused] = useState(false);
  const [opponentElo, setOpponentElo] = useState(isLocal1v1 ? userProfile?.elo || 400 : initialBotElo);
  const [opponentUid, setOpponentUid] = useState(
    isLocal1v1 ? 'local_p2' : params.mode === 'bot' || isPlacementTest ? 'crown_bot' : ''
  );
  const [onlineMatchId, setOnlineMatchId] = useState<string | null>(null);
  const [firestoreMatchId, setFirestoreMatchId] = useState<string | null>(null);
  const [searchingOnline, setSearchingOnline] = useState(!isPlacementTest && params.mode === 'online');
  const [searchSeconds, setSearchSeconds] = useState(0);
  const [selfOfflineSec, setSelfOfflineSec] = useState(0);
  const [oppOfflineSec, setOppOfflineSec] = useState(0);
  const matchedLockRef = useRef(false);
  const oppLastSeenRef = useRef<number>(Date.now());
  const oppSocketOfflineSinceRef = useRef<number | null>(null);

  const [whiteTimeMs, setWhiteTimeMs] = useState(baseMs);
  const [blackTimeMs, setBlackTimeMs] = useState(baseMs);
  const whiteTimeRef = useRef(baseMs);
  const blackTimeRef = useRef(baseMs);
  const syncWhiteClock = useCallback((ms: number) => {
    const safe = Math.max(0, ms);
    whiteTimeRef.current = safe;
    setWhiteTimeMs(safe);
  }, []);
  const syncBlackClock = useCallback((ms: number) => {
    const safe = Math.max(0, ms);
    blackTimeRef.current = safe;
    setBlackTimeMs(safe);
  }, []);
  const [evalCp, setEvalCp] = useState(0);
  const [mateIn, setMateIn] = useState<number | null>(null);
  const [botThinking, setBotThinking] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [gameOverState, setGameOverState] = useState<{
    result: 'win' | 'loss' | 'draw';
    reason: string;
    savedMatch?: MatchRecord;
    demotionTriggered?: boolean;
    placementResult?: PlacementTestRecord;
  } | null>(null);
  const [showInterstitial, setShowInterstitial] = useState(false);
  const [pendingAnalyzeMatch, setPendingAnalyzeMatch] = useState<MatchRecord | null>(null);

  const [voiceActive, setVoiceActive] = useState(false);
  const [voiceInitiator, setVoiceInitiator] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('idle');
  const [incomingVoiceReq, setIncomingVoiceReq] = useState<{ fromName: string } | null>(null);
  const [incomingSignal, setIncomingSignal] = useState<{ id: string; signal: unknown } | null>(null);
  const voiceSessionStartedAtRef = useRef<number>(0);
  const processedVoiceSignalsRef = useRef<Set<string>>(new Set());

  const [chatOpen, setChatOpen] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [chatMessages, setChatMessages] = useState<OnlineChatMessage[]>([]);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const chatOpenRef = useRef(false);
  chatOpenRef.current = chatOpen;
  const inGameChatScrollRef = useRef<any>(null);

  useEffect(() => {
    if (chatOpen) {
      setTimeout(() => inGameChatScrollRef.current?.scrollToEnd({ animated: false }), 65);
    }
  }, [chatOpen, chatMessages.length]);

  const [reviewPlyIndex, setReviewPlyIndex] = useState<number | null>(null);
  const lastTurnAtRef = useRef<number>(Date.now());
  const moveTimesRef = useRef<number[]>([]);
  const allPlyTimesRef = useRef<number[]>([]);
  const gameEndedRef = useRef(false);

  const goExit = useCallback(() => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('MainTabs');
    }
  }, [navigation]);

  const triggerMoveEffects = useCallback(
    (move: Move, currentChess: Chess) => {
      let kind: BoardHitEffect['kind'] = 'move';
      let sound: SoundEffectType = 'move';

      if (currentChess.isCheckmate()) {
        kind = 'checkmate';
        sound = 'check';
      } else if (currentChess.inCheck()) {
        kind = 'check';
        sound = 'check';
      } else if (move.promotion) {
        kind = 'promote';
        sound = 'promote';
      } else if (move.captured) {
        kind = 'capture';
        sound = 'capture';
      } else if (move.flags.includes('k') || move.flags.includes('q')) {
        kind = 'castle';
        sound = 'castle';
      }

      setHitEffect({ id: Date.now(), square: move.to, kind });
      playChessEffect(sound, { soundEnabled, hapticsEnabled });
    },
    [soundEnabled, hapticsEnabled]
  );

  const refreshEval = useCallback(
    async (currentFen: string) => {
      if (!evalBarEnabled) return;
      const staticCp = evaluateStaticCp(new Chess(currentFen));
      setEvalCp(staticCp);
      const serverEval = await fetchPositionEval(currentFen, serverUrlOverride);
      if (serverEval) {
        setEvalCp(serverEval.evalCp);
        setMateIn(serverEval.mateIn);
      }
    },
    [evalBarEnabled, serverUrlOverride]
  );

  const finalizeMatch = useCallback(
    (result: 'win' | 'loss' | 'draw', reason: string) => {
      if (gameEndedRef.current) return;
      gameEndedRef.current = true;
      setVoiceActive(false);
      setBotThinking(false);
      setSelfOfflineSec(0);
      setOppOfflineSec(0);

      playChessEffect(result === 'win' ? 'victory' : 'defeat', { soundEnabled, hapticsEnabled });

      const sanHistory = chessRef.current.history();
      const recordedTimes = [...moveTimesRef.current];
      const allPlyTimes = [...allPlyTimesRef.current];
      const isAbort = reason.toLowerCase().includes('abort');
      const eloBefore = userProfile?.elo || 400;
      const score: 1 | 0.5 | 0 = result === 'win' ? 1 : result === 'draw' ? 0.5 : 0;
      const estimatedDelta =
        isAbort || params.isRated === false ? 0 : computeEloDelta(eloBefore, opponentElo, score);

      // Instant <40ms static pass so Move Breakdown, Accuracy & 2P Comparison display at 0ms!
      const instantAnalysis =
        sanHistory.length > 0 && !isAbort ? quickAnalyzeMatch(sanHistory, myColor) : null;

      const optimisticMatch: MatchRecord = {
        id: `m_temp_${Date.now()}`,
        mode: isBotActive ? 'bot' : params.category === 'bot' ? 'blitz' : params.category,
        timeControl: params.timeControl,
        isBot: isBotActive,
        isLocal1v1,
        isPlacementTest,
        isRated: !isAbort && params.isRated !== false,
        botElo: isBotActive ? botElo : undefined,
        playerColor: myColor,
        opponentUid: opponentUid || 'opponent',
        opponentName,
        opponentElo,
        result,
        reason,
        whiteAccuracy: instantAnalysis?.whiteAccuracy || 0,
        blackAccuracy: instantAnalysis?.blackAccuracy || 0,
        movesSan: sanHistory,
        moveTimesMs: recordedTimes,
        allPlyTimesMs: allPlyTimes,
        classificationCounts: instantAnalysis?.counts,
        analyzedMoves: instantAnalysis?.moves || [],
        brilliantMovesCount: instantAnalysis?.counts.Brilliant || 0,
        eloBefore,
        eloAfter: Math.max(100, eloBefore + estimatedDelta),
        eloDelta: estimatedDelta,
        createdAt: Date.now(),
      };

      const showPopupNow = () => {
        setGameOverState({
          result,
          reason,
          savedMatch: optimisticMatch,
        });
      };

      if (reason === 'Checkmate' || reason === 'Stalemate') {
        setTimeout(showPopupNow, 650);
      } else {
        showPopupNow();
      }

      if (!isAbort) {
        void (async () => {
          try {
            let activeProfile = userProfile;
            let placementResult: PlacementTestRecord | undefined;
            let persistedMatch: MatchRecord = optimisticMatch;

            // 1. Save match IMMEDIATELY so Match History & Stats NEVER drop if user exits right away!
            if (activeProfile) {
              if (isPlacementTest && activeProfile.pendingPlacementTest) {
                const initAcc =
                  (myColor === 'w' ? instantAnalysis?.whiteAccuracy : instantAnalysis?.blackAccuracy) || 48;
                const testOutcome = await completePlacementTest(activeProfile, {
                  result,
                  accuracy: initAcc,
                  movesSan: sanHistory,
                  reason,
                });
                activeProfile = testOutcome.updatedProfile;
                placementResult = testOutcome.testRecord;
              }

              const saved = await saveMatchAndUpdateStats(activeProfile, {
                mode: isBotActive ? 'bot' : params.category === 'bot' ? 'blitz' : params.category,
                timeControl: params.timeControl,
                isBot: isBotActive,
                isLocal1v1,
                isPlacementTest,
                isRated: params.isRated !== false,
                ...(isBotActive ? { botElo } : {}),
                playerColor: myColor,
                opponentUid: opponentUid || 'opponent',
                opponentName,
                opponentElo,
                result,
                reason,
                whiteAccuracy: instantAnalysis?.whiteAccuracy || 0,
                blackAccuracy: instantAnalysis?.blackAccuracy || 0,
                movesSan: sanHistory,
                moveTimesMs: recordedTimes,
                allPlyTimesMs: allPlyTimes,
                classificationCounts: instantAnalysis?.counts,
                analyzedMoves: instantAnalysis?.moves || [],
                brilliantMovesCount: instantAnalysis?.counts.Brilliant || 0,
              });
              activeProfile = saved.updatedProfile;
              persistedMatch = {
                ...saved.savedMatch,
                isLocal1v1,
                moveTimesMs: recordedTimes,
                allPlyTimesMs: allPlyTimes,
              };
              refreshProfile(saved.updatedProfile);
              setGameOverState((prev) =>
                prev
                  ? {
                      ...prev,
                      savedMatch: persistedMatch,
                      demotionTriggered: saved.demotionTriggered,
                      placementResult,
                    }
                  : prev
              );
            }

            // 2. Refine full Chess.com You-vs-Opponent stats smoothly in background without blocking!
            const localAna = sanHistory.length > 0 ? await analyzeMatchLocallyAsync(sanHistory, myColor) : null;
            if (localAna) {
              const counts: ClassificationCounts = {
                Brilliant: 0, Great: 0, Best: 0, Book: 0,
                Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0,
              };
              for (const mv of localAna.moves) {
                if (mv.turn === myColor) {
                  counts[mv.classification] = (counts[mv.classification] || 0) + 1;
                }
              }
              const whiteAcc = localAna.whiteAccuracy || 0;
              const blackAcc = localAna.blackAccuracy || 0;
              const refinedMatch: MatchRecord = {
                ...persistedMatch,
                whiteAccuracy: whiteAcc,
                blackAccuracy: blackAcc,
                classificationCounts: counts,
                analyzedMoves: localAna.moves,
                brilliantMovesCount: counts.Brilliant,
                moveTimesMs: recordedTimes,
                allPlyTimesMs: allPlyTimes,
              };

              setGameOverState((prev) =>
                prev ? { ...prev, savedMatch: refinedMatch } : prev
              );

              if (activeProfile) {
                await updateMatchAnalysisInStore(activeProfile.uid, persistedMatch.id, {
                  whiteAccuracy: whiteAcc,
                  blackAccuracy: blackAcc,
                  classificationCounts: counts,
                  analyzedMoves: localAna.moves,
                  brilliantMovesCount: counts.Brilliant,
                  moveTimesMs: recordedTimes,
                  allPlyTimesMs: allPlyTimes,
                }).catch(() => {});
              }
            }
          } catch {}
        })();
      }
    },
    [
      soundEnabled,
      hapticsEnabled,
      opponentName,
      userProfile,
      isPlacementTest,
      isBotActive,
      params.category,
      params.timeControl,
      params.isRated,
      botElo,
      myColor,
      opponentUid,
      opponentElo,
      refreshProfile,
    ]
  );

  const checkGameEnd = useCallback(() => {
    const c = chessRef.current;
    if (!c.isGameOver()) return false;
    if (c.isCheckmate()) {
      const loser = c.turn();
      const winner = loser === 'w' ? 'b' : 'w';
      const didWin = isLocal1v1 ? winner === 'w' : winner === myColor;
      finalizeMatch(didWin ? 'win' : 'loss', 'Checkmate');
    } else if (c.isStalemate()) {
      finalizeMatch('draw', 'Stalemate');
    } else if (c.isThreefoldRepetition()) {
      finalizeMatch('draw', 'Threefold Repetition');
    } else if (c.isInsufficientMaterial()) {
      finalizeMatch('draw', 'Insufficient Material');
    } else {
      finalizeMatch('draw', '50-Move / Draw');
    }
    return true;
  }, [finalizeMatch, myColor, isLocal1v1]);

  // Keep latest callbacks in refs so the Bot turn effect never cancels itself on unrelated re-renders
  const effectsRef = useRef(triggerMoveEffects);
  effectsRef.current = triggerMoveEffects;
  const evalRef = useRef(refreshEval);
  evalRef.current = refreshEval;
  const gameEndRef = useRef(checkGameEnd);
  gameEndRef.current = checkGameEnd;
  const finalizeRef = useRef(finalizeMatch);
  finalizeRef.current = finalizeMatch;

  // Bot turn runner (pauses automatically if Johny the GM spots a major player threat & prompts Undo!)
  useEffect(() => {
    if (!isBotActive || gameEndedRef.current || searchingOnline || trainerPaused) return;
    const c = chessRef.current;
    if (c.isGameOver() || c.turn() === myColor) {
      setBotThinking(false);
      return;
    }

    let cancelled = false;
    setBotThinking(true);
    const delayMs = botElo < 500 ? 350 : 220;

    const timer = setTimeout(async () => {
      try {
        const res = await fetchBotMove(c.fen(), botElo, serverUrlOverride);
        if (cancelled || gameEndedRef.current || !res) return;

        let move: Move | null = null;
        try {
          const uci = res.uci;
          move = c.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: (uci[4] as 'q' | 'r' | 'b' | 'n') || 'q',
          });
        } catch {
          move = null;
        }

        // Safety fallback: never get stuck if engine move fails validation
        if (!move) {
          const fallbackMoves = c.moves({ verbose: true });
          if (fallbackMoves.length > 0) {
            move = c.move(fallbackMoves[0]);
          }
        }

        if (move) {
          // Bot finished moving -> store bot ply duration & reset stopwatch for user's turn
          const now = Date.now();
          allPlyTimesRef.current.push(Math.max(100, now - lastTurnAtRef.current));
          lastTurnAtRef.current = now;
          setReviewPlyIndex(null);
          setFen(c.fen());
          setMovesSan(c.history());
          setLastMove({ from: move.from, to: move.to });
          effectsRef.current(move, c);
          if (move.color === 'w') syncWhiteClock(whiteTimeRef.current + incMs);
          else syncBlackClock(blackTimeRef.current + incMs);
          evalRef.current(c.fen());
          gameEndRef.current();
        }
      } finally {
        if (!cancelled) {
          setBotThinking(false);
        }
      }
    }, delayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setBotThinking(false);
    };
  }, [fen, isBotActive, searchingOnline, trainerPaused, myColor, botElo, serverUrlOverride, incMs]);

  // Worldwide Online Matchmaking (Firestore Global Cloud Queue + Companion Socket.IO)
  useEffect(() => {
    if (isPlacementTest || params.mode !== 'online') return;
    matchedLockRef.current = false;
    setSearchSeconds(0);

    const secTimer = setInterval(() => {
      setSearchSeconds((s) => s + 1);
    }, 1000);

    let stopFirestoreQueue: (() => void) | null = null;
    let cancelled = false;
    const socket = getMatchSocket(serverUrlOverride);

    const claimMatchLock = () => {
      if (matchedLockRef.current || cancelled) return false;
      matchedLockRef.current = true;
      clearInterval(secTimer);
      setSearchingOnline(false);
      setIsBotActive(false);
      return true;
    };

    const onFound = (data: any) => {
      if (!claimMatchLock()) return;
      if (stopFirestoreQueue) stopFirestoreQueue();
      setOnlineMatchId(data.matchId);
      setMyColor(data.myColor);
      setFlipped(data.myColor === 'b');
      const opp = data.myColor === 'w' ? data.black : data.white;
      setOpponentName(opp.username);
      setOpponentElo(opp.elo);
      setOpponentUid(opp.uid);
    };

    const onMoved = (data: any) => {
      if (!data?.move) return;
      const c = chessRef.current;
      if (c.fen() !== data.fen) {
        try {
          const mv = c.move({
            from: data.move.from,
            to: data.move.to,
            promotion: data.move.promotion || 'q',
          });
          if (mv) {
            const now = Date.now();
            allPlyTimesRef.current.push(Math.max(100, now - lastTurnAtRef.current));
            lastTurnAtRef.current = now;
            setReviewPlyIndex(null);
            setFen(c.fen());
            setMovesSan(c.history());
            setLastMove({ from: mv.from, to: mv.to });
            effectsRef.current(mv, c);
            evalRef.current(c.fen());
          }
        } catch {}
      }
      if (typeof data.whiteTimeMs === 'number' && data.whiteTimeMs < whiteTimeRef.current) {
        syncWhiteClock(data.whiteTimeMs);
      }
      if (typeof data.blackTimeMs === 'number' && data.blackTimeMs < blackTimeRef.current) {
        syncBlackClock(data.blackTimeMs);
      }
      if (data.result) {
        const res =
          data.result.winner === 'draw'
            ? 'draw'
            : data.result.winner === myColor
            ? 'win'
            : 'loss';
        finalizeRef.current(res, data.result.reason);
      }
    };

    const onEnded = (data: any) => {
      const res =
        data.winner === 'draw' ? 'draw' : data.winner === myColor ? 'win' : 'loss';
      finalizeRef.current(res, data.reason || 'Match Ended');
    };

    const onOppOffline = () => {
      if (!oppSocketOfflineSinceRef.current) {
        oppSocketOfflineSinceRef.current = Date.now();
      }
    };

    const onOppOnline = () => {
      oppSocketOfflineSinceRef.current = null;
      setOppOfflineSec(0);
    };

    const onVoiceRequested = (data: any) => {
      playChessEffect('notify', { soundEnabled, hapticsEnabled });
      voiceSessionStartedAtRef.current = Date.now();
      setIncomingVoiceReq({ fromName: data.fromName || 'Opponent' });
    };

    const onVoiceAccepted = () => {
      processedVoiceSignalsRef.current.clear();
      setVoiceInitiator(true);
      setVoiceActive(true);
      setVoiceStatus('connecting');
    };

    const onVoiceDeclined = () => {
      setVoiceActive(false);
      setVoiceStatus('idle');
      Alert.alert('Voice Chat', `${opponentName} declined the voice call.`);
    };

    const onVoiceSignal = (data: any) => {
      if (data?.fromUid !== userProfile?.uid && data?.signal) {
        setIncomingSignal({
          id: `sock_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          signal: data.signal,
        });
      }
    };

    const onVoiceEnded = () => {
      setVoiceActive(false);
      setVoiceStatus('idle');
    };

    const onChatted = (msg: OnlineChatMessage) => {
      if (!msg?.text || msg.senderUid === userProfile?.uid) return;
      playChessEffect('notify', { soundEnabled, hapticsEnabled });
      setChatMessages((prev) => (prev.some((x) => x.id === msg.id) ? prev : [...prev, msg]));
      if (!chatOpenRef.current) setUnreadChatCount((n) => n + 1);
    };

    socket.on('matchmaking:found', onFound);
    socket.on('match:moved', onMoved);
    socket.on('match:ended', onEnded);
    socket.on('match:opponent_offline', onOppOffline);
    socket.on('match:opponent_online', onOppOnline);
    socket.on('match:chatted', onChatted);
    socket.on('voice:requested', onVoiceRequested);
    socket.on('voice:accepted', onVoiceAccepted);
    socket.on('voice:declined', onVoiceDeclined);
    socket.on('voice:signal', onVoiceSignal);
    socket.on('voice:ended', onVoiceEnded);

    const queueUid = userProfile?.uid || `guest_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    socket.emit('presence:register', {
      uid: queueUid,
      username: userProfile?.username || 'Player',
      elo: userProfile?.elo || 400,
      photoURL: userProfile?.photoURL || null,
    });
    socket.emit('matchmaking:join', {
      uid: queueUid,
      username: userProfile?.username || 'Player',
      elo: userProfile?.elo || 400,
      photoURL: userProfile?.photoURL || null,
      timeControl: params.timeControl,
      preferredColor: params.preferredColor || 'random',
      rated: params.isRated !== false,
      eloRange: params.eloRange || 'any',
    });

    joinGlobalFirestoreMatchmaking(
      {
        uid: queueUid,
        username: userProfile?.username || 'Player',
        elo: userProfile?.elo || 400,
        avatarEmoji: userProfile?.avatarEmoji,
        timeControl: params.timeControl,
        baseMs,
        preferredColor: params.preferredColor || 'random',
        isRated: params.isRated !== false,
        eloRange: params.eloRange || 'any',
      },
      (matchDoc, assignedColor) => {
        if (!claimMatchLock()) return;
        socket.emit('matchmaking:leave');
        setFirestoreMatchId(matchDoc.matchId);
        setMyColor(assignedColor);
        setFlipped(assignedColor === 'b');
        const opp = assignedColor === 'w' ? matchDoc.black : matchDoc.white;
        setOpponentName(opp.username);
        setOpponentElo(opp.elo);
        setOpponentUid(opp.uid);
      }
    )
      .then((unsub) => {
        if (cancelled || matchedLockRef.current) {
          unsub();
        } else {
          stopFirestoreQueue = unsub;
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      clearInterval(secTimer);
      if (stopFirestoreQueue) stopFirestoreQueue();
      socket.emit('matchmaking:leave');
      socket.off('matchmaking:found', onFound);
      socket.off('match:moved', onMoved);
      socket.off('match:ended', onEnded);
      socket.off('match:opponent_offline', onOppOffline);
      socket.off('match:opponent_online', onOppOnline);
      socket.off('match:chatted', onChatted);
      socket.off('voice:requested', onVoiceRequested);
      socket.off('voice:accepted', onVoiceAccepted);
      socket.off('voice:declined', onVoiceDeclined);
      socket.off('voice:signal', onVoiceSignal);
      socket.off('voice:ended', onVoiceEnded);
    };
  }, [isPlacementTest, params.mode, params.timeControl, serverUrlOverride]);

  // Real-time Firestore Match Sync listener (for Worldwide Cloud matches)
  useEffect(() => {
    if (!firestoreMatchId) return;
    const unsub = subscribeFirestoreOnlineMatch(firestoreMatchId, (matchDoc) => {
      const c = chessRef.current;
      const hadNewMove =
        matchDoc.moveCount > c.history().length &&
        Array.isArray(matchDoc.movesSan) &&
        matchDoc.movesSan.length > 0;
      if (hadNewMove) {
        const rebuilt = new Chess();
        let lastMv: Move | null = null;
        for (const san of matchDoc.movesSan) {
          lastMv = rebuilt.move(san);
        }
        if (lastMv) {
          const now = Date.now();
          allPlyTimesRef.current.push(Math.max(100, now - lastTurnAtRef.current));
          lastTurnAtRef.current = now;
          setReviewPlyIndex(null);
          chessRef.current = rebuilt;
          setFen(rebuilt.fen());
          setMovesSan(rebuilt.history());
          setLastMove(matchDoc.lastMove || { from: lastMv.from, to: lastMv.to });
          effectsRef.current(lastMv, rebuilt);
          evalRef.current(rebuilt.fen());
        }
        // Sync clocks strictly on real move progression (NEVER on 5s heartbeats!) and never reset back up
        if (typeof matchDoc.whiteTimeMs === 'number' && matchDoc.whiteTimeMs < whiteTimeRef.current) {
          syncWhiteClock(matchDoc.whiteTimeMs);
        }
        if (typeof matchDoc.blackTimeMs === 'number' && matchDoc.blackTimeMs < blackTimeRef.current) {
          syncBlackClock(matchDoc.blackTimeMs);
        }
      }
      const oppHeartbeat = myColor === 'w' ? matchDoc.blackLastSeen : matchDoc.whiteLastSeen;
      if (typeof oppHeartbeat === 'number' && oppHeartbeat > oppLastSeenRef.current) {
        oppLastSeenRef.current = oppHeartbeat;
        setOppOfflineSec(0);
      }
      if (matchDoc.status === 'ended' && !gameEndedRef.current) {
        const res =
          matchDoc.winner === 'draw' ? 'draw' : matchDoc.winner === myColor ? 'win' : 'loss';
        finalizeRef.current(res, matchDoc.reason || 'Match Ended');
      }
      if (matchDoc.voiceRequest && matchDoc.voiceRequest.fromUid !== userProfile?.uid && !voiceActive) {
        voiceSessionStartedAtRef.current = Math.max(voiceSessionStartedAtRef.current, matchDoc.voiceRequest.at || Date.now());
        setIncomingVoiceReq({ fromName: matchDoc.voiceRequest.fromName || 'Opponent' });
      }
      if (matchDoc.voiceAcceptedBy && matchDoc.voiceAcceptedBy !== userProfile?.uid && !voiceActive) {
        processedVoiceSignalsRef.current.clear();
        setVoiceInitiator(true);
        setVoiceActive(true);
        setVoiceStatus('connecting');
      }
      if (Array.isArray(matchDoc.voiceSignals)) {
        for (const entry of matchDoc.voiceSignals) {
          if (
            entry &&
            entry.fromUid !== userProfile?.uid &&
            entry.at >= voiceSessionStartedAtRef.current - 5000 &&
            !processedVoiceSignalsRef.current.has(entry.id)
          ) {
            processedVoiceSignalsRef.current.add(entry.id);
            setIncomingSignal({ id: entry.id, signal: entry.signal });
          }
        }
      } else if (matchDoc.voiceSignal && matchDoc.voiceSignal.fromUid !== userProfile?.uid) {
        const legacyId = `fs_${matchDoc.voiceSignal.at}`;
        if (!processedVoiceSignalsRef.current.has(legacyId)) {
          processedVoiceSignalsRef.current.add(legacyId);
          setIncomingSignal({ id: legacyId, signal: matchDoc.voiceSignal.signal });
        }
      }
      if (matchDoc.voiceEndedAt && matchDoc.voiceEndedAt > voiceSessionStartedAtRef.current) {
        setVoiceActive(false);
        setVoiceStatus('idle');
      }
      if (Array.isArray(matchDoc.chatMessages) && matchDoc.chatMessages.length > 0) {
        setChatMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          const fresh = matchDoc.chatMessages!.filter((m) => !seen.has(m.id));
          if (fresh.length === 0) return prev;
          const oppCount = fresh.filter((m) => m.senderUid !== userProfile?.uid).length;
          if (oppCount > 0 && !chatOpenRef.current) {
            playChessEffect('notify', { soundEnabled, hapticsEnabled });
            setUnreadChatCount((u) => u + oppCount);
          }
          return [...prev, ...fresh];
        });
      }
    });
    return unsub;
  }, [firestoreMatchId, myColor, userProfile?.uid, voiceActive]);

  // 45-Second Offline Auto-Abort / Auto-Resign Watchdog for Online Player Matches
  useEffect(() => {
    if (searchingOnline || isBotActive || isPlacementTest || gameEndedRef.current) return;
    if (!firestoreMatchId && !onlineMatchId) return;

    oppLastSeenRef.current = Date.now();
    let selfOfflineStart: number | null = null;

    const pingConnectivityAndSendHeartbeat = async () => {
      if (gameEndedRef.current) return;
      try {
        if (firestoreMatchId) {
          await sendFirestoreOnlineHeartbeat(firestoreMatchId, myColor);
        } else if (onlineMatchId) {
          const sock = getMatchSocket(serverUrlOverride);
          if (!sock.connected) throw new Error('socket disconnected');
          sock.emit('match:heartbeat', { matchId: onlineMatchId });
        }
        selfOfflineStart = null;
        setSelfOfflineSec(0);
      } catch {
        if (!selfOfflineStart) selfOfflineStart = Date.now();
      }
    };

    pingConnectivityAndSendHeartbeat();
    const hbInterval = setInterval(pingConnectivityAndSendHeartbeat, 5000);

    const watchInterval = setInterval(() => {
      if (gameEndedRef.current) {
        clearInterval(hbInterval);
        clearInterval(watchInterval);
        return;
      }

      const plyCount = chessRef.current.history().length;

      if (selfOfflineStart) {
        const sSec = Math.floor((Date.now() - selfOfflineStart) / 1000);
        setSelfOfflineSec(sSec);
        if (sSec >= 45) {
          const isAbort = plyCount < 2;
          const winner: 'w' | 'b' | 'draw' = isAbort ? 'draw' : myColor === 'w' ? 'b' : 'w';
          const reason = isAbort ? 'Match Aborted (45s Offline)' : 'Network Disconnect (45s Auto-Resign)';
          if (firestoreMatchId) {
            finishFirestoreOnlineMatch(firestoreMatchId, winner, reason).catch(() => {});
          }
          finalizeRef.current(isAbort ? 'draw' : 'loss', reason);
          return;
        }
      }

      if (firestoreMatchId) {
        const oSec = Math.floor((Date.now() - oppLastSeenRef.current) / 1000);
        setOppOfflineSec(oSec >= 10 ? oSec : 0);
        if (oSec >= 45) {
          const isAbort = plyCount < 2;
          const winner: 'w' | 'b' | 'draw' = isAbort ? 'draw' : myColor;
          const reason = isAbort ? 'Match Aborted (45s Offline)' : 'Opponent Disconnected (45s)';
          finishFirestoreOnlineMatch(firestoreMatchId, winner, reason).catch(() => {});
          finalizeRef.current(isAbort ? 'draw' : 'win', reason);
        }
      } else if (onlineMatchId && oppSocketOfflineSinceRef.current) {
        const oSec = Math.floor((Date.now() - oppSocketOfflineSinceRef.current) / 1000);
        setOppOfflineSec(oSec);
        if (oSec >= 45) {
          const isAbort = plyCount < 2;
          finalizeRef.current(
            isAbort ? 'draw' : 'win',
            isAbort ? 'Match Aborted (45s Offline)' : 'Opponent Disconnected (45s)'
          );
        }
      }
    }, 1000);

    return () => {
      clearInterval(hbInterval);
      clearInterval(watchInterval);
    };
  }, [searchingOnline, isBotActive, isPlacementTest, firestoreMatchId, onlineMatchId, myColor, serverUrlOverride]);

  // Countdown Clock Ticker (throttled to 1s UI updates above 10s so board/buttons never lag!)
  useEffect(() => {
    if (searchingOnline || gameEndedRef.current) return;
    if (isLocal1v1 && params.timeControl === '99+0') return;
    let lastTickMs = Date.now();
    const interval = setInterval(() => {
      if (gameEndedRef.current) {
        clearInterval(interval);
        return;
      }
      const now = Date.now();
      const dt = Math.max(0, Math.min(2000, now - lastTickMs));
      lastTickMs = now;
      const turn = chessRef.current.turn();
      if (turn === 'w') {
        const prevSec = Math.ceil(whiteTimeRef.current / 1000);
        const nextW = Math.max(0, whiteTimeRef.current - dt);
        whiteTimeRef.current = nextW;
        const nextSec = Math.ceil(nextW / 1000);
        if (nextSec !== prevSec || nextW <= 10000) setWhiteTimeMs(nextW);
        if (nextW <= 0) {
          clearInterval(interval);
          if (firestoreMatchId) {
            finishFirestoreOnlineMatch(firestoreMatchId, 'b', 'Time Out').catch(() => {});
          }
          finalizeRef.current(isLocal1v1 ? 'loss' : myColor === 'w' ? 'loss' : 'win', 'Time Out');
        }
      } else {
        const prevSec = Math.ceil(blackTimeRef.current / 1000);
        const nextB = Math.max(0, blackTimeRef.current - dt);
        blackTimeRef.current = nextB;
        const nextSec = Math.ceil(nextB / 1000);
        if (nextSec !== prevSec || nextB <= 10000) setBlackTimeMs(nextB);
        if (nextB <= 0) {
          clearInterval(interval);
          if (firestoreMatchId) {
            finishFirestoreOnlineMatch(firestoreMatchId, 'w', 'Time Out').catch(() => {});
          }
          finalizeRef.current(isLocal1v1 ? 'win' : myColor === 'b' ? 'loss' : 'win', 'Time Out');
        }
      }
    }, 500);
    return () => clearInterval(interval);
  }, [searchingOnline, myColor, firestoreMatchId, isLocal1v1, params.timeControl]);

  const handlePlayerMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    if (gameEndedRef.current || searchingOnline || trainerPaused) return;
    const c = chessRef.current;
    if (!isLocal1v1 && c.turn() !== myColor) return;

    const fenBefore = c.fen();
    try {
      const move = c.move({ from, to, promotion: promotion || 'q' });
      if (!move) return;
      const now = Date.now();
      const elapsed = Math.max(100, now - lastTurnAtRef.current);
      allPlyTimesRef.current.push(elapsed);
      if (!isLocal1v1 || move.color === 'w') {
        moveTimesRef.current.push(elapsed);
      }
      lastTurnAtRef.current = now;
      setReviewPlyIndex(null);
      setFen(c.fen());
      setMovesSan(c.history());
      setLastMove({ from: move.from, to: move.to });
      triggerMoveEffects(move, c);
      if (isLocal1v1 && autoFlip1v1 && !c.isGameOver()) {
        setFlipped(c.turn() === 'b');
      }

      if (isTrainerMode && !c.isGameOver()) {
        const fb = evaluateJohnyTrainerMove(fenBefore, move.san, c.fen(), myColor);
        setJohnyFeedback(fb);
        if (fb?.shouldPauseForUndo) {
          setTrainerPaused(true);
        }
      } else {
        setJohnyFeedback(null);
      }

      const nextW = move.color === 'w' ? whiteTimeRef.current + incMs : whiteTimeRef.current;
      const nextB = move.color === 'b' ? blackTimeRef.current + incMs : blackTimeRef.current;
      if (move.color === 'w') syncWhiteClock(nextW);
      else syncBlackClock(nextB);

      if (onlineMatchId) {
        getMatchSocket(serverUrlOverride).emit('match:move', {
          matchId: onlineMatchId,
          from,
          to,
          promotion,
        });
      }

      if (firestoreMatchId) {
        let status: 'active' | 'ended' = 'active';
        let winner: 'w' | 'b' | 'draw' | null = null;
        let reason: string | null = null;
        if (c.isCheckmate()) {
          status = 'ended';
          winner = move.color;
          reason = 'Checkmate';
        } else if (c.isDraw()) {
          status = 'ended';
          winner = 'draw';
          reason = c.isStalemate() ? 'Stalemate' : 'Draw';
        }
        pushFirestoreOnlineMove(firestoreMatchId, {
          fen: c.fen(),
          movesSan: c.history(),
          lastMove: { from: move.from, to: move.to },
          moveCount: c.history().length,
          whiteTimeMs: nextW,
          blackTimeMs: nextB,
          status,
          winner,
          reason,
        }).catch(() => {});
      }

      refreshEval(c.fen());
      checkGameEnd();
    } catch {}
  };

  const ensureMicPermission = async (): Promise<boolean> => {
    try {
      if (Platform.OS === 'android') {
        const perm = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO, {
          title: 'Microphone Permission',
          message: 'CrownChess needs microphone access for live in-game Voice Chat.',
          buttonPositive: 'Allow',
          buttonNegative: 'Deny',
        });
        if (perm !== PermissionsAndroid.RESULTS.GRANTED) {
          Alert.alert('Microphone Needed', 'Voice chat ke liye Settings me jakar Microphone permission Allow karo.');
          return false;
        }
      }
      const res = await AudioModule.requestRecordingPermissionsAsync();
      if (res && res.granted === false) {
        Alert.alert('Microphone Needed', 'Voice chat ke liye Microphone permission Allow karo.');
        return false;
      }
      return true;
    } catch {
      return true;
    }
  };

  const handleRequestVoiceChat = async () => {
    if (voiceStatus === 'ringing') {
      // Cancel outgoing request
      setVoiceStatus('idle');
      if (onlineMatchId) {
        getMatchSocket(serverUrlOverride).emit('voice:end', {
          matchId: onlineMatchId,
          byUid: userProfile?.uid,
        });
      } else if (firestoreMatchId) {
        updateFirestoreOnlineVoice(firestoreMatchId, {
          voiceRequest: null,
          voiceEndedAt: Date.now(),
        }).catch(() => {});
      }
      return;
    }

    const micOk = await ensureMicPermission();
    if (!micOk) return;

    const nowTs = Date.now();
    voiceSessionStartedAtRef.current = nowTs;
    processedVoiceSignalsRef.current.clear();

    if (onlineMatchId) {
      getMatchSocket(serverUrlOverride).emit('voice:request', {
        matchId: onlineMatchId,
        fromUid: userProfile?.uid,
        fromName: userProfile?.username || 'Opponent',
      });
      setVoiceStatus('ringing');
    } else if (firestoreMatchId) {
      updateFirestoreOnlineVoice(firestoreMatchId, {
        voiceRequest: {
          fromUid: userProfile?.uid || 'player',
          fromName: userProfile?.username || 'Opponent',
          at: nowTs,
        },
        voiceAcceptedBy: null,
        voiceEndedAt: null,
        voiceSignal: null,
        voiceSignals: [],
      }).catch(() => {});
      setVoiceStatus('ringing');
    }
  };

  const acceptIncomingVoice = async () => {
    const micOk = await ensureMicPermission();
    if (!micOk) return;
    voiceSessionStartedAtRef.current = Date.now();
    processedVoiceSignalsRef.current.clear();
    setIncomingVoiceReq(null);
    setVoiceInitiator(false);
    setVoiceActive(true);
    setVoiceStatus('connecting');
    if (onlineMatchId) {
      getMatchSocket(serverUrlOverride).emit('voice:accept', {
        matchId: onlineMatchId,
        byUid: userProfile?.uid,
      });
    } else if (firestoreMatchId) {
      updateFirestoreOnlineVoice(firestoreMatchId, {
        voiceRequest: null,
        voiceAcceptedBy: userProfile?.uid || 'opponent',
        voiceEndedAt: null,
      }).catch(() => {});
    }
  };

  const handleSendInGameChat = (customText?: string) => {
    const clean = (customText ?? chatDraft).trim();
    if (!clean) return;
    if (!customText) setChatDraft('');

    const myUid = userProfile?.uid || 'player';
    const myName = userProfile?.username || 'You';
    const msg: OnlineChatMessage = {
      id: `chat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      senderUid: myUid,
      senderName: myName,
      text: clean,
      createdAt: Date.now(),
    };
    setChatMessages((prev) => [...prev, msg]);

    if (onlineMatchId) {
      getMatchSocket(serverUrlOverride).emit('match:chat', {
        ...msg,
        matchId: onlineMatchId,
      });
      if (opponentUid && userProfile?.uid) {
        const isMut = Boolean(userProfile.friends?.includes(opponentUid));
        recordMatchChatMessage(userProfile.uid, opponentUid, clean, isMut).catch(() => {});
      }
    } else if (firestoreMatchId) {
      sendFirestoreOnlineChat(firestoreMatchId, msg).catch(() => {});
      if (opponentUid && userProfile?.uid) {
        const isMut = Boolean(userProfile.friends?.includes(opponentUid));
        recordMatchChatMessage(userProfile.uid, opponentUid, clean, isMut).catch(() => {});
      }
    } else {
      // Bot / Johny the GM in-character reply so solo chat & testing also feel alive!
      setTimeout(() => {
        const lower = clean.toLowerCase();
        const replyText = isTrainerMode
          ? lower.includes('hint') || lower.includes('help') || lower.includes('kya')
            ? 'Johny: Apne King safety, loose pieces, aur opponent ke agle check/capture pe focus karo—best chaal board pe hi chhupi hai!'
            : 'Johny: Badhiya energy! Har chaal se pehle 3 seconds apna defense aur checks scan karna mat bhoolna.'
          : lower.includes('gg') || lower.includes('nice') || lower.includes('luck')
          ? `${opponentName}: Good luck! Sharp game chal raha hai ♟️🔥`
          : `${opponentName}: Interesting! Dekhte hain aage board pe kya hota hai.`;
        setChatMessages((prev) => [
          ...prev,
          {
            id: `bot_chat_${Date.now()}`,
            senderUid: opponentUid || 'bot',
            senderName: opponentName,
            text: replyText,
            createdAt: Date.now(),
          },
        ]);
        if (!chatOpenRef.current) setUnreadChatCount((n) => n + 1);
      }, 450);
    }
  };

  const boardSize = useMemo(() => {
    const reserved = evalBarEnabled ? 58 : 30;
    return Math.min(width - reserved, 420);
  }, [width, evalBarEnabled]);

  const topIsBlack = !flipped;
  const topClock = topIsBlack ? blackTimeMs : whiteTimeMs;
  const bottomClock = topIsBlack ? whiteTimeMs : blackTimeMs;
  const currentTurn = chessRef.current.turn();

  // Compute displayed FEN / lastMove when player steps back/forward to review live game moves!
  const reviewedState = useMemo(() => {
    if (reviewPlyIndex === null || movesSan.length === 0) {
      return { boardFen: fen, boardLastMove: lastMove };
    }
    const target = Math.max(-1, Math.min(movesSan.length - 1, reviewPlyIndex));
    const c = new Chess();
    let mv: Move | null = null;
    for (let i = 0; i <= target; i++) {
      mv = c.move(movesSan[i]);
    }
    return {
      boardFen: c.fen(),
      boardLastMove: mv ? { from: mv.from, to: mv.to } : null,
    };
  }, [reviewPlyIndex, movesSan, fen, lastMove]);

  const capturedInfo = useMemo(
    () => computeCapturedPieces(reviewedState.boardFen),
    [reviewedState.boardFen]
  );
  const topColorSide: 'w' | 'b' = topIsBlack ? 'b' : 'w';
  const bottomColorSide: 'w' | 'b' = topIsBlack ? 'w' : 'b';
  const topCapturedList = topColorSide === 'w' ? capturedInfo.capturedByWhite : capturedInfo.capturedByBlack;
  const bottomCapturedList = bottomColorSide === 'w' ? capturedInfo.capturedByWhite : capturedInfo.capturedByBlack;
  const topCapturedPieceColor: 'w' | 'b' = topColorSide === 'w' ? 'b' : 'w';
  const bottomCapturedPieceColor: 'w' | 'b' = bottomColorSide === 'w' ? 'b' : 'w';
  const topMaterialEdge = topColorSide === 'w' ? capturedInfo.whiteLead : -capturedInfo.whiteLead;
  const bottomMaterialEdge = bottomColorSide === 'w' ? capturedInfo.whiteLead : -capturedInfo.whiteLead;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      {/* Header Bar */}
      <View style={styles.header}>
        {!isPlacementTest ? (
          <Pressable onPress={goExit} style={styles.iconBtn}>
            <Ionicons name="chevron-back" size={24} color={palette.text} />
          </Pressable>
        ) : (
          <View style={{ width: 10 }} />
        )}
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: palette.text }]}>
            {isPlacementTest
              ? 'Placement Test Match'
              : isTrainerMode
              ? 'Johny the GM Trainer'
              : isLocal1v1
              ? 'Play 1 v 1 (Same Phone)'
              : isBotActive
              ? 'Bot Arena'
              : 'Rated Match'}{' '}
            • {params.timeControl === '99+0' ? 'No Timer' : params.timeControl}
          </Text>
          <Text style={[styles.headerSub, { color: palette.textMuted }]}>
            {botThinking
              ? 'Engine thinking...'
              : isLocal1v1
              ? currentTurn === 'w'
                ? "White (Player 1)'s turn"
                : "Black (Player 2)'s turn"
              : currentTurn === myColor
              ? 'Your turn'
              : "Opponent's turn"}
          </Text>
        </View>

        {isLocal1v1 && (
          <Pressable
            onPress={() => setAutoFlip1v1((f) => !f)}
            style={[
              styles.voiceBtn,
              {
                backgroundColor: autoFlip1v1 ? 'rgba(168, 85, 247, 0.22)' : palette.card,
                borderColor: autoFlip1v1 ? '#C084FC' : palette.cardBorder,
              },
            ]}
          >
            <Ionicons name="sync-outline" size={15} color={autoFlip1v1 ? '#C084FC' : palette.textMuted} />
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: autoFlip1v1 ? '#C084FC' : palette.text }}>
              Flip
            </Text>
          </Pressable>
        )}

        {!isPlacementTest && !isLocal1v1 && !searchingOnline && (
          <Pressable
            onPress={() => {
              setUnreadChatCount(0);
              setChatOpen(true);
            }}
            style={[
              styles.voiceBtn,
              { backgroundColor: palette.card, borderColor: palette.cardBorder, position: 'relative' },
            ]}
          >
            <Ionicons name="chatbubble-ellipses-outline" size={17} color={palette.accent} />
            <Text style={{ fontSize: 11, fontWeight: '700', color: palette.text }}>Chat</Text>
            {unreadChatCount > 0 && (
              <View
                style={{
                  backgroundColor: '#EF4444',
                  borderRadius: 9,
                  minWidth: 16,
                  height: 16,
                  paddingHorizontal: 4,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#FFF', fontSize: 9.5, fontWeight: '900' }}>{unreadChatCount}</Text>
              </View>
            )}
          </Pressable>
        )}

        {!isPlacementTest && !isBotActive && Boolean(onlineMatchId || firestoreMatchId) && (
          <Pressable
            onPress={handleRequestVoiceChat}
            style={[
              styles.voiceBtn,
              {
                backgroundColor: voiceActive ? palette.primary : palette.card,
                borderColor: voiceStatus === 'ringing' ? '#F59E0B' : palette.cardBorder,
              },
            ]}
          >
            <Ionicons
              name={voiceActive ? 'mic' : 'mic-outline'}
              size={18}
              color={voiceActive ? palette.primaryText : palette.text}
            />
            <Text
              style={{
                fontSize: 11,
                fontWeight: '700',
                color: voiceActive ? palette.primaryText : palette.text,
              }}
            >
              {voiceActive ? 'Voice On' : voiceStatus === 'ringing' ? 'Calling...' : 'Voice'}
            </Text>
          </Pressable>
        )}

        <Pressable
          onPress={() => setSettingsOpen(true)}
          style={[styles.iconBtn, { backgroundColor: palette.card, borderRadius: 10 }]}
        >
          <Ionicons name="settings-outline" size={20} color={palette.text} />
        </Pressable>
      </View>

      <View style={{ flex: 1, position: 'relative' }}>
        {/* Floating Zero-Layout-Shift Overlay Banners (Placement / Voice / Offline / Johny Coach) */}
        <View pointerEvents="box-none" style={styles.floatingBannerStack}>
          {isPlacementTest && (
            <View style={[styles.testBanner, { backgroundColor: 'rgba(18, 25, 22, 0.94)', borderColor: '#F59E0B' }]}>
              <Ionicons name="shield-checkmark" size={16} color="#F59E0B" />
              <Text style={{ color: '#F59E0B', fontSize: 11.5, fontWeight: '800', flex: 1 }}>
                Skill Verification: Win, draw, or hold strong accuracy to lock {pendingTest?.claimedLabel} ({botElo} Elo).
              </Text>
            </View>
          )}

          {voiceActive && (
            <View style={[styles.voiceBar, { backgroundColor: palette.card, borderColor: palette.primary }]}>
              <Ionicons name="radio" size={16} color={palette.primary} />
              <Text style={{ color: palette.text, fontSize: 12, fontWeight: '700', flex: 1 }}>
                Voice Chat ({voiceStatus})
              </Text>
              <Pressable onPress={() => setVoiceMuted((m) => !m)} style={{ paddingHorizontal: 10 }}>
                <Text style={{ color: palette.accent, fontWeight: '800', fontSize: 12 }}>
                  {voiceMuted ? 'Unmute' : 'Mute'}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setVoiceActive(false);
                  setVoiceStatus('idle');
                  if (onlineMatchId) {
                    getMatchSocket(serverUrlOverride).emit('voice:end', {
                      matchId: onlineMatchId,
                      byUid: userProfile?.uid,
                    });
                  } else if (firestoreMatchId) {
                    updateFirestoreOnlineVoice(firestoreMatchId, {
                      voiceRequest: null,
                      voiceEndedAt: Date.now(),
                    }).catch(() => {});
                  }
                }}
              >
                <Text style={{ color: palette.danger, fontWeight: '800', fontSize: 12 }}>End</Text>
              </Pressable>
            </View>
          )}

          {!searchingOnline && (selfOfflineSec >= 5 || oppOfflineSec >= 10) && !gameOverState && (
            <View
              style={[
                styles.testBanner,
                {
                  backgroundColor: 'rgba(38, 14, 18, 0.95)',
                  borderColor: '#EF4444',
                },
              ]}
            >
              <Ionicons name="wifi-outline" size={16} color="#EF4444" />
              <Text style={{ color: '#EF4444', fontSize: 11.5, fontWeight: '800', flex: 1 }}>
                {selfOfflineSec >= 5
                  ? `Connection lost! Auto-${movesSan.length < 2 ? 'Abort' : 'Resign'} in ${Math.max(0, 45 - selfOfflineSec)}s`
                  : `Opponent offline! Auto-${movesSan.length < 2 ? 'Abort' : 'Win'} in ${Math.max(0, 45 - oppOfflineSec)}s`}
              </Text>
            </View>
          )}

          {isTrainerMode && johnyFeedback && !searchingOnline && !gameOverState && (
            <View
              style={[
                styles.testBanner,
                {
                  backgroundColor: palette.card,
                  borderColor:
                    johnyFeedback.tone === 'danger'
                      ? '#EF4444'
                      : johnyFeedback.tone === 'warning'
                      ? '#F59E0B'
                      : '#22C55E',
                  flexDirection: 'column',
                  alignItems: 'stretch',
                  gap: 6,
                },
              ]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons
                  name="school"
                  size={16}
                  color={
                    johnyFeedback.tone === 'danger'
                      ? '#EF4444'
                      : johnyFeedback.tone === 'warning'
                      ? '#F59E0B'
                      : '#22C55E'
                  }
                />
                <Text
                  style={{
                    color: palette.text,
                    fontSize: 12,
                    fontWeight: '900',
                    flex: 1,
                  }}
                >
                  {johnyFeedback.title}
                </Text>
                {!trainerPaused && (
                  <Pressable onPress={() => setJohnyFeedback(null)} hitSlop={8}>
                    <Ionicons name="close" size={16} color={palette.textMuted} />
                  </Pressable>
                )}
              </View>
              <Text style={{ color: palette.textMuted, fontSize: 12, lineHeight: 17 }}>
                {johnyFeedback.message}
              </Text>
              {trainerPaused && (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
                  <Pressable
                    onPress={() => {
                      const c = chessRef.current;
                      c.undo();
                      if (moveTimesRef.current.length > 0) moveTimesRef.current.pop();
                      if (allPlyTimesRef.current.length > 0) allPlyTimesRef.current.pop();
                      lastTurnAtRef.current = Date.now();
                      setFen(c.fen());
                      const hist = c.history();
                      setMovesSan(hist);
                      const verbose = c.history({ verbose: true });
                      const last = verbose[verbose.length - 1];
                      setLastMove(last ? { from: last.from, to: last.to } : null);
                      setTrainerPaused(false);
                      setJohnyFeedback(null);
                    }}
                    style={{
                      flex: 1,
                      backgroundColor: '#22C55E',
                      borderRadius: 9,
                      paddingVertical: 7,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ color: '#052E16', fontWeight: '900', fontSize: 12 }}>
                      ↩️ Undo & Rethink
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setTrainerPaused(false);
                      setJohnyFeedback(null);
                    }}
                    style={{
                      paddingHorizontal: 14,
                      backgroundColor: palette.bgElevated,
                      borderRadius: 9,
                      paddingVertical: 7,
                      borderWidth: 1,
                      borderColor: palette.cardBorder,
                      alignItems: 'center',
                    }}
                  >
                    <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12 }}>Continue</Text>
                  </Pressable>
                </View>
              )}
            </View>
          )}
        </View>

      {/* Searching Overlay */}
      {searchingOnline ? (
        <View style={styles.searchWrap}>
          <ActivityIndicator size="large" color={palette.primary} />
          <Text style={[styles.searchTitle, { color: palette.text }]}>
            Play Online Worldwide 🌍
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 13, textAlign: 'center' }}>
            Finding {params.timeControl} ({params.isRated !== false ? 'Rated' : 'Casual'}) opponent near{' '}
            {userProfile?.elo || 400} Elo • {searchSeconds}s
          </Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
            <Pressable
              onPress={() => {
                matchedLockRef.current = true;
                getMatchSocket(serverUrlOverride).emit('matchmaking:leave');
                const matchedElo = Math.max(200, Math.min(3000, userProfile?.elo || 700));
                setBotElo(matchedElo);
                setIsBotActive(true);
                setOpponentElo(matchedElo);
                setOpponentName(`${getBotLabelForElo(matchedElo)} (${matchedElo})`);
                setOpponentUid('crown_bot');
                setSearchingOnline(false);
              }}
              style={[styles.ctrlBtn, { backgroundColor: palette.accent, paddingHorizontal: 16 }]}
            >
              <Ionicons name="hardware-chip" size={16} color="#06131D" />
              <Text style={{ color: '#06131D', fontWeight: '900', fontSize: 12.5 }}>Play Bot Instead</Text>
            </Pressable>

            <Pressable
              onPress={goExit}
              style={[styles.ctrlBtn, { backgroundColor: palette.card, borderColor: palette.cardBorder, paddingHorizontal: 16 }]}
            >
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12.5 }}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View style={styles.arena}>
          {/* Top Player Card (with Captured Pieces & Advantage) */}
          <View style={[styles.playerRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <View style={styles.avatar}>
              <Ionicons name={isBotActive ? 'hardware-chip' : 'person'} size={18} color={palette.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.playerName, { color: palette.text }]} numberOfLines={1}>
                {opponentName}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2, marginTop: 1, minHeight: 18 }}>
                <Text style={{ color: palette.textMuted, fontSize: 11, marginRight: 4 }}>{opponentElo} Elo</Text>
                {topCapturedList.map((pt, idx) => (
                  <ChessPieceSvg key={`tc_${idx}`} type={pt} color={topCapturedPieceColor} size={14} styleId={pieceStyle} />
                ))}
                {topMaterialEdge > 0 && (
                  <Text style={{ color: palette.primary, fontSize: 10.5, fontWeight: '900', marginLeft: 3 }}>
                    +{topMaterialEdge}
                  </Text>
                )}
              </View>
            </View>
            <View style={[styles.clockBox, { backgroundColor: palette.bgElevated }]}>
              <Text style={[styles.clockText, { color: palette.text }]}>
                {params.timeControl === '99+0' ? '∞' : formatClock(topClock)}
              </Text>
            </View>
          </View>

          {/* Board + Optional Evaluation Bar */}
          <View style={styles.boardRow}>
            {evalBarEnabled && (
              <EvaluationBar evalCp={evalCp} mateIn={mateIn} flipped={flipped} height={boardSize} />
            )}
            <ChessBoardView
              fen={reviewedState.boardFen}
              boardSize={boardSize}
              flipped={flipped}
              interactive={!gameOverState && reviewPlyIndex === null}
              playerColor={isLocal1v1 ? 'both' : myColor}
              lastMove={reviewedState.boardLastMove}
              hitEffect={reviewPlyIndex === null ? hitEffect : null}
              onMove={handlePlayerMove}
            />
          </View>

          {/* Bottom Player Card (with Google Photo / Avatar, Captured Pieces & Advantage) */}
          <View style={[styles.playerRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <View style={[styles.avatar, { overflow: 'hidden' }]}>
              {userProfile?.photoURL ? (
                <Image
                  source={{ uri: userProfile.photoURL }}
                  style={{ width: 34, height: 34, borderRadius: 17 }}
                  resizeMode="cover"
                />
              ) : userProfile?.avatarEmoji ? (
                <Text style={{ fontSize: 17 }}>{userProfile.avatarEmoji}</Text>
              ) : (
                <Ionicons name="person" size={18} color={palette.accent} />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.playerName, { color: palette.text }]} numberOfLines={1}>
                {userProfile?.username || 'You'}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2, marginTop: 1, minHeight: 18 }}>
                <Text style={{ color: palette.textMuted, fontSize: 11, marginRight: 4 }}>{userProfile?.elo || 400} Elo</Text>
                {bottomCapturedList.map((pt, idx) => (
                  <ChessPieceSvg key={`bc_${idx}`} type={pt} color={bottomCapturedPieceColor} size={14} styleId={pieceStyle} />
                ))}
                {bottomMaterialEdge > 0 && (
                  <Text style={{ color: palette.primary, fontSize: 10.5, fontWeight: '900', marginLeft: 3 }}>
                    +{bottomMaterialEdge}
                  </Text>
                )}
              </View>
            </View>
            <View style={[styles.clockBox, { backgroundColor: palette.bgElevated }]}>
              <Text style={[styles.clockText, { color: palette.text }]}>
                {params.timeControl === '99+0' ? '∞' : formatClock(bottomClock)}
              </Text>
            </View>
          </View>

          {/* Interactive Move Ribbon + Back/Forward Live Review */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, width: '100%', minHeight: 38 }}>
            <Pressable
              onPress={() => {
                if (movesSan.length === 0) return;
                setReviewPlyIndex((prev) =>
                  prev === null ? Math.max(-1, movesSan.length - 2) : Math.max(-1, prev - 1)
                );
              }}
              style={[styles.iconBtn, { backgroundColor: palette.card, borderRadius: 10, paddingHorizontal: 8 }]}
            >
              <Ionicons name="chevron-back" size={16} color={palette.text} />
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={[styles.moveRibbon, { flex: 1, backgroundColor: palette.card }]}
              contentContainerStyle={{ alignItems: 'center', paddingHorizontal: 10, gap: 6 }}
            >
              {movesSan.length === 0 ? (
                <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                  Tap any piece to make your first move
                </Text>
              ) : (
                movesSan.map((san, idx) => {
                  const isActivePly =
                    reviewPlyIndex === idx || (reviewPlyIndex === null && idx === movesSan.length - 1);
                  return (
                    <Pressable
                      key={`${idx}_${san}`}
                      onPress={() => setReviewPlyIndex(idx === movesSan.length - 1 ? null : idx)}
                      style={{
                        paddingHorizontal: 5,
                        paddingVertical: 2,
                        borderRadius: 6,
                        backgroundColor: isActivePly ? `${palette.primary}30` : 'transparent',
                      }}
                    >
                      <Text
                        style={{
                          color: isActivePly ? palette.primary : palette.text,
                          fontSize: 12,
                          fontWeight: isActivePly ? '900' : '700',
                        }}
                      >
                        {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ''}
                        {san}
                      </Text>
                    </Pressable>
                  );
                })
              )}
            </ScrollView>

            <Pressable
              onPress={() => {
                if (reviewPlyIndex === null) return;
                if (reviewPlyIndex >= movesSan.length - 2) setReviewPlyIndex(null);
                else setReviewPlyIndex(reviewPlyIndex + 1);
              }}
              style={[styles.iconBtn, { backgroundColor: palette.card, borderRadius: 10, paddingHorizontal: 8 }]}
            >
              <Ionicons name="chevron-forward" size={16} color={palette.text} />
            </Pressable>

            {reviewPlyIndex !== null && (
              <Pressable
                onPress={() => setReviewPlyIndex(null)}
                style={{
                  backgroundColor: palette.primary,
                  borderRadius: 10,
                  paddingHorizontal: 9,
                  paddingVertical: 7,
                }}
              >
                <Text style={{ color: palette.primaryText, fontSize: 11, fontWeight: '900' }}>Live</Text>
              </Pressable>
            )}
          </View>

          {/* Match Controls */}
          <View style={styles.controlsRow}>
            {isLocal1v1 && (
              <Pressable
                onPress={() => {
                  if (gameEndedRef.current || chessRef.current.history().length === 0) return;
                  const undone = chessRef.current.undo();
                  if (!undone) return;
                  allPlyTimesRef.current.pop();
                  if (!isLocal1v1 || undone.color === 'w') {
                    moveTimesRef.current.pop();
                  }
                  lastTurnAtRef.current = Date.now();
                  setReviewPlyIndex(null);
                  const hist = chessRef.current.history({ verbose: true });
                  const prevMv = hist.length > 0 ? hist[hist.length - 1] : null;
                  setFen(chessRef.current.fen());
                  setMovesSan(chessRef.current.history());
                  setLastMove(prevMv ? { from: prevMv.from, to: prevMv.to } : null);
                  if (autoFlip1v1) {
                    setFlipped(chessRef.current.turn() === 'b');
                  }
                }}
                style={[styles.ctrlBtn, { backgroundColor: palette.card, borderColor: palette.accent }]}
              >
                <Ionicons name="arrow-undo" size={17} color={palette.accent} />
                <Text style={[styles.ctrlText, { color: palette.accent }]}>Undo</Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => setFlipped((f) => !f)}
              style={[styles.ctrlBtn, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
            >
              <Ionicons name="swap-vertical" size={18} color={palette.text} />
              <Text style={[styles.ctrlText, { color: palette.text }]}>Flip</Text>
            </Pressable>

            <Pressable
              onPress={() => updatePref('is3DMode', !is3DMode)}
              style={[
                styles.ctrlBtn,
                {
                  backgroundColor: is3DMode ? palette.primary : palette.card,
                  borderColor: palette.cardBorder,
                },
              ]}
            >
              <Ionicons name="cube-outline" size={18} color={is3DMode ? palette.primaryText : palette.text} />
              <Text style={[styles.ctrlText, { color: is3DMode ? palette.primaryText : palette.text }]}>
                {is3DMode ? '3D Royal' : '2D Flat'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => updatePref('evalBarEnabled', !evalBarEnabled)}
              style={[
                styles.ctrlBtn,
                {
                  backgroundColor: evalBarEnabled ? palette.primary : palette.card,
                  borderColor: palette.cardBorder,
                },
              ]}
            >
              <Ionicons
                name="stats-chart"
                size={16}
                color={evalBarEnabled ? palette.primaryText : palette.text}
              />
              <Text style={[styles.ctrlText, { color: evalBarEnabled ? palette.primaryText : palette.text }]}>
                Eval Bar
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                if (onlineMatchId) {
                  getMatchSocket(serverUrlOverride).emit('match:resign', {
                    matchId: onlineMatchId,
                    color: myColor,
                  });
                }
                if (firestoreMatchId) {
                  resignFirestoreOnlineMatch(firestoreMatchId, myColor).catch(() => {});
                }
                if (isLocal1v1) {
                  const resignSide = chessRef.current.turn();
                  finalizeMatch(resignSide === 'w' ? 'loss' : 'win', 'Resignation');
                } else {
                  finalizeMatch('loss', 'Resignation');
                }
              }}
              style={[styles.ctrlBtn, { backgroundColor: palette.card, borderColor: palette.danger }]}
            >
              <Ionicons name="flag-outline" size={17} color={palette.danger} />
              <Text style={[styles.ctrlText, { color: palette.danger }]}>Resign</Text>
            </Pressable>
          </View>
        </View>
      )}
      </View>

      {/* Hidden WebRTC Audio Bridge */}
      <WebRtcVoiceBridge
        active={voiceActive}
        isInitiator={voiceInitiator}
        muted={voiceMuted}
        incomingSignal={incomingSignal}
        onOutgoingSignal={(signal) => {
          if (onlineMatchId) {
            getMatchSocket(serverUrlOverride).emit('voice:signal', {
              matchId: onlineMatchId,
              signal,
              fromUid: userProfile?.uid,
            });
          } else if (firestoreMatchId) {
            pushFirestoreOnlineVoiceSignal(firestoreMatchId, {
              id: `sig_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
              fromUid: userProfile?.uid || 'player',
              signal,
              at: Date.now(),
            }).catch(() => {});
          }
        }}
        onStatusChange={setVoiceStatus}
      />

      {/* Match Settings Modal */}
      <Modal visible={settingsOpen} transparent animationType="slide" onRequestClose={() => setSettingsOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: palette.text }]}>Match Settings</Text>
              <Pressable onPress={() => setSettingsOpen(false)}>
                <Ionicons name="close" size={24} color={palette.text} />
              </Pressable>
            </View>

            <ScrollView showsVerticalScrollIndicator={false}>
              <View style={styles.settingItem}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.settingLabel, { color: palette.text }]}>Show Evaluation Bar</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                    Live advantage bar beside the board
                  </Text>
                </View>
                <Switch
                  value={evalBarEnabled}
                  onValueChange={(v) => {
                    updatePref('evalBarEnabled', v);
                    if (v) refreshEval(fen);
                  }}
                />
              </View>

              <View style={styles.settingItem}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.settingLabel, { color: palette.text }]}>3D Royal Tabletop Switch</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                    Carved 3D pedestal board and upright pieces
                  </Text>
                </View>
                <Switch value={is3DMode} onValueChange={(v) => updatePref('is3DMode', v)} />
              </View>

              <View style={styles.settingItem}>
                <Text style={[styles.settingLabel, { color: palette.text }]}>Sound Effects</Text>
                <Switch value={soundEnabled} onValueChange={(v) => updatePref('soundEnabled', v)} />
              </View>

              <View style={styles.settingItem}>
                <Text style={[styles.settingLabel, { color: palette.text }]}>Haptic Hit Feedback</Text>
                <Switch value={hapticsEnabled} onValueChange={(v) => updatePref('hapticsEnabled', v)} />
              </View>

              <Text style={[styles.sectionHead, { color: palette.textMuted }]}>Piece Finish</Text>
              <View style={styles.chipWrap}>
                {PIECE_STYLES.map((ps) => (
                  <Pressable
                    key={ps.id}
                    onPress={() => updatePref('pieceStyle', ps.id as PieceStyleId)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: pieceStyle === ps.id ? palette.primary : palette.card,
                        borderColor: palette.cardBorder,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        color: pieceStyle === ps.id ? palette.primaryText : palette.text,
                        fontWeight: '700',
                        fontSize: 12,
                      }}
                    >
                      {ps.name}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <Text style={[styles.sectionHead, { color: palette.textMuted }]}>Board Theme</Text>
              <View style={styles.chipWrap}>
                {Object.values(BOARD_THEMES).map((bt) => (
                  <Pressable
                    key={bt.id}
                    onPress={() => updatePref('boardTheme', bt.id as BoardThemeId)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: boardTheme === bt.id ? palette.primary : palette.card,
                        borderColor: palette.cardBorder,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: bt.dark }} />
                      <Text
                        style={{
                          color: boardTheme === bt.id ? palette.primaryText : palette.text,
                          fontWeight: '700',
                          fontSize: 12,
                        }}
                      >
                        {bt.name}
                      </Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Incoming Voice Request Modal */}
      <Modal visible={Boolean(incomingVoiceReq)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={[styles.gameOverCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Ionicons name="mic" size={38} color={palette.primary} />
            <Text style={[styles.gameOverTitle, { color: palette.text }]}>Voice Chat Request</Text>
            <Text style={{ color: palette.textMuted, textAlign: 'center', marginBottom: 16 }}>
              {incomingVoiceReq?.fromName} wants to start live voice chat during this match.
            </Text>
            <View style={{ flexDirection: 'row', gap: 10, width: '100%' }}>
              <Pressable
                onPress={() => {
                  setIncomingVoiceReq(null);
                  if (onlineMatchId) {
                    getMatchSocket(serverUrlOverride).emit('voice:decline', {
                      matchId: onlineMatchId,
                      byUid: userProfile?.uid,
                    });
                  } else if (firestoreMatchId) {
                    updateFirestoreOnlineVoice(firestoreMatchId, {
                      voiceRequest: null,
                      voiceEndedAt: Date.now(),
                    }).catch(() => {});
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: palette.bgElevated }]}
              >
                <Text style={{ color: palette.danger, fontWeight: '800' }}>Decline</Text>
              </Pressable>
              <Pressable
                onPress={acceptIncomingVoice}
                style={[styles.modalBtn, { backgroundColor: palette.primary }]}
              >
                <Text style={{ color: palette.primaryText, fontWeight: '800' }}>Accept</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* In-Game Live Chat Modal */}
      <Modal
        visible={chatOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setChatOpen(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}
        >
          <View
            style={[
              styles.sheet,
              { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder, minHeight: 380 },
            ]}
          >
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: palette.text }]}>
                In-Game Chat • vs {opponentName}
              </Text>
              <Pressable onPress={() => setChatOpen(false)}>
                <Ionicons name="close" size={24} color={palette.text} />
              </Pressable>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ maxHeight: 36, marginBottom: 8 }}
              contentContainerStyle={{ gap: 6, alignItems: 'center' }}
            >
              {['Good luck! ♟️', 'Nice move! 🔥', 'Careful! 👀', 'GG! 🤝', 'Rematch?'].map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => handleSendInGameChat(preset)}
                  style={{
                    backgroundColor: palette.card,
                    borderColor: palette.cardBorder,
                    borderWidth: 1,
                    borderRadius: 16,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                  }}
                >
                  <Text style={{ color: palette.text, fontSize: 11.5, fontWeight: '700' }}>{preset}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <ScrollView
              ref={inGameChatScrollRef}
              onContentSizeChange={() => inGameChatScrollRef.current?.scrollToEnd({ animated: true })}
              style={{ flex: 1, marginBottom: 10 }}
              contentContainerStyle={{ gap: 8 }}
            >
              {chatMessages.length === 0 ? (
                <Text style={{ color: palette.textMuted, fontSize: 12.5, textAlign: 'center', marginTop: 28 }}>
                  No messages yet — say hi ya upar quick message tap karo!
                </Text>
              ) : (
                chatMessages.map((msg) => {
                  const isMine = msg.senderUid === (userProfile?.uid || 'player');
                  return (
                    <View
                      key={msg.id}
                      style={{
                        alignSelf: isMine ? 'flex-end' : 'flex-start',
                        maxWidth: '82%',
                        backgroundColor: isMine ? palette.primary : palette.card,
                        borderColor: isMine ? palette.primary : palette.cardBorder,
                        borderWidth: 1,
                        borderRadius: 14,
                        paddingHorizontal: 11,
                        paddingVertical: 7,
                      }}
                    >
                      {!isMine && (
                        <Text style={{ color: palette.accent, fontSize: 10, fontWeight: '900', marginBottom: 2 }}>
                          {msg.senderName}
                        </Text>
                      )}
                      <Text style={{ color: isMine ? palette.primaryText : palette.text, fontSize: 13 }}>
                        {msg.text}
                      </Text>
                    </View>
                  );
                })
              )}
            </ScrollView>

            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={chatDraft}
                onChangeText={setChatDraft}
                onSubmitEditing={() => handleSendInGameChat()}
                placeholder={`Message ${opponentName}...`}
                placeholderTextColor={palette.textMuted}
                style={{
                  flex: 1,
                  backgroundColor: palette.card,
                  color: palette.text,
                  borderColor: palette.cardBorder,
                  borderWidth: 1,
                  borderRadius: 12,
                  paddingHorizontal: 12,
                  paddingVertical: 9,
                  fontSize: 13.5,
                }}
              />
              <Pressable
                onPress={() => handleSendInGameChat()}
                style={{
                  backgroundColor: palette.primary,
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 10,
                }}
              >
                <Ionicons name="send" size={18} color={palette.primaryText} />
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Chess.com-style Animated Game Over Celebration Overlay */}
      <GameOverCelebrationModal
        visible={Boolean(gameOverState) && !showInterstitial}
        result={gameOverState?.result || 'draw'}
        reason={gameOverState?.reason || ''}
        movesCount={movesSan.length}
        isPlacementTest={isPlacementTest}
        isBotActive={isBotActive}
        canAddFriend={Boolean(
          opponentUid &&
            !opponentUid.includes('bot') &&
            userProfile &&
            !userProfile.friends?.includes(opponentUid)
        )}
        savedMatch={gameOverState?.savedMatch}
        placementResult={gameOverState?.placementResult}
        demotionTriggered={gameOverState?.demotionTriggered}
        onRematch={async () => {
          const nextColor = myColor === 'w' ? 'b' : 'w';
          if (
            !isBotActive &&
            opponentUid &&
            !opponentUid.includes('bot') &&
            userProfile &&
            !userProfile.uid.startsWith('guest_')
          ) {
            await sendNotification(opponentUid, {
              type: 'match_challenge',
              title: 'Rematch Request!',
              body: `${userProfile.username} wants a ${params.timeControl} rematch!`,
              fromUid: userProfile.uid,
              fromName: userProfile.username,
              fromElo: userProfile.elo,
              timeControl: params.timeControl,
              status: 'pending',
            });
          }
          setGameOverState(null);
          navigation.replace('Match', {
            mode: isLocal1v1 ? 'local1v1' : isBotActive ? 'bot' : 'online',
            timeControl: params.timeControl,
            category: params.category,
            botElo: isBotActive ? botElo : undefined,
            playerColor: isLocal1v1 ? 'w' : nextColor,
            isRated: isLocal1v1 ? false : params.isRated,
            autoFlip: isLocal1v1 ? autoFlip1v1 : undefined,
          });
        }}
        onAddFriend={async () => {
          if (!userProfile || !opponentUid) return;
          await sendNotification(opponentUid, {
            type: 'friend_request',
            title: 'Friend Request from Match',
            body: `${userProfile.username} (${userProfile.elo} Elo) wants to add you after your game!`,
            fromUid: userProfile.uid,
            fromName: userProfile.username,
            fromElo: userProfile.elo,
            status: 'pending',
          });
        }}
        onAnalyze={() => {
          const m = gameOverState?.savedMatch || null;
          setPendingAnalyzeMatch(m);
          setGameOverState(null);
          setShowInterstitial(true);
        }}
        onHome={() => {
          setGameOverState(null);
          if (isPlacementTest) {
            navigation.reset({ index: 0, routes: [{ name: 'MainTabs' }] });
          } else {
            goExit();
          }
        }}
      />

      <InterstitialAdModal
        visible={showInterstitial}
        onClose={() => {
          setShowInterstitial(false);
          if (pendingAnalyzeMatch) {
            const target = pendingAnalyzeMatch;
            setPendingAnalyzeMatch(null);
            navigation.replace('Analysis', { match: target });
          } else {
            goExit();
          }
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  iconBtn: { padding: 7 },
  headerTitle: { fontSize: 15, fontWeight: '800' },
  headerSub: { fontSize: 11.5 },
  testBanner: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
    elevation: 8,
  },
  floatingBannerStack: {
    position: 'absolute',
    top: 4,
    left: 12,
    right: 12,
    zIndex: 45,
    gap: 6,
  },
  voiceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  voiceBar: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    elevation: 6,
  },
  searchWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 10,
  },
  searchTitle: { fontSize: 18, fontWeight: '800' },
  arena: {
    flex: 1,
    paddingHorizontal: 12,
    justifyContent: 'space-evenly',
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(129, 182, 76, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  playerName: { fontSize: 14, fontWeight: '800' },
  clockBox: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8 },
  clockText: { fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  boardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  moveRibbon: {
    maxHeight: 34,
    borderRadius: 10,
  },
  controlsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ctrlBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 10,
    borderRadius: 11,
    borderWidth: 1,
  },
  ctrlText: { fontSize: 11, fontWeight: '800' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    padding: 18,
    maxHeight: '78%',
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  sheetTitle: { fontSize: 18, fontWeight: '800' },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  settingLabel: { fontSize: 14, fontWeight: '700' },
  sectionHead: { fontSize: 12, fontWeight: '800', marginTop: 14, marginBottom: 8, textTransform: 'uppercase' },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
  },
  gameOverCard: {
    margin: 24,
    marginBottom: 'auto',
    marginTop: 'auto',
    borderRadius: 22,
    borderWidth: 1,
    padding: 22,
    alignItems: 'center',
  },
  gameOverTitle: { fontSize: 22, fontWeight: '900', marginTop: 8, textAlign: 'center' },
  alertPill: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    marginVertical: 10,
    width: '100%',
  },
  modalBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
});
