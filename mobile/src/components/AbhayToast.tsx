import React, { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function AbhayToast() {
  const insets = useSafeAreaInsets();
  const [visible, setVisible] = useState(true);
  const translateY = useSharedValue(-120);
  const opacity = useSharedValue(0);

  useEffect(() => {
    translateY.value = withDelay(
      2100,
      withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) })
    );
    opacity.value = withDelay(2100, withTiming(1, { duration: 350 }));

    const hideTimer = setTimeout(() => {
      translateY.value = withTiming(-120, { duration: 360 });
      opacity.value = withTiming(0, { duration: 320 });
      setTimeout(() => setVisible(false), 380);
    }, 6800);

    return () => clearTimeout(hideTimer);
  }, [translateY, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  if (!visible) return null;

  const openInsta = () => {
    Linking.openURL('https://www.instagram.com/abhaysinghthakur.py/').catch(() => {});
  };

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        styles.wrapper,
        { top: Math.max(12, insets.top + 8) },
        animStyle,
      ]}
    >
      <Pressable onPress={openInsta} style={styles.toast}>
        <View style={styles.heartBadge}>
          <Ionicons name="heart" size={16} color="#F43F5E" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.mainText}>Made with love by Abhay Raghav</Text>
          <View style={styles.instaRow}>
            <Ionicons name="logo-instagram" size={13} color="#F5C451" />
            <Text style={styles.instaText}>@abhaysinghthakur.py</Text>
          </View>
        </View>
        <Pressable
          onPress={() => setVisible(false)}
          hitSlop={10}
          style={{ padding: 4 }}
        >
          <Ionicons name="close" size={16} color="#9CB0A2" />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 16,
    right: 16,
    zIndex: 999,
    alignItems: 'center',
  },
  toast: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(13, 24, 18, 0.96)',
    borderWidth: 1.2,
    borderColor: '#F5C451',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 16,
  },
  heartBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(244, 63, 94, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mainText: {
    color: '#F3F7F4',
    fontSize: 13,
    fontWeight: '900',
  },
  instaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 2,
  },
  instaText: {
    color: '#F5C451',
    fontSize: 12,
    fontWeight: '800',
  },
});
