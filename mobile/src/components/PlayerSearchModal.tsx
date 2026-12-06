import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { searchUsers, sendNotification } from '../services/firestoreService';
import { FriendContact } from '../types/chess';

interface PlayerSearchModalProps {
  visible: boolean;
  onClose: () => void;
  onStartChallengeMatch: (timeControl: string, target: FriendContact) => void;
}

const CHALLENGE_TIMES = ['1+0', '3+0', '5+0', '10+0'];

export function PlayerSearchModal({
  visible,
  onClose,
  onStartChallengeMatch,
}: PlayerSearchModalProps) {
  const { userProfile } = useAuth();
  const { palette } = useTheme();

  const [queryText, setQueryText] = useState('');
  const [results, setResults] = useState<FriendContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedPlayer, setSelectedPlayer] = useState<FriendContact | null>(null);
  const [challengeTc, setChallengeTc] = useState('5+0');
  const [sentFriendIds, setSentFriendIds] = useState<string[]>([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const runSearch = async (text = queryText) => {
    if (!userProfile) return;
    setLoading(true);
    setStatusBanner(null);
    const list = await searchUsers(text, userProfile.uid);
    setResults(list);
    setLoading(false);
  };

  useEffect(() => {
    if (visible) {
      setSelectedPlayer(null);
      setStatusBanner(null);
      runSearch('');
    }
  }, [visible]);

  const handleAddFriend = async (target: FriendContact) => {
    if (!userProfile) return;
    await sendNotification(target.uid, {
      type: 'friend_request',
      title: 'New Friend Request',
      body: `${userProfile.username} (${userProfile.elo} Elo) wants to connect on CrownChess.`,
      fromUid: userProfile.uid,
      fromName: userProfile.username,
      fromElo: userProfile.elo,
      status: 'pending',
    });
    setSentFriendIds((prev) => [...prev, target.uid]);
    setStatusBanner(`Friend request sent to ${target.username}!`);
  };

  const handleChallenge = async (target: FriendContact) => {
    if (!userProfile) return;
    await sendNotification(target.uid, {
      type: 'match_challenge',
      title: 'Direct Chess Challenge',
      body: `${userProfile.username} (${userProfile.elo} Elo) challenged you to ${challengeTc}!`,
      fromUid: userProfile.uid,
      fromName: userProfile.username,
      fromElo: userProfile.elo,
      timeControl: challengeTc,
      status: 'pending',
    });
    onClose();
    onStartChallengeMatch(challengeTc, target);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
        <View style={styles.header}>
          <Pressable onPress={onClose} style={{ padding: 6 }}>
            <Ionicons name="close" size={26} color={palette.text} />
          </Pressable>
          <Text style={[styles.title, { color: palette.text }]}>Find Players</Text>
          <View style={{ width: 32 }} />
        </View>

        <View style={styles.searchRow}>
          <TextInput
            value={queryText}
            onChangeText={setQueryText}
            onSubmitEditing={() => runSearch(queryText)}
            placeholder="Search by username or email..."
            placeholderTextColor={palette.textMuted}
            style={[
              styles.input,
              { backgroundColor: palette.card, color: palette.text, borderColor: palette.cardBorder },
            ]}
          />
          <Pressable
            onPress={() => runSearch(queryText)}
            style={[styles.searchBtn, { backgroundColor: palette.primary }]}
          >
            <Ionicons name="search" size={18} color={palette.primaryText} />
          </Pressable>
        </View>

        {statusBanner && (
          <View style={[styles.banner, { backgroundColor: 'rgba(34,197,94,0.14)', borderColor: '#22C55E' }]}>
            <Text style={{ color: '#22C55E', fontWeight: '800', fontSize: 12.5 }}>{statusBanner}</Text>
          </View>
        )}

        {userProfile?.uid.startsWith('guest_') && (
          <View style={[styles.banner, { backgroundColor: 'rgba(245,158,11,0.14)', borderColor: '#F59E0B' }]}>
            <Text style={{ color: '#F59E0B', fontWeight: '700', fontSize: 12 }}>
              Sign in with Google to search and challenge online players across CrownChess.
            </Text>
          </View>
        )}

        {loading ? (
          <ActivityIndicator style={{ marginTop: 32 }} size="large" color={palette.primary} />
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => item.uid}
            contentContainerStyle={styles.list}
            ListEmptyComponent={
              <View style={[styles.emptyCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
                <Ionicons name="people-outline" size={34} color={palette.textMuted} />
                <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>No Players Found</Text>
                <Text style={{ color: palette.textMuted, fontSize: 12.5, textAlign: 'center' }}>
                  Try a different username or email, or invite friends to sign in with Google.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const isFriend = userProfile?.friends?.includes(item.uid);
              const sent = sentFriendIds.includes(item.uid);
              return (
                <Pressable
                  onPress={() => setSelectedPlayer(item)}
                  style={[styles.playerCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
                >
                  <View style={[styles.avatar, { backgroundColor: `${palette.primary}20` }]}>
                    <Text style={{ fontSize: 20 }}>{item.avatarEmoji || '♟️'}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>
                      {item.username} {item.country ? `• ${item.country}` : ''}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                      {item.elo} Elo • {item.skillLabel || 'Player'}
                    </Text>
                  </View>
                  <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 12 }}>
                    {isFriend ? 'Friend' : sent ? 'Sent' : 'View →'}
                  </Text>
                </Pressable>
              );
            }}
          />
        )}

        {/* Selected Player Profile + Challenge Sheet */}
        <Modal
          visible={Boolean(selectedPlayer)}
          transparent
          animationType="fade"
          onRequestClose={() => setSelectedPlayer(null)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.profileModal, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
              <View style={styles.profileTop}>
                <View style={[styles.avatarLg, { backgroundColor: `${palette.primary}22` }]}>
                  <Text style={{ fontSize: 30 }}>{selectedPlayer?.avatarEmoji || '♟️'}</Text>
                </View>
                <Pressable onPress={() => setSelectedPlayer(null)} style={{ position: 'absolute', right: 0, top: 0 }}>
                  <Ionicons name="close" size={22} color={palette.textMuted} />
                </Pressable>
              </View>

              <Text style={[styles.profileName, { color: palette.text }]}>{selectedPlayer?.username}</Text>
              <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 13 }}>
                {selectedPlayer?.elo} Elo • {selectedPlayer?.skillLabel || 'Player'}{' '}
                {selectedPlayer?.country ? `• ${selectedPlayer.country}` : ''}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 12.5, textAlign: 'center', marginTop: 6 }}>
                {selectedPlayer?.bio || 'Ready for a chess match!'}
              </Text>

              <Text style={[styles.tcLabel, { color: palette.textMuted }]}>Select Challenge Time Control</Text>
              <View style={styles.tcRow}>
                {CHALLENGE_TIMES.map((tc) => (
                  <Pressable
                    key={tc}
                    onPress={() => setChallengeTc(tc)}
                    style={[
                      styles.tcPill,
                      {
                        backgroundColor: challengeTc === tc ? palette.primary : palette.bgElevated,
                        borderColor: palette.cardBorder,
                      },
                    ]}
                  >
                    <Text style={{ color: challengeTc === tc ? palette.primaryText : palette.text, fontWeight: '800' }}>
                      {tc}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View style={styles.modalActions}>
                {selectedPlayer && !userProfile?.friends?.includes(selectedPlayer.uid) && (
                  <Pressable
                    disabled={sentFriendIds.includes(selectedPlayer.uid)}
                    onPress={() => handleAddFriend(selectedPlayer)}
                    style={[styles.modalBtn, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder, borderWidth: 1 }]}
                  >
                    <Text style={{ color: palette.text, fontWeight: '800' }}>
                      {sentFriendIds.includes(selectedPlayer.uid) ? 'Request Sent' : 'Add Friend'}
                    </Text>
                  </Pressable>
                )}
                {selectedPlayer && (
                  <Pressable
                    onPress={() => handleChallenge(selectedPlayer)}
                    style={[styles.modalBtn, { backgroundColor: palette.primary }]}
                  >
                    <Text style={{ color: palette.primaryText, fontWeight: '900' }}>
                      Challenge ({challengeTc})
                    </Text>
                  </Pressable>
                )}
              </View>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  title: { fontSize: 19, fontWeight: '900' },
  searchRow: { flexDirection: 'row', paddingHorizontal: 14, gap: 8, marginBottom: 10 },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  searchBtn: {
    width: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  banner: {
    marginHorizontal: 14,
    marginBottom: 8,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  list: { padding: 14, gap: 10 },
  emptyCard: {
    padding: 24,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
    marginTop: 20,
  },
  playerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 12,
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'center',
    padding: 22,
  },
  profileModal: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  profileTop: { width: '100%', alignItems: 'center', marginBottom: 8 },
  avatarLg: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileName: { fontSize: 20, fontWeight: '900' },
  tcLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', marginTop: 16, marginBottom: 8 },
  tcRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  tcPill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1 },
  modalActions: { flexDirection: 'row', gap: 10, width: '100%' },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 12, alignItems: 'center' },
});
