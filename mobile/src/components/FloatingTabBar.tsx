import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { BarChart3, Camera, Compass, Sliders } from 'lucide-react-native';
import { FONTS, LAYOUT, SPRING, type ThemePalette } from '@/theme/tokens';
import { triggerLight } from '@/utils/haptics';

export type MainTab = 'learn' | 'snap' | 'stats' | 'profile';

const TABS: Array<{ key: MainTab; label: string; Icon: typeof Compass }> = [
  { key: 'learn', label: '闯关', Icon: Compass },
  { key: 'snap', label: '错题', Icon: Camera },
  { key: 'stats', label: '数据', Icon: BarChart3 },
  { key: 'profile', label: '设置', Icon: Sliders },
];

export function FloatingTabBar({
  activeTab,
  onSelect,
  hidden,
  palette,
  bottomInset,
  containerWidth,
}: {
  activeTab: MainTab;
  onSelect: (tab: MainTab) => void;
  hidden: boolean;
  palette: ThemePalette;
  bottomInset: number;
  containerWidth: number;
}) {
  const dockPad = 6;
  const pillWidth = Math.min(344, Math.max(280, containerWidth - 48));
  const itemWidth = (pillWidth - dockPad * 2) / TABS.length;
  const activeIdx = TABS.findIndex((t) => t.key === activeTab);

  const slideX = useSharedValue(activeIdx * itemWidth);
  const stretchX = useSharedValue(1);
  const hideY = useSharedValue(hidden ? 120 : 0);
  const hideOpacity = useSharedValue(hidden ? 0 : 1);
  const initialized = useSharedValue(false);

  useEffect(() => {
    const target = activeIdx * itemWidth;
    if (!initialized.value) {
      initialized.value = true;
      slideX.value = target;
      return;
    }
    slideX.value = withSpring(target, SPRING.liquid);
    stretchX.value = withSequence(
      withTiming(1.09, { duration: 100, easing: Easing.out(Easing.quad) }),
      withSpring(1, SPRING.liquid)
    );
  }, [activeIdx, itemWidth]);

  useEffect(() => {
    hideY.value = withSpring(hidden ? 110 : 0, SPRING.liquid);
    hideOpacity.value = withTiming(hidden ? 0 : 1, { duration: 220 });
  }, [hidden]);

  const containerAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: hideY.value }],
    opacity: hideOpacity.value,
  }));

  const indicatorAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.value }, { scaleX: stretchX.value }],
  }));

  const bottomPos = Math.max(LAYOUT.tabBarBottomOffset, bottomInset > 0 ? bottomInset - 6 : 24);
  const isDark = palette.mode === 'obsidian';
  const outerRadius = LAYOUT.tabBarHeight / 2; // 30
  const innerRadius = outerRadius - dockPad; // 24 (concentric)

  const webGlassBackdrop =
    Platform.OS === 'web'
      ? ({
          backdropFilter: 'blur(24px) saturate(180%)',
          WebkitBackdropFilter: 'blur(24px) saturate(180%)',
        } as object)
      : undefined;

  return (
    <Animated.View
      pointerEvents={hidden ? 'none' : 'box-none'}
      style={[styles.wrapper, { bottom: bottomPos }, containerAnim]}
    >
      <View
        style={[
          styles.pillOuter,
          {
            width: pillWidth,
            height: LAYOUT.tabBarHeight,
            borderRadius: outerRadius,
            borderColor: palette.borderSubtle,
            borderTopColor: palette.fresnelTop,
            borderBottomColor: isDark ? palette.fresnelBounce : palette.borderSubtle,
            backgroundColor: Platform.OS === 'web' ? palette.bgGlass : 'transparent',
          },
          webGlassBackdrop,
        ]}
      >
        {Platform.OS !== 'web' && (
          <BlurView
            intensity={46}
            tint={isDark ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        )}

        {/* Base glass tint veil */}
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: palette.bgGlass,
              opacity: Platform.OS === 'web' ? 0.84 : 0.68,
            },
          ]}
        />

        {/* Optical top specular sheen across dock crown */}
        {isDark && (
          <View pointerEvents="none" style={styles.topSheen}>
            <Svg width="100%" height={2}>
              <Defs>
                <LinearGradient id="dockSheen" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0" />
                  <Stop offset="0.25" stopColor="#FFFFFF" stopOpacity="0.22" />
                  <Stop offset="0.5" stopColor="#38BDF8" stopOpacity="0.34" />
                  <Stop offset="0.75" stopColor="#FFFFFF" stopOpacity="0.22" />
                  <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
                </LinearGradient>
              </Defs>
              <Rect x="0" y="0" width="100%" height={1.2} fill="url(#dockSheen)" />
            </Svg>
          </View>
        )}

        <View style={[styles.innerRow, { paddingHorizontal: dockPad }]}>
          {/* Sliding Liquid Glass Lens Capsule */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.activeCapsule,
              {
                left: dockPad,
                width: itemWidth,
                height: LAYOUT.tabBarHeight - dockPad * 2,
                borderRadius: innerRadius,
                backgroundColor: isDark
                  ? 'rgba(255, 255, 255, 0.09)'
                  : 'rgba(255, 255, 255, 0.92)',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0,0,0,0.06)',
                borderTopColor: palette.fresnelTop,
                borderBottomColor: isDark ? palette.fresnelBounce : 'rgba(0,0,0,0.05)',
              },
              indicatorAnim,
            ]}
          >
            {isDark && (
              <Svg width="100%" height="100%" style={StyleSheet.absoluteFill}>
                <Defs>
                  <LinearGradient id="lensGlow" x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.14" />
                    <Stop offset="0.55" stopColor="#38BDF8" stopOpacity="0.04" />
                    <Stop offset="1" stopColor="#38BDF8" stopOpacity="0.12" />
                  </LinearGradient>
                </Defs>
                <Rect
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  rx={innerRadius}
                  fill="url(#lensGlow)"
                />
              </Svg>
            )}
          </Animated.View>

          {TABS.map(({ key, label, Icon }) => {
            const selected = key === activeTab;
            return (
              <Pressable
                key={key}
                onPress={() => {
                  if (!selected) {
                    triggerLight();
                    onSelect(key);
                  }
                }}
                style={({ pressed }) => [
                  styles.tabBtn,
                  { width: itemWidth },
                  pressed && { transform: [{ scale: 0.94 }] },
                ]}
              >
                <Icon
                  size={18.5}
                  strokeWidth={selected ? 2.05 : 1.6}
                  color={selected ? palette.textPrimary : palette.textMuted}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    {
                      color: selected ? palette.textPrimary : palette.textMuted,
                      fontWeight: selected ? '600' : '500',
                    },
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 50,
  },
  pillOuter: {
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.45,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  topSheen: {
    position: 'absolute',
    top: 0,
    left: 22,
    right: 22,
    height: 2,
    zIndex: 4,
  },
  innerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeCapsule: {
    position: 'absolute',
    borderWidth: 1,
    overflow: 'hidden',
  },
  tabBtn: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    zIndex: 2,
  },
  tabLabel: {
    fontSize: 10.5,
    fontFamily: FONTS.sans,
    letterSpacing: 0.1,
  },
});
