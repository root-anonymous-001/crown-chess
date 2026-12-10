import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../context/ThemeContext';
import { quickAnalyzeMatch } from '../services/localChessEngine';
import { MatchRecord, PlacementTestRecord } from '../types/chess';

interface GameOverCelebrationModalProps {
  visible: boolean;
  result: 'win' | 'loss' | 'draw';
  reason: string;
  movesCount: number;
  isPlacementTest: boolean;
  isBotActive: boolean;
  canAddFriend: boolean;
  savedMatch?: MatchRecord;
  placementResult?: PlacementTestRecord;
  demotionTriggered?: boolean;
  onRematch: () => void;
  onAddFriend: () => void;
  onAnalyze: () => void;
  onHome: () => void;
}

const BURST_ANGLES = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330];
const BURST_COLORS = ['#F59E0B', '#22C55E', '#38BDF8', '#22D3EE', '#A855F7', '#F43F5E'];

function BurstParticle({
  angleDeg,
  color,
  progress,
}: {
  angleDeg: number;
  color: string;
  progress: { value: number };
}) {
  const rad = (angleDeg * Math.PI) / 180;
  const style = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - progress.value * 0.95),
    transform: [
      { translateX: Math.cos(rad) * 115 * progress.value },
      { translateY: Math.sin(rad) * 115 * progress.value },
      { scale: 1.1 - progress.value * 0.65 },
    ],
  }));

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: 9,
          height: 9,
          borderRadius: 4.5,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

export function GameOverCelebrationModal({
  visible,
  result,
  reason,
  movesCount,
  isPlacementTest,
  isBotActive,
  canAddFriend,
  savedMatch,
  placementResult,
  demotionTriggered,
  onRematch,
  onAddFriend,
  onAnalyze,
  onHome,
}: GameOverCelebrationModalProps) {
  const { palette } = useTheme();
  const [spotReviewOpen, setSpotReviewOpen] = useState(false);

  const cardScale = useSharedValue(0.72);
  const cardOpacity = useSharedValue(0);
  const iconBounce = useSharedValue(0.5);
  const haloPulse = useSharedValue(1);
  const burstProgress = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    setSpotReviewOpen(false);
    cardScale.value = 0.72;
    cardOpacity.value = 0;
    iconBounce.value = 0.4;
    burstProgress.value = 0;

    cardOpacity.value = withTiming(1, { duration: 240 });
    cardScale.value = withSpring(1, { damping: 13, stiffness: 150 });
    iconBounce.value = withDelay(90, withSpring(1, { damping: 9, stiffness: 180 }));
    haloPulse.value = withRepeat(
      withTiming(1.18, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );
    burstProgress.value = withDelay(
      120,
      withTiming(1, { duration: 950, easing: Easing.out(Easing.cubic) })
    );
  }, [visible, result, cardOpacity, cardScale, iconBounce, haloPulse, burstProgress]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.value,
    transform: [{ scale: cardScale.value }],
  }));

  const iconAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconBounce.value }],
  }));

  const haloAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: haloPulse.value }],
  }));

  const isStalemate = reason.toLowerCase().includes('stalemate');
  const isAborted = reason.toLowerCase().includes('abort');
  const isLocal1v1 = Boolean(savedMatch?.isLocal1v1);
  const headline = isLocal1v1
    ? result === 'win'
      ? 'WHITE WINS!'
      : result === 'loss'
      ? 'BLACK WINS!'
      : isStalemate
      ? 'STALEMATE • DRAW'
      : 'MATCH DRAWN'
    : result === 'win'
    ? 'VICTORY!'
    : isAborted
    ? 'MATCH ABORTED'
    : isStalemate
    ? 'STALEMATE • DRAW'
    : result === 'draw'
    ? 'MATCH DRAWN'
    : 'DEFEAT';

  const subtitle = isLocal1v1
    ? result === 'win'
      ? `White (Player 1) won via ${reason}`
      : result === 'loss'
      ? `Black (Player 2) won via ${reason}`
      : `Game drawn (${reason})`
    : result === 'win'
    ? `You won via ${reason}`
    : isAborted
    ? `Unrated (${reason})`
    : isStalemate
    ? 'Draw by Stalemate — No legal moves remaining!'
    : result === 'draw'
    ? `Game drawn (${reason})`
    : `Lost via ${reason}`;

  const gradColors: [string, string] =
    result === 'win'
      ? ['#14532D', '#22C55E']
      : result === 'draw'
      ? ['#78350F', '#F59E0B']
      : ['#450A0A', '#DC2626'];

  const iconName =
    result === 'win'
      ? 'trophy'
      : isAborted
      ? 'alert-circle-outline'
      : isStalemate
      ? 'git-compare-outline'
      : result === 'draw'
      ? 'ribbon'
      : 'skull-outline';
  const iconColor = result === 'win' ? '#FDE047' : result === 'draw' ? '#FDE68A' : '#FCA5A5';

  const myAcc = savedMatch
    ? savedMatch.playerColor === 'w'
      ? savedMatch.whiteAccuracy
      : savedMatch.blackAccuracy
    : null;

  return (
    <Modal visible={visible} transparent animationType="none">
      <View style={styles.backdrop}>
        <Animated.View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: gradColors[1] },
            cardAnimStyle,
          ]}
        >
          {/* Dramatic Chess.com-style Animated Header Banner */}
          <LinearGradient colors={gradColors} style={styles.banner}>
            <View style={styles.burstStage}>
              {(result === 'win' || result === 'draw') &&
                BURST_ANGLES.map((deg, idx) => (
                  <BurstParticle
                    key={deg}
                    angleDeg={deg}
                    color={BURST_COLORS[idx % BURST_COLORS.length]}
                    progress={burstProgress}
                  />
                ))}

              <Animated.View style={[styles.halo, haloAnimStyle]} />
              <Animated.View style={[styles.iconCircle, iconAnimStyle]}>
                <Ionicons name={iconName as any} size={42} color={iconColor} />
              </Animated.View>
            </View>

            <Text style={styles.headline}>{headline}</Text>
            <Text style={styles.subtitle}>{subtitle}</Text>
          </LinearGradient>

          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
            {/* Stats Summary Row */}
            <View style={styles.summaryRow}>
              <View style={[styles.statPill, { backgroundColor: palette.bgElevated }]}>
                <Text style={{ color: palette.textMuted, fontSize: 10.5 }}>Moves</Text>
                <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15 }}>
                  {Math.ceil(movesCount / 2)}
                </Text>
              </View>
              {myAcc !== null && myAcc > 0 && (
                <View style={[styles.statPill, { backgroundColor: palette.bgElevated }]}>
                  <Text style={{ color: palette.textMuted, fontSize: 10.5 }}>
                    {isLocal1v1 ? 'White / Black' : 'Accuracy'}
                  </Text>
                  <Text style={{ color: palette.primary, fontWeight: '900', fontSize: 14 }}>
                    {isLocal1v1 ? `${savedMatch?.whiteAccuracy}% / ${savedMatch?.blackAccuracy}%` : `${myAcc}%`}
                  </Text>
                </View>
              )}
              {savedMatch?.moveTimesMs && savedMatch.moveTimesMs.length > 0 && (
                <View style={[styles.statPill, { backgroundColor: palette.bgElevated }]}>
                  <Text style={{ color: palette.textMuted, fontSize: 10.5 }}>Avg Pace</Text>
                  <Text style={{ color: palette.accent, fontWeight: '900', fontSize: 15 }}>
                    {(
                      savedMatch.moveTimesMs.reduce((a, b) => a + b, 0) /
                      savedMatch.moveTimesMs.length /
                      1000
                    ).toFixed(1)}s
                  </Text>
                </View>
              )}
              {savedMatch && !isLocal1v1 && (
                <View style={[styles.statPill, { backgroundColor: palette.bgElevated }]}>
                  <Text style={{ color: palette.textMuted, fontSize: 10.5 }}>Rating</Text>
                  <Text
                    style={{
                      color:
                        savedMatch.eloDelta > 0
                          ? '#22C55E'
                          : savedMatch.eloDelta < 0
                          ? '#EF4444'
                          : '#F59E0B',
                      fontWeight: '900',
                      fontSize: 14,
                    }}
                  >
                    {savedMatch.eloAfter} ({savedMatch.eloDelta >= 0 ? `+${savedMatch.eloDelta}` : savedMatch.eloDelta})
                  </Text>
                </View>
              )}
            </View>

            {/* Chess.com-Style Side-by-Side 2-Player Comparison Table */}
            {!isAborted && (savedMatch?.classificationCounts || (savedMatch?.analyzedMoves?.length || 0) > 0) && (() => {
              const pCol = isLocal1v1 ? 'w' : savedMatch?.playerColor || 'w';
              const oCol = pCol === 'w' ? 'b' : 'w';
              const makeCounts = () => ({
                Brilliant: 0,
                Great: 0,
                Best: 0,
                Book: 0,
                Good: 0,
                Inaccuracy: 0,
                Mistake: 0,
                Blunder: 0,
              });
              const myCounts = makeCounts();
              const oppCounts = makeCounts();
              const analyzedRows =
                Array.isArray(savedMatch?.analyzedMoves) && savedMatch.analyzedMoves.length > 0
                  ? savedMatch.analyzedMoves
                  : savedMatch?.movesSan?.length
                  ? quickAnalyzeMatch(savedMatch.movesSan, pCol).moves
                  : [];

              if (analyzedRows.length > 0) {
                for (const mv of analyzedRows) {
                  if (mv.turn === pCol && mv.classification in myCounts) {
                    myCounts[mv.classification as keyof typeof myCounts] += 1;
                  } else if (mv.turn === oCol && mv.classification in oppCounts) {
                    oppCounts[mv.classification as keyof typeof oppCounts] += 1;
                  }
                }
              } else if (savedMatch?.classificationCounts) {
                Object.assign(myCounts, savedMatch.classificationCounts);
              }

              const plyTimes = savedMatch?.allPlyTimesMs || [];
              let mySum = 0;
              let myN = 0;
              let oppSum = 0;
              let oppN = 0;
              for (let idx = 0; idx < plyTimes.length; idx++) {
                const ms = plyTimes[idx];
                if (!ms || ms <= 0) continue;
                const turn = idx % 2 === 0 ? 'w' : 'b';
                if (turn === pCol) {
                  mySum += ms;
                  myN += 1;
                } else {
                  oppSum += ms;
                  oppN += 1;
                }
              }
              const myAvgPace =
                myN > 0
                  ? `${(mySum / myN / 1000).toFixed(1)}s`
                  : savedMatch?.moveTimesMs?.length
                  ? `${(savedMatch.moveTimesMs.reduce((a, b) => a + b, 0) / savedMatch.moveTimesMs.length / 1000).toFixed(1)}s`
                  : '—';
              const oppAvgPace = oppN > 0 ? `${(oppSum / oppN / 1000).toFixed(1)}s` : '—';

              const leftAcc = pCol === 'w' ? savedMatch?.whiteAccuracy || 0 : savedMatch?.blackAccuracy || 0;
              const rightAcc = oCol === 'w' ? savedMatch?.whiteAccuracy || 0 : savedMatch?.blackAccuracy || 0;
              const leftLabel = isLocal1v1 ? 'White (P1)' : 'You';
              const rightLabel = isLocal1v1 ? 'Black (P2)' : (savedMatch?.opponentName || 'Opponent').split(' ')[0];

              const rows: Array<{ label: string; color: string; l: string | number; r: string | number }> = [
                { label: 'Accuracy', color: palette.primary, l: `${leftAcc}%`, r: `${rightAcc}%` },
                { label: 'Avg Pace', color: palette.accent, l: myAvgPace, r: oppAvgPace },
                { label: '!! Brilliant', color: '#22D3EE', l: myCounts.Brilliant, r: oppCounts.Brilliant },
                { label: '! Great', color: '#38BDF8', l: myCounts.Great, r: oppCounts.Great },
                { label: '★ Best', color: '#22C55E', l: myCounts.Best, r: oppCounts.Best },
                { label: '📖 Book', color: '#C084FC', l: myCounts.Book, r: oppCounts.Book },
                { label: '✓ Good', color: '#86EFAC', l: myCounts.Good, r: oppCounts.Good },
                { label: '?! Inacc', color: '#FACC15', l: myCounts.Inaccuracy, r: oppCounts.Inaccuracy },
                { label: '? Mistake', color: '#FB923C', l: myCounts.Mistake, r: oppCounts.Mistake },
                { label: '?? Blunder', color: '#EF4444', l: myCounts.Blunder, r: oppCounts.Blunder },
              ];

              return (
                <View style={[styles.compareBox, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}>
                  <View style={[styles.compareRow, { borderBottomWidth: 1, borderBottomColor: palette.cardBorder, paddingBottom: 6, marginBottom: 4 }]}>
                    <Text style={[styles.cmpSide, { color: palette.primary, fontWeight: '900' }]} numberOfLines={1}>
                      {leftLabel}
                    </Text>
                    <Text style={[styles.cmpMid, { color: palette.textMuted }]}>VS MATCH STATS</Text>
                    <Text style={[styles.cmpSide, { color: palette.accent, fontWeight: '900' }]} numberOfLines={1}>
                      {rightLabel}
                    </Text>
                  </View>
                  {rows.map((r) => (
                    <View key={r.label} style={styles.compareRow}>
                      <Text style={[styles.cmpSide, { color: palette.text, fontWeight: '900' }]}>{r.l}</Text>
                      <Text style={[styles.cmpMid, { color: r.color, fontWeight: '900' }]}>{r.label}</Text>
                      <Text style={[styles.cmpSide, { color: palette.text, fontWeight: '900' }]}>{r.r}</Text>
                    </View>
                  ))}
                </View>
              );
            })()}

            {placementResult && (
              <View
                style={[
                  styles.noticeBox,
                  { borderColor: placementResult.passed ? '#22C55E' : '#F59E0B' },
                ]}
              >
                <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12.5, textAlign: 'center' }}>
                  {placementResult.passed
                    ? `Placement Verified: ${placementResult.assignedLabel} (${placementResult.assignedElo} Elo)`
                    : `Calibrated (${placementResult.accuracy}% acc): Assigned ${placementResult.assignedLabel} (${placementResult.assignedElo} Elo)`}
                </Text>
              </View>
            )}

            {demotionTriggered && (
              <View
                style={[
                  styles.noticeBox,
                  { borderColor: '#EF4444', backgroundColor: 'rgba(239,68,68,0.12)' },
                ]}
              >
                <Text style={{ color: '#EF4444', fontWeight: '900', fontSize: 12.5, textAlign: 'center' }}>
                  3 consecutive losses in your first 3 games — Demoted to Beginner (200 - 15 = 185 Elo).
                </Text>
              </View>
            )}

            {/* Action Buttons */}
            {!isPlacementTest && (
              <View style={styles.btnRow}>
                <Pressable onPress={onRematch} style={[styles.btn, { backgroundColor: palette.accent }]}>
                  <Ionicons name="refresh" size={16} color="#06131D" />
                  <Text style={{ color: '#06131D', fontWeight: '900', fontSize: 13.5 }}>Rematch</Text>
                </Pressable>

                {!isBotActive && canAddFriend && (
                  <Pressable
                    onPress={onAddFriend}
                    style={[
                      styles.btn,
                      { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder, borderWidth: 1 },
                    ]}
                  >
                    <Ionicons name="person-add-outline" size={16} color={palette.text} />
                    <Text style={{ color: palette.text, fontWeight: '800', fontSize: 13 }}>Add Friend</Text>
                  </Pressable>
                )}
              </View>
            )}

            {/* On-Spot Match Review Button & Instant Highlights (No need to open Deep Analysis!) */}
            {!isAborted && (savedMatch?.analyzedMoves?.length || savedMatch?.movesSan?.length) ? (
              <View style={{ width: '100%' }}>
                <Pressable
                  onPress={() => setSpotReviewOpen((o) => !o)}
                  style={[
                    styles.btn,
                    {
                      backgroundColor: spotReviewOpen ? `${palette.accent}22` : palette.bgElevated,
                      borderColor: palette.accent,
                      borderWidth: 1.2,
                      marginBottom: 4,
                    },
                  ]}
                >
                  <Ionicons name="flash" size={16} color={palette.accent} />
                  <Text style={{ color: palette.accent, fontWeight: '900', fontSize: 13 }}>
                    {spotReviewOpen ? 'Hide On-Spot Review ▲' : '⚡ On-Spot Review (Kya Hua Game Me?)'}
                  </Text>
                </Pressable>

                {spotReviewOpen && (() => {
                  const pCol = isLocal1v1 ? 'w' : savedMatch?.playerColor || 'w';
                  const list =
                    Array.isArray(savedMatch?.analyzedMoves) && savedMatch.analyzedMoves.length > 0
                      ? savedMatch.analyzedMoves
                      : savedMatch?.movesSan?.length
                      ? quickAnalyzeMatch(savedMatch.movesSan, pCol).moves
                      : [];
                  const keyMoments = list
                    .filter(
                      (mv) =>
                        ['Blunder', 'Mistake', 'Brilliant'].includes(mv.classification) ||
                        mv.motifs?.includes('Checkmate')
                    )
                    .slice(-4);
                  const mainMoment =
                    keyMoments.find((m) => m.turn === pCol && m.classification === 'Blunder') ||
                    keyMoments[keyMoments.length - 1] ||
                    list[list.length - 1];
                  return (
                    <View
                      style={{
                        backgroundColor: palette.bgElevated,
                        borderColor: palette.cardBorder,
                        borderWidth: 1,
                        borderRadius: 14,
                        padding: 11,
                        gap: 7,
                        marginBottom: 4,
                      }}
                    >
                      <Text style={{ color: palette.text, fontWeight: '900', fontSize: 12.5 }}>
                        ⚡ Match Turning Summary ({result.toUpperCase()} • {reason})
                      </Text>
                      {mainMoment ? (
                        <Text style={{ color: palette.textMuted, fontSize: 11.5, lineHeight: 16.5 }}>
                          Move {mainMoment.moveNumber}{mainMoment.turn === 'w' ? '.' : '...'} {mainMoment.san}: {mainMoment.explanation.whatItDoes}
                        </Text>
                      ) : (
                        <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                          Clean tactical match without major blunders.
                        </Text>
                      )}
                      {keyMoments.map((km, idx) => (
                        <View
                          key={`${km.ply}_${idx}`}
                          style={{
                            borderTopWidth: 1,
                            borderTopColor: palette.cardBorder,
                            paddingTop: 5,
                          }}
                        >
                          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 11.5 }}>
                            {km.moveNumber}{km.turn === 'w' ? '.' : '...'} {km.san} ({km.classification}) • Eval {km.evalDisplay}
                          </Text>
                          <Text style={{ color: palette.textMuted, fontSize: 11 }} numberOfLines={2}>
                            {km.explanation.whyPlayed} {km.bestSan && km.bestSan !== km.san ? `(Better: ${km.bestSan})` : ''}
                          </Text>
                        </View>
                      ))}
                    </View>
                  );
                })()}
              </View>
            ) : null}

            <View style={styles.btnRow}>
              {!isPlacementTest && (
                <Pressable onPress={onAnalyze} style={[styles.btn, { backgroundColor: palette.primary }]}>
                  <Ionicons name="analytics" size={16} color={palette.primaryText} />
                  <Text style={{ color: palette.primaryText, fontWeight: '900', fontSize: 13.5 }}>
                    Deep Analyze
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={onHome}
                style={[
                  styles.btn,
                  { backgroundColor: isPlacementTest ? palette.primary : palette.bgElevated },
                ]}
              >
                <Text
                  style={{
                    color: isPlacementTest ? palette.primaryText : palette.text,
                    fontWeight: '800',
                    fontSize: 13.5,
                  }}
                >
                  {isPlacementTest ? 'Continue to Home' : 'Home'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.74)',
    justifyContent: 'center',
    padding: 22,
  },
  card: {
    borderRadius: 24,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  banner: {
    paddingVertical: 22,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  burstStage: {
    width: 96,
    height: 96,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  halo: {
    position: 'absolute',
    width: 82,
    height: 82,
    borderRadius: 41,
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  iconCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: 'rgba(0,0,0,0.28)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.35)',
  },
  headline: {
    color: '#FFFFFF',
    fontSize: 25,
    fontWeight: '900',
    letterSpacing: 1,
    textAlign: 'center',
  },
  subtitle: {
    color: 'rgba(255,255,255,0.90)',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
    textAlign: 'center',
  },
  body: {
    padding: 18,
    gap: 10,
  },
  summaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statPill: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 12,
    alignItems: 'center',
    gap: 2,
  },
  breakdownGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  breakdownChip: {
    minWidth: '23%',
    flexGrow: 1,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  compareBox: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 5,
  },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cmpSide: {
    width: '28%',
    textAlign: 'center',
    fontSize: 12.5,
  },
  cmpMid: {
    width: '44%',
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '800',
  },
  noticeBox: {
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  btn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 12,
  },
});
