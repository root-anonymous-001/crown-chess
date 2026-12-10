import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { BOARD_THEMES, CLASSIFICATION_META, PIECE_STYLES } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { checkServerHealth, resolveServerUrl } from '../services/apiService';
import { fetchFriendsList, fetchLast30Matches, getCachedMatchesFromMemory, updateUserProfileDetails } from '../services/firestoreService';
import { quickAnalyzeMatch } from '../services/localChessEngine';
import { BoardThemeId, ClassificationCounts, FriendContact, MatchRecord, PieceStyleId, TimeCategory } from '../types/chess';
import { ChessPieceSvg } from '../components/ChessPieceSvg';

function pct(part: number, total: number): string {
  if (!total) return '0.0%';
  return `${((part / total) * 100).toFixed(1)}%`;
}

const AVATAR_EMOJIS = [
  '♟️', '👑', '♞', '⚡', '🔥', '🦁', '🐉', '🦅', '⚔️', '🛡️',
  '💎', '🏆', '🎯', '🧠', '🐺', '🦊', '🔱', '🚀', '🎭', '👾',
  '🌟', '🗿',
];
const COUNTRY_OPTIONS = ['🇮🇳 India', '🇺🇸 USA', '🇬🇧 UK', '🇳🇴 Norway', '🌍 Global'];

export function AccountScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { userProfile, refreshProfile, signOut } = useAuth();
  const {
    palette,
    themeMode,
    boardTheme,
    pieceStyle,
    is3DMode,
    soundEnabled,
    hapticsEnabled,
    evalBarEnabled,
    serverUrlOverride,
    updatePref,
  } = useTheme();

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editUsername, setEditUsername] = useState(userProfile?.username || '');
  const [editBio, setEditBio] = useState(userProfile?.bio || '');
  const [editCountry, setEditCountry] = useState(userProfile?.country || '🇮🇳 India');
  const [editAvatar, setEditAvatar] = useState(userProfile?.avatarEmoji || '♟️');
  const [editUseGooglePhoto, setEditUseGooglePhoto] = useState(
    Boolean(userProfile?.photoURL && !userProfile?.customAvatarChosen)
  );
  const [savingProfile, setSavingProfile] = useState(false);

  const [allStatsOpen, setAllStatsOpen] = useState(false);
  const [matchHistory, setMatchHistory] = useState<MatchRecord[]>(() =>
    userProfile ? getCachedMatchesFromMemory(userProfile.uid) : []
  );
  const [friendsList, setFriendsList] = useState<FriendContact[]>([]);
  const [loadingStats, setLoadingStats] = useState(false);
  const [statsPeriod, setStatsPeriod] = useState<'7d' | '14d' | '30d' | 'all'>('all');
  const [selectedStatMatch, setSelectedStatMatch] = useState<MatchRecord | null>(null);

  const [serverDraft, setServerDraft] = useState(serverUrlOverride || '');
  const [healthInfo, setHealthInfo] = useState<{
    serverOnline: boolean;
    ollamaOnline: boolean;
    ollamaModel?: string;
    base: string;
  } | null>(null);

  const testServer = async (customUrl?: string) => {
    const res = await checkServerHealth(customUrl ?? serverUrlOverride);
    setHealthInfo(res);
  };

  const openAllStatsModal = () => {
    setSelectedStatMatch(null);
    if (userProfile) {
      const instant = getCachedMatchesFromMemory(userProfile.uid);
      if (instant.length > 0) setMatchHistory(instant);
    }
    setAllStatsOpen(true);
    if (!userProfile) return;
    fetchLast30Matches(userProfile.uid)
      .then((games) => {
        setMatchHistory(games);
        setLoadingStats(false);
      })
      .catch(() => setLoadingStats(false));
  };

  useEffect(() => {
    testServer();
  }, [serverUrlOverride]);

  useEffect(() => {
    if (!userProfile?.uid) return;
    fetchLast30Matches(userProfile.uid).then(setMatchHistory).catch(() => {});
    fetchFriendsList(userProfile.friends || [], userProfile.uid)
      .then((list) => {
        setFriendsList(list);
        const ids = list.map((f) => f.uid);
        const cur = userProfile.friends || [];
        if (ids.some((id) => !cur.includes(id))) {
          refreshProfile({ ...userProfile, friends: [...new Set([...cur, ...ids])] });
        }
      })
      .catch(() => {});
  }, [userProfile?.uid]);

  useEffect(() => {
    if (route?.params?.openAllStats) {
      openAllStatsModal();
    }
  }, [route?.params?.openAllStats]);

  const openEditProfile = () => {
    setEditUsername(userProfile?.username || '');
    setEditBio(userProfile?.bio || '');
    setEditCountry(userProfile?.country || '🇮🇳 India');
    setEditAvatar(userProfile?.avatarEmoji || '♟️');
    setEditUseGooglePhoto(Boolean(userProfile?.photoURL));
    setEditModalOpen(true);
  };

  const handleSaveProfile = async () => {
    if (!userProfile) return;
    setSavingProfile(true);
    const gmailPhoto = userProfile.googlePhotoURL || userProfile.photoURL || null;
    const updated = await updateUserProfileDetails(userProfile, {
      username: editUsername,
      bio: editBio,
      country: editCountry,
      avatarEmoji: editAvatar,
      photoURL: editUseGooglePhoto ? gmailPhoto : null,
      customAvatarChosen: !editUseGooglePhoto,
    });
    refreshProfile(updated);
    setSavingProfile(false);
    setEditModalOpen(false);
  };

  const stats = userProfile?.stats;
  const total = stats?.totalGames || 0;
  const wins = stats?.wins || 0;
  const losses = stats?.losses || 0;
  const draws = stats?.draws || 0;

  const winFlex = total ? Math.max(0.02, wins / total) : 1;
  const drawFlex = total ? Math.max(0.02, draws / total) : 0;
  const lossFlex = total ? Math.max(0.02, losses / total) : 0;

  const modeMeta: { key: TimeCategory; label: string; icon: string }[] = [
    { key: 'bullet', label: 'Bullet', icon: 'rocket-outline' },
    { key: 'blitz', label: 'Blitz', icon: 'flash-outline' },
    { key: 'rapid', label: 'Rapid', icon: 'timer-outline' },
    { key: 'bot', label: 'Bot Arena', icon: 'hardware-chip-outline' },
  ];

  const firstThree = userProfile?.firstThreeResults || [];
  const placement = userProfile?.placementTest;
  const demotions = userProfile?.demotionHistory || [];

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Chess.com-style Public Profile Card */}
        <View style={[styles.profileCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
          <View style={styles.profileTopRow}>
            <View style={[styles.avatar, { backgroundColor: `${palette.primary}22`, overflow: 'hidden' }]}>
              {userProfile?.photoURL ? (
                <Image
                  source={{ uri: userProfile.photoURL }}
                  style={{ width: 56, height: 56, borderRadius: 28 }}
                  resizeMode="cover"
                />
              ) : (
                <Text style={{ fontSize: 26 }}>{userProfile?.avatarEmoji || '♟️'}</Text>
              )}
            </View>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={[styles.name, { color: palette.text }]} numberOfLines={1}>
                  {userProfile?.username || 'Player'}
                </Text>
                {userProfile?.uid && !userProfile.uid.startsWith('guest_') && (
                  <Ionicons name="checkmark-circle" size={16} color="#22C55E" />
                )}
              </View>
              <Text style={{ color: palette.textMuted, fontSize: 12 }} numberOfLines={1}>
                {userProfile?.country || '🇮🇳 India'} • {userProfile?.email}
              </Text>
              <View style={styles.tierRow}>
                <View style={[styles.tierBadge, { backgroundColor: `${palette.primary}20` }]}>
                  <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 11.5 }}>
                    {userProfile?.skillLabel || 'Player'}
                  </Text>
                </View>
                <Text style={{ color: '#F59E0B', fontWeight: '900', fontSize: 14 }}>
                  {userProfile?.elo || 400} Elo
                </Text>
              </View>
            </View>
            <Pressable
              onPress={openEditProfile}
              style={[styles.editBtn, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}
            >
              <Ionicons name="create-outline" size={16} color={palette.primary} />
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 11.5 }}>Edit</Text>
            </Pressable>
          </View>
          {userProfile?.bio ? (
            <Text style={{ color: palette.textMuted, fontSize: 12.5, marginTop: 10 }}>
              {userProfile.bio}
            </Text>
          ) : null}
        </View>

        {/* Friends Count + Quick Added Friends Section (Tap Count -> Chat -> Friends!) */}
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder, gap: 8 }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15 }}>Chess Friends</Text>
            <Pressable
              onPress={() => navigation.navigate('ChatTab', { initialTab: 'friends', ts: Date.now() })}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 5,
                backgroundColor: `${palette.primary}22`,
                borderWidth: 1,
                borderColor: palette.primary,
                borderRadius: 999,
                paddingHorizontal: 11,
                paddingVertical: 5,
              }}
            >
              <Ionicons name="people" size={14} color={palette.primary} />
              <Text style={{ color: palette.primary, fontWeight: '900', fontSize: 12.5 }}>
                {Math.max(friendsList.length, userProfile?.friends?.length || 0)} Friends →
              </Text>
            </Pressable>
          </View>
          {friendsList.length === 0 ? (
            <Pressable onPress={() => navigation.navigate('ChatTab', { initialTab: 'friends', ts: Date.now() })}>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                Tap above to browse all CrownChess players, send Friend Requests, and inspect profiles!
              </Text>
            </Pressable>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
              {friendsList.slice(0, 6).map((f) => (
                <Pressable
                  key={f.uid}
                  onPress={() => navigation.navigate('ChatTab', { initialTab: 'friends', ts: Date.now() })}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: palette.bgElevated,
                    borderWidth: 1,
                    borderColor: palette.cardBorder,
                    borderRadius: 999,
                    paddingHorizontal: 10,
                    paddingVertical: 5,
                  }}
                >
                  <Text style={{ fontSize: 13 }}>{f.avatarEmoji || '♟️'}</Text>
                  <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12 }}>{f.username}</Text>
                  <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 11 }}>{f.elo}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {/* Comprehensive Stats Dashboard */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
          <Text style={[styles.sectionTitle, { color: palette.text, marginTop: 0 }]}>Lifetime Stats & Percentages</Text>
          <Pressable
            onPress={openAllStatsModal}
            style={[styles.editBtn, { backgroundColor: palette.primary, borderColor: palette.primary }]}
          >
            <Ionicons name="stats-chart" size={14} color={palette.primaryText} />
            <Text style={{ color: palette.primaryText, fontWeight: '900', fontSize: 11.5 }}>View All Stats</Text>
          </Pressable>
        </View>
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
          <View style={styles.statGrid}>
            <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>Total Matches</Text>
              <Text style={[styles.statBig, { color: palette.text }]}>{total}</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
              <Text style={{ color: '#22C55E', fontSize: 11, fontWeight: '700' }}>Wins ({pct(wins, total)})</Text>
              <Text style={[styles.statBig, { color: '#22C55E' }]}>{wins}</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
              <Text style={{ color: '#EF4444', fontSize: 11, fontWeight: '700' }}>Losses ({pct(losses, total)})</Text>
              <Text style={[styles.statBig, { color: '#EF4444' }]}>{losses}</Text>
            </View>
            <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
              <Text style={{ color: '#F59E0B', fontSize: 11, fontWeight: '700' }}>Draws ({pct(draws, total)})</Text>
              <Text style={[styles.statBig, { color: '#F59E0B' }]}>{draws}</Text>
            </View>
          </View>

          <View style={styles.ratioBar}>
            <View style={{ flex: winFlex, backgroundColor: total ? '#22C55E' : '#374151' }} />
            {total > 0 && draws > 0 && <View style={{ flex: drawFlex, backgroundColor: '#F59E0B' }} />}
            {total > 0 && losses > 0 && <View style={{ flex: lossFlex, backgroundColor: '#EF4444' }} />}
          </View>

          <View style={styles.extraStatsRow}>
            <View style={styles.miniStat}>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>Avg Accuracy</Text>
              <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15 }}>
                {stats?.avgAccuracy || 0}%
              </Text>
            </View>
            <View style={styles.miniStat}>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>Win Streak</Text>
              <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15 }}>
                {stats?.currentStreak || 0} (Best {stats?.bestStreak || 0})
              </Text>
            </View>
            <View style={styles.miniStat}>
              <Text style={{ color: '#22D3EE', fontSize: 11 }}>Brilliant !!</Text>
              <Text style={{ color: '#22D3EE', fontWeight: '900', fontSize: 15 }}>
                {stats?.brilliantCount || 0}
              </Text>
            </View>
            <View style={styles.miniStat}>
              <Text style={{ color: '#F59E0B', fontSize: 11 }}>Puzzles Solved</Text>
              <Text style={{ color: '#F59E0B', fontWeight: '900', fontSize: 15 }}>
                {stats?.puzzlesSolved || 0}
              </Text>
            </View>
          </View>
        </View>

        {/* Per-Mode Rating & Breakdown */}
        <View style={styles.modeGrid}>
          {modeMeta.map(({ key, label, icon }) => {
            const m = stats?.byMode?.[key];
            const g = m?.games || 0;
            const w = m?.wins || 0;
            return (
              <View
                key={key}
                style={[styles.modeCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name={icon as any} size={16} color={palette.primary} />
                  <Text style={{ color: palette.text, fontWeight: '800', fontSize: 13 }}>{label}</Text>
                </View>
                <Text style={{ color: palette.text, fontWeight: '900', fontSize: 20, marginVertical: 3 }}>
                  {m?.rating || userProfile?.elo || 400}
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                  {g} games • Win {pct(w, g)} • Peak {m?.peakRating || userProfile?.elo || 400}
                </Text>
              </View>
            );
          })}
        </View>

        {/* Placement Test & Calibration Record */}
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Placement & Calibration Record</Text>
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder, gap: 8 }]}>
          <Text style={{ color: palette.text, fontWeight: '800', fontSize: 13 }}>
            First 3 Matches Tracker:{' '}
            {firstThree.length === 0
              ? 'No matches recorded yet'
              : firstThree.map((r) => (r === 'win' ? 'W' : r === 'loss' ? 'L' : 'D')).join(' • ')}
          </Text>
          {placement ? (
            <Text style={{ color: placement.passed ? '#22C55E' : '#F59E0B', fontSize: 12.5, fontWeight: '700' }}>
              Placement Test: Claimed {placement.claimedLabel} ({placement.claimedElo}) →{' '}
              {placement.passed ? 'VERIFIED' : `Calibrated to ${placement.assignedLabel} (${placement.assignedElo})`} (
              {placement.accuracy}% acc)
            </Text>
          ) : (
            <Text style={{ color: palette.textMuted, fontSize: 12 }}>
              Direct starting tier ({userProfile?.skillLabel}) — no placement test required.
            </Text>
          )}
          {demotions.map((d, i) => (
            <Text key={i} style={{ color: '#EF4444', fontSize: 12, fontWeight: '700' }}>
              Demoted: {d.fromTier} ({d.fromElo}) → {d.toTier} ({d.toElo}) • {d.reason}
            </Text>
          ))}
        </View>

        {/* Appearance, 3D & Piece Studio */}
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Board, 3D & Theme Studio</Text>
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
          <View style={styles.previewRow}>
            <ChessPieceSvg type="k" color="w" size={54} styleId={pieceStyle} is3D={is3DMode} />
            <ChessPieceSvg type="q" color="b" size={54} styleId={pieceStyle} is3D={is3DMode} />
            <ChessPieceSvg type="n" color="w" size={54} styleId={pieceStyle} is3D={is3DMode} />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchTitle, { color: palette.text }]}>Dark App Theme</Text>
              <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                Switch between Dark and Light mode
              </Text>
            </View>
            <Switch
              value={themeMode === 'dark'}
              onValueChange={(v) => updatePref('themeMode', v ? 'dark' : 'light')}
            />
          </View>

          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchTitle, { color: palette.text }]}>3D Royal Tabletop Switch</Text>
              <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                Carved pedestal board & upright pieces
              </Text>
            </View>
            <Switch value={is3DMode} onValueChange={(v) => updatePref('is3DMode', v)} />
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchTitle, { color: palette.text }]}>Show Eval Bar by Default</Text>
            <Switch value={evalBarEnabled} onValueChange={(v) => updatePref('evalBarEnabled', v)} />
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchTitle, { color: palette.text }]}>Sound Effects</Text>
            <Switch value={soundEnabled} onValueChange={(v) => updatePref('soundEnabled', v)} />
          </View>

          <View style={styles.switchRow}>
            <Text style={[styles.switchTitle, { color: palette.text }]}>Haptic Hit Feedback</Text>
            <Switch value={hapticsEnabled} onValueChange={(v) => updatePref('hapticsEnabled', v)} />
          </View>

          <Text style={[styles.subHead, { color: palette.textMuted }]}>Piece Set</Text>
          <View style={styles.chipWrap}>
            {PIECE_STYLES.map((ps) => (
              <Pressable
                key={ps.id}
                onPress={() => updatePref('pieceStyle', ps.id as PieceStyleId)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: pieceStyle === ps.id ? palette.primary : palette.bgElevated,
                    borderColor: palette.cardBorder,
                  },
                ]}
              >
                <Text
                  style={{
                    color: pieceStyle === ps.id ? palette.primaryText : palette.text,
                    fontWeight: '800',
                    fontSize: 12,
                  }}
                >
                  {ps.name}
                </Text>
              </Pressable>
            ))}
          </View>

          <Text style={[styles.subHead, { color: palette.textMuted }]}>Board Color Theme</Text>
          <View style={styles.chipWrap}>
            {Object.values(BOARD_THEMES).map((bt) => (
              <Pressable
                key={bt.id}
                onPress={() => updatePref('boardTheme', bt.id as BoardThemeId)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: boardTheme === bt.id ? palette.primary : palette.bgElevated,
                    borderColor: palette.cardBorder,
                  },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: bt.dark }} />
                  <Text
                    style={{
                      color: boardTheme === bt.id ? palette.primaryText : palette.text,
                      fontWeight: '800',
                      fontSize: 12,
                    }}
                  >
                    {bt.name}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Companion AI Server & Ollama Connection */}
        <Text style={[styles.sectionTitle, { color: palette.text }]}>Ollama & Stockfish Server</Text>
        <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder, gap: 8 }]}>
          <Text style={{ color: palette.textMuted, fontSize: 12 }}>
            Active URL: {healthInfo?.base || resolveServerUrl(serverUrlOverride)}
          </Text>
          <Text style={{ color: healthInfo?.serverOnline ? '#22C55E' : palette.warning, fontWeight: '800', fontSize: 12.5 }}>
            Server: {healthInfo?.serverOnline ? 'Connected (Stockfish 16 Ready)' : 'Offline (On-Device Engine Active)'}
          </Text>
          <Text style={{ color: healthInfo?.ollamaOnline ? '#22D3EE' : palette.textMuted, fontWeight: '700', fontSize: 12 }}>
            Ollama: {healthInfo?.ollamaOnline ? `Online (${healthInfo.ollamaModel})` : 'Start Ollama on PC for AI Coach'}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
            <TextInput
              value={serverDraft}
              onChangeText={setServerDraft}
              placeholder="Optional override e.g. http://192.168.1.4:4000"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.urlInput,
                { backgroundColor: palette.inputBg, color: palette.text, borderColor: palette.cardBorder },
              ]}
            />
            <Pressable
              onPress={() => {
                updatePref('serverUrlOverride', serverDraft.trim());
                testServer(serverDraft.trim());
              }}
              style={[styles.saveUrlBtn, { backgroundColor: palette.primary }]}
            >
              <Text style={{ color: palette.primaryText, fontWeight: '900', fontSize: 12 }}>Save</Text>
            </Pressable>
          </View>
        </View>

        {/* Sign Out */}
        <Pressable
          onPress={signOut}
          style={[styles.signOutBtn, { borderColor: palette.danger, backgroundColor: palette.card }]}
        >
          <Ionicons name="log-out-outline" size={18} color={palette.danger} />
          <Text style={{ color: palette.danger, fontWeight: '900', fontSize: 14 }}>Sign Out</Text>
        </Pressable>
      </ScrollView>

      {/* Chess.com-style Profile Editor Modal */}
      {editModalOpen && (
      <Modal
        visible={editModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setEditModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.sheet, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}>
            <View style={styles.sheetHeader}>
              <Text style={[styles.sheetTitle, { color: palette.text }]}>Manage Profile</Text>
              <Pressable onPress={() => setEditModalOpen(false)}>
                <Ionicons name="close" size={24} color={palette.text} />
              </Pressable>
            </View>

            <Text style={[styles.subHead, { color: palette.textMuted }]}>
              Choose Avatar (22 Options{userProfile?.googlePhotoURL || userProfile?.photoURL ? ' + Google Pic' : ''})
            </Text>
            {(userProfile?.googlePhotoURL || userProfile?.photoURL) && (
              <Pressable
                onPress={() => setEditUseGooglePhoto(true)}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 10,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  borderRadius: 12,
                  borderWidth: 1.5,
                  marginBottom: 8,
                  backgroundColor: editUseGooglePhoto ? `${palette.primary}28` : palette.card,
                  borderColor: editUseGooglePhoto ? palette.primary : palette.cardBorder,
                }}
              >
                <Image
                  source={{ uri: (userProfile?.googlePhotoURL || userProfile?.photoURL)! }}
                  style={{ width: 28, height: 28, borderRadius: 14 }}
                />
                <Text style={{ color: palette.text, fontWeight: '800', fontSize: 12.5, flex: 1 }}>
                  Use Google Email Photo
                </Text>
                {editUseGooglePhoto && <Ionicons name="checkmark-circle" size={18} color={palette.primary} />}
              </Pressable>
            )}
            <ScrollView style={{ maxHeight: 162 }} showsVerticalScrollIndicator={false}>
              <View style={styles.chipWrap}>
                {AVATAR_EMOJIS.map((em) => {
                  const active = !editUseGooglePhoto && editAvatar === em;
                  return (
                    <Pressable
                      key={em}
                      onPress={() => {
                        setEditUseGooglePhoto(false);
                        setEditAvatar(em);
                      }}
                      style={[
                        styles.avatarPick,
                        {
                          backgroundColor: active ? `${palette.primary}30` : palette.card,
                          borderColor: active ? palette.primary : palette.cardBorder,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 22 }}>{em}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>

            <Text style={[styles.subHead, { color: palette.textMuted }]}>Username</Text>
            <TextInput
              value={editUsername}
              onChangeText={setEditUsername}
              placeholder="Enter display username"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.urlInput,
                { backgroundColor: palette.card, color: palette.text, borderColor: palette.cardBorder, flex: 0 },
              ]}
            />

            <Text style={[styles.subHead, { color: palette.textMuted }]}>Bio / Status</Text>
            <TextInput
              value={editBio}
              onChangeText={setEditBio}
              placeholder="e.g. Grinding to 2000 Elo!"
              placeholderTextColor={palette.textMuted}
              style={[
                styles.urlInput,
                { backgroundColor: palette.card, color: palette.text, borderColor: palette.cardBorder, flex: 0 },
              ]}
            />

            <Text style={[styles.subHead, { color: palette.textMuted }]}>Country</Text>
            <View style={styles.chipWrap}>
              {COUNTRY_OPTIONS.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setEditCountry(c)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: editCountry === c ? palette.primary : palette.card,
                      borderColor: palette.cardBorder,
                    },
                  ]}
                >
                  <Text style={{ color: editCountry === c ? palette.primaryText : palette.text, fontWeight: '800', fontSize: 12 }}>
                    {c}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={handleSaveProfile}
              disabled={savingProfile}
              style={[styles.saveProfileBtn, { backgroundColor: palette.primary }]}
            >
              <Text style={{ color: palette.primaryText, fontWeight: '900', fontSize: 15 }}>
                {savingProfile ? 'Saving...' : 'Save Profile'}
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
      )}

      {/* Deep View All Stats Modal */}
      {allStatsOpen && (
      <Modal
        visible={allStatsOpen}
        animationType="fade"
        onRequestClose={() => {
          if (selectedStatMatch) setSelectedStatMatch(null);
          else setAllStatsOpen(false);
        }}
      >
        <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 14,
              paddingVertical: 10,
              borderBottomWidth: 1,
              borderBottomColor: palette.cardBorder,
            }}
          >
            <Pressable
              onPress={() => {
                if (selectedStatMatch) setSelectedStatMatch(null);
                else setAllStatsOpen(false);
              }}
              style={{ padding: 6, flexDirection: 'row', alignItems: 'center', gap: 4 }}
            >
              <Ionicons name={selectedStatMatch ? 'chevron-back' : 'close'} size={24} color={palette.text} />
              {selectedStatMatch && (
                <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 13 }}>All Stats</Text>
              )}
            </Pressable>
            <Text style={{ color: palette.text, fontWeight: '900', fontSize: 16 }}>
              {selectedStatMatch ? 'Match Stats & Records' : 'All Career Stats 📊'}
            </Text>
            <View style={{ width: 42 }} />
          </View>

          {selectedStatMatch ? (
            (() => {
              const sm = selectedStatMatch;
              const smColor: 'w' | 'b' = sm.playerColor || 'w';
              const oppColor: 'w' | 'b' = smColor === 'w' ? 'b' : 'w';
              const isLocal1v1 = Boolean(sm.isLocal1v1);
              const needsQuickFallback =
                (!Array.isArray(sm.analyzedMoves) || sm.analyzedMoves.length === 0) && Boolean(sm.movesSan?.length);
              const quickRes = needsQuickFallback ? quickAnalyzeMatch(sm.movesSan, smColor) : null;
              const analyzedList =
                Array.isArray(sm.analyzedMoves) && sm.analyzedMoves.length > 0
                  ? sm.analyzedMoves
                  : quickRes?.moves || [];

              const makeEmptyCounts = (): ClassificationCounts => ({
                Brilliant: 0, Great: 0, Best: 0, Book: 0,
                Good: 0, Inaccuracy: 0, Mistake: 0, Blunder: 0,
              });
              const myCounts = makeEmptyCounts();
              const oppCounts = makeEmptyCounts();
              if (analyzedList.length > 0) {
                for (const mv of analyzedList) {
                  if (mv.turn === smColor && mv.classification in myCounts) {
                    myCounts[mv.classification] += 1;
                  } else if (mv.turn === oppColor && mv.classification in oppCounts) {
                    oppCounts[mv.classification] += 1;
                  }
                }
              } else if (sm.classificationCounts) {
                Object.assign(myCounts, sm.classificationCounts);
              }

              const plyTimes = Array.isArray(sm.allPlyTimesMs) ? sm.allPlyTimesMs : [];
              let mySum = 0;
              let myN = 0;
              let oppSum = 0;
              let oppN = 0;
              for (let i = 0; i < plyTimes.length; i++) {
                const ms = plyTimes[i];
                if (!Number.isFinite(ms) || ms <= 0) continue;
                const turn = i % 2 === 0 ? 'w' : 'b';
                if (turn === smColor) { mySum += ms; myN++; }
                else { oppSum += ms; oppN++; }
              }
              const times = Array.isArray(sm.moveTimesMs) ? sm.moveTimesMs.filter((t) => Number.isFinite(t) && t > 0) : [];
              const avgSec = myN > 0 ? (mySum / myN / 1000).toFixed(1) : times.length ? (times.reduce((a, b) => a + b, 0) / times.length / 1000).toFixed(1) : '—';
              const oppAvgSec = oppN > 0 ? (oppSum / oppN / 1000).toFixed(1) : '—';
              const fastSec = times.length ? (Math.min(...times) / 1000).toFixed(1) : '—';
              const slowSec = times.length ? (Math.max(...times) / 1000).toFixed(1) : '—';
              const wAcc = sm.whiteAccuracy || quickRes?.whiteAccuracy || 0;
              const bAcc = sm.blackAccuracy || quickRes?.blackAccuracy || 0;
              const myAcc = smColor === 'w' ? wAcc : bAcc;
              const oppAcc = oppColor === 'w' ? wAcc : bAcc;
              const resBadgeColor =
                sm.result === 'win' ? '#22C55E' : sm.result === 'loss' ? '#EF4444' : '#F59E0B';
              const compareRows: { label: string; color: string; l: string | number; r: string | number }[] = [
                { label: 'Accuracy', color: palette.primary, l: `${myAcc}%`, r: `${oppAcc}%` },
                { label: 'Avg Pace', color: palette.accent, l: avgSec === '—' ? '—' : `${avgSec}s`, r: oppAvgSec === '—' ? '—' : `${oppAvgSec}s` },
                { label: '!! Brilliant', color: '#22D3EE', l: myCounts.Brilliant, r: oppCounts.Brilliant },
                { label: '! Great', color: '#38BDF8', l: myCounts.Great, r: oppCounts.Great },
                { label: '★ Best', color: '#22C55E', l: myCounts.Best, r: oppCounts.Best },
                { label: '📖 Book', color: '#C084FC', l: myCounts.Book, r: oppCounts.Book },
                { label: '✓ Good', color: '#84CC16', l: myCounts.Good, r: oppCounts.Good },
                { label: '?! Inacc', color: '#FACC15', l: myCounts.Inaccuracy, r: oppCounts.Inaccuracy },
                { label: '? Mistake', color: '#FB923C', l: myCounts.Mistake, r: oppCounts.Mistake },
                { label: '?? Blunder', color: '#EF4444', l: myCounts.Blunder, r: oppCounts.Blunder },
              ];

              return (
                <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 34 }}>
                  <View style={[styles.card, { backgroundColor: palette.card, borderColor: resBadgeColor }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ color: resBadgeColor, fontWeight: '900', fontSize: 18 }}>
                        {sm.result.toUpperCase()} • {sm.reason}
                      </Text>
                      <Text style={{ color: resBadgeColor, fontWeight: '900', fontSize: 16 }}>
                        {sm.eloAfter} ({sm.eloDelta >= 0 ? `+${sm.eloDelta}` : sm.eloDelta})
                      </Text>
                    </View>
                    <Text style={{ color: palette.text, fontWeight: '800', fontSize: 14, marginTop: 4 }}>
                      vs {sm.opponentName} ({sm.opponentElo} Elo)
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }}>
                      Mode: {sm.mode.toUpperCase()} • {sm.timeControl} • {new Date(sm.createdAt).toLocaleString()}
                    </Text>
                  </View>

                  <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
                    <Text style={{ color: palette.text, fontWeight: '900', fontSize: 14.5, marginBottom: 10 }}>
                      Accuracy &amp; Move Timing
                    </Text>
                    <View style={styles.statGrid}>
                      <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                        <Text style={{ color: palette.textMuted, fontSize: 11 }}>White / Black Acc</Text>
                        <Text style={{ color: palette.primary, fontSize: 16, fontWeight: '900' }}>
                          {wAcc}% / {bAcc}%
                        </Text>
                      </View>
                      <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                        <Text style={{ color: palette.textMuted, fontSize: 11 }}>Avg Move Pace</Text>
                        <Text style={{ color: palette.accent, fontSize: 17, fontWeight: '900' }}>
                          {avgSec === '—' ? '—' : `${avgSec}s / move`}
                        </Text>
                      </View>
                      <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                        <Text style={{ color: palette.textMuted, fontSize: 11 }}>Fastest / Slowest</Text>
                        <Text style={{ color: palette.text, fontSize: 15, fontWeight: '900' }}>
                          {fastSec === '—' ? '—' : `${fastSec}s / ${slowSec}s`}
                        </Text>
                      </View>
                      <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                        <Text style={{ color: palette.textMuted, fontSize: 11 }}>Total Moves</Text>
                        <Text style={{ color: palette.text, fontSize: 17, fontWeight: '900' }}>
                          {Math.ceil((sm.movesSan?.length || 0) / 2)} moves
                        </Text>
                      </View>
                    </View>
                  </View>

                  <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
                    <Text style={{ color: palette.text, fontWeight: '900', fontSize: 14.5, marginBottom: 10 }}>
                      Chess.com-Style Match Comparison (You vs Opponent)
                    </Text>
                    <View
                      style={{
                        backgroundColor: palette.bgElevated,
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: palette.cardBorder,
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                        gap: 7,
                      }}
                    >
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          borderBottomWidth: 1,
                          borderBottomColor: palette.cardBorder,
                          paddingBottom: 7,
                          marginBottom: 2,
                        }}
                      >
                        <Text style={{ flex: 1, textAlign: 'center', color: palette.primary, fontWeight: '900', fontSize: 12.5 }}>
                          {isLocal1v1 ? 'White (P1)' : 'You'}
                        </Text>
                        <Text style={{ width: 96, textAlign: 'center', color: palette.textMuted, fontWeight: '800', fontSize: 11 }}>
                          VS STATS
                        </Text>
                        <Text style={{ flex: 1, textAlign: 'center', color: palette.accent, fontWeight: '900', fontSize: 12.5 }} numberOfLines={1}>
                          {isLocal1v1 ? 'Black (P2)' : (sm.opponentName || 'Opponent').split(' ')[0]}
                        </Text>
                      </View>
                      {compareRows.map((row) => (
                        <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center' }}>
                          <Text style={{ flex: 1, textAlign: 'center', color: palette.text, fontWeight: '900', fontSize: 13 }}>
                            {row.l}
                          </Text>
                          <Text style={{ width: 96, textAlign: 'center', color: row.color, fontWeight: '900', fontSize: 11.5 }}>
                            {row.label}
                          </Text>
                          <Text style={{ flex: 1, textAlign: 'center', color: palette.text, fontWeight: '900', fontSize: 13 }}>
                            {row.r}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>

                  <Pressable
                    onPress={() => {
                      const target = selectedStatMatch;
                      setSelectedStatMatch(null);
                      setAllStatsOpen(false);
                      navigation.navigate('Analysis', { match: target });
                    }}
                    style={[
                      styles.saveProfileBtn,
                      {
                        marginTop: 2,
                        backgroundColor: palette.primary,
                        flexDirection: 'row',
                        justifyContent: 'center',
                        alignItems: 'center',
                        gap: 8,
                      },
                    ]}
                  >
                    <Ionicons name="sparkles" size={18} color={palette.primaryText} />
                    <Text style={{ color: palette.primaryText, fontWeight: '900', fontSize: 14.5 }}>
                      Open GM Deep Post-Mortem Analysis
                    </Text>
                  </Pressable>

                  <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
                    <Text style={{ color: palette.text, fontWeight: '900', fontSize: 14.5, marginBottom: 8 }}>
                      Full Move Records ({sm.movesSan?.length || 0} Plies)
                    </Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {(sm.movesSan || []).map((san, idx) => {
                        const mv = analyzedList[idx];
                        const meta = mv ? CLASSIFICATION_META[mv.classification] : null;
                        const isMyPly = (idx % 2 === 0 ? 'w' : 'b') === smColor;
                        const userMoveOrder = Math.floor(idx / 2);
                        const plyMs = isMyPly ? sm.moveTimesMs?.[userMoveOrder] : undefined;
                        return (
                          <View
                            key={`${idx}_${san}`}
                            style={{
                              backgroundColor: palette.bgElevated,
                              borderWidth: 1,
                              borderColor: meta ? `${meta.color}55` : palette.cardBorder,
                              borderRadius: 9,
                              paddingHorizontal: 8,
                              paddingVertical: 5,
                              flexDirection: 'row',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            <Text style={{ color: palette.text, fontSize: 12, fontWeight: '800' }}>
                              {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}.` : `${Math.floor(idx / 2) + 1}...`} {san}
                            </Text>
                            {meta && (
                              <Text style={{ color: meta.color, fontSize: 10.5, fontWeight: '900' }}>
                                {meta.symbol}
                              </Text>
                            )}
                            {typeof plyMs === 'number' && plyMs > 0 && (
                              <Text style={{ color: palette.textMuted, fontSize: 10 }}>
                                {(plyMs / 1000).toFixed(1)}s
                              </Text>
                            )}
                          </View>
                        );
                      })}
                    </View>
                  </View>
                </ScrollView>
              );
            })()
          ) : (
            (() => {
              const nowMs = Date.now();
              const cutoffMs =
                statsPeriod === '7d'
                  ? nowMs - 7 * 86400000
                  : statsPeriod === '14d'
                  ? nowMs - 14 * 86400000
                  : statsPeriod === '30d'
                  ? nowMs - 30 * 86400000
                  : 0;
              const filteredMatches = matchHistory.filter((m) => (m.createdAt || 0) >= cutoffMs);

              const useOverallFallback = statsPeriod === 'all' && total > filteredMatches.length;
              const pTotal = useOverallFallback ? total : filteredMatches.length;
              const pWins = useOverallFallback
                ? wins
                : filteredMatches.filter((m) => m.result === 'win').length;
              const pLosses = useOverallFallback
                ? losses
                : filteredMatches.filter((m) => m.result === 'loss').length;
              const pDraws = useOverallFallback
                ? draws
                : filteredMatches.filter((m) => m.result === 'draw').length;

              const careerCounts: ClassificationCounts = {
                Brilliant: 0,
                Great: 0,
                Best: 0,
                Book: 0,
                Good: 0,
                Inaccuracy: 0,
                Mistake: 0,
                Blunder: 0,
              };
              let totalMoveMs = 0;
              let totalTimedMoves = 0;
              let accSum = 0;
              let accCount = 0;

              for (const m of filteredMatches) {
                const myAccVal = (m.playerColor || 'w') === 'w' ? m.whiteAccuracy : m.blackAccuracy;
                if (myAccVal > 0) {
                  accSum += myAccVal;
                  accCount += 1;
                }
                if (Array.isArray(m.moveTimesMs) && m.moveTimesMs.length > 0) {
                  for (const ms of m.moveTimesMs) {
                    if (Number.isFinite(ms) && ms > 0) {
                      totalMoveMs += ms;
                      totalTimedMoves += 1;
                    }
                  }
                }
                if (m.classificationCounts) {
                  (Object.keys(careerCounts) as (keyof ClassificationCounts)[]).forEach((k) => {
                    careerCounts[k] += Number(m.classificationCounts?.[k] || 0);
                  });
                } else if (Array.isArray(m.analyzedMoves) && m.analyzedMoves.length > 0) {
                  const wantWhite = (m.playerColor || 'w') === 'w';
                  for (const mv of m.analyzedMoves) {
                    const isUser = wantWhite ? mv.ply % 2 === 1 : mv.ply % 2 === 0;
                    if (!isUser) continue;
                    if (mv.classification in careerCounts) {
                      careerCounts[mv.classification as keyof ClassificationCounts] += 1;
                    }
                  }
                }
              }

              const avgThinkSec = totalTimedMoves > 0 ? (totalMoveMs / totalTimedMoves / 1000).toFixed(1) : '—';
              const avgPeriodAcc = accCount > 0 ? (accSum / accCount).toFixed(1) : String(stats?.avgAccuracy || 0);
              const qualityMeta: { key: keyof ClassificationCounts; color: string }[] = [
                { key: 'Brilliant', color: '#22D3EE' },
                { key: 'Great', color: '#38BDF8' },
                { key: 'Best', color: '#22C55E' },
                { key: 'Book', color: '#C084FC' },
                { key: 'Good', color: '#84CC16' },
                { key: 'Inaccuracy', color: '#FACC15' },
                { key: 'Mistake', color: '#FB923C' },
                { key: 'Blunder', color: '#EF4444' },
              ];

              const periodTabs: { id: '7d' | '14d' | '30d' | 'all'; label: string }[] = [
                { id: '7d', label: '7 Days' },
                { id: '14d', label: '14 Days' },
                { id: '30d', label: 'Month' },
                { id: 'all', label: 'All Time' },
              ];

              return (
                <ScrollView contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 34 }}>
                  {/* Period Filter Selector (7d / 14d / Month / All) */}
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {periodTabs.map((pt) => {
                      const active = statsPeriod === pt.id;
                      return (
                        <Pressable
                          key={pt.id}
                          onPress={() => setStatsPeriod(pt.id)}
                          style={{
                            flex: 1,
                            paddingVertical: 8,
                            borderRadius: 11,
                            borderWidth: 1,
                            alignItems: 'center',
                            backgroundColor: active ? palette.primary : palette.card,
                            borderColor: active ? palette.primary : palette.cardBorder,
                          }}
                        >
                          <Text style={{ color: active ? palette.primaryText : palette.text, fontWeight: '900', fontSize: 12 }}>
                            {pt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>

                  <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
                    <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15, marginBottom: 10 }}>
                      Overall Performance ({pTotal} Matches)
                    </Text>
                    <View style={styles.statGrid}>
                      <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                        <Text style={{ color: '#22C55E', fontSize: 11, fontWeight: '700' }}>Wins</Text>
                        <Text style={{ color: '#22C55E', fontSize: 18, fontWeight: '900' }}>
                          {pWins} ({pct(pWins, pTotal)})
                        </Text>
                      </View>
                      <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                        <Text style={{ color: '#EF4444', fontSize: 11, fontWeight: '700' }}>Losses</Text>
                        <Text style={{ color: '#EF4444', fontSize: 18, fontWeight: '900' }}>
                          {pLosses} ({pct(pLosses, pTotal)})
                        </Text>
                      </View>
                      <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                        <Text style={{ color: '#F59E0B', fontSize: 11, fontWeight: '700' }}>Draws &amp; Accuracy</Text>
                        <Text style={{ color: '#F59E0B', fontSize: 16.5, fontWeight: '900' }}>
                          {pDraws} D • {avgPeriodAcc}%
                        </Text>
                      </View>
                      <View style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                        <Text style={{ color: palette.accent, fontSize: 11, fontWeight: '700' }}>Avg Pace / Puzzles</Text>
                        <Text style={{ color: palette.accent, fontSize: 16, fontWeight: '900' }}>
                          {avgThinkSec === '—' ? '—' : `${avgThinkSec}s`} • {stats?.puzzlesSolved || 0} 🧩
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Chess.com-style Format Breakdown (Rapid, Blitz, Bullet, Bot) */}
                  <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
                    <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15, marginBottom: 8 }}>
                      By Game Mode ({periodTabs.find((p) => p.id === statsPeriod)?.label})
                    </Text>
                    <View style={styles.modeGrid}>
                      {modeMeta.map(({ key, label, icon }) => {
                        const modeRows = filteredMatches.filter((m) => m.mode === key);
                        const useAllFallback = statsPeriod === 'all' && (stats?.byMode?.[key]?.games || 0) > modeRows.length;
                        const mg = useAllFallback ? (stats?.byMode?.[key]?.games || 0) : modeRows.length;
                        const mw = useAllFallback ? (stats?.byMode?.[key]?.wins || 0) : modeRows.filter((r) => r.result === 'win').length;
                        const ml = useAllFallback ? (stats?.byMode?.[key]?.losses || 0) : modeRows.filter((r) => r.result === 'loss').length;
                        const md = Math.max(0, mg - mw - ml);
                        return (
                          <View
                            key={`modal_${key}`}
                            style={[styles.modeCard, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}
                          >
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Ionicons name={icon as any} size={15} color={palette.primary} />
                              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 13 }}>{label}</Text>
                            </View>
                            <Text style={{ color: palette.text, fontWeight: '900', fontSize: 18, marginVertical: 2 }}>
                              {stats?.byMode?.[key]?.rating || userProfile?.elo || 400} Elo
                            </Text>
                            <Text style={{ color: palette.textMuted, fontSize: 11 }}>
                              {mg} games • {mw}W / {ml}L / {md}D ({pct(mw, mg)})
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>

                  <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
                    <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15, marginBottom: 4 }}>
                      Move Quality Breakdown ({filteredMatches.length} Matches)
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11.5, marginBottom: 10 }}>
                      Har move ki accuracy summary — Brilliant se Blunder tak
                    </Text>
                    <View style={styles.statGrid}>
                      {qualityMeta.map((q) => (
                        <View key={q.key} style={[styles.statBox, { backgroundColor: palette.bgElevated }]}>
                          <Text style={{ color: q.color, fontSize: 11.5, fontWeight: '800' }}>{q.key}</Text>
                          <Text style={{ color: palette.text, fontSize: 20, fontWeight: '900', marginTop: 2 }}>
                            {careerCounts[q.key]}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>

                  <Text style={[styles.sectionTitle, { color: palette.text }]}>
                    Match History ({filteredMatches.length}) {loadingStats ? '• Loading...' : ''}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5, marginTop: -6 }}>
                    Tap any match to view its complete Move Stats, Think Times &amp; GM Analysis
                  </Text>
                  {filteredMatches.length === 0 ? (
                    <Text style={{ color: palette.textMuted, fontSize: 13 }}>
                      Is period me koi recorded matches nahi mile. Period filter change karo ya ek game khelo!
                    </Text>
                  ) : (
                    filteredMatches.map((m) => {
                      const resColor =
                        m.result === 'win' ? '#22C55E' : m.result === 'loss' ? '#EF4444' : '#F59E0B';
                      return (
                        <Pressable
                          key={m.id}
                          onPress={() => setSelectedStatMatch(m)}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            padding: 12,
                            borderRadius: 14,
                            borderWidth: 1,
                            borderColor: palette.cardBorder,
                            backgroundColor: palette.card,
                            gap: 10,
                          }}
                        >
                          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: resColor }} />
                          <View style={{ flex: 1 }}>
                            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 13.5 }} numberOfLines={1}>
                              vs {m.opponentName} ({m.opponentElo})
                            </Text>
                            <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                              {m.mode.toUpperCase()} • {m.timeControl} • {m.reason} • {m.movesSan.length} plies
                            </Text>
                          </View>
                          <Text style={{ color: resColor, fontWeight: '900', fontSize: 13 }}>
                            {m.eloDelta >= 0 ? `+${m.eloDelta}` : m.eloDelta}
                          </Text>
                          <Ionicons name="chevron-forward" size={18} color={palette.primary} />
                        </Pressable>
                      );
                    })
                  )}
                </ScrollView>
              );
            })()
          )}
        </SafeAreaView>
      </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: 14, gap: 12, paddingBottom: 32 },
  profileCard: {
    padding: 15,
    borderRadius: 18,
    borderWidth: 1,
  },
  profileTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  name: { fontSize: 19, fontWeight: '900' },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  tierBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 },
  sectionTitle: { fontSize: 16, fontWeight: '900', marginTop: 4 },
  card: { padding: 14, borderRadius: 18, borderWidth: 1 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statBox: { width: '48.5%', padding: 11, borderRadius: 12 },
  statBig: { fontSize: 22, fontWeight: '900', marginTop: 3 },
  ratioBar: {
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    flexDirection: 'row',
    marginVertical: 12,
  },
  extraStatsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  miniStat: { flex: 1, alignItems: 'center' },
  modeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  modeCard: { width: '48.7%', padding: 12, borderRadius: 15, borderWidth: 1 },
  previewRow: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    paddingVertical: 12,
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: 'rgba(129,182,76,0.12)',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 9,
  },
  switchTitle: { fontSize: 14, fontWeight: '700' },
  subHead: { fontSize: 11.5, fontWeight: '800', textTransform: 'uppercase', marginTop: 12, marginBottom: 8 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  urlInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  saveUrlBtn: { paddingHorizontal: 14, borderRadius: 10, justifyContent: 'center' },
  signOutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 4,
  },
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
  },
  sheetHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sheetTitle: { fontSize: 18, fontWeight: '900' },
  avatarPick: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveProfileBtn: {
    marginTop: 18,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
});
