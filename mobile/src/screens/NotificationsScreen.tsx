import React, { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { respondToNotification, subscribeNotifications } from '../services/firestoreService';
import { AppNotification } from '../types/chess';

export function NotificationsScreen() {
  const navigation = useNavigation<any>();
  const { userProfile, refreshProfile } = useAuth();
  const { palette } = useTheme();
  const [items, setItems] = useState<AppNotification[]>([]);

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeNotifications(userProfile.uid, (notifs) => {
      setItems(notifs);
      // Auto-merge accepted friendships when notifications arrive on sender side
      const newFriendUids = notifs
        .filter((n: any) => (n.type === 'friend_accepted' || (n.type === 'system' && String(n.title || '').includes('Dost Ban Gaye'))) && n.fromUid)
        .map((n: any) => n.fromUid as string)
        .filter((fid) => !userProfile.friends?.includes(fid));
      if (newFriendUids.length > 0) {
        refreshProfile({
          ...userProfile,
          friends: [...new Set([...(userProfile.friends || []), ...newFriendUids])],
        });
      }
    });
    return unsub;
  }, [userProfile, refreshProfile]);

  const handleAction = async (item: AppNotification, action: 'accepted' | 'declined' | 'read') => {
    if (!userProfile) return;
    const addedUids = await respondToNotification(userProfile.uid, item, action);
    if (addedUids.length > 0) {
      refreshProfile({
        ...userProfile,
        friends: [...new Set([...(userProfile.friends || []), ...addedUids])],
      });
    }
    if (action === 'accepted' && item.type === 'match_challenge') {
      navigation.navigate('Match', {
        mode: 'online',
        timeControl: item.timeControl || '5+0',
        category: 'blitz',
      });
    }
  };

  const iconForType = (type: AppNotification['type']) => {
    if (type === 'friend_request') return { name: 'person-add', color: '#38BDF8' };
    if (type === 'match_challenge') return { name: 'flash', color: '#F59E0B' };
    if (type === 'voice_request') return { name: 'mic', color: '#A855F7' };
    if (type === 'brilliant') return { name: 'sparkles', color: '#22D3EE' };
    if (type === 'demotion') return { name: 'trending-down', color: '#EF4444' };
    return { name: 'notifications', color: palette.primary };
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: palette.text }]}>Requests & Notifications</Text>
        <Text style={{ color: palette.textMuted, fontSize: 12.5 }}>
          Friend requests, match challenges, tournament news & alerts
        </Text>
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <View style={[styles.empty, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Ionicons name="notifications-off-outline" size={34} color={palette.textMuted} />
            <Text style={{ color: palette.text, fontWeight: '800', fontSize: 15 }}>All Caught Up</Text>
            <Text style={{ color: palette.textMuted, fontSize: 12.5, textAlign: 'center' }}>
              Friend requests, challenges, and chess event alerts will appear here.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const ic = iconForType(item.type);
          const isPendingRequest =
            item.status === 'pending' &&
            (item.type === 'friend_request' || item.type === 'match_challenge');

          return (
            <View
              style={[
                styles.card,
                {
                  backgroundColor: palette.card,
                  borderColor: item.status === 'unread' || isPendingRequest ? palette.primary : palette.cardBorder,
                },
              ]}
            >
              <View style={[styles.iconWrap, { backgroundColor: `${ic.color}20` }]}>
                <Ionicons name={ic.name as any} size={20} color={ic.color} />
              </View>
              <View style={{ flex: 1, gap: 4 }}>
                <Text style={{ color: palette.text, fontWeight: '800', fontSize: 14 }}>{item.title}</Text>
                <Text style={{ color: palette.textMuted, fontSize: 12.5, lineHeight: 18 }}>{item.body}</Text>

                {isPendingRequest ? (
                  <View style={styles.btnRow}>
                    <Pressable
                      onPress={() => handleAction(item, 'accepted')}
                      style={[styles.actionBtn, { backgroundColor: palette.primary }]}
                    >
                      <Text style={{ color: palette.primaryText, fontWeight: '800', fontSize: 12 }}>Accept</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => handleAction(item, 'declined')}
                      style={[styles.actionBtn, { backgroundColor: palette.bgElevated }]}
                    >
                      <Text style={{ color: palette.danger, fontWeight: '800', fontSize: 12 }}>Decline</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Text style={{ color: palette.textMuted, fontSize: 11, textTransform: 'capitalize' }}>
                    Status: {item.status}
                  </Text>
                )}
              </View>
            </View>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 24, fontWeight: '900' },
  list: { padding: 14, gap: 10, paddingBottom: 28 },
  empty: {
    marginTop: 40,
    padding: 24,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    gap: 8,
  },
  card: {
    flexDirection: 'row',
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnRow: { flexDirection: 'row', gap: 8, marginTop: 6 },
  actionBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 9,
  },
});
