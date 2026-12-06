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
import { analyzeFullMatch, askCoach } from '../services/apiService';
import { updateMatchAnalysisInStore } from '../services/firestoreService';
import { analyzeMatchLocallyAsync } from '../services/localChessEngine';
import { speakRoastLine, stopRoastSpeech } from '../services/voiceCommentator';
import { AnalyzedMove, MatchRecord } from '../types/chess';
import { ChessBoardView } from '../components/ChessBoardView';
import { EvaluationBar } from '../components/EvaluationBar';

export function AnalysisScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<{ Analysis: { match: MatchRecord } }, 'Analysis'>>();
  const match = route.params?.match;

  const { width } = useWindowDimensions();
  const { userProfile } = useAuth();
  const { palette, is3DMode, serverUrlOverride, updatePref } = useTheme();

  const initialCached = useMemo(() => {
    const cached = match?.analyzedMoves;
    const hasRichPlan =
      Array.isArray(cached) &&
      cached.length > 0 &&
      cached.some(
        (m) =>
          m.explanation?.source?.startsWith('ollama:') ||
          m.explanation?.whatItDoes?.includes('Opponent') ||
          m.explanation?.betterAlternative?.includes('(')
      );
    if (hasRichPlan && cached) {
      return {
        whiteAccuracy: match.whiteAccuracy || 0,
        blackAccuracy: match.blackAccuracy || 0,
        moves: cached,
        engineSource: 'cached',
        needsLocalCompute: false,
      };
    }
    return {
      whiteAccuracy: match?.whiteAccuracy || 0,
      blackAccuracy: match?.blackAccuracy || 0,
      moves: Array.isArray(cached) ? cached : [],
      engineSource: 'loading',
      needsLocalCompute: Boolean(match?.movesSan?.length),
    };
  }, [match]);

  const [moves, setMoves] = useState<AnalyzedMove[]>(initialCached.moves);
  const [whiteAcc, setWhiteAcc] = useState(initialCached.whiteAccuracy);
  const [blackAcc, setBlackAcc] = useState(initialCached.blackAccuracy);
  const [engineSource, setEngineSource] = useState<string>(initialCached.engineSource);
  const [analyzingServer, setAnalyzingServer] = useState(false);

  const [plyIndex, setPlyIndex] = useState(initialCached.moves.length > 0 ? 0 : -1);
  const [autoPlaying, setAutoPlaying] = useState(false);

  useEffect(() => {
    if (!initialCached.needsLocalCompute || !match?.movesSan?.length) return;
    let cancelled = false;
    analyzeMatchLocallyAsync(match.movesSan).then((res) => {
      if (cancelled) return;
      setMoves(res.moves);
      setWhiteAcc(res.whiteAccuracy);
      setBlackAcc(res.blackAccuracy);
      setEngineSource('on-device');
      setPlyIndex((prev) => (prev < 0 && res.moves.length > 0 ? 0 : prev));
    });
    return () => {
      cancelled = true;
    };
  }, [initialCached.needsLocalCompute, match?.id]);

  const [coachQuestion, setCoachQuestion] = useState('');
  const [coachReply, setCoachReply] = useState<string | null>(null);
  const [askingCoach, setAskingCoach] = useState(false);

  useEffect(() => {
    setCoachReply(null);
  }, [plyIndex]);

  useEffect(() => () => stopRoastSpeech(), []);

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
  const currentFen = currentMove ? currentMove.fenAfter : new Chess().fen();
  const evalCp = currentMove ? currentMove.evalCp : 0;
  const mateIn = currentMove ? currentMove.mateIn : null;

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
    try {
      const result = await analyzeFullMatch(match.movesSan, serverUrlOverride);
      setMoves(result.moves);
      setWhiteAcc(result.whiteAccuracy);
      setBlackAcc(result.blackAccuracy);
      setEngineSource(result.engineSource);
      if (userProfile) {
        await updateMatchAnalysisInStore(userProfile.uid, match.id, {
          whiteAccuracy: result.whiteAccuracy,
          blackAccuracy: result.blackAccuracy,
          analyzedMoves: result.moves,
        });
      }
    } finally {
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
          question: coachQuestion.trim(),
          bestSan: currentMove?.bestSan,
          evalDisplay: currentMove?.evalDisplay,
          motifs: currentMove?.motifs,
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
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Pressable
                  onPress={() =>
                    speakRoastLine(
                      `${currentMove.explanation.whyPlayed} ${currentMove.explanation.whatItDoes}`,
                      true,
                      serverUrlOverride
                    )
                  }
                  style={[
                    styles.badge,
                    {
                      backgroundColor: 'rgba(139, 92, 246, 0.16)',
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 4,
                    },
                  ]}
                >
                  <Ionicons name="volume-high" size={13} color="#A78BFA" />
                  <Text style={{ color: '#A78BFA', fontWeight: '800', fontSize: 11.5 }}>Speak Roast</Text>
                </Pressable>
                <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15 }}>
                  {currentMove.san} ({currentMove.evalDisplay})
                </Text>
              </View>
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
