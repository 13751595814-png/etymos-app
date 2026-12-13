import React, { useEffect, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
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
 * Tactile 0.97 damped spring press wrapper (Dinggao-inspired physical detent)
 */
export function SpringPressable({
  onPress,
  style,
  children,
  detentScale = 0.97,
  disabled,
}: {
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  detentScale?: number;
  disabled?: boolean;
}) {
  const scale = useSharedValue(1);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => {
        scale.value = withSpring(detentScale, SPRING.detent);
      }}
      onPressOut={() => {
        scale.value = withSpring(1, SPRING.liquid);
      }}
    >
      <Animated.View style={[style, animStyle]}>{children}</Animated.View>
    </Pressable>
  );
}

/**
 * Subtle optical specular sheen along the top 1px edge of Obsidian glass surfaces
 */
export function SpecularTopRim({
  palette,
  accentTint = false,
}: {
  palette: ThemePalette;
  accentTint?: boolean;
}) {
  if (palette.mode !== 'obsidian') return null;
  return (
    <View pointerEvents="none" style={styles.specularRimWrap}>
      <Svg width="100%" height={2}>
        <Defs>
          <LinearGradient id={accentTint ? 'specRimSky' : 'specRimW'} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
            <Stop offset="0.22" stopColor="#FFFFFF" stopOpacity="0.16" />
            <Stop offset="0.5" stopColor={accentTint ? '#38BDF8' : '#FFFFFF'} stopOpacity={accentTint ? '0.32' : '0.24'} />
            <Stop offset="0.78" stopColor="#FFFFFF" stopOpacity="0.16" />
            <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height={1.2} fill={accentTint ? 'url(#specRimSky)' : 'url(#specRimW)'} />
      </Svg>
    </View>
  );
}

/**
 * Obsidian Surface Card with calibrated +3.5% elevation, concentric radii,
 * optical top specular rim, and 0.97 tactile detent spring when pressable.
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
      <SpringPressable onPress={onPress} style={[baseStyle, style]} detentScale={0.975}>
        {!sub && <SpecularTopRim palette={palette} accentTint={Boolean(active)} />}
        {children}
      </SpringPressable>
    );
  }

  return (
    <View style={[baseStyle, style]}>
      {!sub && <SpecularTopRim palette={palette} accentTint={Boolean(active)} />}
      {children}
    </View>
  );
}

/**
 * Liquid Glass Segmented Capsule (native Reanimated port of Dinggao Segmented Capsule):
 * Damped 240ms liquid slide + micro-stretch during transit + dual-direction Fresnel rim
 */
export function LiquidSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  palette,
  height = 38,
}: {
  options: Array<{ key: T; label: string; dotColor?: string }>;
  value: T;
  onChange: (next: T) => void;
  palette: ThemePalette;
  height?: number;
}) {
  const [trackW, setTrackW] = useState(0);
  const pad = 3;
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.key === value)
  );
  const innerW = Math.max(0, trackW - pad * 2);
  const segW = options.length > 0 ? innerW / options.length : 0;

  const translateX = useSharedValue(0);
  const stretchX = useSharedValue(1);
  const hasMeasured = useSharedValue(false);

  useEffect(() => {
    if (segW <= 0) return;
    const target = activeIdx * segW;
    if (!hasMeasured.value) {
      hasMeasured.value = true;
      translateX.value = target;
      return;
    }
    translateX.value = withSpring(target, SPRING.liquid);
    stretchX.value = withSequence(
      withTiming(1.06, { duration: 95, easing: Easing.out(Easing.quad) }),
      withSpring(1, SPRING.liquid)
    );
  }, [activeIdx, segW]);

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.value }, { scaleX: stretchX.value }],
  }));

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (Math.abs(w - trackW) > 0.5) setTrackW(w);
  };

  const outerRadius = 13;
  const innerRadius = outerRadius - pad; // Concentric: 13 - 3 = 10

  return (
    <View
      onLayout={handleLayout}
      style={[
        styles.liquidSegTrack,
        {
          height,
          padding: pad,
          borderRadius: outerRadius,
          backgroundColor: palette.mode === 'obsidian' ? '#0D0E14' : palette.bgSurfaceSub,
          borderColor: palette.borderSubtle,
        },
      ]}
    >
      {segW > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.liquidSegThumb,
            {
              width: segW,
              height: height - pad * 2 - 2,
              left: pad,
              top: pad,
              borderRadius: innerRadius,
              backgroundColor:
                palette.mode === 'obsidian'
                  ? 'rgba(255, 255, 255, 0.085)'
                  : '#FFFFFF',
              borderColor: palette.borderSubtle,
              borderTopColor: palette.fresnelTop,
              borderBottomColor: palette.fresnelBounce,
            },
            thumbStyle,
          ]}
        >
          {palette.mode === 'obsidian' && (
            <View
              pointerEvents="none"
              style={[
                StyleSheet.absoluteFill,
                {
                  borderRadius: innerRadius,
                  backgroundColor: 'rgba(56, 189, 248, 0.05)',
                },
              ]}
            />
          )}
        </Animated.View>
      )}

      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <Pressable
            key={opt.key}
            onPress={() => {
              if (!active) onChange(opt.key);
            }}
            style={styles.liquidSegBtn}
          >
            {opt.dotColor ? (
              <View
                style={{
                  width: 5,
                  height: 5,
                  borderRadius: 2.5,
                  backgroundColor: opt.dotColor,
                }}
              />
            ) : null}
            <Text
              numberOfLines={1}
              style={{
                color: active ? palette.textPrimary : palette.textMuted,
                fontSize: 12,
                fontWeight: active ? '600' : '500',
              }}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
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
  specularRimWrap: {
    position: 'absolute',
    top: 0,
    left: 14,
    right: 14,
    height: 2,
    zIndex: 4,
  },
  liquidSegTrack: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    position: 'relative',
    overflow: 'hidden',
  },
  liquidSegThumb: {
    position: 'absolute',
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
  liquidSegBtn: {
    flex: 1,
    height: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    zIndex: 2,
  },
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
