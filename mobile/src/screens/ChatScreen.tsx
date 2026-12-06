import React, { useCallback, useEffect, useState } from 'react';
import {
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
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import {
  fetchFriendsList,
  getChatThreadId,
  searchUsers,
  sendChatMessage,
  sendNotification,
  subscribeChatMessages,
} from '../services/firestoreService';
import { ChatMessage, FriendContact } from '../types/chess';

export function ChatScreen() {
  const navigation = useNavigation<any>();
  const { userProfile } = useAuth();
  const { palette } = useTheme();

  const [friends, setFriends] = useState<FriendContact[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<FriendContact[]>([]);
  const [sentIds, setSentIds] = useState<string[]>([]);

  const [activeFriend, setActiveFriend] = useState<FriendContact | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');

  const loadFriends = useCallback(async () => {
    if (!userProfile) return;
    const list = await fetchFriendsList(userProfile.friends || []);
    setFriends(list);
  }, [userProfile]);

  useFocusEffect(
    useCallback(() => {
      loadFriends();
    }, [loadFriends])
  );

  useEffect(() => {
    if (!userProfile || !activeFriend) return;
    const threadId = getChatThreadId(userProfile.uid, activeFriend.uid);
    const unsub = subscribeChatMessages(threadId, setMessages);
    return unsub;
  }, [userProfile, activeFriend]);

  const handleSearch = async () => {
    if (!userProfile || !searchQuery.trim()) {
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
  };

  const handleChallengeFriend = async () => {
    if (!userProfile || !activeFriend) return;
    const threadId = getChatThreadId(userProfile.uid, activeFriend.uid);
    await sendChatMessage(threadId, {
      senderUid: userProfile.uid,
      text: 'Challenged you to a 5+0 Blitz match!',
      type: 'challenge',
      timeControl: '5+0',
    });
    await sendNotification(activeFriend.uid, {
      type: 'match_challenge',
      title: 'Chess Match Challenge',
      body: `${userProfile.username} challenged you to 5+0 Blitz!`,
      fromUid: userProfile.uid,
      fromName: userProfile.username,
      fromElo: userProfile.elo,
      timeControl: '5+0',
      status: 'pending',
    });
    setActiveFriend(null);
    navigation.navigate('Match', {
      mode: 'online',
      timeControl: '5+0',
      category: 'blitz',
    });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: palette.text }]}>Chat & Friends</Text>
        <Text style={{ color: palette.textMuted, fontSize: 12.5 }}>
          Add players by username or email to message & challenge directly
        </Text>
      </View>

      {/* Search & Add Friends */}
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
          <Text style={{ color: palette.textMuted, fontSize: 11, fontWeight: '800', marginBottom: 6 }}>
            SEARCH RESULTS
          </Text>
          {searchResults.map((u) => {
            const alreadyFriend = userProfile?.friends?.includes(u.uid);
            const sent = sentIds.includes(u.uid);
            return (
              <View
                key={u.uid}
                style={[styles.friendRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
              >
                <View style={styles.avatar}>
                  <Ionicons name="person" size={18} color={palette.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.text, fontWeight: '800', fontSize: 14 }}>{u.username}</Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>{u.elo} Elo</Text>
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
              </View>
            );
          })}
        </View>
      )}

      {/* Friends List */}
      <FlatList
        data={friends}
        keyExtractor={(item) => item.uid}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={[styles.empty, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Ionicons name="chatbubbles-outline" size={36} color={palette.primary} />
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>No Friends Added Yet</Text>
            <Text style={{ color: palette.textMuted, fontSize: 12.5, textAlign: 'center' }}>
              Search for a player above to send a Friend Request. Once accepted, your chat appears here.
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setActiveFriend(item)}
            style={[styles.friendRow, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
          >
            <View style={styles.avatar}>
              <Ionicons name="person" size={18} color={palette.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>{item.username}</Text>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                {item.elo} Elo • {item.skillLabel || 'Player'}
              </Text>
            </View>
            <Ionicons name="chatbubble-ellipses-outline" size={20} color={palette.primary} />
          </Pressable>
        )}
      />

      {/* 1-on-1 Chat Modal */}
      <Modal
        visible={Boolean(activeFriend)}
        animationType="slide"
        onRequestClose={() => setActiveFriend(null)}
      >
        <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
          <View style={[styles.chatHeader, { borderBottomColor: palette.cardBorder }]}>
            <Pressable onPress={() => setActiveFriend(null)} style={{ padding: 6 }}>
              <Ionicons name="chevron-back" size={24} color={palette.text} />
            </Pressable>
            <View style={{ flex: 1 }}>
              <Text style={{ color: palette.text, fontWeight: '900', fontSize: 16 }}>
                {activeFriend?.username}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>{activeFriend?.elo} Elo</Text>
            </View>
            <Pressable
              onPress={handleChallengeFriend}
              style={[styles.smallBtn, { backgroundColor: palette.primary }]}
            >
              <Text style={{ color: palette.primaryText, fontWeight: '800', fontSize: 12 }}>Challenge 5+0</Text>
            </Pressable>
          </View>

          <FlatList
            data={messages}
            keyExtractor={(m) => m.id}
            contentContainerStyle={{ padding: 14, gap: 8 }}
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
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '900' },
  searchBarRow: { flexDirection: 'row', paddingHorizontal: 14, gap: 8, marginBottom: 8 },
  searchInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13.5,
  },
  searchBtn: {
    width: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resultsBox: { paddingHorizontal: 14, marginBottom: 8, gap: 8 },
  list: { padding: 14, gap: 10, paddingBottom: 28 },
  empty: {
    marginTop: 32,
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
    borderRadius: 14,
    borderWidth: 1,
    gap: 10,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  smallBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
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
});
