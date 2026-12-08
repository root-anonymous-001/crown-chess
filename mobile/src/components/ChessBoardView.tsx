import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Chess, Square } from 'chess.js';
import Svg, { Defs, Line, Marker, Polygon } from 'react-native-svg';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BOARD_THEMES, CLASSIFICATION_META } from '../config/constants';
import { useTheme } from '../context/ThemeContext';
import { MoveClassification } from '../types/chess';
import { ChessPieceSvg } from './ChessPieceSvg';

export interface BoardHitEffect {
  id: number;
  square: string;
  kind: 'move' | 'capture' | 'check' | 'castle' | 'promote' | 'brilliant' | 'checkmate';
}

interface ChessBoardViewProps {
  fen: string;
  boardSize: number;
  flipped?: boolean;
  interactive?: boolean;
  playerColor?: 'w' | 'b' | 'both';
  lastMove?: { from: string; to: string } | null;
  bestMoveArrow?: { from: string; to: string } | null;
  highlightSquares?: string[];
  blinkHint?: { square: string; triggerId: number } | null;
  classificationBadge?: { square: string; classification: MoveClassification } | null;
  hitEffect?: BoardHitEffect | null;
  onMove?: (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => void;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function squareCenter(square: string, sqSize: number, flipped: boolean) {
  const fileIdx = FILES.indexOf(square[0]);
  const rankIdx = RANKS.indexOf(square[1]);
  const col = flipped ? 7 - fileIdx : fileIdx;
  const row = flipped ? 7 - rankIdx : rankIdx;
  return {
    x: col * sqSize + sqSize / 2,
    y: row * sqSize + sqSize / 2,
  };
}

function HintBlinkOverlay({
  blinkHint,
  sqSize,
  flipped,
}: {
  blinkHint: { square: string; triggerId: number } | null | undefined;
  sqSize: number;
  flipped: boolean;
}) {
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.88);

  useEffect(() => {
    if (!blinkHint) return;
    opacity.value = 0;
    scale.value = 0.88;
    opacity.value = withSequence(
      withTiming(1, { duration: 140 }),
      withTiming(0.1, { duration: 140 }),
      withTiming(1, { duration: 140 }),
      withTiming(0.1, { duration: 140 }),
      withTiming(1, { duration: 140 }),
      withTiming(0, { duration: 280 })
    );
    scale.value = withSequence(
      withTiming(1.06, { duration: 200 }),
      withTiming(0.94, { duration: 200 }),
      withTiming(1.05, { duration: 200 }),
      withTiming(1, { duration: 300 })
    );
  }, [blinkHint?.triggerId, blinkHint?.square, opacity, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!blinkHint) return null;
  const { x, y } = squareCenter(blinkHint.square, sqSize, flipped);
  const ringSize = sqSize * 0.94;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 28 }]}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: x - ringSize / 2,
            top: y - ringSize / 2,
            width: ringSize,
            height: ringSize,
            borderRadius: ringSize * 0.28,
            borderWidth: 3.5,
            borderColor: '#F5C451',
            backgroundColor: 'transparent',
            alignItems: 'center',
            justifyContent: 'center',
          },
          animStyle,
        ]}
      >
        <View
          style={{
            width: sqSize * 0.24,
            height: sqSize * 0.24,
            borderRadius: sqSize * 0.12,
            backgroundColor: '#F5C451',
          }}
        />
      </Animated.View>
    </View>
  );
}

function HitBurstOverlay({
  effect,
  sqSize,
  flipped,
}: {
  effect: BoardHitEffect | null | undefined;
  sqSize: number;
  flipped: boolean;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!effect) return;
    progress.value = 0;
    progress.value = withTiming(1, {
      duration: effect.kind === 'brilliant' || effect.kind === 'checkmate' ? 700 : 480,
      easing: Easing.out(Easing.cubic),
    });
  }, [effect, progress]);

  const ringStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - progress.value),
    transform: [{ scale: 0.35 + progress.value * 1.45 }],
  }));

  if (!effect) return null;
  const { x, y } = squareCenter(effect.square, sqSize, flipped);
  const color =
    effect.kind === 'brilliant'
      ? '#22D3EE'
      : effect.kind === 'checkmate' || effect.kind === 'check'
      ? '#EF4444'
      : effect.kind === 'capture'
      ? '#F59E0B'
      : effect.kind === 'promote'
      ? '#A855F7'
      : '#81B64C';

  const particleAngles = [0, 45, 90, 135, 180, 225, 270, 315];

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 25 }]}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: x - sqSize * 0.55,
            top: y - sqSize * 0.55,
            width: sqSize * 1.1,
            height: sqSize * 1.1,
            borderRadius: sqSize * 0.55,
            borderWidth: 3.5,
            borderColor: color,
            backgroundColor:
              effect.kind === 'capture' || effect.kind === 'brilliant' || effect.kind === 'checkmate'
                ? `${color}28`
                : 'transparent',
          },
          ringStyle,
        ]}
      />
      {(effect.kind === 'capture' ||
        effect.kind === 'brilliant' ||
        effect.kind === 'checkmate' ||
        effect.kind === 'promote') &&
        particleAngles.map((deg) => (
          <HitParticle
            key={`${effect.id}_${deg}`}
            cx={x}
            cy={y}
            angleDeg={deg}
            dist={sqSize * 0.78}
            color={color}
            progress={progress}
          />
        ))}
    </View>
  );
}

function HitParticle({
  cx,
  cy,
  angleDeg,
  dist,
  color,
  progress,
}: {
  cx: number;
  cy: number;
  angleDeg: number;
  dist: number;
  color: string;
  progress: { value: number };
}) {
  const rad = (angleDeg * Math.PI) / 180;
  const style = useAnimatedStyle(() => ({
    opacity: Math.max(0, 1 - progress.value * 1.1),
    transform: [
      { translateX: Math.cos(rad) * dist * progress.value },
      { translateY: Math.sin(rad) * dist * progress.value },
      { scale: 1 - progress.value * 0.6 },
    ],
  }));

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: cx - 4,
          top: cy - 4,
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: color,
        },
        style,
      ]}
    />
  );
}

function CheckmatedKingPiece({
  is3DMode,
  children,
}: {
  is3DMode: boolean;
  children: React.ReactNode;
}) {
  const fall = useSharedValue(0);

  useEffect(() => {
    fall.value = 0;
    fall.value = withDelay(
      140,
      withSpring(1, { damping: 9, stiffness: 135 })
    );
  }, [fall]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { rotateX: is3DMode ? '-16deg' : '0deg' },
      { translateY: fall.value * 5 },
      { translateX: fall.value * 3 },
      { rotateZ: `${fall.value * 78}deg` },
      { scale: 1 - fall.value * 0.05 },
    ],
  }));

  return <Animated.View style={animStyle}>{children}</Animated.View>;
}

function InBoardOutcomeBanner({ isCheckmate }: { isCheckmate: boolean }) {
  const pop = useSharedValue(0);

  useEffect(() => {
    pop.value = 0;
    pop.value = withSpring(1, { damping: 12, stiffness: 170 });
  }, [pop, isCheckmate]);

  const style = useAnimatedStyle(() => ({
    opacity: pop.value,
    transform: [{ scale: 0.72 + pop.value * 0.28 }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: 'absolute',
          left: '14%',
          right: '14%',
          bottom: 14,
          zIndex: 45,
          borderRadius: 14,
          paddingVertical: 9,
          paddingHorizontal: 14,
          alignItems: 'center',
          backgroundColor: isCheckmate ? 'rgba(185, 28, 28, 0.94)' : 'rgba(180, 83, 9, 0.94)',
          borderWidth: 1.5,
          borderColor: '#FCD34D',
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.45,
          shadowRadius: 10,
          elevation: 14,
        },
        style,
      ]}
    >
      <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 15, letterSpacing: 1.4 }}>
        {isCheckmate ? '♔ CHECKMATE!' : '½ STALEMATE!'}
      </Text>
    </Animated.View>
  );
}

interface BoardSquareCellProps {
  square: string;
  sqSize: number;
  bg: string;
  isArticleHi: boolean;
  is3DMode: boolean;
  pieceType: 'p' | 'n' | 'b' | 'r' | 'q' | 'k' | null;
  pieceColor: 'w' | 'b' | null;
  pieceStyle: any;
  visualRow: number;
  rankLabel: string | null;
  fileLabel: string | null;
  coordLight: string;
  coordDark: string;
  isLight: boolean;
  isLegalTarget: boolean;
  isCaptureTarget: boolean;
  isCheckmateKing: boolean;
  badgeColor: string | null;
  badgeSymbol: string | null;
  onPressSquare: (sq: string) => void;
}

const BoardSquareCell = React.memo(function BoardSquareCell({
  square,
  sqSize,
  bg,
  isArticleHi,
  is3DMode,
  pieceType,
  pieceColor,
  pieceStyle,
  visualRow,
  rankLabel,
  fileLabel,
  coordLight,
  coordDark,
  isLight,
  isLegalTarget,
  isCaptureTarget,
  isCheckmateKing,
  badgeColor,
  badgeSymbol,
  onPressSquare,
}: BoardSquareCellProps) {
  return (
    <Pressable
      onPress={() => onPressSquare(square)}
      style={{
        width: sqSize,
        height: sqSize,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: isArticleHi ? 3 : is3DMode ? 0.45 : 0,
        borderColor: isArticleHi ? '#F5C451' : is3DMode ? 'rgba(0,0,0,0.12)' : 'transparent',
      }}
    >
      {rankLabel && (
        <Text style={[styles.coordRank, { color: isLight ? coordLight : coordDark }]}>
          {rankLabel}
        </Text>
      )}
      {fileLabel && (
        <Text style={[styles.coordFile, { color: isLight ? coordLight : coordDark }]}>
          {fileLabel}
        </Text>
      )}

      {pieceType && pieceColor && (
        <View style={{ zIndex: 10 + visualRow }}>
          {isCheckmateKing ? (
            <CheckmatedKingPiece is3DMode={is3DMode}>
              <ChessPieceSvg
                type={pieceType}
                color={pieceColor}
                size={sqSize * 0.94}
                styleId={pieceStyle}
                is3D={is3DMode}
              />
            </CheckmatedKingPiece>
          ) : (
            <View style={{ transform: is3DMode ? [{ rotateX: '-16deg' }] : [{ scale: 1 }] }}>
              <ChessPieceSvg
                type={pieceType}
                color={pieceColor}
                size={sqSize * 0.94}
                styleId={pieceStyle}
                is3D={is3DMode}
              />
            </View>
          )}
        </View>
      )}

      {isLegalTarget && !isCaptureTarget && (
        <View
          style={{
            position: 'absolute',
            width: sqSize * 0.28,
            height: sqSize * 0.28,
            borderRadius: sqSize * 0.14,
            backgroundColor: 'rgba(15, 23, 42, 0.30)',
          }}
        />
      )}
      {isLegalTarget && isCaptureTarget && (
        <View
          style={{
            position: 'absolute',
            width: sqSize * 0.88,
            height: sqSize * 0.88,
            borderRadius: sqSize * 0.44,
            borderWidth: 3.5,
            borderColor: 'rgba(15, 23, 42, 0.36)',
          }}
        />
      )}

      {isCheckmateKing && (
        <View style={[styles.classBadge, { backgroundColor: '#EF4444' }]}>
          <Text style={[styles.classBadgeText, { color: '#FFFFFF' }]}>#</Text>
        </View>
      )}

      {badgeColor && badgeSymbol && !isCheckmateKing && (
        <View style={[styles.classBadge, { backgroundColor: badgeColor }]}>
          <Text style={styles.classBadgeText}>{badgeSymbol}</Text>
        </View>
      )}
    </Pressable>
  );
});

export const ChessBoardView = React.memo(function ChessBoardView({
  fen,
  boardSize,
  flipped = false,
  interactive = true,
  playerColor = 'both',
  lastMove = null,
  bestMoveArrow = null,
  highlightSquares = [],
  blinkHint = null,
  classificationBadge = null,
  hitEffect = null,
  onMove,
}: ChessBoardViewProps) {
  const { boardTheme, pieceStyle, is3DMode } = useTheme();
  const theme = BOARD_THEMES[boardTheme];
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  const [selectedSquare, setSelectedSquare] = useState<string | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: string; to: string } | null>(null);

  const tiltAnim = useSharedValue(is3DMode ? 1 : 0);
  const shakeAnim = useSharedValue(0);

  useEffect(() => {
    tiltAnim.value = withSpring(is3DMode ? 1 : 0, { damping: 15, stiffness: 120 });
  }, [is3DMode, tiltAnim]);

  useEffect(() => {
    setSelectedSquare(null);
  }, [fen]);

  useEffect(() => {
    if (!hitEffect) return;
    if (hitEffect.kind === 'capture' || hitEffect.kind === 'checkmate' || hitEffect.kind === 'brilliant') {
      shakeAnim.value = withSequence(
        withTiming(-3.5, { duration: 40 }),
        withTiming(3.5, { duration: 45 }),
        withTiming(-2, { duration: 40 }),
        withTiming(0, { duration: 45 })
      );
    }
  }, [hitEffect, shakeAnim]);

  const boardTransformStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 920 },
      { rotateX: `${tiltAnim.value * 21}deg` },
      { scale: 1 - tiltAnim.value * 0.04 },
      { translateX: shakeAnim.value },
    ],
  }));

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare || !interactive) return new Map<string, boolean>();
    const map = new Map<string, boolean>();
    const moves = chess.moves({ square: selectedSquare as Square, verbose: true });
    for (const m of moves) {
      map.set(m.to, Boolean(m.captured));
    }
    return map;
  }, [chess, selectedSquare, interactive]);

  const checkedKingSquare = useMemo(() => {
    if (!chess.inCheck()) return null;
    const turn = chess.turn();
    const b = chess.board();
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const piece = b[r][c];
        if (piece && piece.type === 'k' && piece.color === turn) {
          return `${FILES[c]}${RANKS[r]}`;
        }
      }
    }
    return null;
  }, [chess]);

  const isCheckmateState = useMemo(() => chess.isCheckmate(), [chess]);
  const isStalemateState = useMemo(() => chess.isStalemate(), [chess]);

  const sqSize = boardSize / 8;
  const boardMatrix = chess.board();

  const handleSquarePress = useCallback((square: string) => {
    if (!interactive || !onMoveRef.current) return;
    const currentTurn = chess.turn();
    if (playerColor !== 'both' && currentTurn !== playerColor) return;

    if (selectedSquare && legalTargets.has(square)) {
      const piece = chess.get(selectedSquare as Square);
      const isPawnPromo =
        piece?.type === 'p' &&
        ((piece.color === 'w' && square[1] === '8') || (piece.color === 'b' && square[1] === '1'));
      if (isPawnPromo) {
        setPendingPromotion({ from: selectedSquare, to: square });
        return;
      }
      onMoveRef.current(selectedSquare, square);
      setSelectedSquare(null);
      return;
    }

    const pieceAtSq = chess.get(square as Square);
    if (
      pieceAtSq &&
      pieceAtSq.color === currentTurn &&
      (playerColor === 'both' || pieceAtSq.color === playerColor)
    ) {
      setSelectedSquare((prev) => (prev === square ? null : square));
    } else {
      setSelectedSquare(null);
    }
  }, [interactive, chess, playerColor, selectedSquare, legalTargets]);

  const rows = flipped ? [...Array(8).keys()].reverse() : [...Array(8).keys()];
  const cols = flipped ? [...Array(8).keys()].reverse() : [...Array(8).keys()];

  const arrowPoints = useMemo(() => {
    if (!bestMoveArrow) return null;
    const start = squareCenter(bestMoveArrow.from, sqSize, flipped);
    const end = squareCenter(bestMoveArrow.to, sqSize, flipped);
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const len = Math.hypot(dx, dy) || 1;
    const trimEnd = Math.min(len * 0.25, sqSize * 0.22);
    const trimStart = Math.min(len * 0.15, sqSize * 0.14);
    return {
      start: {
        x: start.x + (dx / len) * trimStart,
        y: start.y + (dy / len) * trimStart,
      },
      end: {
        x: end.x - (dx / len) * trimEnd,
        y: end.y - (dy / len) * trimEnd,
      },
    };
  }, [bestMoveArrow, sqSize, flipped]);

  return (
    <View style={{ alignItems: 'center' }}>
      <Animated.View
        style={[
          styles.boardOuterPedestal,
          {
            width: boardSize + (is3DMode ? 16 : 8),
            padding: is3DMode ? 8 : 4,
            backgroundColor: theme.frame,
            borderColor: is3DMode ? theme.frameRim : 'rgba(255,255,255,0.08)',
            borderWidth: is3DMode ? 1.5 : 1,
          },
          boardTransformStyle,
        ]}
      >
        <View
          style={{
            width: boardSize,
            height: boardSize,
            position: 'relative',
            borderRadius: 4,
            borderWidth: is3DMode ? 1.5 : 0,
            borderColor: theme.frameRim,
          }}
        >
          {rows.map((r, visualRow) => (
            <View key={`r_${r}`} style={{ flexDirection: 'row', width: boardSize, height: sqSize }}>
              {cols.map((c, visualCol) => {
                const square = `${FILES[c]}${RANKS[r]}`;
                const isLight = (r + c) % 2 === 0;
                const piece = boardMatrix[r][c];
                const isSelected = selectedSquare === square;
                const isLast = lastMove && (lastMove.from === square || lastMove.to === square);
                const isArticleHi = highlightSquares.includes(square);
                const isCheckSq = checkedKingSquare === square;
                const isLegalTarget = legalTargets.has(square);
                const isCaptureTarget = legalTargets.get(square) === true;

                let bg = isLight ? theme.light : theme.dark;
                if (isLast) bg = theme.highlight;
                if (isArticleHi) bg = 'rgba(245, 196, 81, 0.42)';
                if (isSelected) bg = theme.selected;
                if (isCheckSq) bg = theme.check;

                const showBadge =
                  classificationBadge && classificationBadge.square === square
                    ? CLASSIFICATION_META[classificationBadge.classification]
                    : null;

                return (
                  <BoardSquareCell
                    key={square}
                    square={square}
                    sqSize={sqSize}
                    bg={bg}
                    isArticleHi={isArticleHi}
                    is3DMode={is3DMode}
                    pieceType={piece ? (piece.type as any) : null}
                    pieceColor={piece ? piece.color : null}
                    pieceStyle={pieceStyle}
                    visualRow={visualRow}
                    rankLabel={visualCol === 0 ? RANKS[r] : null}
                    fileLabel={visualRow === 7 ? FILES[c] : null}
                    coordLight={theme.coordLight}
                    coordDark={theme.coordDark}
                    isLight={isLight}
                    isLegalTarget={isLegalTarget}
                    isCaptureTarget={isCaptureTarget}
                    isCheckmateKing={Boolean(piece?.type === 'k' && isCheckSq && isCheckmateState)}
                    badgeColor={showBadge ? showBadge.color : null}
                    badgeSymbol={showBadge ? showBadge.symbol : null}
                    onPressSquare={handleSquarePress}
                  />
                );
              })}
            </View>
          ))}

          {/* Best Move SVG Arrow Overlay */}
          {arrowPoints && (
            <Svg
              pointerEvents="none"
              width={boardSize}
              height={boardSize}
              style={StyleSheet.absoluteFill}
            >
              <Defs>
                <Marker
                  id="bestArrowHead"
                  markerUnits="userSpaceOnUse"
                  markerWidth="14"
                  markerHeight="14"
                  refX="10"
                  refY="7"
                  orient="auto"
                >
                  <Polygon points="1 2, 12 7, 1 12" fill="rgba(34, 197, 94, 0.90)" />
                </Marker>
              </Defs>
              <Line
                x1={arrowPoints.start.x}
                y1={arrowPoints.start.y}
                x2={arrowPoints.end.x}
                y2={arrowPoints.end.y}
                stroke="rgba(34, 197, 94, 0.78)"
                strokeWidth={Math.max(3, sqSize * 0.085)}
                strokeLinecap="round"
                markerEnd="url(#bestArrowHead)"
              />
            </Svg>
          )}

          {/* Hit / Capture / Brilliant Particle Effects */}
          <HitBurstOverlay effect={hitEffect} sqSize={sqSize} flipped={flipped} />
          <HintBlinkOverlay blinkHint={blinkHint} sqSize={sqSize} flipped={flipped} />

          {/* Instant In-Board Checkmate / Stalemate Banner */}
          {(isCheckmateState || isStalemateState) && (
            <InBoardOutcomeBanner isCheckmate={isCheckmateState} />
          )}
        </View>

        {/* Extruded 3D Front Slab Bevel */}
        {is3DMode && (
          <View
            style={[
              styles.slabBevel,
              {
                width: boardSize + 14,
                backgroundColor: theme.slabSide,
                borderTopColor: theme.frameRim,
              },
            ]}
          />
        )}
      </Animated.View>

      {/* Pawn Promotion Modal */}
      <Modal visible={Boolean(pendingPromotion)} transparent animationType="fade">
        <View style={styles.promoOverlay}>
          <View style={styles.promoBox}>
            <Text style={styles.promoTitle}>Promote Pawn</Text>
            <View style={styles.promoRow}>
              {(['q', 'r', 'b', 'n'] as const).map((p) => (
                <Pressable
                  key={p}
                  style={styles.promoBtn}
                  onPress={() => {
                    if (pendingPromotion && onMoveRef.current) {
                      onMoveRef.current(pendingPromotion.from, pendingPromotion.to, p);
                    }
                    setPendingPromotion(null);
                    setSelectedSquare(null);
                  }}
                >
                  <ChessPieceSvg
                    type={p}
                    color={chess.turn()}
                    size={54}
                    styleId={pieceStyle}
                    is3D={is3DMode}
                  />
                </Pressable>
              ))}
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}, (prev, next) => {
  return (
    prev.fen === next.fen &&
    prev.boardSize === next.boardSize &&
    prev.flipped === next.flipped &&
    prev.interactive === next.interactive &&
    prev.playerColor === next.playerColor &&
    prev.lastMove?.from === next.lastMove?.from &&
    prev.lastMove?.to === next.lastMove?.to &&
    prev.bestMoveArrow?.from === next.bestMoveArrow?.from &&
    prev.bestMoveArrow?.to === next.bestMoveArrow?.to &&
    prev.blinkHint?.square === next.blinkHint?.square &&
    prev.blinkHint?.triggerId === next.blinkHint?.triggerId &&
    prev.classificationBadge?.square === next.classificationBadge?.square &&
    prev.classificationBadge?.classification === next.classificationBadge?.classification &&
    prev.hitEffect?.id === next.hitEffect?.id &&
    (prev.highlightSquares?.join(',') || '') === (next.highlightSquares?.join(',') || '')
  );
});

const styles = StyleSheet.create({
  boardOuterPedestal: {
    borderRadius: 12,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.55,
    shadowRadius: 18,
    elevation: 14,
  },
  slabBevel: {
    height: 12,
    marginTop: 4,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    borderTopWidth: 1.5,
  },
  coordRank: {
    position: 'absolute',
    top: 2,
    left: 3,
    fontSize: 9,
    fontWeight: '800',
  },
  coordFile: {
    position: 'absolute',
    bottom: 1,
    right: 3,
    fontSize: 9,
    fontWeight: '800',
  },
  classBadge: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
    zIndex: 30,
    borderWidth: 1,
    borderColor: '#FFFFFF',
  },
  classBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    color: '#09120A',
  },
  promoOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  promoBox: {
    backgroundColor: '#1B251F',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: '#374B3E',
    alignItems: 'center',
  },
  promoTitle: {
    color: '#F3F7F4',
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 12,
  },
  promoRow: {
    flexDirection: 'row',
    gap: 10,
  },
  promoBtn: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    padding: 8,
  },
});
