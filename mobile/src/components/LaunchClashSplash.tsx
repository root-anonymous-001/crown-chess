import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { ChessPieceSvg } from './ChessPieceSvg';

const SPARK_ANGLES = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];

function ClashSpark({
  angleDeg,
  progress,
}: {
  angleDeg: number;
  progress: { value: number };
}) {
  const rad = (angleDeg * Math.PI) / 180;
  const style = useAnimatedStyle(() => ({
    opacity: progress.value > 0 ? Math.max(0, 1 - progress.value * 1.1) : 0,
    transform: [
      { translateX: Math.cos(rad) * 95 * progress.value },
      { translateY: Math.sin(rad) * 95 * progress.value },
      { scale: 1.15 - progress.value * 0.65 },
    ],
  }));

  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          width: 8,
          height: 8,
          borderRadius: 4,
          backgroundColor: angleDeg % 72 === 0 ? '#F5C451' : '#22D3EE',
        },
        style,
      ]}
    />
  );
}

/**
 * Full-screen animated chess clash intro on every app launch:
 * White King and Black King charge together -> shockwave impact -> Black King topples over -> White King stands victorious.
 */
export function LaunchClashSplash() {
  const [visible, setVisible] = useState(true);

  const containerOpacity = useSharedValue(1);
  const whiteX = useSharedValue(-150);
  const whiteRot = useSharedValue(12);
  const whiteScale = useSharedValue(1);

  const blackX = useSharedValue(150);
  const blackY = useSharedValue(0);
  const blackRot = useSharedValue(-12);

  const impactProgress = useSharedValue(0);
  const titleOpacity = useSharedValue(0);
  const titleY = useSharedValue(18);

  useEffect(() => {
    // Phase 1: Charge toward center (0 -> 460ms)
    whiteX.value = withTiming(-20, { duration: 440, easing: Easing.in(Easing.cubic) });
    blackX.value = withTiming(20, { duration: 440, easing: Easing.in(Easing.cubic) });

    // Phase 2: Clash impact + shockwave + Black King topple! (450ms)
    const impactTimer = setTimeout(() => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    }, 450);

    impactProgress.value = withDelay(
      440,
      withTiming(1, { duration: 680, easing: Easing.out(Easing.cubic) })
    );

    whiteX.value = withDelay(
      440,
      withSequence(
        withTiming(-34, { duration: 120 }),
        withSpring(-12, { damping: 10, stiffness: 160 })
      )
    );
    whiteRot.value = withDelay(440, withSpring(0, { damping: 10, stiffness: 150 }));
    whiteScale.value = withDelay(450, withSpring(1.12, { damping: 9, stiffness: 170 }));

    blackX.value = withDelay(440, withSpring(42, { damping: 11, stiffness: 120 }));
    blackY.value = withDelay(460, withSpring(24, { damping: 10, stiffness: 130 }));
    blackRot.value = withDelay(450, withSpring(86, { damping: 8, stiffness: 115 }));

    // Phase 3: Brand + attribution reveal
    titleOpacity.value = withDelay(560, withTiming(1, { duration: 360 }));
    titleY.value = withDelay(560, withSpring(0, { damping: 14, stiffness: 140 }));

    // Phase 4: Fade out smoothly at 2.1s
    const fadeTimer = setTimeout(() => {
      containerOpacity.value = withTiming(0, { duration: 360 });
      setTimeout(() => setVisible(false), 380);
    }, 2050);

    return () => {
      clearTimeout(impactTimer);
      clearTimeout(fadeTimer);
    };
  }, [
    blackRot,
    blackX,
    blackY,
    containerOpacity,
    impactProgress,
    titleOpacity,
    titleY,
    whiteRot,
    whiteScale,
    whiteX,
  ]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
  }));

  const whiteStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: whiteX.value },
      { rotateZ: `${whiteRot.value}deg` },
      { scale: whiteScale.value },
    ],
  }));

  const blackStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: blackX.value },
      { translateY: blackY.value },
      { rotateZ: `${blackRot.value}deg` },
      { scale: 1 },
    ],
  }));

  const shockwaveStyle = useAnimatedStyle(() => ({
    opacity: impactProgress.value > 0 ? Math.max(0, 1 - impactProgress.value) : 0,
    transform: [{ scale: 0.3 + impactProgress.value * 2.1 }],
  }));

  const brandStyle = useAnimatedStyle(() => ({
    opacity: titleOpacity.value,
    transform: [{ translateY: titleY.value }],
  }));

  if (!visible) return null;

  return (
    <Animated.View style={[styles.backdrop, containerStyle]}>
      <Pressable
        style={styles.fullPress}
        onPress={() => {
          containerOpacity.value = withTiming(0, { duration: 220 });
          setTimeout(() => setVisible(false), 240);
        }}
      >
        <LinearGradient
          colors={['#06130D', '#0D2118', '#07110C']}
          style={styles.gradient}
        >
          <View style={styles.arenaStage}>
            {/* Impact Shockwave Ring + Golden Sparks */}
            <Animated.View style={[styles.shockRing, shockwaveStyle]} />
            <View style={styles.sparkCenter} pointerEvents="none">
              {SPARK_ANGLES.map((deg) => (
                <ClashSpark key={deg} angleDeg={deg} progress={impactProgress} />
              ))}
            </View>

            {/* Clashing Pieces */}
            <View style={styles.piecesRow}>
              <Animated.View style={[styles.pieceWrap, whiteStyle]}>
                <ChessPieceSvg type="k" color="w" size={112} styleId="pure_wood" is3D />
              </Animated.View>
              <Animated.View style={[styles.pieceWrap, blackStyle]}>
                <ChessPieceSvg type="k" color="b" size={108} styleId="pure_wood" is3D />
              </Animated.View>
            </View>

            {/* 3D Royal Slab Pedestal */}
            <View style={styles.pedestal} />
          </View>

          <Animated.View style={[styles.brandBlock, brandStyle]}>
            <Text style={styles.titleText}>CrownChess</Text>
            <Text style={styles.subText}>CHECKMATE IN STYLE • 3000 ELO ENGINE</Text>
          </Animated.View>
        </LinearGradient>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    zIndex: 1200,
    elevation: 40,
  },
  fullPress: {
    flex: 1,
  },
  gradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  arenaStage: {
    width: 280,
    height: 185,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  shockRing: {
    position: 'absolute',
    bottom: 42,
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 3.5,
    borderColor: '#F5C451',
    backgroundColor: 'rgba(245, 196, 81, 0.16)',
  },
  sparkCenter: {
    position: 'absolute',
    bottom: 84,
    alignItems: 'center',
    justifyContent: 'center',
  },
  piecesRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginBottom: -10,
    zIndex: 4,
  },
  pieceWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  pedestal: {
    width: 240,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#253319',
    borderWidth: 1.5,
    borderColor: '#D4AF37',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.65,
    shadowRadius: 14,
  },
  brandBlock: {
    alignItems: 'center',
    marginTop: 26,
  },
  titleText: {
    color: '#F5C451',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 1,
  },
  subText: {
    color: '#94B0A0',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 2,
    marginTop: 6,
  },
});
