import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

interface EvaluationBarProps {
  evalCp: number;
  mateIn?: number | null;
  flipped?: boolean;
  height: number;
}

export function EvaluationBar({ evalCp, mateIn = null, flipped = false, height }: EvaluationBarProps) {
  // White advantage fraction [0.05..0.95]
  const rawPct =
    mateIn !== null && mateIn !== undefined
      ? mateIn > 0
        ? 0.96
        : 0.04
      : Math.max(0.05, Math.min(0.95, 0.5 + 0.45 * Math.tanh(evalCp / 420)));

  const whiteFraction = useSharedValue(rawPct);

  useEffect(() => {
    whiteFraction.value = withSpring(rawPct, { damping: 16, stiffness: 130 });
  }, [rawPct, whiteFraction]);

  const whiteBarStyle = useAnimatedStyle(() => ({
    height: `${whiteFraction.value * 100}%`,
  }));

  const label =
    mateIn !== null && mateIn !== undefined
      ? mateIn === 0
        ? 'M'
        : `M${Math.abs(mateIn)}`
      : `${evalCp >= 0 ? '+' : ''}${(evalCp / 100).toFixed(1)}`;

  const whiteWinning = mateIn !== null ? mateIn >= 0 : evalCp >= 0;

  return (
    <View style={[styles.container, { height }]}>
      <View
        style={[
          styles.track,
          { flexDirection: flipped ? 'column' : 'column-reverse' },
        ]}
      >
        <Animated.View style={[styles.whiteFill, whiteBarStyle]} />
      </View>
      <View
        style={[
          styles.labelBox,
          whiteWinning ? styles.labelBottom : styles.labelTop,
        ]}
      >
        <Text
          numberOfLines={1}
          style={[
            styles.labelText,
            { color: whiteWinning ? '#111827' : '#F9FAFB' },
          ]}
        >
          {label}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: 24,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#1E2420',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    position: 'relative',
  },
  track: {
    flex: 1,
    width: '100%',
  },
  whiteFill: {
    width: '100%',
    backgroundColor: '#F3F4EF',
  },
  labelBox: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingVertical: 3,
  },
  labelTop: { top: 2 },
  labelBottom: { bottom: 2 },
  labelText: {
    fontSize: 8.5,
    fontWeight: '800',
  },
});
