import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { fetchLast30Matches, getCachedMatchesFromMemory } from '../services/firestoreService';
import { MatchRecord } from '../types/chess';
import { AdBannerSlot } from '../components/AdBannerSlot';

export function RecentMatchesScreen() {
  const navigation = useNavigation<any>();
  const { userProfile } = useAuth();
  const { palette } = useTheme();
  const [matches, setMatches] = useState<MatchRecord[]>(() =>
    userProfile ? getCachedMatchesFromMemory(userProfile.uid) : []
  );
  const [refreshing, setRefreshing] = useState(false);

  const loadMatches = useCallback(async (force = false) => {
    if (!userProfile) return;
    const mem = getCachedMatchesFromMemory(userProfile.uid);
    if (mem.length > 0 && !force) {
      setMatches(mem);
    }
    const rows = await fetchLast30Matches(userProfile.uid, force);
    setMatches(rows);
  }, [userProfile]);

  useFocusEffect(
    useCallback(() => {
      loadMatches(false);
    }, [loadMatches])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await loadMatches(true);
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]} edges={['top']}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: palette.text }]}>Recent Matches</Text>
        <Text style={{ color: palette.textMuted, fontSize: 12.5 }}>
          Last {matches.length}/30 games • Tap any match for full AI Analysis
        </Text>
      </View>

      <FlatList
        data={matches}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={{ marginBottom: 6 }}>
            <AdBannerSlot placement="matches_top" />
          </View>
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={palette.primary} />}
        ListEmptyComponent={
          <View style={[styles.empty, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
            <Ionicons name="analytics-outline" size={38} color={palette.primary} />
            <Text style={[styles.emptyTitle, { color: palette.text }]}>No Matches Yet</Text>
            <Text style={{ color: palette.textMuted, textAlign: 'center', fontSize: 13 }}>
              Your last 30 games will appear here with move-by-move Stockfish & Hinglish AI Coach analysis.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const badgeColor =
            item.result === 'win' ? '#22C55E' : item.result === 'loss' ? '#EF4444' : '#F59E0B';
          const myAcc = item.playerColor === 'w' ? item.whiteAccuracy : item.blackAccuracy;
          return (
            <Pressable
              onPress={() => navigation.navigate('Analysis', { match: item })}
              style={[styles.card, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}
            >
              <View style={[styles.resultStrip, { backgroundColor: badgeColor }]} />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.oppName, { color: palette.text }]} numberOfLines={1}>
                    vs {item.opponentName} {item.isPlacementTest ? '🎯' : ''}
                  </Text>
                  <Text style={{ color: badgeColor, fontWeight: '900', fontSize: 12.5, textTransform: 'uppercase' }}>
                    {item.result} ({item.eloDelta >= 0 ? `+${item.eloDelta}` : item.eloDelta})
                  </Text>
                </View>

                <Text style={{ color: palette.textMuted, fontSize: 12 }}>
                  {item.timeControl} • {item.reason} • {item.movesSan.length} moves
                </Text>

                <View style={styles.metaRow}>
                  <View style={[styles.pill, { backgroundColor: palette.bgElevated }]}>
                    <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 11 }}>
                      Accuracy: {myAcc || 0}%
                    </Text>
                  </View>
                  {(item.brilliantMovesCount || 0) > 0 && (
                    <View style={[styles.pill, { backgroundColor: 'rgba(34, 211, 238, 0.16)' }]}>
                      <Text style={{ color: '#22D3EE', fontWeight: '900', fontSize: 11 }}>
                        !! {item.brilliantMovesCount} Brilliant
                      </Text>
                    </View>
                  )}
                </View>
              </View>
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  navigation.navigate('Match', {
                    mode: item.isBot ? 'bot' : 'online',
                    timeControl: item.timeControl || '5+0',
                    category: item.mode,
                    botElo: item.isBot ? item.botElo || item.opponentElo : undefined,
                  });
                }}
                hitSlop={8}
                style={{ padding: 6 }}
              >
                <Ionicons name="refresh-circle-outline" size={22} color={palette.accent} />
              </Pressable>
              <Ionicons name="chevron-forward" size={20} color={palette.textMuted} />
            </Pressable>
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
    gap: 10,
  },
  emptyTitle: { fontSize: 17, fontWeight: '800' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
    gap: 12,
  },
  resultStrip: { width: 5, height: '100%', borderRadius: 4, minHeight: 54 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  oppName: { fontSize: 15, fontWeight: '800', flex: 1 },
  metaRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7 },
});
