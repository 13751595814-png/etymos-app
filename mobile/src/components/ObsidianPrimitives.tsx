import React, { useEffect } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { FONTS, LAYOUT, SPRING, type ThemePalette } from '@/theme/tokens';

/**
 * Obsidian Bento Surface Card with subtle 1px border & top hairline specular highlight
 */
export function ObsidianCard({
  palette,
  children,
  style,
  active,
  sub,
  onPress,
}: {
  palette: ThemePalette;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  active?: boolean;
  sub?: boolean;
  onPress?: () => void;
}) {
  const baseStyle: ViewStyle = {
    backgroundColor: sub ? palette.bgSurfaceSub : palette.bgSurface1,
    borderRadius: sub ? LAYOUT.radiusSubCard : LAYOUT.radiusCard,
    borderWidth: 1,
    borderColor: active ? palette.borderActive : palette.borderSubtle,
    borderTopColor: active ? palette.borderActive : palette.borderTopGlow,
    padding: sub ? 12 : LAYOUT.cardPadding,
    overflow: 'hidden',
  };

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        style={({ pressed }) => [
          baseStyle,
          style,
          pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
        ]}
      >
        {children}
      </Pressable>
    );
  }

  return <View style={[baseStyle, style]}>{children}</View>;
}

/**
 * Subtle Film Grain overlay (1.8% opacity) to eliminate OLED dark-gray color banding
 */
export function FilmGrainOverlay({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: 0.018 }]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="grainWash" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.8" />
            <Stop offset="0.5" stopColor="#818CF8" stopOpacity="0.3" />
            <Stop offset="1" stopColor="#2DD4BF" stopOpacity="0.5" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#grainWash)" />
      </Svg>
    </View>
  );
}

/**
 * Vertical Odometer numeric transition for tabular-nums review percentage & combo counters
 */
export function OdometerNumber({
  value,
  suffix = '%',
  size = 36,
  color,
  reducedMotion = false,
}: {
  value: number;
  suffix?: string;
  size?: number;
  color: string;
  reducedMotion?: boolean;
}) {
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) return;
    translateY.value = 10;
    opacity.value = 0.25;
    translateY.value = withSpring(0, SPRING.standard);
    opacity.value = withTiming(1, { duration: 220 });
  }, [value, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View style={animStyle}>
      <Text
        style={{
          fontFamily: FONTS.mono,
          fontSize: size,
          fontWeight: '600',
          color,
          fontVariant: ['tabular-nums'],
          letterSpacing: -1,
        }}
      >
        {value}
        {suffix}
      </Text>
    </Animated.View>
  );
}

/**
 * Dual concentric luminous progress ring (outer = daily percentage, inner = first-pass rate)
 */
export function DualProgressRing({
  size = 58,
  outerPercent,
  innerPercent,
  palette,
}: {
  size?: number;
  outerPercent: number;
  innerPercent: number;
  palette: ThemePalette;
}) {
  const stroke = 4.5;
  const rOuter = (size - stroke) / 2;
  const rInner = rOuter - 7;
  const cOuter = 2 * Math.PI * rOuter;
  const cInner = 2 * Math.PI * rInner;
  const clampedOuter = Math.max(0, Math.min(100, outerPercent));
  const clampedInner = Math.max(0, Math.min(100, innerPercent));

  return (
    <Svg width={size} height={size}>
      <Defs>
        <LinearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={palette.accentPrimary} />
          <Stop offset="1" stopColor={palette.accentSecondary} />
        </LinearGradient>
      </Defs>
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={rOuter}
        stroke={palette.trackLocked}
        strokeWidth={stroke}
        fill="none"
      />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={rOuter}
        stroke="url(#ringGrad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={`${cOuter} ${cOuter}`}
        strokeDashoffset={cOuter * (1 - clampedOuter / 100)}
        fill="none"
        rotation="-90"
        origin={`${size / 2}, ${size / 2}`}
      />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={rInner}
        stroke={palette.trackLocked}
        strokeWidth={3}
        fill="none"
        opacity={0.65}
      />
      <Circle
        cx={size / 2}
        cy={size / 2}
        r={rInner}
        stroke={palette.accentSecondary}
        strokeWidth={3}
        strokeLinecap="round"
        strokeDasharray={`${cInner} ${cInner}`}
        strokeDashoffset={cInner * (1 - clampedInner / 100)}
        fill="none"
        opacity={0.7}
        rotation="-90"
        origin={`${size / 2}, ${size / 2}`}
      />
    </Svg>
  );
}

/**
 * Animated waveform bar indicator for word audio playback
 */
export function AudioWaveform({
  playing,
  color,
  bars = 5,
}: {
  playing: boolean;
  color: string;
  bars?: number;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2.5, height: 16 }}>
      {Array.from({ length: bars }).map((_, idx) => (
        <WaveBar key={idx} idx={idx} playing={playing} color={color} />
      ))}
    </View>
  );
}

function WaveBar({ idx, playing, color }: { idx: number; playing: boolean; color: string }) {
  const h = useSharedValue(4 + (idx % 3) * 3);

  useEffect(() => {
    if (playing) {
      h.value = withRepeat(
        withSequence(
          withTiming(14 - (idx % 2) * 3, {
            duration: 180 + idx * 45,
            easing: Easing.inOut(Easing.ease),
          }),
          withTiming(4, {
            duration: 180 + idx * 45,
            easing: Easing.inOut(Easing.ease),
          })
        ),
        -1,
        true
      );
    } else {
      h.value = withTiming(4 + (idx % 3) * 3, { duration: 200 });
    }
  }, [playing, idx]);

  const animStyle = useAnimatedStyle(() => ({
    height: h.value,
  }));

  return (
    <Animated.View
      style={[
        {
          width: 2.5,
          borderRadius: 2,
          backgroundColor: color,
        },
        animStyle,
      ]}
    />
  );
}

/**
 * Top 16pt Dynamic Island fade mask so scrolled content never clashes behind status bar
 */
export function TopDynamicIslandFade({
  palette,
  topOffset,
}: {
  palette: ThemePalette;
  topOffset: number;
}) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        height: topOffset + 16,
        zIndex: 30,
      }}
    >
      <View style={{ height: topOffset, backgroundColor: palette.bgCanvas }} />
      <Svg width="100%" height={16}>
        <Defs>
          <LinearGradient id="topFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={palette.bgCanvas} stopOpacity="1" />
            <Stop offset="1" stopColor={palette.bgCanvas} stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="16" fill="url(#topFade)" />
      </Svg>
    </View>
  );
}

/**
 * Pill badge with optional monospace font
 */
export function PillBadge({
  label,
  color,
  bgColor,
  borderColor,
  mono,
}: {
  label: string;
  color: string;
  bgColor: string;
  borderColor?: string;
  mono?: boolean;
}) {
  return (
    <View
      style={{
        paddingHorizontal: 9,
        paddingVertical: 4,
        borderRadius: 999,
        backgroundColor: bgColor,
        borderWidth: borderColor ? 1 : 0,
        borderColor,
      }}
    >
      <Text
        style={{
          color,
          fontSize: 11,
          fontWeight: '600',
          fontFamily: mono ? FONTS.mono : FONTS.sans,
          fontVariant: mono ? ['tabular-nums'] : undefined,
        }}
      >
        {label}
      </Text>
    </View>
  );
}

/**
 * Circular Reveal Overlay for Obsidian <-> Ink Paper theme switch
 */
export function CircularRevealOverlay({
  active,
  targetColor,
}: {
  active: boolean;
  targetColor: string;
}) {
  const scale = useSharedValue(0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (active) {
      scale.value = 0.05;
      opacity.value = 0.88;
      scale.value = withTiming(18, { duration: 420, easing: Easing.out(Easing.cubic) });
      opacity.value = withTiming(0, { duration: 460 });
    }
  }, [active]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  if (!active && Platform.OS !== 'web') return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.revealWrap]}>
      <Animated.View
        style={[
          styles.revealCircle,
          { backgroundColor: targetColor },
          animStyle,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  revealWrap: {
    zIndex: 999,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  revealCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
  },
});
