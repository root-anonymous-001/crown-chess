import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { SKILL_TIERS } from '../config/constants';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export function OnboardingSkillScreen() {
  const { finishOnboarding, userProfile } = useAuth();
  const { palette } = useTheme();
  const [selectedId, setSelectedId] = useState('intermediate');
  const [saving, setSaving] = useState(false);

  const selectedTier = SKILL_TIERS.find((t) => t.id === selectedId) || SKILL_TIERS[2];
  const needsTest = selectedTier.elo > 400;

  const handleConfirm = async () => {
    setSaving(true);
    await finishOnboarding(selectedId);
    setSaving(false);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: palette.bg }]}>
      <View style={styles.header}>
        <Text style={[styles.welcome, { color: palette.primary }]}>
          Welcome, {userProfile?.username || 'Player'}
        </Text>
        <Text style={[styles.title, { color: palette.text }]}>Select Your Chess Level</Text>
        <Text style={[styles.sub, { color: palette.textMuted }]}>
          Ratings scale from Beginner (200) to Grandmaster (3000). Selecting above Intermediate triggers a{' '}
          <Text style={{ color: palette.warning, fontWeight: '800' }}>Placement Test Match</Text> to verify your strength.
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {SKILL_TIERS.map((tier) => {
          const active = tier.id === selectedId;
          return (
            <Pressable
              key={tier.id}
              onPress={() => setSelectedId(tier.id)}
              style={[
                styles.card,
                {
                  backgroundColor: palette.card,
                  borderColor: active ? palette.primary : palette.cardBorder,
                  borderWidth: active ? 2 : 1,
                },
              ]}
            >
              <View style={[styles.eloBadge, { backgroundColor: `${tier.badgeColor}22` }]}>
                <Text style={[styles.eloText, { color: tier.badgeColor }]}>{tier.elo}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.tierName, { color: palette.text }]}>{tier.label}</Text>
                <Text style={[styles.tierTag, { color: palette.textMuted }]}>{tier.tagline}</Text>
              </View>
              <Ionicons
                name={active ? 'checkmark-circle' : 'ellipse-outline'}
                size={24}
                color={active ? palette.primary : palette.textMuted}
              />
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={[styles.footer, { borderTopColor: palette.cardBorder }]}>
        <Pressable
          onPress={handleConfirm}
          disabled={saving}
          style={[
            styles.confirmBtn,
            { backgroundColor: needsTest ? palette.warning : palette.primary },
          ]}
        >
          <Text style={[styles.confirmText, { color: '#09120A' }]}>
            {saving
              ? 'Setting up profile...'
              : needsTest
              ? `Start Placement Test (${selectedTier.label} • ${selectedTier.elo} Elo)`
              : `Start at ${selectedTier.elo} Elo (${selectedTier.label})`}
          </Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 20, paddingBottom: 10 },
  welcome: { fontSize: 13, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.7 },
  title: { fontSize: 26, fontWeight: '900', marginTop: 4 },
  sub: { fontSize: 13, lineHeight: 19, marginTop: 6 },
  list: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    gap: 12,
  },
  eloBadge: {
    minWidth: 56,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  eloText: { fontSize: 15, fontWeight: '900' },
  tierName: { fontSize: 16, fontWeight: '800' },
  tierTag: { fontSize: 12, marginTop: 2 },
  footer: { padding: 16, borderTopWidth: 1 },
  confirmBtn: {
    paddingVertical: 16,
    borderRadius: 16,
    alignItems: 'center',
  },
  confirmText: { fontSize: 14.5, fontWeight: '900' },
});
