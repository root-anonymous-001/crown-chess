import React, { useCallback, useEffect, useState } from 'react';
import {
  Image,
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
import { getBotLabelForElo, TIME_CONTROLS } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { fetchArticles, warmCloudServer } from '../services/apiService';
import { fetchLast30Matches } from '../services/firestoreService';
import { ChessArticle, MatchRecord } from '../types/chess';
import { AdBannerSlot } from '../components/AdBannerSlot';
import { ChessBoardView } from '../components/ChessBoardView';
import { PlayerSearchModal } from '../components/PlayerSearchModal';

const BOT_PRESETS = [200, 400, 700, 1400, 2200, 3000];

export function HomeScreen() {
  const navigation = useNavigation<any>();
  const { userProfile } = useAuth();
  const { palette, is3DMode, updatePref } = useTheme();

  const [selectedTc, setSelectedTc] = useState(TIME_CONTROLS[4]);
  const [randomColor, setRandomColor] = useState<'random' | 'w' | 'b'>('random');
  const [isRatedMatch, setIsRatedMatch] = useState(true);
  const [eloRange, setEloRange] = useState<'any' | '100' | '250'>('any');

  const [botElo, setBotElo] = useState(userProfile?.elo || 700);
  const [botColor, setBotColor] = useState<'w' | 'b'>('w');
  const [sliderWidth, setSliderWidth] = useState(260);
  const [local1v1Tc, setLocal1v1Tc] = useState('10+0');
  const [local1v1Flip, setLocal1v1Flip] = useState(false);

  const [articles, setArticles] = useState<ChessArticle[]>([]);
  const [recentGames, setRecentGames] = useState<MatchRecord[]>([]);
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [activeArticle, setActiveArticle] = useState<ChessArticle | null>(null);
  const [searchModalOpen, setSearchModalOpen] = useState(false);

  const loadDashboard = useCallback(
    async (seed = refreshSeed, force = false) => {
      const gamesPromise = userProfile
        ? fetchLast30Matches(userProfile.uid, force)
        : Promise.resolve([]);
      if (force || articles.length === 0) {
        const [arts, games] = await Promise.all([fetchArticles(seed), gamesPromise]);
        setArticles(arts);
        setRecentGames(games.slice(0, 5));
      } else {
        const games = await gamesPromise;
        setRecentGames(games.slice(0, 5));
      }
    },
    [refreshSeed, userProfile, articles.length]
  );

  useEffect(() => {
    warmCloudServer();
    loadDashboard(0, false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadDashboard(refreshSeed, false);
    }, [loadDashboard, refreshSeed])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    const nextSeed = refreshSeed + 1;
    setRefreshSeed(nextSeed);
    await loadDashboard(nextSeed, true);
    setRefreshing(false);
  };

  const handleSliderTouch = (x: number) => {
    const ratio = Math.max(0, Math.min(1, x / Math.max(1, sliderWidth)));
    const raw = Math.round((200 + ratio * 2800) / 50) * 50;
    setBotElo(Math.max(200, Math.min(3000, raw)));
  };

  const botFraction = (botElo - 200) / 2800;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.primary} />}
      >
        {/* Top Greeting, Search Players & Elo Header */}
        <View style={styles.topRow}>
          {userProfile?.photoURL ? (
            <Image
              source={{ uri: userProfile.photoURL }}
              style={{ width: 38, height: 38, borderRadius: 19, marginRight: 10, borderWidth: 1.5, borderColor: palette.primary }}
              resizeMode="cover"
            />
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={[styles.greeting, { color: palette.textMuted }]}>Welcome back,</Text>
            <Text style={[styles.username, { color: palette.text }]} numberOfLines={1}>
              {!userProfile?.photoURL && userProfile?.avatarEmoji ? `${userProfile.avatarEmoji} ` : ''}
              {userProfile?.username || 'Chess Master'}
            </Text>
          </View>
          <View style={styles.topActions}>
            <Pressable
              onPress={() => setSearchModalOpen(true)}
              style={[
                styles.pillBtn,
                { backgroundColor: palette.card, borderColor: palette.cardBorder },
              ]}
            >
              <Ionicons name="search" size={15} color={palette.accent} />
              <Text style={{ fontSize: 12, fontWeight: '800', color: palette.text }}>Find</Text>
            </Pressable>
            <Pressable
              onPress={() => updatePref('is3DMode', !is3DMode)}
              style={[
                styles.pillBtn,
                {
                  backgroundColor: is3DMode ? palette.primary : palette.card,
                  borderColor: palette.cardBorder,
                },
              ]}
            >
              <Ionicons name="cube-outline" size={15} color={is3DMode ? palette.primaryText : palette.text} />
              <Text style={{ fontSize: 12, fontWeight: '800', color: is3DMode ? palette.primaryText : palette.text }}>
                {is3DMode ? '3D' : '2D'}
              </Text>
            </Pressable>
            <View style={[styles.eloChip, { backgroundColor: palette.card, borderColor: palette.primary }]}>
              <Ionicons name="trophy" size={14} color="#F59E0B" />
              <Text style={[styles.eloVal, { color: palette.text }]}>{userProfile?.elo || 400}</Text>
            </View>
          </View>
        </View>

        <AdBannerSlot placement="home_top" />

        {/* Play Online Worldwide Card (Chess.com style) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.primary }]}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="globe-outline" size={19} color={palette.primary} />
            <Text style={[styles.cardTitle, { color: palette.text }]}>Play Online Worldwide</Text>
            <View style={{ backgroundColor: 'rgba(34, 197, 94, 0.16)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
              <Text style={{ color: '#22C55E', fontSize: 10.5, fontWeight: '900' }}>LIVE GLOBAL</Text>
            </View>
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 11.5, marginBottom: 8 }}>
            Match real players worldwide in Bullet, Blitz, or Rapid — works globally with zero PC setup
          </Text>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tcRow}>
            {TIME_CONTROLS.map((tc) => {
              const active = tc.id === selectedTc.id;
              return (
                <Pressable
                  key={tc.id}
                  onPress={() => setSelectedTc(tc)}
                  style={[
                    styles.tcChip,
                    {
                      backgroundColor: active ? palette.primary : palette.bgElevated,
                      borderColor: active ? palette.primary : palette.cardBorder,
                    },
                  ]}
                >
                  <Text style={{ color: active ? palette.primaryText : palette.text, fontWeight: '800', fontSize: 13 }}>
                    {tc.id}
                  </Text>
                  <Text
                    style={{
                      color: active ? palette.primaryText : palette.textMuted,
                      fontSize: 10,
                      textTransform: 'capitalize',
                    }}
                  >
                    {tc.category}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          {/* Matchmaking Options: Rated/Casual, Color, Elo Range */}
          <View style={styles.optionsRow}>
            <Pressable
              onPress={() => setIsRatedMatch((r) => !r)}
              style={[
                styles.optChip,
                {
                  backgroundColor: isRatedMatch ? `${palette.primary}22` : palette.bgElevated,
                  borderColor: isRatedMatch ? palette.primary : palette.cardBorder,
                },
              ]}
            >
              <Text style={{ color: isRatedMatch ? palette.primary : palette.textMuted, fontSize: 11.5, fontWeight: '800' }}>
                {isRatedMatch ? '★ Rated' : 'Casual'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                setRandomColor((c) => (c === 'random' ? 'w' : c === 'w' ? 'b' : 'random'))
              }
              style={[styles.optChip, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}
            >
              <Text style={{ color: palette.text, fontSize: 11.5, fontWeight: '800' }}>
                Side: {randomColor === 'random' ? '🎲 Any' : randomColor === 'w' ? '♔ White' : '♚ Black'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                setEloRange((r) => (r === 'any' ? '100' : r === '100' ? '250' : 'any'))
              }
              style={[styles.optChip, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}
            >
              <Text style={{ color: palette.text, fontSize: 11.5, fontWeight: '800' }}>
                Elo: {eloRange === 'any' ? 'Open' : `±${eloRange}`}
              </Text>
            </Pressable>
          </View>

          <Pressable
            onPress={() =>
              navigation.navigate('Match', {
                mode: 'online',
                timeControl: selectedTc.id,
                category: selectedTc.category,
                preferredColor: randomColor,
                isRated: isRatedMatch,
                eloRange,
              })
            }
            style={[styles.playBtn, { backgroundColor: palette.primary }]}
          >
            <Ionicons name="globe" size={18} color={palette.primaryText} />
            <Text style={[styles.playBtnText, { color: palette.primaryText }]}>
              Play Online • {selectedTc.label} ({isRatedMatch ? 'Rated' : 'Casual'})
            </Text>
          </Pressable>
        </View>

        {/* Single Adaptive Bot Card (200 - 3000 Elo) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="hardware-chip-outline" size={18} color={palette.accent} />
            <Text style={[styles.cardTitle, { color: palette.text }]}>Computer Bot</Text>
            <Text style={{ color: palette.accent, fontWeight: '900', fontSize: 13 }}>{botElo} Elo</Text>
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 10 }}>
            {getBotLabelForElo(botElo)} — scales seamlessly from 200 (Beginner) to 3000 (Grandmaster)
          </Text>

          <View
            onLayout={(e) => setSliderWidth(e.nativeEvent.layout.width)}
            onStartShouldSetResponder={() => true}
            onMoveShouldSetResponder={() => true}
            onResponderGrant={(e) => handleSliderTouch(e.nativeEvent.locationX)}
            onResponderMove={(e) => handleSliderTouch(e.nativeEvent.locationX)}
            style={[styles.sliderTrack, { backgroundColor: palette.bgElevated }]}
          >
            <View
              style={[
                styles.sliderFill,
                { width: `${Math.max(4, botFraction * 100)}%`, backgroundColor: palette.accent },
              ]}
            />
            <View
              style={[
                styles.sliderThumb,
                {
                  left: Math.max(0, botFraction * sliderWidth - 11),
                  backgroundColor: '#FFFFFF',
                  borderColor: palette.accent,
                },
              ]}
            />
          </View>

          <View style={styles.presetRow}>
            {BOT_PRESETS.map((elo) => (
              <Pressable
                key={elo}
                onPress={() => setBotElo(elo)}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: botElo === elo ? palette.accent : palette.bgElevated,
                    borderColor: palette.cardBorder,
                  },
                ]}
              >
                <Text style={{ color: botElo === elo ? '#081018' : palette.textMuted, fontSize: 11, fontWeight: '800' }}>
                  {elo}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.botFooter}>
            <Pressable
              onPress={() => setBotColor((c) => (c === 'w' ? 'b' : 'w'))}
              style={[styles.colorToggle, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}
            >
              <View
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: 7,
                  backgroundColor: botColor === 'w' ? '#F3F4F6' : '#1F2937',
                  borderWidth: 1,
                  borderColor: '#9CA3AF',
                }}
              />
              <Text style={{ color: palette.text, fontSize: 12, fontWeight: '700' }}>
                Play {botColor === 'w' ? 'White' : 'Black'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                navigation.navigate('Match', {
                  mode: 'bot',
                  timeControl: '10+0',
                  category: 'bot',
                  botElo,
                  playerColor: botColor,
                })
              }
              style={[styles.botPlayBtn, { backgroundColor: palette.accent }]}
            >
              <Text style={{ color: '#06131D', fontWeight: '900', fontSize: 14 }}>Challenge Bot</Text>
            </Pressable>
          </View>
        </View>

        {/* Play 1 v 1 (Same Phone Pass & Play — Aamne-Saamne!) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: '#A855F7' }]}>
          <View style={styles.cardTitleRow}>
            <Ionicons name="people" size={19} color="#C084FC" />
            <Text style={[styles.cardTitle, { color: palette.text }]}>Play 1 v 1 • Same Phone</Text>
            <View style={{ backgroundColor: 'rgba(168, 85, 247, 0.16)', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 }}>
              <Text style={{ color: '#C084FC', fontSize: 10.5, fontWeight: '900' }}>PASS &amp; PLAY</Text>
            </View>
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 12, marginBottom: 10 }}>
            Dost ke saath ek hi phone par aamne-saamne baith kar khelo — 100% offline, instant moves!
          </Text>

          <View style={styles.optionsRow}>
            {(['No Timer', '3+0', '5+0', '10+0'] as const).map((tc) => {
              const active = local1v1Tc === tc;
              return (
                <Pressable
                  key={`1v1_${tc}`}
                  onPress={() => setLocal1v1Tc(tc)}
                  style={[
                    styles.optChip,
                    {
                      backgroundColor: active ? 'rgba(168, 85, 247, 0.22)' : palette.bgElevated,
                      borderColor: active ? '#C084FC' : palette.cardBorder,
                    },
                  ]}
                >
                  <Text style={{ color: active ? '#C084FC' : palette.textMuted, fontSize: 11, fontWeight: '800' }}>
                    {tc}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.botFooter}>
            <Pressable
              onPress={() => setLocal1v1Flip((f) => !f)}
              style={[
                styles.colorToggle,
                {
                  backgroundColor: local1v1Flip ? 'rgba(168, 85, 247, 0.18)' : palette.bgElevated,
                  borderColor: local1v1Flip ? '#C084FC' : palette.cardBorder,
                },
              ]}
            >
              <Ionicons name="sync-outline" size={15} color={local1v1Flip ? '#C084FC' : palette.textMuted} />
              <Text style={{ color: local1v1Flip ? '#C084FC' : palette.text, fontSize: 12, fontWeight: '700' }}>
                Auto-Flip: {local1v1Flip ? 'ON' : 'OFF'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() =>
                navigation.navigate('Match', {
                  mode: 'local1v1',
                  timeControl: local1v1Tc === 'No Timer' ? '99+0' : local1v1Tc,
                  category: 'blitz',
                  playerColor: 'w',
                  isRated: false,
                  autoFlip: local1v1Flip,
                })
              }
              style={[styles.botPlayBtn, { backgroundColor: '#A855F7', flexDirection: 'row', gap: 6 }]}
            >
              <Ionicons name="people-circle" size={18} color="#FFFFFF" />
              <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 14 }}>Play 1 v 1</Text>
            </Pressable>
          </View>
        </View>

        {/* Recent Last 5 Matches */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Last 5 Matches</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable onPress={() => navigation.navigate('AccountTab', { openAllStats: true })}>
              <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '800' }}>View All Stats 📊</Text>
            </Pressable>
            <Pressable onPress={() => navigation.navigate('MatchesTab')}>
              <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '800' }}>Last 30 →</Text>
            </Pressable>
          </View>
        </View>
        {recentGames.length === 0 ? (
          <View style={[styles.emptyBox, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Ionicons name="time-outline" size={20} color={palette.textMuted} />
            <Text style={{ color: palette.textMuted, fontSize: 12.5 }}>
              No games yet—start a Random Match or Bot challenge above!
            </Text>
          </View>
        ) : (
          <View style={{ gap: 8 }}>
            {recentGames.slice(0, 5).map((g) => {
              const resColor =
                g.result === 'win' ? '#22C55E' : g.result === 'loss' ? '#EF4444' : '#F59E0B';
              return (
                <Pressable
                  key={g.id}
                  onPress={() => navigation.navigate('Analysis', { match: g })}
                  style={[styles.gameRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
                >
                  <View style={[styles.resDot, { backgroundColor: resColor }]} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontWeight: '800', fontSize: 13.5 }} numberOfLines={1}>
                      vs {g.opponentName}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                      {g.timeControl} • {g.reason} • {g.movesSan.length} moves
                    </Text>
                  </View>
                  <Text style={{ color: resColor, fontWeight: '900', fontSize: 13 }}>
                    {g.eloDelta >= 0 ? `+${g.eloDelta}` : g.eloDelta}
                  </Text>
                  <Ionicons name="analytics-outline" size={18} color={palette.primary} />
                </Pressable>
              );
            })}
          </View>
        )}

        {/* Taaza Chess Gyaan & Events (Gen-Z Hinglish Section!) */}
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Taaza Chess Gyaan & Events</Text>
          <Pressable onPress={onRefresh}>
            <Text style={{ color: palette.primary, fontSize: 12, fontWeight: '800' }}>↻ Refresh</Text>
          </Pressable>
        </View>
        <View style={{ gap: 10 }}>
          {articles.map((art) => (
            <Pressable
              key={art.id}
              onPress={() => setActiveArticle(art)}
              style={[styles.articleCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
            >
              <View style={styles.articleMeta}>
                <View style={[styles.catBadge, { backgroundColor: `${art.accent}24` }]}>
                  <Text style={{ color: art.accent, fontSize: 10.5, fontWeight: '900' }}>{art.category}</Text>
                </View>
                <Text style={{ color: palette.textMuted, fontSize: 11 }}>{art.readTime}</Text>
              </View>
              <Text style={[styles.articleTitle, { color: palette.text }]}>{art.title}</Text>
              <Text style={{ color: palette.textMuted, fontSize: 12.5, lineHeight: 18 }} numberOfLines={2}>
                {art.subtitle}
              </Text>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      {/* Player Search Modal */}
      {searchModalOpen && (
      <PlayerSearchModal
        visible={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        onStartChallengeMatch={(tc) =>
          navigation.navigate('Match', {
            mode: 'online',
            timeControl: tc,
            category: tc.startsWith('1') ? 'bullet' : tc.startsWith('10') ? 'rapid' : 'blitz',
            isRated: true,
          })
        }
      />
      )}

      {/* Full Article Reader Modal */}
      {Boolean(activeArticle) && (
      <Modal
        visible={Boolean(activeArticle)}
        animationType="fade"
        onRequestClose={() => setActiveArticle(null)}
      >
        <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
          <View style={styles.readerHeader}>
            <Pressable onPress={() => setActiveArticle(null)} style={{ padding: 6 }}>
              <Ionicons name="close" size={26} color={palette.text} />
            </Pressable>
            <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 13 }}>
              {activeArticle?.category} • {activeArticle?.readTime}
            </Text>
            <View style={{ width: 32 }} />
          </View>
          {activeArticle && (
            <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
              <Text style={[styles.readerTitle, { color: palette.text }]}>{activeArticle.title}</Text>
              <Text style={{ color: palette.textMuted, fontSize: 12.5 }}>
                By {activeArticle.author} • {activeArticle.date}
              </Text>

              <View style={{ alignItems: 'center', marginVertical: 6 }}>
                <ChessBoardView
                  fen={activeArticle.fen}
                  boardSize={248}
                  interactive={false}
                  highlightSquares={activeArticle.highlightSquares || []}
                />
              </View>

              <Text style={{ color: palette.text, fontSize: 14, lineHeight: 22 }}>
                {activeArticle.summary}
              </Text>

              {activeArticle.sections.map((sec, idx) => (
                <View
                  key={idx}
                  style={[styles.secCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
                >
                  <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 14.5, marginBottom: 6 }}>
                    {sec.heading}
                  </Text>
                  <Text style={{ color: palette.text, fontSize: 13.5, lineHeight: 20 }}>{sec.body}</Text>
                </View>
              ))}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 14, gap: 14, paddingBottom: 28 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  greeting: { fontSize: 12, fontWeight: '600' },
  username: { fontSize: 21, fontWeight: '900' },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  eloChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  eloVal: { fontSize: 13, fontWeight: '900' },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 15,
  },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: '900', flex: 1 },
  tcRow: { gap: 8, paddingBottom: 10 },
  tcChip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    minWidth: 66,
  },
  optionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  optChip: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  playBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
  },
  playBtnText: { fontSize: 15, fontWeight: '900' },
  sliderTrack: {
    height: 12,
    borderRadius: 6,
    justifyContent: 'center',
    position: 'relative',
    marginVertical: 10,
  },
  sliderFill: { height: 12, borderRadius: 6 },
  sliderThumb: {
    position: 'absolute',
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 3,
  },
  presetRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 12 },
  presetChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
  },
  botFooter: { flexDirection: 'row', gap: 10 },
  colorToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
  },
  botPlayBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    paddingVertical: 12,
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
  gameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  resDot: { width: 10, height: 10, borderRadius: 5 },
  articleCard: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    gap: 6,
  },
  articleMeta: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
  articleTitle: { fontSize: 15, fontWeight: '900' },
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
