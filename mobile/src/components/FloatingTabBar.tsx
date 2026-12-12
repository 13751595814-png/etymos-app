import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { BarChart3, Camera, Compass, Sliders } from 'lucide-react-native';
import { FONTS, LAYOUT, SPRING, type ThemePalette } from '@/theme/tokens';
import { triggerLight } from '@/utils/haptics';

export type MainTab = 'learn' | 'snap' | 'stats' | 'profile';

const TABS: Array<{ key: MainTab; label: string; Icon: typeof Compass }> = [
  { key: 'learn', label: '闯关', Icon: Compass },
  { key: 'snap', label: '错题', Icon: Camera },
  { key: 'stats', label: '数据', Icon: BarChart3 },
  { key: 'profile', label: '配置', Icon: Sliders },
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
  const pillWidth = Math.min(345, Math.max(280, containerWidth - 48));
  const itemWidth = (pillWidth - 12) / TABS.length;
  const activeIdx = TABS.findIndex((t) => t.key === activeTab);

  const slideX = useSharedValue(activeIdx * itemWidth);
  const hideY = useSharedValue(hidden ? 120 : 0);
  const hideOpacity = useSharedValue(hidden ? 0 : 1);

  useEffect(() => {
    slideX.value = withSpring(activeIdx * itemWidth, SPRING.standard);
  }, [activeIdx, itemWidth]);

  useEffect(() => {
    hideY.value = withSpring(hidden ? 110 : 0, SPRING.soft);
    hideOpacity.value = withTiming(hidden ? 0 : 1, { duration: 220 });
  }, [hidden]);

  const containerAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: hideY.value }],
    opacity: hideOpacity.value,
  }));

  const indicatorAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: slideX.value }],
  }));

  const bottomPos = Math.max(LAYOUT.tabBarBottomOffset, bottomInset > 0 ? bottomInset - 6 : 24);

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
            borderRadius: LAYOUT.tabBarHeight / 2,
            borderColor: palette.borderSubtle,
            borderTopColor: palette.borderTopGlow,
            backgroundColor: Platform.OS === 'web' ? palette.bgGlass : 'transparent',
          },
        ]}
      >
        {Platform.OS !== 'web' && (
          <BlurView
            intensity={36}
            tint={palette.mode === 'obsidian' ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
          />
        )}
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: palette.bgGlass,
              opacity: Platform.OS === 'web' ? 0.92 : 0.72,
            },
          ]}
        />

        <View style={styles.innerRow}>
          <Animated.View
            style={[
              styles.activeCapsule,
              {
                width: itemWidth,
                backgroundColor:
                  palette.mode === 'obsidian'
                    ? 'rgba(99, 102, 241, 0.20)'
                    : 'rgba(79, 70, 229, 0.12)',
                borderColor: palette.borderActive,
              },
              indicatorAnim,
            ]}
          />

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
                style={[styles.tabBtn, { width: itemWidth }]}
              >
                <Icon
                  size={19}
                  strokeWidth={selected ? 2 : 1.65}
                  color={selected ? palette.accentPrimary : palette.textSecondary}
                />
                <Text
                  style={[
                    styles.tabLabel,
                    {
                      color: selected ? palette.textPrimary : palette.textSecondary,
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
    shadowOpacity: 0.42,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 14,
  },
  innerRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  activeCapsule: {
    position: 'absolute',
    left: 6,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  tabBtn: {
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    zIndex: 2,
  },
  tabLabel: {
    fontSize: 11,
    fontFamily: FONTS.sans,
  },
});
