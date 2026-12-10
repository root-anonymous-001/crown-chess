import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Chess } from 'chess.js';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import Svg, { Line, Polyline } from 'react-native-svg';
import { CLASSIFICATION_META } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { analyzeFullMatch, askCoach, checkServerHealth } from '../services/apiService';
import { updateMatchAnalysisInStore } from '../services/firestoreService';
import { analyzeMatchLocallyAsync, quickAnalyzeMatch } from '../services/localChessEngine';
import { AnalyzedMove, ClassificationCounts, MatchRecord } from '../types/chess';
import { ChessBoardView } from '../components/ChessBoardView';
import { EvaluationBar } from '../components/EvaluationBar';

const INITIAL_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQK2R w KQkq - 0 1';

export function AnalysisScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<{ Analysis: { match: MatchRecord } }, 'Analysis'>>();
  const match = route.params?.match;

  const { width } = useWindowDimensions();
  const { userProfile } = useAuth();
  const { palette, is3DMode, serverUrlOverride, updatePref } = useTheme();

  const initialCached = useMemo(() => {
    const cached = match?.analyzedMoves;
    const targetLen = match?.movesSan?.length || 0;
    const hasCompleteCache =
      Array.isArray(cached) &&
      cached.length > 0 &&
      (targetLen === 0 || cached.length >= targetLen) &&
      cached.some((m) => Boolean(m.explanation?.whyPlayed) && Boolean(m.explanation?.whatItDoes));
    const hasVerifiedEngine =
      Array.isArray(cached) &&
      cached.some(
        (m) =>
          m.explanation?.source?.includes('gemini') ||
          m.explanation?.source?.includes('ollama') ||
          m.explanation?.source?.includes('cloud-gm') ||
          m.explanation?.source?.includes('on-device-v2') ||
          m.explanation?.source === 'engine-tactical'
      );

    if (hasCompleteCache && cached) {
      return {
        whiteAccuracy: match?.whiteAccuracy || 0,
        blackAccuracy: match?.blackAccuracy || 0,
        moves: cached,
        engineSource: cached.some((m) => m.explanation?.source?.includes('gemini') || m.explanation?.source?.includes('ollama'))
          ? 'stockfish+gemini'
          : hasVerifiedEngine
          ? 'cached-gm'
          : 'refreshing-gm',
        needsLocalRefine: !hasVerifiedEngine,
      };
    }

    if (match?.movesSan?.length) {
      // Synchronous <15ms pass: board, eval bar, breakdown & Next/Prev work at 0ms with ZERO hang!
      const fast = quickAnalyzeMatch(match.movesSan, match.playerColor || 'w');
      return {
        whiteAccuracy: fast.whiteAccuracy,
        blackAccuracy: fast.blackAccuracy,
        moves: fast.moves,
        engineSource: 'instant-scan',
        needsLocalRefine: true,
      };
    }

    return {
      whiteAccuracy: match?.whiteAccuracy || 0,
      blackAccuracy: match?.blackAccuracy || 0,
      moves: [],
      engineSource: 'ready',
      needsLocalRefine: false,
    };
  }, [match]);

  const [moves, setMoves] = useState<AnalyzedMove[]>(initialCached.moves);
  const [whiteAcc, setWhiteAcc] = useState(initialCached.whiteAccuracy);
  const [blackAcc, setBlackAcc] = useState(initialCached.blackAccuracy);
  const [engineSource, setEngineSource] = useState<string>(initialCached.engineSource);
  const [scanProgress, setScanProgress] = useState<string | null>(null);
  const [analyzingServer, setAnalyzingServer] = useState(false);

  const [plyIndex, setPlyIndex] = useState(initialCached.moves.length > 0 ? 0 : -1);
  const [autoPlaying, setAutoPlaying] = useState(false);

  useEffect(() => {
    setMoves(initialCached.moves);
    setWhiteAcc(initialCached.whiteAccuracy);
    setBlackAcc(initialCached.blackAccuracy);
    setEngineSource(initialCached.engineSource);
    setPlyIndex(initialCached.moves.length > 0 ? 0 : -1);
    setAutoPlaying(false);
  }, [initialCached]);

  useEffect(() => {
    if (!match?.movesSan?.length) return;
    let cancelled = false;

    const runAutoUpgrade = async () => {
      const alreadyCloudOrStockfish =
        initialCached.engineSource === 'stockfish+gemini' ||
        initialCached.moves.some(
          (m) => m.explanation?.source?.includes('gemini') || m.explanation?.source?.includes('cloud-gm')
        );

      // 1) Try Live Cloud Stockfish 16 NNUE Server FIRST (0% phone CPU lag, real Grandmaster lines!)
      let serverUpgraded = alreadyCloudOrStockfish;
      if (!alreadyCloudOrStockfish && !cancelled) {
        setScanProgress('Syncing Stockfish 16 GM...');
        try {
          const health = await checkServerHealth(serverUrlOverride);
          if (health.serverOnline && !cancelled) {
            const sfRes = await analyzeFullMatch(
              match.movesSan,
              serverUrlOverride,
              match.playerColor || 'w',
              match.opponentName || 'Opponent',
              false
            );
            if (!cancelled && sfRes.engineSource !== 'on-device' && sfRes.moves.length > 0) {
              serverUpgraded = true;
              setScanProgress(null);
              setMoves(sfRes.moves);
              setWhiteAcc(sfRes.whiteAccuracy);
              setBlackAcc(sfRes.blackAccuracy);
              setEngineSource(sfRes.engineSource);
              if (userProfile) {
                const pColor = match.playerColor || 'w';
                const cMap: ClassificationCounts = {
                  Brilliant: 0, Great: 0, Best: 0, Book: 0,
                  Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0,
                };
                for (const mv of sfRes.moves) {
                  if (mv.turn === pColor) cMap[mv.classification] = (cMap[mv.classification] || 0) + 1;
                }
                updateMatchAnalysisInStore(userProfile.uid, match.id, {
                  whiteAccuracy: sfRes.whiteAccuracy,
                  blackAccuracy: sfRes.blackAccuracy,
                  classificationCounts: cMap,
                  analyzedMoves: sfRes.moves,
                }).catch(() => {});
              }
            }
          }
        } catch {}
      }

      // 2) Only run on-device deep refinement if offline / server wasn't reachable AND cache wasn't refined yet
      if (!cancelled && !serverUpgraded && initialCached.needsLocalRefine) {
        setScanProgress(`Refining 0/${match.movesSan.length}...`);
        try {
          const res = await analyzeMatchLocallyAsync(
            match.movesSan,
            match.playerColor || 'w',
            (done, total) => {
              if (!cancelled) {
                setScanProgress(done < total ? `Scanning ${done}/${total}...` : null);
              }
            },
            () => cancelled
          );
          if (cancelled) return;
          setScanProgress(null);
          setMoves(res.moves);
          setWhiteAcc(res.whiteAccuracy);
          setBlackAcc(res.blackAccuracy);
          setEngineSource('gm-engine');
          setPlyIndex((prev) => (prev < 0 && res.moves.length > 0 ? 0 : prev));
          if (userProfile) {
            updateMatchAnalysisInStore(userProfile.uid, match.id, {
              whiteAccuracy: res.whiteAccuracy,
              blackAccuracy: res.blackAccuracy,
              classificationCounts: res.counts,
              analyzedMoves: res.moves,
            }).catch(() => {});
          }
        } catch {
          if (!cancelled) {
            setScanProgress(null);
            setEngineSource('instant-scan');
          }
        }
      } else if (!cancelled) {
        setScanProgress(null);
      }
    };

    runAutoUpgrade();
    return () => {
      cancelled = true;
    };
  }, [initialCached.needsLocalRefine, initialCached.engineSource, match?.id]);

  const [coachQuestion, setCoachQuestion] = useState('');
  const [coachReply, setCoachReply] = useState<string | null>(null);
  const [askingCoach, setAskingCoach] = useState(false);

  useEffect(() => {
    setCoachReply(null);
  }, [plyIndex]);

  useEffect(() => {
    if (!autoPlaying) return;
    const timer = setInterval(() => {
      setPlyIndex((idx) => {
        if (idx >= moves.length - 1) {
          setAutoPlaying(false);
          return idx;
        }
        return idx + 1;
      });
    }, 1100);
    return () => clearInterval(timer);
  }, [autoPlaying, moves.length]);

  const currentMove = plyIndex >= 0 && plyIndex < moves.length ? moves[plyIndex] : null;
  const currentFen = currentMove ? currentMove.fenAfter : INITIAL_FEN;
  const evalCp = currentMove ? currentMove.evalCp : 0;
  const mateIn = currentMove ? currentMove.mateIn : null;

  const qualityCounts = useMemo(() => {
    const pColor = match?.playerColor || 'w';
    const cMap: ClassificationCounts = {
      Brilliant: 0, Great: 0, Best: 0, Book: 0, Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0,
    };
    for (const mv of moves) {
      if (mv.turn === pColor) {
        cMap[mv.classification] = (cMap[mv.classification] || 0) + 1;
      }
    }
    return cMap;
  }, [moves, match?.playerColor]);

  const bestArrow = useMemo(() => {
    if (!currentMove?.bestUci || currentMove.bestUci.length < 4) return null;
    if (currentMove.uci === currentMove.bestUci) return null;
    return {
      from: currentMove.bestUci.slice(0, 2),
      to: currentMove.bestUci.slice(2, 4),
    };
  }, [currentMove]);

  const runDeepServerAnalysis = async () => {
    if (!match?.movesSan?.length || analyzingServer) return;
    setAnalyzingServer(true);
    setScanProgress('Running Stockfish 16 NNUE + GM Panel Deep Scan...');
    try {
      const result = await analyzeFullMatch(
        match.movesSan,
        serverUrlOverride,
        match.playerColor || 'w',
        match.opponentName || 'Opponent',
        true
      );
      setMoves(result.moves);
      setWhiteAcc(result.whiteAccuracy);
      setBlackAcc(result.blackAccuracy);
      setEngineSource(result.engineSource);
      setPlyIndex((prev) => (prev < 0 && result.moves.length > 0 ? 0 : prev));
      const pColor = match.playerColor || 'w';
      const updatedCounts: ClassificationCounts = {
        Brilliant: 0,
        Great: 0,
        Best: 0,
        Book: 0,
        Good: 0,
        Inaccuracy: 0,
        Mistake: 0,
        Blunder: 0,
      };
      for (const mv of result.moves) {
        if (mv.turn === pColor) {
          updatedCounts[mv.classification] = (updatedCounts[mv.classification] || 0) + 1;
        }
      }
      if (userProfile) {
        await updateMatchAnalysisInStore(userProfile.uid, match.id, {
          whiteAccuracy: result.whiteAccuracy,
          blackAccuracy: result.blackAccuracy,
          classificationCounts: updatedCounts,
          analyzedMoves: result.moves,
        }).catch(() => {});
      }
    } catch {
      setEngineSource('gm-engine');
    } finally {
      setScanProgress(null);
      setAnalyzingServer(false);
    }
  };

  const handleAskCoach = async () => {
    if (!coachQuestion.trim() || askingCoach) return;
    setAskingCoach(true);
    try {
      const res = await askCoach(
        {
          fen: currentFen,
          fenBefore: currentMove?.fenBefore,
          playedSan: currentMove?.san,
          question: coachQuestion.trim(),
          bestSan: currentMove?.bestSan,
          evalDisplay: currentMove?.evalDisplay,
          motifs: currentMove?.motifs,
          whyPlayed: currentMove?.explanation?.whyPlayed,
          whatItDoes: currentMove?.explanation?.whatItDoes,
          classification: currentMove?.classification,
        },
        serverUrlOverride
      );
      setCoachReply(`${res.answer} (${res.source})`);
      setCoachQuestion('');
    } finally {
      setAskingCoach(false);
    }
  };

  const chartWidth = Math.min(width - 56, 380);
  const chartHeight = 60;
  const chartPoints = useMemo(() => {
    if (moves.length === 0) return '';
    return moves
      .map((m, idx) => {
        const x = (idx / Math.max(1, moves.length - 1)) * chartWidth;
        const norm = Math.tanh(m.evalCp / 450);
        const y = chartHeight / 2 - norm * (chartHeight / 2 - 6);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [moves, chartWidth]);

  const boardSize = Math.min(width - 58, 336);
  const classMeta = currentMove ? CLASSIFICATION_META[currentMove.classification] : null;

  const getPlyThinkSec = (plyIdx: number): string | null => {
    if (plyIdx < 0) return null;
    const directMs = match?.allPlyTimesMs?.[plyIdx];
    if (typeof directMs === 'number' && directMs > 0) {
      return `${(directMs / 1000).toFixed(1)}s`;
    }
    const plyColor: 'w' | 'b' = plyIdx % 2 === 0 ? 'w' : 'b';
    const userCol: 'w' | 'b' = match?.playerColor || 'w';
    if (plyColor === userCol) {
      const userOrder = Math.floor(plyIdx / 2);
      const userMs = match?.moveTimesMs?.[userOrder];
      if (typeof userMs === 'number' && userMs > 0) {
        return `${(userMs / 1000).toFixed(1)}s`;
      }
    }
    return null;
  };
  const currentMoveThinkSec = getPlyThinkSec(plyIndex);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={{ padding: 6 }}>
          <Ionicons name="chevron-back" size={24} color={palette.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.text }]} numberOfLines={1}>
            Post-Mortem vs {match?.opponentName || 'Opponent'}
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
            {match?.timeControl} • {match?.reason} • Engine: {engineSource}
            {scanProgress ? ` • ${scanProgress}` : ''}
          </Text>
        </View>
        <Pressable
          onPress={() => updatePref('is3DMode', !is3DMode)}
          style={[styles.chipBtn, { backgroundColor: is3DMode ? palette.primary : palette.card }]}
        >
          <Text style={{ color: is3DMode ? palette.primaryText : palette.text, fontWeight: '800', fontSize: 11.5 }}>
            {is3DMode ? '3D' : '2D'}
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Accuracy & Upgrade Bar */}
        <View style={styles.accRow}>
          <View style={[styles.accCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Text style={{ color: palette.textMuted, fontSize: 11 }}>White Accuracy</Text>
            <Text style={[styles.accVal, { color: palette.text }]}>{whiteAcc}%</Text>
          </View>
          <View style={[styles.accCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Text style={{ color: palette.textMuted, fontSize: 11 }}>Black Accuracy</Text>
            <Text style={[styles.accVal, { color: palette.text }]}>{blackAcc}%</Text>
          </View>
          <Pressable
            onPress={runDeepServerAnalysis}
            disabled={analyzingServer}
            style={[styles.aiUpgradeBtn, { backgroundColor: palette.primary }]}
          >
            {analyzingServer ? (
              <ActivityIndicator size="small" color={palette.primaryText} />
            ) : (
              <>
                <Ionicons name="sparkles" size={15} color={palette.primaryText} />
                <Text style={{ color: palette.primaryText, fontWeight: '900', fontSize: 11.5 }}>
                  AI Deep Scan
                </Text>
              </>
            )}
          </Pressable>
        </View>

        {/* Per-Match Move Quality Strip (Player Perspective) */}
        {moves.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(
                [
                  { k: 'Brilliant', c: '#22D3EE' },
                  { k: 'Great', c: '#38BDF8' },
                  { k: 'Best', c: '#22C55E' },
                  { k: 'Book', c: '#C084FC' },
                  { k: 'Good', c: '#86EFAC' },
                  { k: 'Inaccuracy', c: '#FACC15' },
                  { k: 'Mistake', c: '#FB923C' },
                  { k: 'Blunder', c: '#EF4444' },
                ] as const
              ).map((item) => (
                <View
                  key={item.k}
                  style={{
                    backgroundColor: palette.card,
                    borderColor: `${item.c}55`,
                    borderWidth: 1,
                    borderRadius: 10,
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <Text style={{ color: item.c, fontSize: 10.5, fontWeight: '900' }}>{item.k}</Text>
                  <Text style={{ color: palette.text, fontSize: 11.5, fontWeight: '900' }}>{qualityCounts[item.k]}</Text>
                </View>
              ))}
            </ScrollView>
        )}

        {/* Board + Eval Bar */}
        <View style={styles.boardRow}>
          <EvaluationBar
            evalCp={evalCp}
            mateIn={mateIn}
            flipped={match?.playerColor === 'b'}
            height={boardSize}
          />
          <ChessBoardView
            fen={currentFen}
            boardSize={boardSize}
            flipped={match?.playerColor === 'b'}
            interactive={false}
            lastMove={currentMove ? { from: currentMove.from, to: currentMove.to } : null}
            bestMoveArrow={bestArrow}
            classificationBadge={
              currentMove
                ? { square: currentMove.to, classification: currentMove.classification }
                : null
            }
          />
        </View>

        {/* Step Controls */}
        <View style={styles.stepRow}>
          <Pressable onPress={() => setPlyIndex(-1)} style={[styles.stepBtn, { backgroundColor: palette.card }]}>
            <Ionicons name="play-skip-back" size={18} color={palette.text} />
          </Pressable>
          <Pressable
            onPress={() => setPlyIndex((i) => Math.max(-1, i - 1))}
            style={[styles.stepBtn, { backgroundColor: palette.card }]}
          >
            <Ionicons name="chevron-back" size={20} color={palette.text} />
          </Pressable>
          <Pressable
            onPress={() => setAutoPlaying((p) => !p)}
            style={[styles.stepBtn, { backgroundColor: palette.primary }]}
          >
            <Ionicons name={autoPlaying ? 'pause' : 'play'} size={18} color={palette.primaryText} />
          </Pressable>
          <Pressable
            onPress={() => setPlyIndex((i) => Math.min(moves.length - 1, i + 1))}
            style={[styles.stepBtn, { backgroundColor: palette.card }]}
          >
            <Ionicons name="chevron-forward" size={20} color={palette.text} />
          </Pressable>
          <Pressable
            onPress={() => setPlyIndex(moves.length - 1)}
            style={[styles.stepBtn, { backgroundColor: palette.card }]}
          >
            <Ionicons name="play-skip-forward" size={18} color={palette.text} />
          </Pressable>
        </View>

        {/* Clickable Move List */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 6, paddingVertical: 4 }}
        >
          {moves.map((m, idx) => {
            const active = idx === plyIndex;
            const meta = CLASSIFICATION_META[m.classification];
            const sec = getPlyThinkSec(idx);
            return (
              <Pressable
                key={`${m.ply}_${m.san}`}
                onPress={() => setPlyIndex(idx)}
                style={[
                  styles.moveChip,
                  {
                    backgroundColor: active ? palette.primary : palette.card,
                    borderColor: active ? palette.primary : palette.cardBorder,
                  },
                ]}
              >
                <Text style={{ color: active ? palette.primaryText : palette.text, fontWeight: '800', fontSize: 12 }}>
                  {m.turn === 'w' ? `${m.moveNumber}.` : `${m.moveNumber}...`} {m.san}
                </Text>
                {meta && (
                  <Text style={{ color: active ? palette.primaryText : meta.color, fontSize: 10.5, fontWeight: '900' }}>
                    {meta.symbol}
                  </Text>
                )}
                {sec && (
                  <Text style={{ color: active ? palette.primaryText : palette.textMuted, fontSize: 10, fontWeight: '700' }}>
                    {sec}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Move Explanation Card */}
        {currentMove ? (
          <View
            style={[
              styles.explainCard,
              {
                backgroundColor: palette.card,
                borderColor: classMeta?.color || palette.cardBorder,
              },
            ]}
          >
            <View style={styles.explainHeader}>
              <View style={[styles.badge, { backgroundColor: classMeta?.bg }]}>
                <Text style={{ color: classMeta?.color, fontWeight: '900', fontSize: 13 }}>
                  {classMeta?.symbol} {currentMove.classification}
                </Text>
              </View>
              <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15 }}>
                {currentMove.san} ({currentMove.evalDisplay})
                {currentMoveThinkSec ? ` • ⏱ ${currentMoveThinkSec}` : ''}
              </Text>
            </View>

            <Text style={[styles.secLabel, { color: palette.primary }]}>Ye Chaal Kyu Chali?</Text>
            <Text style={{ color: palette.text, fontSize: 13.5, lineHeight: 20 }}>
              {currentMove.explanation.whyPlayed}
            </Text>

            <Text style={[styles.secLabel, { color: palette.accent, marginTop: 10 }]}>
              Iska Asar & Behtar Option
            </Text>
            <Text style={{ color: palette.text, fontSize: 13.5, lineHeight: 20 }}>
              {currentMove.explanation.whatItDoes}
            </Text>

            {currentMove.bestSan && currentMove.bestSan !== currentMove.san && (
              <View style={[styles.bestBox, { backgroundColor: 'rgba(34, 197, 94, 0.12)' }]}>
                <Ionicons name="arrow-forward-circle" size={16} color="#22C55E" />
                <Text style={{ color: '#22C55E', fontWeight: '800', fontSize: 12.5, flex: 1 }}>
                  {currentMove.explanation.betterAlternative}
                </Text>
              </View>
            )}

            <View style={styles.motifRow}>
              {(currentMove.motifs.length ? currentMove.motifs : ['Positional']).map((mt, idx) => (
                <View key={idx} style={[styles.motifChip, { backgroundColor: palette.bgElevated }]}>
                  <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '700' }}>{mt}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : (
          <View style={[styles.explainCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Text style={{ color: palette.text, fontWeight: '800' }}>Starting Board Position</Text>
            <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 4 }}>
              Next (▶) dabao ya upar kisi chaal pe tap karo taaki Stockfish + Ollama Coach poora hisaab samjha sake!
            </Text>
          </View>
        )}

        {/* Evaluation Advantage Chart */}
        {moves.length > 1 && (
          <View style={[styles.chartCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Text style={{ color: palette.textMuted, fontSize: 11.5, fontWeight: '800', marginBottom: 6 }}>
              GAME MOMENTUM GRAPH (WHITE ↑ / BLACK ↓)
            </Text>
            <Svg width={chartWidth} height={chartHeight}>
              <Line
                x1="0"
                y1={chartHeight / 2}
                x2={chartWidth}
                y2={chartHeight / 2}
                stroke="rgba(255,255,255,0.16)"
                strokeWidth="1"
              />
              <Polyline fill="none" stroke={palette.primary} strokeWidth="2.5" points={chartPoints} />
            </Svg>
          </View>
        )}

        {/* Interactive Ask AI Coach */}
        <View style={[styles.coachCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
          <Text style={{ color: palette.text, fontWeight: '900', fontSize: 14 }}>
            AI Coach Se Direct Pucho 🤖
          </Text>
          <View style={styles.coachInputRow}>
            <TextInput
              value={coachQuestion}
              onChangeText={setCoachQuestion}
              placeholder="e.g. Ye move blunder kyu bana bhai?"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.input,
                { backgroundColor: palette.inputBg, color: palette.text, borderColor: palette.cardBorder },
              ]}
            />
            <Pressable
              onPress={handleAskCoach}
              disabled={askingCoach}
              style={[styles.askBtn, { backgroundColor: palette.accent }]}
            >
              {askingCoach ? (
                <ActivityIndicator size="small" color="#06131D" />
              ) : (
                <Ionicons name="send" size={16} color="#06131D" />
              )}
            </Pressable>
          </View>
          {coachReply && (
            <Text style={{ color: palette.text, fontSize: 13, lineHeight: 19, marginTop: 8 }}>
              {coachReply}
            </Text>
          )}
        </View>
      </ScrollView>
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
  title: { fontSize: 16, fontWeight: '900' },
  chipBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  scroll: { padding: 14, gap: 12, paddingBottom: 30 },
  accRow: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  accCard: {
    flex: 1,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  accVal: { fontSize: 16, fontWeight: '900', marginTop: 2 },
  aiUpgradeBtn: {
    paddingHorizontal: 12,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  boardRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  stepRow: { flexDirection: 'row', gap: 8 },
  stepBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moveChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  explainCard: { padding: 14, borderRadius: 16, borderWidth: 1.4 },
  explainHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  secLabel: { fontSize: 11.5, fontWeight: '900', textTransform: 'uppercase', marginBottom: 3 },
  bestBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 9,
    borderRadius: 10,
    marginTop: 10,
  },
  motifRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  motifChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7 },
  chartCard: { padding: 12, borderRadius: 14, borderWidth: 1, alignItems: 'center' },
  coachCard: { padding: 14, borderRadius: 16, borderWidth: 1 },
  coachInputRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  askBtn: {
    width: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
