import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Chess } from 'chess.js';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { recordPuzzleSolvedInProfile } from '../services/firestoreService';
import { ChessPuzzle, getOfflinePuzzle } from '../services/puzzleEngine';
import { playChessEffect } from '../services/soundService';
import { BoardHitEffect, ChessBoardView } from '../components/ChessBoardView';

const PUZZLE_PROGRESS_KEY = 'crownchess_puzzle_progress_v2';

export function PuzzlesScreen() {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const { userProfile, refreshProfile } = useAuth();
  const { palette, is3DMode, soundEnabled, hapticsEnabled, updatePref } = useTheme();

  const [puzzleNumber, setPuzzleNumber] = useState(1);
  const [highestUnlocked, setHighestUnlocked] = useState(1);
  const [solvedCount, setSolvedCount] = useState(0);
  const [streak, setStreak] = useState(0);
  const [jumpInput, setJumpInput] = useState('1');

  const puzzle: ChessPuzzle = useMemo(() => getOfflinePuzzle(puzzleNumber), [puzzleNumber]);
  const [fen, setFen] = useState(puzzle.fen);
  const [stepIndex, setStepIndex] = useState(0);
  const [status, setStatus] = useState<'solving' | 'opponent_reply' | 'wrong' | 'solved'>('solving');
  const [wrongSan, setWrongSan] = useState<string | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [hintBlink, setHintBlink] = useState<{ square: string; triggerId: number } | null>(null);
  const [usedSolution, setUsedSolution] = useState(false);
  const [solutionSolvedIds, setSolutionSolvedIds] = useState<number[]>([]);
  const [lastMove, setLastMove] = useState<{ from: string; to: string } | null>(null);
  const [hitEffect, setHitEffect] = useState<BoardHitEffect | null>(null);
  const replyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(PUZZLE_PROGRESS_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw);
        const unlocked = Math.max(1, Number(parsed.highestUnlocked || 1));
        const cur = Math.max(1, Math.min(unlocked, Number(parsed.puzzleNumber || 1)));
        setHighestUnlocked(unlocked);
        setPuzzleNumber(cur);
        if (parsed.solvedCount >= 0) setSolvedCount(parsed.solvedCount);
        if (parsed.streak >= 0) setStreak(parsed.streak);
        if (Array.isArray(parsed.solutionSolvedIds)) setSolutionSolvedIds(parsed.solutionSolvedIds);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    setFen(puzzle.fen);
    setStepIndex(0);
    setStatus('solving');
    setWrongSan(null);
    setShowHint(false);
    setHintBlink(null);
    setUsedSolution(false);
    setLastMove(null);
    setJumpInput(String(puzzle.number));
  }, [puzzle]);

  useEffect(
    () => () => {
      if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
    },
    []
  );

  const saveProgress = (
    nextNum: number,
    nextUnlocked: number,
    nextSolved: number,
    nextStreak: number,
    nextSolIds: number[] = solutionSolvedIds
  ) => {
    AsyncStorage.setItem(
      PUZZLE_PROGRESS_KEY,
      JSON.stringify({
        puzzleNumber: nextNum,
        highestUnlocked: nextUnlocked,
        solvedCount: nextSolved,
        streak: nextStreak,
        solutionSolvedIds: nextSolIds,
      })
    ).catch(() => {});
  };

  const totalPlayerMoves = Math.ceil(puzzle.solutionLine.length / 2);
  const currentPlayerMoveNum = Math.floor(stepIndex / 2) + 1;

  const handleMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    if (status === 'solved' || status === 'opponent_reply') return;
    const c = new Chess(fen);
    try {
      const move = c.move({ from, to, promotion: promotion || 'q' });
      if (!move) return;
      const playedUci = `${move.from}${move.to}${move.promotion || ''}`;
      const expectedUci = puzzle.solutionLine[stepIndex] || puzzle.solutionUci;

      const isFinalStep = stepIndex >= puzzle.solutionLine.length - 1;
      const isCorrectMove =
        playedUci === expectedUci ||
        c.isCheckmate();

      if (isCorrectMove) {
        setWrongSan(null);
        setFen(c.fen());
        setLastMove({ from: move.from, to: move.to });

        if (isFinalStep || c.isCheckmate()) {
          setStatus('solved');
          const countThisSolve = !usedSolution && (puzzleNumber >= highestUnlocked || solutionSolvedIds.includes(puzzleNumber));
          const nextSolved = countThisSolve ? solvedCount + 1 : solvedCount;
          const nextStreak = usedSolution ? 0 : streak + 1;
          const nextUnlocked = Math.max(highestUnlocked, puzzleNumber + 1);
          const nextSolIds = usedSolution
            ? Array.from(new Set([...solutionSolvedIds, puzzleNumber]))
            : solutionSolvedIds.filter((id) => id !== puzzleNumber);
          setSolvedCount(nextSolved);
          setStreak(nextStreak);
          setHighestUnlocked(nextUnlocked);
          setSolutionSolvedIds(nextSolIds);
          saveProgress(puzzleNumber, nextUnlocked, nextSolved, nextStreak, nextSolIds);
          if (userProfile && !usedSolution) {
            recordPuzzleSolvedInProfile(userProfile, nextSolved, nextStreak)
              .then(refreshProfile)
              .catch(() => {});
          }
          setHitEffect({ id: Date.now(), square: move.to, kind: 'brilliant' });
          playChessEffect('brilliant', { soundEnabled, hapticsEnabled });
        } else {
          // Intermediate Grandmaster sacrifice move succeeded -> auto-play forced opponent reply
          setStatus('opponent_reply');
          setHitEffect({ id: Date.now(), square: move.to, kind: 'brilliant' });
          playChessEffect('brilliant', { soundEnabled, hapticsEnabled });

          const oppUci = puzzle.solutionLine[stepIndex + 1];
          const nextFenSnapshot = c.fen();
          replyTimerRef.current = setTimeout(() => {
            const afterOpp = new Chess(nextFenSnapshot);
            try {
              const oppMove = afterOpp.move({
                from: oppUci.slice(0, 2),
                to: oppUci.slice(2, 4),
                promotion: (oppUci[4] as 'q' | 'r' | 'b' | 'n') || undefined,
              });
              if (oppMove) {
                setFen(afterOpp.fen());
                setLastMove({ from: oppMove.from, to: oppMove.to });
                setStepIndex(stepIndex + 2);
                setShowHint(false);
                setStatus('solving');
                playChessEffect(oppMove.captured ? 'capture' : 'move', {
                  soundEnabled,
                  hapticsEnabled,
                });
              }
            } catch {
              setStatus('solving');
            }
          }, 480);
        }
      } else {
        setWrongSan(move.san);
        setStatus('wrong');
        setStreak(0);
        saveProgress(puzzleNumber, highestUnlocked, solvedCount, 0);
        playChessEffect('defeat', { soundEnabled, hapticsEnabled });
      }
    } catch {}
  };

  const goToPuzzle = (num: number) => {
    const clean = Math.max(1, num);
    if (clean > highestUnlocked) {
      Alert.alert(
        'Puzzle Locked 🔒',
        `Pehle Puzzle #${highestUnlocked} solve karo! Current puzzle solve kiye bina aage ke puzzles unlock nahi honge.`
      );
      return;
    }
    setPuzzleNumber(clean);
    saveProgress(clean, highestUnlocked, solvedCount, streak);
  };

  const expectedCurrentUci = puzzle.solutionLine[stepIndex] || puzzle.solutionUci;

  const handleStepSolution = () => {
    if (status === 'solved' || status === 'opponent_reply') return;
    const expectedUci = puzzle.solutionLine[stepIndex] || puzzle.solutionUci;
    if (expectedUci.length < 4) return;
    const c = new Chess(fen);
    try {
      const move = c.move({
        from: expectedUci.slice(0, 2),
        to: expectedUci.slice(2, 4),
        promotion: (expectedUci[4] as 'q' | 'r' | 'b' | 'n') || 'q',
      });
      if (!move) return;
      setUsedSolution(true);
      setStreak(0);
      setWrongSan(null);
      setShowHint(false);
      setFen(c.fen());
      setLastMove({ from: move.from, to: move.to });

      const isFinalStep = stepIndex >= puzzle.solutionLine.length - 1;
      if (isFinalStep || c.isCheckmate()) {
        setStatus('solved');
        const nextUnlocked = Math.max(highestUnlocked, puzzleNumber + 1);
        const nextSolIds = Array.from(new Set([...solutionSolvedIds, puzzleNumber]));
        setHighestUnlocked(nextUnlocked);
        setSolutionSolvedIds(nextSolIds);
        saveProgress(puzzleNumber, nextUnlocked, solvedCount, 0, nextSolIds);
        setHitEffect({ id: Date.now(), square: move.to, kind: 'brilliant' });
        playChessEffect('brilliant', { soundEnabled, hapticsEnabled });
      } else {
        setStatus('opponent_reply');
        playChessEffect(move.captured ? 'capture' : 'move', { soundEnabled, hapticsEnabled });
        const oppUci = puzzle.solutionLine[stepIndex + 1];
        const nextFenSnapshot = c.fen();
        replyTimerRef.current = setTimeout(() => {
          const afterOpp = new Chess(nextFenSnapshot);
          try {
            const oppMove = afterOpp.move({
              from: oppUci.slice(0, 2),
              to: oppUci.slice(2, 4),
              promotion: (oppUci[4] as 'q' | 'r' | 'b' | 'n') || undefined,
            });
            if (oppMove) {
              setFen(afterOpp.fen());
              setLastMove({ from: oppMove.from, to: oppMove.to });
              setStepIndex(stepIndex + 2);
              setStatus('solving');
              playChessEffect(oppMove.captured ? 'capture' : 'move', {
                soundEnabled,
                hapticsEnabled,
              });
            }
          } catch {
            setStatus('solving');
          }
        }, 420);
      }
    } catch {}
  };

  const isNextUnlocked = puzzleNumber < highestUnlocked;
  const boardSize = Math.min(width - 28, 400);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      <View style={styles.header}>
        <Pressable onPress={() => navigation.goBack()} style={{ padding: 6 }}>
          <Ionicons name="chevron-back" size={24} color={palette.text} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: palette.text }]}>
            GM Puzzles • #{puzzle.number}
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
            {puzzle.theme} • {puzzle.rating} Elo • Unlocked up to #{highestUnlocked}
          </Text>
        </View>
        <Pressable
          onPress={() => updatePref('is3DMode', !is3DMode)}
          style={[
            styles.chipBtn,
            { backgroundColor: is3DMode ? palette.primary : palette.card, borderColor: palette.cardBorder },
          ]}
        >
          <Text style={{ color: is3DMode ? palette.primaryText : palette.text, fontWeight: '800', fontSize: 12 }}>
            {is3DMode ? '3D' : '2D'}
          </Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Stats Bar */}
        <View style={styles.statsRow}>
          <View style={[styles.statPill, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Text style={{ color: palette.textMuted, fontSize: 11 }}>Solved</Text>
            <Text style={{ color: palette.primary, fontWeight: '900', fontSize: 15 }}>{solvedCount}</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Text style={{ color: palette.textMuted, fontSize: 11 }}>Streak</Text>
            <Text style={{ color: '#F59E0B', fontWeight: '900', fontSize: 15 }}>🔥 {streak}</Text>
          </View>
          <View style={[styles.statPill, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Text style={{ color: palette.textMuted, fontSize: 11 }}>Combo Step</Text>
            <Text style={{ color: palette.accent, fontWeight: '900', fontSize: 14 }}>
              {status === 'solved'
                ? 'Done ✓'
                : `${Math.min(currentPlayerMoveNum, totalPlayerMoves)} / ${totalPlayerMoves}`}
            </Text>
          </View>
        </View>

        {/* Board */}
        <View style={{ alignItems: 'center' }}>
          <ChessBoardView
            fen={fen}
            boardSize={boardSize}
            flipped={puzzle.playerColor === 'b'}
            interactive={status !== 'solved' && status !== 'opponent_reply'}
            playerColor={puzzle.playerColor}
            lastMove={lastMove}
            bestMoveArrow={null}
            highlightSquares={[]}
            blinkHint={hintBlink}
            classificationBadge={
              status === 'solved' && lastMove
                ? { square: lastMove.to, classification: 'Brilliant' }
                : null
            }
            hitEffect={hitEffect}
            onMove={handleMove}
          />
        </View>

        {/* Status / Explanation Card */}
        <View
          style={[
            styles.feedbackCard,
            {
              backgroundColor: palette.card,
              borderColor:
                status === 'solved'
                  ? '#22C55E'
                  : status === 'wrong'
                  ? '#EF4444'
                  : status === 'opponent_reply'
                  ? palette.accent
                  : palette.cardBorder,
            },
          ]}
        >
          <Text
            style={{
              color:
                status === 'solved'
                  ? '#22C55E'
                  : status === 'wrong'
                  ? '#EF4444'
                  : status === 'opponent_reply'
                  ? palette.accent
                  : palette.text,
              fontWeight: '900',
              fontSize: 15,
            }}
          >
            {status === 'solved'
              ? usedSolution
                ? `Solution Complete (${puzzle.solutionSan}) — Next unlocked!`
                : `Solved! (${puzzle.solutionSan}) 🔥`
              : status === 'opponent_reply'
              ? 'Brilliant Sacrifice! Opponent forced reply khel raha hai...'
              : status === 'wrong'
              ? `${wrongSan || 'Wrong move'} galat chaal hai! Dobara try karo ya Hint 💡 dabao.`
              : `${puzzle.title} — ${puzzle.playerColor === 'w' ? 'White' : 'Black'} to win!`}
          </Text>
          {status !== 'solved' && solutionSolvedIds.includes(puzzle.number) && (
            <Text style={{ color: '#F5C451', fontSize: 11.5, fontWeight: '700', marginTop: 4 }}>
              Note: Pehle Solution dekha tha — ab khud fresh solve karo!
            </Text>
          )}
          {(status === 'solved' || showHint) && (
            <Text style={{ color: palette.textMuted, fontSize: 13, lineHeight: 19, marginTop: 6 }}>
              {status === 'solved' ? puzzle.explanationHinglish : puzzle.hintText}
            </Text>
          )}
        </View>

        {/* Controls (Next Strictly Locked Until Solved!) */}
        <View style={styles.controlsRow}>
          <Pressable
            onPress={() => {
              setShowHint(true);
              if (expectedCurrentUci.length >= 2) {
                setHintBlink({ square: expectedCurrentUci.slice(0, 2), triggerId: Date.now() });
              }
            }}
            style={[styles.ctrlBtn, { backgroundColor: palette.card, borderColor: '#F5C451' }]}
          >
            <Ionicons name="bulb-outline" size={17} color="#F5C451" />
            <Text style={{ color: '#F5C451', fontWeight: '800', fontSize: 12 }}>Hint</Text>
          </Pressable>

          <Pressable
            onPress={handleStepSolution}
            disabled={status === 'solved' || status === 'opponent_reply'}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: palette.card,
                borderColor: palette.accent,
                opacity: status === 'solved' || status === 'opponent_reply' ? 0.5 : 1,
              },
            ]}
          >
            <Ionicons name="key-outline" size={17} color={palette.accent} />
            <Text style={{ color: palette.accent, fontWeight: '800', fontSize: 12 }}>Solution</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              if (replyTimerRef.current) clearTimeout(replyTimerRef.current);
              setFen(puzzle.fen);
              setStepIndex(0);
              setStatus('solving');
              setWrongSan(null);
              setShowHint(false);
              setUsedSolution(false);
              setLastMove(null);
            }}
            style={[styles.ctrlBtn, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
          >
            <Ionicons name="refresh" size={17} color={palette.text} />
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12 }}>Reset</Text>
          </Pressable>
        </View>

        <View style={styles.controlsRow}>
          <Pressable
            onPress={() => goToPuzzle(puzzleNumber - 1)}
            disabled={puzzleNumber <= 1}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: palette.card,
                borderColor: palette.cardBorder,
                opacity: puzzleNumber <= 1 ? 0.45 : 1,
              },
            ]}
          >
            <Ionicons name="chevron-back" size={18} color={palette.text} />
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12 }}>Prev</Text>
          </Pressable>

          <Pressable
            onPress={() => goToPuzzle(puzzleNumber + 1)}
            style={[
              styles.ctrlBtn,
              {
                backgroundColor: isNextUnlocked ? palette.primary : palette.bgElevated,
                borderColor: isNextUnlocked ? palette.primary : palette.cardBorder,
                opacity: isNextUnlocked ? 1 : 0.72,
              },
            ]}
          >
            <Ionicons
              name={isNextUnlocked ? 'chevron-forward' : 'lock-closed'}
              size={16}
              color={isNextUnlocked ? palette.primaryText : palette.textMuted}
            />
            <Text
              style={{
                color: isNextUnlocked ? palette.primaryText : palette.textMuted,
                fontWeight: '900',
                fontSize: 12,
              }}
            >
              {isNextUnlocked ? `Next #${puzzleNumber + 1}` : 'Locked'}
            </Text>
          </Pressable>
        </View>

        {/* Jump Strictly Within Unlocked Puzzles (#1 .. #highestUnlocked) */}
        <View style={[styles.jumpRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
          <Ionicons name="lock-open-outline" size={16} color={palette.primary} />
          <Text style={{ color: palette.textMuted, fontSize: 12, fontWeight: '700' }}>
            Unlocked #1–#{highestUnlocked}
          </Text>
          <TextInput
            value={jumpInput}
            onChangeText={setJumpInput}
            keyboardType="number-pad"
            style={[
              styles.jumpInput,
              { backgroundColor: palette.inputBg, color: palette.text, borderColor: palette.cardBorder },
            ]}
          />
          <Pressable
            onPress={() => {
              const n = parseInt(jumpInput, 10);
              if (!Number.isNaN(n) && n >= 1) goToPuzzle(n);
            }}
            style={[styles.jumpBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={{ color: '#06131D', fontWeight: '900', fontSize: 12 }}>Open</Text>
          </Pressable>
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
  title: { fontSize: 17, fontWeight: '900' },
  chipBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, borderWidth: 1 },
  scroll: { padding: 14, gap: 12, paddingBottom: 30 },
  statsRow: { flexDirection: 'row', gap: 8 },
  statPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  feedbackCard: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    minHeight: 82,
    justifyContent: 'center',
  },
  controlsRow: { flexDirection: 'row', gap: 8 },
  ctrlBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
  },
  jumpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    gap: 8,
  },
  jumpInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    fontWeight: '700',
  },
  jumpBtn: { paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10 },
});
