import React, { useCallback, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { BRILLIANT_PLANNING_STEPS, FAMOUS_BRILLIANT_GAMES } from '../config/brilliantGuideData';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { fetchBrilliantMoments, fetchLast30Matches } from '../services/firestoreService';
import { buildPersonalTrainingReport } from '../services/trainingCoach';
import { BrilliantMoment, MatchRecord } from '../types/chess';
import { AdBannerSlot } from '../components/AdBannerSlot';
import { ChessBoardView } from '../components/ChessBoardView';

const TRAINER_PRESETS = [600, 1000, 1400, 2000, 2500, 3000];

export function TrainingScreen() {
  const navigation = useNavigation<any>();
  const { userProfile } = useAuth();
  const { palette } = useTheme();

  const [trainerElo, setTrainerElo] = useState(
    Math.max(800, Math.min(3000, userProfile?.elo ? userProfile.elo + 200 : 1200))
  );
  const [trainerColor, setTrainerColor] = useState<'w' | 'b'>('w');
  const [recentGames, setRecentGames] = useState<MatchRecord[]>([]);
  const [brilliantList, setBrilliantList] = useState<BrilliantMoment[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [brilliantGuideOpen, setBrilliantGuideOpen] = useState(false);

  const loadTraining = useCallback(async () => {
    if (!userProfile) return;
    const [games, bril] = await Promise.all([
      fetchLast30Matches(userProfile.uid),
      fetchBrilliantMoments(userProfile.uid),
    ]);
    setRecentGames(games);
    setBrilliantList(bril);
  }, [userProfile]);

  useFocusEffect(
    useCallback(() => {
      loadTraining();
    }, [loadTraining])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    if (userProfile) {
      const [games, bril] = await Promise.all([
        fetchLast30Matches(userProfile.uid, true),
        fetchBrilliantMoments(userProfile.uid),
      ]);
      setRecentGames(games);
      setBrilliantList(bril);
    }
    setRefreshing(false);
  };

  const report = useMemo(
    () => buildPersonalTrainingReport(recentGames, userProfile?.elo || 400),
    [recentGames, userProfile?.elo]
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.primary} />}
      >
        {/* Header */}
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.eyebrow, { color: palette.primary }]}>ACADEMY & COACH</Text>
            <Text style={[styles.title, { color: palette.text }]}>Chess Training Lab</Text>
          </View>
          <View style={[styles.badgeChip, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Ionicons name="school" size={15} color="#22C55E" />
            <Text style={{ color: palette.text, fontWeight: '900', fontSize: 12 }}>
              Focus: {report.weakestArea}
            </Text>
          </View>
        </View>

        {/* Johny the GM — Interactive AI Personal Trainer */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: '#22C55E' }]}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="school" size={20} color="#22C55E" />
            <Text style={[styles.cardTitle, { color: palette.text }]}>Johny the GM • AI Trainer</Text>
            <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.16)', paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 }}>
              <Text style={{ color: '#22C55E', fontWeight: '900', fontSize: 11.5 }}>{trainerElo} Elo</Text>
            </View>
          </View>

          <Text style={{ color: palette.textMuted, fontSize: 12.5, lineHeight: 18 }}>
            {report.coachAdviceHinglish}
          </Text>

          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12, marginTop: 12, marginBottom: 6 }}>
            Select Johny&apos;s Sparring Rating (600 – 3000)
          </Text>
          <View style={styles.presetRow}>
            {TRAINER_PRESETS.map((elo) => (
              <Pressable
                key={`tr_${elo}`}
                onPress={() => setTrainerElo(elo)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: trainerElo === elo ? '#22C55E' : palette.bgElevated,
                    borderColor: trainerElo === elo ? '#22C55E' : palette.cardBorder,
                  },
                ]}
              >
                <Text
                  style={{
                    color: trainerElo === elo ? '#052E16' : palette.textMuted,
                    fontSize: 11.5,
                    fontWeight: '900',
                  }}
                >
                  {elo}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.actionRow}>
            <Pressable
              onPress={() => setTrainerColor((c) => (c === 'w' ? 'b' : 'w'))}
              style={[
                styles.colorToggle,
                { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder },
              ]}
            >
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12 }}>
                {trainerColor === 'w' ? '♔ White' : '♚ Black'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                navigation.navigate('Match', {
                  mode: 'bot',
                  timeControl: '10+0',
                  category: 'bot',
                  botElo: trainerElo,
                  playerColor: trainerColor,
                  isTrainerMode: true,
                  isRated: false,
                })
              }
              style={[styles.playBtn, { flex: 1, backgroundColor: '#22C55E' }]}
            >
              <Ionicons name="fitness" size={17} color="#052E16" />
              <Text style={{ color: '#052E16', fontWeight: '900', fontSize: 13 }}>
                Train vs Johny ({trainerElo})
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Offline Infinite Tactical Puzzles (#1 -> Infinity) */}
        <Pressable
          onPress={() => navigation.navigate('Puzzles')}
          style={[
            styles.card,
            {
              backgroundColor: palette.card,
              borderColor: '#F59E0B',
              flexDirection: 'row',
              alignItems: 'center',
              gap: 12,
            },
          ]}
        >
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 14,
              backgroundColor: 'rgba(245, 158, 11, 0.16)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name="extension-puzzle" size={25} color="#F59E0B" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15.5 }}>
              Offline Tactical Puzzles (#1 → ∞)
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
              Glow Hint + move-by-move Solution stepper • Works 100% offline
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#F59E0B" />
        </Pressable>

        {/* Brilliant Moves Showcase + Academy Guide */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Brilliant Moves (!!)</Text>
          <Pressable onPress={() => setBrilliantGuideOpen(true)}>
            <Text style={{ color: '#22D3EE', fontSize: 12, fontWeight: '900' }}>
              How to Plan !! & Famous Games →
            </Text>
          </Pressable>
        </View>

        {brilliantList.length === 0 ? (
          <Pressable
            onPress={() => setBrilliantGuideOpen(true)}
            style={[styles.emptyBox, { backgroundColor: palette.card, borderColor: '#22D3EE' }]}
          >
            <Ionicons name="sparkles" size={22} color="#22D3EE" />
            <Text style={{ color: palette.textMuted, fontSize: 12.5, flex: 1, lineHeight: 18 }}>
              Tap here to learn how Brilliant (!!) sacrifices are planned + explore iconic games (Morphy, Kasparov, Tal & more)!
            </Text>
          </Pressable>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
            {brilliantList.map((b) => (
              <View
                key={b.id}
                style={[styles.brilliantCard, { backgroundColor: palette.card, borderColor: '#22D3EE' }]}
              >
                <ChessBoardView
                  fen={b.fenAfter}
                  boardSize={132}
                  interactive={false}
                  lastMove={{ from: b.from, to: b.to }}
                  classificationBadge={{ square: b.to, classification: 'Brilliant' }}
                />
                <Text style={[styles.brilSan, { color: '#22D3EE' }]}>!! {b.san}</Text>
                <Text style={{ color: palette.textMuted, fontSize: 11 }} numberOfLines={1}>
                  vs {b.opponentName}
                </Text>
              </View>
            ))}
          </ScrollView>
        )}

        <AdBannerSlot placement="training_bottom" />
      </ScrollView>

      {/* Brilliant Moves Planning & Famous Games Modal */}
      <Modal
        visible={brilliantGuideOpen}
        animationType="slide"
        onRequestClose={() => setBrilliantGuideOpen(false)}
      >
        <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
          <View style={styles.readerHeader}>
            <Pressable onPress={() => setBrilliantGuideOpen(false)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} color={palette.text} />
            </Pressable>
            <Text style={{ color: '#22D3EE', fontWeight: '900', fontSize: 14 }}>
              !! Brilliant Moves Masterclass
            </Text>
            <View style={{ width: 32 }} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
            <Text style={[styles.readerTitle, { color: palette.text }]}>
              Brilliant Moves (!!) Kaise Plan Aur Execute Karein? 🧠🔥
            </Text>
            {BRILLIANT_PLANNING_STEPS.map((st, idx) => (
              <View
                key={idx}
                style={[styles.secCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
              >
                <Text style={{ color: '#22D3EE', fontWeight: '900', fontSize: 14, marginBottom: 5 }}>
                  {st.step}
                </Text>
                <Text style={{ color: palette.text, fontSize: 13.5, lineHeight: 20 }}>{st.body}</Text>
              </View>
            ))}

            <Text style={[styles.sectionTitle, { color: palette.text, marginTop: 8 }]}>
              Famous Chess History Ke Brilliant Games ✨
            </Text>
            {FAMOUS_BRILLIANT_GAMES.map((fg) => (
              <View
                key={fg.id}
                style={[styles.secCard, { backgroundColor: palette.card, borderColor: '#22D3EE', gap: 8 }]}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15 }}>{fg.title}</Text>
                  <Text style={{ color: '#22D3EE', fontWeight: '900', fontSize: 13 }}>{fg.moveSan}</Text>
                </View>
                <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                  {fg.players} • {fg.year} • {fg.theme}
                </Text>
                <View style={{ alignItems: 'center', marginVertical: 4 }}>
                  <ChessBoardView
                    fen={fg.fen}
                    boardSize={216}
                    interactive={false}
                    lastMove={{ from: fg.from, to: fg.to }}
                    bestMoveArrow={{ from: fg.from, to: fg.to }}
                    classificationBadge={{ square: fg.to, classification: 'Brilliant' }}
                  />
                </View>
                <Text style={{ color: palette.text, fontSize: 13, lineHeight: 19 }}>{fg.storyHinglish}</Text>
                <Text style={{ color: palette.primary, fontSize: 12.5, fontWeight: '800', lineHeight: 18 }}>
                  {fg.planningLesson}
                </Text>
              </View>
            ))}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 14, gap: 14, paddingBottom: 28 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  eyebrow: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1 },
  title: { fontSize: 22, fontWeight: '900', marginTop: 2 },
  badgeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  card: { borderRadius: 18, borderWidth: 1, padding: 15 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  cardTitle: { fontSize: 16, fontWeight: '900', flex: 1 },
  presetRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 },
  presetChip: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, borderWidth: 1 },
  actionRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  colorToggle: {
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  sectionTitle: { fontSize: 16, fontWeight: '900' },
  emptyBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  brilliantCard: {
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    width: 156,
    alignItems: 'center',
    gap: 6,
  },
  brilSan: { fontSize: 13.5, fontWeight: '900' },
  readerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  readerTitle: { fontSize: 22, fontWeight: '900', lineHeight: 28 },
  secCard: { padding: 14, borderRadius: 14, borderWidth: 1 },
});
