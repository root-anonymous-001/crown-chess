import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchFriendsList,
  fetchUserProfileById,
  getChatThreadId,
  searchUsers,
  sendChatMessage,
  sendNotification,
  subscribeChatMessages,
} from '../services/firestoreService';
import { ChatMessage, FriendContact, UserProfile } from '../types/chess';

export function ChatScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { userProfile, refreshProfile } = useAuth();
  const { palette } = useTheme();

  const [sectionTab, setSectionTab] = useState<'chats' | 'friends'>(
    route?.params?.initialTab === 'friends' ? 'friends' : 'chats'
  );
  const [friends, setFriends] = useState<FriendContact[]>([]);
  const [directoryPlayers, setDirectoryPlayers] = useState<FriendContact[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FriendContact[]>([]);
  const [sentIds, setSentIds] = useState<string[]>([]);

  const [activeFriend, setActiveFriend] = useState<FriendContact | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const chatFlatRef = useRef<FlatList<ChatMessage>>(null);

  // Player Profile Viewer Modal
  const [viewedContact, setViewedContact] = useState<FriendContact | null>(null);
  const [viewedFullProfile, setViewedFullProfile] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);

  useEffect(() => {
    if (route?.params?.initialTab === 'friends') {
      setSectionTab('friends');
    } else if (route?.params?.initialTab === 'chats') {
      setSectionTab('chats');
    }
  }, [route?.params?.initialTab, route?.params?.ts]);

  const loadFriendsAndPlayers = useCallback(async () => {
    if (!userProfile) return;
    setLoadingList(true);
    try {
      const [list, allPlayers] = await Promise.all([
        fetchFriendsList(userProfile.friends || [], userProfile.uid),
        userProfile.uid.startsWith('guest_') ? Promise.resolve([]) : searchUsers('', userProfile.uid),
      ]);
      setFriends(list);
      setDirectoryPlayers(allPlayers);
      // Sync newly resolved mutual friends into profile state so counts stay accurate everywhere
      const resolvedIds = list.map((f) => f.uid);
      const existing = userProfile.friends || [];
      if (resolvedIds.some((id) => !existing.includes(id))) {
        refreshProfile({
          ...userProfile,
          friends: [...new Set([...existing, ...resolvedIds])],
        });
      }
    } finally {
      setLoadingList(false);
    }
  }, [userProfile, refreshProfile]);

  useFocusEffect(
    useCallback(() => {
      loadFriendsAndPlayers();
    }, [loadFriendsAndPlayers])
  );

  useEffect(() => {
    if (!userProfile || !activeFriend) return;
    const threadId = getChatThreadId(userProfile.uid, activeFriend.uid);
    const unsub = subscribeChatMessages(threadId, (msgs) => {
      setMessages(msgs);
      setTimeout(() => chatFlatRef.current?.scrollToEnd({ animated: true }), 60);
    });
    return unsub;
  }, [userProfile, activeFriend]);

  const handleSearch = async () => {
    if (!userProfile) return;
    if (!searchQuery.trim()) {
      setSearchResults([]);
      return;
    }
    const found = await searchUsers(searchQuery, userProfile.uid);
    setSearchResults(found);
  };

  const handleAddFriend = async (target: FriendContact) => {
    if (!userProfile) return;
    await sendNotification(target.uid, {
      type: 'friend_request',
      title: 'New Friend Request',
      body: `${userProfile.username} (${userProfile.elo} Elo) wants to add you as a chess friend.`,
      fromUid: userProfile.uid,
      fromName: userProfile.username,
      fromElo: userProfile.elo,
      status: 'pending',
    });
    setSentIds((prev) => [...prev, target.uid]);
  };

  const handleOpenProfile = async (contact: FriendContact) => {
    setViewedContact(contact);
    setViewedFullProfile(null);
    setLoadingProfile(true);
    const full = await fetchUserProfileById(contact.uid).catch(() => null);
    setViewedFullProfile(full);
    setLoadingProfile(false);
  };

  const handleSend = async () => {
    if (!userProfile || !activeFriend || !draft.trim()) return;
    const threadId = getChatThreadId(userProfile.uid, activeFriend.uid);
    const text = draft.trim();
    setDraft('');
    await sendChatMessage(threadId, {
      senderUid: userProfile.uid,
      text,
      type: 'text',
    });
    setTimeout(() => chatFlatRef.current?.scrollToEnd({ animated: true }), 60);
  };

  const handleChallengeFriend = async (target: FriendContact) => {
    if (!userProfile) return;
    const threadId = getChatThreadId(userProfile.uid, target.uid);
    await sendChatMessage(threadId, {
      senderUid: userProfile.uid,
      text: 'Challenged you to a 5+0 Blitz match!',
      type: 'challenge',
      timeControl: '5+0',
    }).catch(() => {});
    await sendNotification(target.uid, {
      type: 'match_challenge',
      title: 'Chess Match Challenge',
      body: `${userProfile.username} challenged you to 5+0 Blitz!`,
      fromUid: userProfile.uid,
      fromName: userProfile.username,
      fromElo: userProfile.elo,
      timeControl: '5+0',
      status: 'pending',
    }).catch(() => {});
    setActiveFriend(null);
    setViewedContact(null);
    navigation.navigate('Match', {
      mode: 'online',
      timeControl: '5+0',
      category: 'blitz',
    });
  };

  const renderAvatar = (u: FriendContact, size = 40) => (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: 'rgba(129, 182, 76, 0.16)',
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {u.photoURL ? (
        <Image source={{ uri: u.photoURL }} style={{ width: size, height: size, borderRadius: size / 2 }} />
      ) : u.avatarEmoji ? (
        <Text style={{ fontSize: size * 0.5 }}>{u.avatarEmoji}</Text>
      ) : (
        <Ionicons name="person" size={size * 0.48} color={palette.primary} />
      )}
    </View>
  );

  const friendUidSet = new Set(friends.map((f) => f.uid));

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: palette.text }]}>Chat & Friends</Text>
        <Text style={{ color: palette.textMuted, fontSize: 12 }}>
          Mutual friend chats (in-game chats sirf friends ke liye sync hoti hain) &amp; all players
        </Text>
      </View>

      {/* Chats / Friends Switcher inside Chat Section */}
      <View style={styles.tabSwitchRow}>
        <Pressable
          onPress={() => setSectionTab('chats')}
          style={[
            styles.tabPill,
            {
              backgroundColor: sectionTab === 'chats' ? palette.primary : palette.card,
              borderColor: sectionTab === 'chats' ? palette.primary : palette.cardBorder,
            },
          ]}
        >
          <Ionicons
            name="chatbubbles"
            size={15}
            color={sectionTab === 'chats' ? palette.primaryText : palette.text}
          />
          <Text style={{ color: sectionTab === 'chats' ? palette.primaryText : palette.text, fontWeight: '900', fontSize: 13 }}>
            Chats ({friends.length})
          </Text>
        </Pressable>

        <Pressable
          onPress={() => setSectionTab('friends')}
          style={[
            styles.tabPill,
            {
              backgroundColor: sectionTab === 'friends' ? palette.primary : palette.card,
              borderColor: sectionTab === 'friends' ? palette.primary : palette.cardBorder,
            },
          ]}
        >
          <Ionicons
            name="people"
            size={15}
            color={sectionTab === 'friends' ? palette.primaryText : palette.text}
          />
          <Text style={{ color: sectionTab === 'friends' ? palette.primaryText : palette.text, fontWeight: '900', fontSize: 13 }}>
            Friends & Players ({friends.length})
          </Text>
        </Pressable>
      </View>

      {/* Search Players Bar */}
      <View style={styles.searchBarRow}>
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          onSubmitEditing={handleSearch}
          placeholder="Search players by name or email..."
          placeholderTextColor={palette.textMuted}
          style={[
            styles.searchInput,
            { backgroundColor: palette.card, color: palette.text, borderColor: palette.cardBorder },
          ]}
        />
        <Pressable onPress={handleSearch} style={[styles.searchBtn, { backgroundColor: palette.primary }]}>
          <Ionicons name="search" size={18} color={palette.primaryText} />
        </Pressable>
      </View>

      {searchResults.length > 0 && (
        <View style={styles.resultsBox}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 }}>
            <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '800' }}>
              SEARCH RESULTS ({searchResults.length})
            </Text>
            <Pressable onPress={() => setSearchResults([])}>
              <Text style={{ color: palette.accent, fontSize: 11, fontWeight: '800' }}>Clear</Text>
            </Pressable>
          </View>
          {searchResults.map((u) => {
            const alreadyFriend = friendUidSet.has(u.uid) || Boolean(userProfile?.friends?.includes(u.uid));
            const sent = sentIds.includes(u.uid);
            return (
              <Pressable
                key={u.uid}
                onPress={() => handleOpenProfile(u)}
                style={[styles.friendRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
              >
                {renderAvatar(u, 40)}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.text, fontWeight: '800', fontSize: 14 }}>{u.username}</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>{u.elo} Elo • Tap for profile</Text>
                </View>
                {alreadyFriend ? (
                  <Pressable
                    onPress={() => setActiveFriend(u)}
                    style={[styles.smallBtn, { backgroundColor: palette.primary }]}
                  >
                    <Text style={{ color: palette.primaryText, fontWeight: '800', fontSize: 12 }}>Chat</Text>
                  </Pressable>
                ) : (
                  <Pressable
                    disabled={sent}
                    onPress={() => handleAddFriend(u)}
                    style={[styles.smallBtn, { backgroundColor: sent ? palette.bgElevated : palette.accent }]}
                  >
                    <Text style={{ color: sent ? palette.textMuted : '#06131D', fontWeight: '800', fontSize: 12 }}>
                      {sent ? 'Sent' : 'Add Friend'}
                    </Text>
                  </Pressable>
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      {sectionTab === 'chats' ? (
        <FlatList
          data={friends}
          keyExtractor={(item) => item.uid}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <View style={[styles.empty, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
              <Ionicons name="chatbubbles-outline" size={36} color={palette.primary} />
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>No Friend Chats Yet</Text>
              <Text style={{ color: palette.textMuted, fontSize: 12.5, textAlign: 'center' }}>
                Add players as Friends in the &quot;Friends &amp; Players&quot; tab. Only mutual friends (including in-game chats once friends!) appear here.
              </Text>
              <Pressable
                onPress={() => setSectionTab('friends')}
                style={[styles.smallBtn, { backgroundColor: palette.primary, marginTop: 6 }]}
              >
                <Text style={{ color: palette.primaryText, fontWeight: '900', fontSize: 12.5 }}>Browse Friends &amp; Players</Text>
              </Pressable>
            </View>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => setActiveFriend(item)}
              style={[styles.friendRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
            >
              {renderAvatar(item, 42)}
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>{item.username}</Text>
                <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                  {item.elo} Elo • {item.skillLabel || 'Player'}
                </Text>
              </View>
              <Pressable
                onPress={() => handleOpenProfile(item)}
                style={[styles.smallBtn, { backgroundColor: palette.bgElevated }]}
              >
                <Text style={{ color: palette.text, fontWeight: '700', fontSize: 11.5 }}>Profile</Text>
              </Pressable>
              <Ionicons name="chatbubble-ellipses-outline" size={20} color={palette.primary} />
            </Pressable>
          )}
        />
      ) : (
        <ScrollView contentContainerStyle={styles.list}>
          <Text style={{ color: palette.text, fontWeight: '900', fontSize: 14 }}>
            Your Added Friends ({friends.length})
          </Text>
          {loadingList && friends.length === 0 ? (
            <ActivityIndicator color={palette.primary} style={{ marginVertical: 14 }} />
          ) : friends.length === 0 ? (
            <View style={[styles.empty, { marginTop: 6, backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
              <Text style={{ color: palette.textMuted, fontSize: 12.5, textAlign: 'center' }}>
                Abhi koi added friend nahi hai — niche players ki profile visit karke Friend Request bhejo!
              </Text>
            </View>
          ) : (
            friends.map((item) => (
              <Pressable
                key={`fr_${item.uid}`}
                onPress={() => handleOpenProfile(item)}
                style={[styles.friendRow, { backgroundColor: palette.card, borderColor: palette.primary }]}
              >
                {renderAvatar(item, 42)}
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.text, fontWeight: '800', fontSize: 14.5 }}>{item.username}</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                    {item.elo} Elo • {item.country || '🌍 Global'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => setActiveFriend(item)}
                  style={[styles.smallBtn, { backgroundColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '800', fontSize: 12 }}>Chat</Text>
                </Pressable>
              </Pressable>
            ))
          )}

          <Text style={{ color: palette.text, fontWeight: '900', fontSize: 14, marginTop: 10 }}>
            All CrownChess Players ({directoryPlayers.length})
          </Text>
          {directoryPlayers.length === 0 ? (
            <Text style={{ color: palette.textMuted, fontSize: 12.5 }}>
              Sign in with Google or refresh to view online chess players.
            </Text>
          ) : (
            directoryPlayers.map((u) => {
              const isFr = friendUidSet.has(u.uid);
              const sent = sentIds.includes(u.uid);
              return (
                <Pressable
                  key={`dir_${u.uid}`}
                  onPress={() => handleOpenProfile(u)}
                  style={[styles.friendRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
                >
                  {renderAvatar(u, 40)}
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: palette.text, fontWeight: '800', fontSize: 14 }}>{u.username}</Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                      {u.elo} Elo • {u.skillLabel || 'Player'} • Tap for profile
                    </Text>
                  </View>
                  {isFr ? (
                    <View style={[styles.smallBtn, { backgroundColor: 'rgba(34,197,94,0.16)' }]}>
                      <Text style={{ color: '#22C55E', fontWeight: '800', fontSize: 11.5 }}>Friend</Text>
                    </View>
                  ) : (
                    <Pressable
                      disabled={sent}
                      onPress={() => handleAddFriend(u)}
                      style={[styles.smallBtn, { backgroundColor: sent ? palette.bgElevated : palette.accent }]}
                    >
                      <Text style={{ color: sent ? palette.textMuted : '#06131D', fontWeight: '800', fontSize: 12 }}>
                        {sent ? 'Sent' : 'Add'}
                      </Text>
                    </Pressable>
                  )}
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}

      {/* 1-on-1 Chat Modal (auto-focused on newest message) */}
      {Boolean(activeFriend) && (
        <Modal visible={Boolean(activeFriend)} animationType="fade" onRequestClose={() => setActiveFriend(null)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={[styles.container, { backgroundColor: palette.bg }]}
          >
            <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
              <View style={[styles.chatHeader, { borderBottomColor: palette.cardBorder }]}>
                <Pressable onPress={() => setActiveFriend(null)} style={{ padding: 6 }}>
                  <Ionicons name="chevron-back" size={24} color={palette.text} />
                </Pressable>
                <Pressable onPress={() => activeFriend && handleOpenProfile(activeFriend)} style={{ flex: 1 }}>
                  <Text style={{ color: palette.text, fontWeight: '900', fontSize: 16 }}>
                    {activeFriend?.username}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                    {activeFriend?.elo} Elo • Tap to view profile
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => activeFriend && handleChallengeFriend(activeFriend)}
                  style={[styles.smallBtn, { backgroundColor: palette.primary }]}
                >
                  <Text style={{ color: palette.primaryText, fontWeight: '800', fontSize: 12 }}>Challenge 5+0</Text>
                </Pressable>
              </View>

              <FlatList
                ref={chatFlatRef}
                data={messages}
                keyExtractor={(m) => m.id}
                contentContainerStyle={{ padding: 14, gap: 8 }}
                onContentSizeChange={() => chatFlatRef.current?.scrollToEnd({ animated: false })}
                onLayout={() => chatFlatRef.current?.scrollToEnd({ animated: false })}
                renderItem={({ item }) => {
                  const mine = item.senderUid === userProfile?.uid;
                  return (
                    <View
                      style={[
                        styles.bubble,
                        {
                          alignSelf: mine ? 'flex-end' : 'flex-start',
                          backgroundColor: mine ? palette.primary : palette.card,
                        },
                      ]}
                    >
                      <Text style={{ color: mine ? palette.primaryText : palette.text, fontSize: 13.5, fontWeight: '600' }}>
                        {item.text}
                      </Text>
                    </View>
                  );
                }}
              />

              <View style={[styles.composer, { borderTopColor: palette.cardBorder }]}>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  onSubmitEditing={handleSend}
                  placeholder="Write a message..."
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.searchInput,
                    { backgroundColor: palette.card, color: palette.text, borderColor: palette.cardBorder },
                  ]}
                />
                <Pressable onPress={handleSend} style={[styles.searchBtn, { backgroundColor: palette.primary }]}>
                  <Ionicons name="send" size={18} color={palette.primaryText} />
                </Pressable>
              </View>
            </SafeAreaView>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* User Profile Viewer Modal (Visit any friend/player's full profile!) */}
      {Boolean(viewedContact) && (
        <Modal visible={Boolean(viewedContact)} transparent animationType="fade" onRequestClose={() => setViewedContact(null)}>
          <View style={styles.modalBackdrop}>
            <View style={[styles.profileSheet, { backgroundColor: palette.bgElevated, borderColor: palette.cardBorder }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: palette.text, fontWeight: '900', fontSize: 17 }}>Player Profile</Text>
                <Pressable onPress={() => setViewedContact(null)} style={{ padding: 4 }}>
                  <Ionicons name="close" size={24} color={palette.text} />
                </Pressable>
              </View>

              {viewedContact && (
                <View style={{ alignItems: 'center', gap: 8, marginTop: 8 }}>
                  {renderAvatar(viewedContact, 74)}
                  <Text style={{ color: palette.text, fontWeight: '900', fontSize: 20 }}>
                    {viewedFullProfile?.username || viewedContact.username}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 12.5 }}>
                    {viewedFullProfile?.country || viewedContact.country || '🇮🇳 India'} •{' '}
                    {viewedFullProfile?.skillLabel || viewedContact.skillLabel || 'Player'}
                  </Text>
                  <View style={[styles.eloBadge, { backgroundColor: `${palette.primary}22`, borderColor: palette.primary }]}>
                    <Ionicons name="trophy" size={15} color="#F59E0B" />
                    <Text style={{ color: palette.text, fontWeight: '900', fontSize: 15 }}>
                      {viewedFullProfile?.elo ?? viewedContact.elo} Elo
                    </Text>
                  </View>
                  {(viewedFullProfile?.bio || viewedContact.bio) ? (
                    <Text style={{ color: palette.textMuted, fontSize: 13, textAlign: 'center', marginTop: 4 }}>
                      {viewedFullProfile?.bio || viewedContact.bio}
                    </Text>
                  ) : null}

                  {loadingProfile ? (
                    <ActivityIndicator color={palette.primary} style={{ marginVertical: 10 }} />
                  ) : viewedFullProfile?.stats ? (
                    <View style={styles.statsRow}>
                      <View style={[styles.statMini, { backgroundColor: palette.card }]}>
                        <Text style={{ color: palette.textMuted, fontSize: 10.5 }}>Games</Text>
                        <Text style={{ color: palette.text, fontWeight: '900', fontSize: 16 }}>
                          {viewedFullProfile.stats.totalGames || 0}
                        </Text>
                      </View>
                      <View style={[styles.statMini, { backgroundColor: palette.card }]}>
                        <Text style={{ color: '#22C55E', fontSize: 10.5 }}>Wins</Text>
                        <Text style={{ color: '#22C55E', fontWeight: '900', fontSize: 16 }}>
                          {viewedFullProfile.stats.wins || 0}
                        </Text>
                      </View>
                      <View style={[styles.statMini, { backgroundColor: palette.card }]}>
                        <Text style={{ color: palette.accent, fontSize: 10.5 }}>Accuracy</Text>
                        <Text style={{ color: palette.accent, fontWeight: '900', fontSize: 16 }}>
                          {viewedFullProfile.stats.avgAccuracy || 0}%
                        </Text>
                      </View>
                    </View>
                  ) : null}

                  <View style={{ flexDirection: 'row', gap: 10, width: '100%', marginTop: 10 }}>
                    {friendUidSet.has(viewedContact.uid) ? (
                      <Pressable
                        onPress={() => {
                          const target = viewedContact;
                          setViewedContact(null);
                          setActiveFriend(target);
                        }}
                        style={[styles.modalActionBtn, { backgroundColor: palette.primary }]}
                      >
                        <Ionicons name="chatbubble-ellipses" size={16} color={palette.primaryText} />
                        <Text style={{ color: palette.primaryText, fontWeight: '900', fontSize: 13 }}>Message</Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        disabled={sentIds.includes(viewedContact.uid)}
                        onPress={() => handleAddFriend(viewedContact)}
                        style={[
                          styles.modalActionBtn,
                          { backgroundColor: sentIds.includes(viewedContact.uid) ? palette.card : palette.accent },
                        ]}
                      >
                        <Ionicons name="person-add" size={16} color="#06131D" />
                        <Text style={{ color: '#06131D', fontWeight: '900', fontSize: 13 }}>
                          {sentIds.includes(viewedContact.uid) ? 'Request Sent' : 'Add Friend'}
                        </Text>
                      </Pressable>
                    )}

                    <Pressable
                      onPress={() => handleChallengeFriend(viewedContact)}
                      style={[styles.modalActionBtn, { backgroundColor: palette.card, borderWidth: 1, borderColor: palette.primary }]}
                    >
                      <Ionicons name="flash" size={16} color={palette.primary} />
                      <Text style={{ color: palette.text, fontWeight: '900', fontSize: 13 }}>Challenge 5+0</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '900' },
  tabSwitchRow: { flexDirection: 'row', paddingHorizontal: 14, gap: 8, marginBottom: 10 },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
  },
  searchBarRow: { flexDirection: 'row', paddingHorizontal: 14, gap: 8, marginBottom: 8 },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  searchBtn: {
    width: 46,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultsBox: { paddingHorizontal: 14, marginBottom: 10, gap: 6 },
  list: { padding: 14, gap: 10, paddingBottom: 32 },
  empty: {
    marginTop: 24,
    padding: 24,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  friendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderRadius: 15,
    borderWidth: 1,
    gap: 12,
  },
  smallBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
  },
  chatHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    gap: 8,
  },
  bubble: {
    maxWidth: '78%',
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 14,
  },
  composer: {
    flexDirection: 'row',
    padding: 12,
    gap: 8,
    borderTopWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'center',
    padding: 20,
  },
  profileSheet: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
  },
  eloBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginTop: 6,
  },
  statMini: {
    flex: 1,
    padding: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  modalActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 12,
  },
});
