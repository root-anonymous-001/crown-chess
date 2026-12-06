import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../context/ThemeContext';

/**
 * Expo Go-safe AdMob Adapter.
 * In Expo Go, renders clean sponsored banner/interstitial previews without native crashes.
 * In a custom EAS production build, swap the render body with `BannerAd` / `InterstitialAd`
 * from `react-native-google-mobile-ads`.
 */
export function AdBannerSlot({ placement = 'home' }: { placement?: string }) {
  const { palette } = useTheme();
  return (
    <View
      style={[
        styles.banner,
        {
          backgroundColor: palette.card,
          borderColor: palette.cardBorder,
        },
      ]}
    >
      <View style={styles.badge}>
        <Text style={styles.badgeText}>AD</Text>
      </View>
      <View style={styles.textCol}>
        <Text style={[styles.title, { color: palette.text }]} numberOfLines={1}>
          CrownChess Free Forever — Partner Ad Slot
        </Text>
        <Text style={[styles.sub, { color: palette.textMuted }]} numberOfLines={1}>
          Placement: {placement} • AdMob ready for Play Store / App Store build
        </Text>
      </View>
      <Ionicons name="sparkles-outline" size={18} color={palette.primary} />
    </View>
  );
}

export function InterstitialAdModal({
  visible,
  onClose,
  headline = 'Match Complete — Supporting Free Chess',
}: {
  visible: boolean;
  onClose: () => void;
  headline?: string;
}) {
  const { palette } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.cardBorder }]}>
          <View style={styles.modalHeader}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>SPONSORED AD</Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={palette.text} />
            </Pressable>
          </View>
          <Ionicons name="trophy" size={44} color="#F59E0B" style={{ marginVertical: 10 }} />
          <Text style={[styles.modalTitle, { color: palette.text }]}>{headline}</Text>
          <Text style={[styles.modalSub, { color: palette.textMuted }]}>
            All CrownChess features—Bot (200–3000 Elo), AI Analysis, and Voice Chat—stay 100% free via ads.
          </Text>
          <Pressable
            onPress={onClose}
            style={[styles.ctaBtn, { backgroundColor: palette.primary }]}
          >
            <Text style={[styles.ctaText, { color: palette.primaryText }]}>Continue to Analysis</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    gap: 10,
  },
  badge: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
  },
  badgeText: {
    color: '#F59E0B',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  textCol: { flex: 1 },
  title: { fontSize: 12, fontWeight: '700' },
  sub: { fontSize: 10.5 },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.72)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 20,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
  },
  modalHeader: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  closeBtn: { padding: 4 },
  modalTitle: { fontSize: 17, fontWeight: '800', textAlign: 'center', marginBottom: 8 },
  modalSub: { fontSize: 13, textAlign: 'center', lineHeight: 19, marginBottom: 18 },
  ctaBtn: {
    width: '100%',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  ctaText: { fontSize: 14, fontWeight: '800' },
});
