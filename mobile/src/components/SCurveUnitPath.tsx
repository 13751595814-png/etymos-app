import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import {
  BookOpen,
  Check,
  Crown,
  Flame,
  Layers,
  Link2,
  Lock,
  Sparkles,
} from 'lucide-react-native';
import type {
  NodeType,
  NodeVisualState,
  RootUnit,
  UnitProgressSummary,
} from '@shared/types';
import { FONTS, LAYOUT, SPRING, type ThemePalette } from '@/theme/tokens';
import { triggerError, triggerLight } from '@/utils/haptics';

const NODE_META: Array<{
  type: NodeType;
  label: string;
  sub: string;
  Icon: typeof BookOpen;
  xRatio: number; // horizontal position ratio on S-curve
}> = [
  { type: 'intro', label: '词根起源', sub: '意象锚点', Icon: Sparkles, xRatio: 0.5 },
  { type: 'core', label: '基础高频族', sub: 'Core Words', Icon: BookOpen, xRatio: 0.74 },
  { type: 'deep', label: '进阶引申族', sub: 'Deep Roots', Icon: Layers, xRatio: 0.28 },
  { type: 'phrase', label: '高频短语', sub: 'Collocations', Icon: Link2, xRatio: 0.72 },
  { type: 'boss', label: '词族试炼', sub: 'Boss Quiz', Icon: Crown, xRatio: 0.5 },
];

const NODE_STEP_Y = 96;
const NODE_DIAMETER = 64;

export function SCurveUnitPath({
  unit,
  progress,
  unlocked,
  palette,
  width,
  reducedMotion,
  onSelectNode,
}: {
  unit: RootUnit;
  progress?: UnitProgressSummary;
  unlocked: boolean;
  palette: ThemePalette;
  width: number;
  reducedMotion: boolean;
  onSelectNode: (unit: RootUnit, node: NodeType) => void;
}) {
  const completed = progress?.completedNodes ?? [];
  const totalHeight = NODE_META.length * NODE_STEP_Y + 32;
  const usableW = Math.max(280, width - LAYOUT.pagePaddingH * 2);

  const getVisualState = (idx: number, type: NodeType): NodeVisualState => {
    if (!unlocked) return 'locked';
    if (completed.includes(type)) {
      if (progress?.isDecayWarning && (type === 'core' || type === 'boss')) {
        return 'decay_warning';
      }
      return 'completed';
    }
    const prevDone = idx === 0 || completed.includes(NODE_META[idx - 1].type);
    return prevDone ? 'active' : 'locked';
  };

  const points = NODE_META.map((m, idx) => ({
    x: usableW * m.xRatio,
    y: 44 + idx * NODE_STEP_Y,
    meta: m,
    state: getVisualState(idx, m.type),
  }));

  const unitDoneRatio = Math.round((completed.length / 5) * 100);

  return (
    <View style={styles.unitSection}>
      {/* Sticky-styled Unit Header Card */}
      <View
        style={[
          styles.unitHeader,
          {
            backgroundColor: palette.bgSurface1,
            borderColor: progress?.isDecayWarning ? palette.warning : palette.borderSubtle,
            borderTopColor: palette.borderTopGlow,
          },
        ]}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <View style={styles.unitTagRow}>
            <Text
              style={[
                styles.unitBadge,
                {
                  color: unit.kind === 'root' ? palette.accentSecondary : palette.warning,
                  backgroundColor:
                    unit.kind === 'root'
                      ? 'rgba(45, 212, 191, 0.12)'
                      : 'rgba(245, 158, 11, 0.12)',
                },
              ]}
            >
              {unit.kind === 'root' ? '词根家族' : '古英语主题'}
            </Text>
            <Text style={[styles.unitOrigin, { color: palette.textMuted }]} numberOfLines={1}>
              {unit.originLanguage}
            </Text>
          </View>
          <Text style={[styles.unitTitle, { color: palette.textPrimary }]} numberOfLines={1}>
            {unit.title}
          </Text>
        </View>

        <View style={styles.unitRightMeta}>
          <Text style={[styles.unitPct, { color: palette.textPrimary }]}>{unitDoneRatio}%</Text>
          <View style={[styles.unitMiniBarTrack, { backgroundColor: palette.trackLocked }]}>
            <View
              style={[
                styles.unitMiniBarFill,
                {
                  width: `${unitDoneRatio}%`,
                  backgroundColor: progress?.isDecayWarning
                    ? palette.warning
                    : palette.accentSecondary,
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Luminous S-Curve Star Track */}
      <View style={{ height: totalHeight, width: usableW, alignSelf: 'center' }}>
        <Svg width={usableW} height={totalHeight} style={StyleSheet.absoluteFill}>
          <Defs>
            <LinearGradient id={`grad-${unit.id}`} x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor={palette.accentPrimary} />
              <Stop offset="1" stopColor={palette.accentSecondary} />
            </LinearGradient>
          </Defs>
          {points.slice(0, -1).map((pt, i) => {
            const next = points[i + 1];
            const midY = (pt.y + next.y) / 2;
            const d = `M ${pt.x} ${pt.y} C ${pt.x} ${midY}, ${next.x} ${midY}, ${next.x} ${next.y}`;
            const segCompleted =
              pt.state === 'completed' || pt.state === 'decay_warning';

            return (
              <React.Fragment key={`${unit.id}-seg-${i}`}>
                {segCompleted && (
                  <Path
                    d={d}
                    stroke={palette.accentGlow}
                    strokeWidth={8}
                    fill="none"
                    strokeLinecap="round"
                    opacity={0.4}
                  />
                )}
                <Path
                  d={d}
                  stroke={segCompleted ? `url(#grad-${unit.id})` : palette.trackLocked}
                  strokeWidth={3}
                  strokeDasharray={segCompleted ? undefined : '6 6'}
                  strokeLinecap="round"
                  fill="none"
                />
              </React.Fragment>
            );
          })}
        </Svg>

        {points.map((pt) => (
          <StarTrackNode
            key={`${unit.id}-${pt.meta.type}`}
            x={pt.x}
            y={pt.y}
            label={pt.meta.label}
            sub={pt.meta.sub}
            Icon={pt.meta.Icon}
            state={pt.state}
            decayCount={pt.state === 'decay_warning' ? progress?.dueWordsCount ?? 4 : 0}
            palette={palette}
            reducedMotion={reducedMotion}
            onPress={() => onSelectNode(unit, pt.meta.type)}
          />
        ))}
      </View>
    </View>
  );
}

function StarTrackNode({
  x,
  y,
  label,
  sub,
  Icon,
  state,
  decayCount,
  palette,
  reducedMotion,
  onPress,
}: {
  x: number;
  y: number;
  label: string;
  sub: string;
  Icon: typeof BookOpen;
  state: NodeVisualState;
  decayCount: number;
  palette: ThemePalette;
  reducedMotion: boolean;
  onPress: () => void;
}) {
  const pulse = useSharedValue(1);
  const floatY = useSharedValue(0);
  const shakeX = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) return;
    if (state === 'active' || state === 'decay_warning') {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.16, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
          withTiming(1.0, { duration: 1100, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
    }
    if (state === 'active') {
      floatY.value = withRepeat(
        withSequence(
          withTiming(-4, { duration: 950, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 950, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );
    }
  }, [state, reducedMotion]);

  const haloAnim = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  const floatAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY.value }],
  }));

  const shakeAnim = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.value }],
  }));

  const handlePress = () => {
    if (state === 'locked') {
      triggerError();
      shakeX.value = withSequence(
        withTiming(-7, { duration: 55 }),
        withTiming(7, { duration: 55 }),
        withTiming(-4, { duration: 55 }),
        withSpring(0, SPRING.errorBounce)
      );
      return;
    }
    triggerLight();
    onPress();
  };

  const borderColor =
    state === 'active'
      ? palette.accentPrimary
      : state === 'decay_warning'
      ? palette.warning
      : state === 'completed'
      ? palette.accentSecondary
      : palette.borderSubtle;

  const iconColor =
    state === 'locked'
      ? palette.textMuted
      : state === 'decay_warning'
      ? palette.warning
      : state === 'completed'
      ? palette.accentSecondary
      : palette.textPrimary;

  const labelOnLeft = x > 180;

  return (
    <Animated.View
      style={[
        styles.nodeAnchor,
        {
          left: x - NODE_DIAMETER / 2,
          top: y - NODE_DIAMETER / 2,
        },
        shakeAnim,
      ]}
    >
      {/* Pulse halo for Active or Decay Warning */}
      {(state === 'active' || state === 'decay_warning') && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.haloRing,
            {
              borderColor: state === 'decay_warning' ? palette.warning : palette.accentPrimary,
              borderStyle: state === 'decay_warning' ? 'dashed' : 'solid',
              backgroundColor:
                state === 'decay_warning'
                  ? 'rgba(245, 158, 11, 0.10)'
                  : 'rgba(99, 102, 241, 0.14)',
            },
            haloAnim,
          ]}
        />
      )}

      {/* Floating START pill above Active node */}
      {state === 'active' && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.startPill,
            {
              backgroundColor: palette.accentPrimary,
              borderColor: palette.borderTopGlow,
            },
            floatAnim,
          ]}
        >
          <Text style={styles.startText}>START</Text>
        </Animated.View>
      )}

      {/* Decay numeric pill badge */}
      {state === 'decay_warning' && decayCount > 0 && (
        <View style={[styles.decayBadge, { backgroundColor: palette.warning }]}>
          <Flame size={10} color="#09090B" strokeWidth={2.2} />
          <Text style={styles.decayText}>{decayCount}</Text>
        </View>
      )}

      {/* Completed tiny check badge */}
      {state === 'completed' && (
        <View style={[styles.checkBadge, { backgroundColor: palette.accentSecondary }]}>
          <Check size={11} color="#09090B" strokeWidth={2.6} />
        </View>
      )}

      <Pressable
        onPress={handlePress}
        style={({ pressed }) => [
          styles.disc,
          {
            backgroundColor: state === 'locked' ? palette.bgSurface1 : palette.bgSurface2,
            borderColor,
            opacity: state === 'locked' ? 0.52 : 1,
          },
          pressed && state !== 'locked' && { transform: [{ scale: 0.94 }] },
        ]}
      >
        {state === 'locked' ? (
          <Lock size={20} color={palette.textMuted} strokeWidth={1.65} />
        ) : (
          <Icon size={22} color={iconColor} strokeWidth={1.75} />
        )}
      </Pressable>

      {/* Node side caption */}
      <View
        pointerEvents="none"
        style={[
          styles.captionBox,
          labelOnLeft ? { right: NODE_DIAMETER + 12, alignItems: 'flex-end' } : { left: NODE_DIAMETER + 12, alignItems: 'flex-start' },
        ]}
      >
        <Text
          style={[
            styles.captionTitle,
            { color: state === 'locked' ? palette.textMuted : palette.textPrimary },
          ]}
          numberOfLines={1}
        >
          {label}
        </Text>
        <Text style={[styles.captionSub, { color: palette.textMuted }]} numberOfLines={1}>
          {state === 'decay_warning' ? `待修复 · ${decayCount} 词` : sub}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  unitSection: {
    marginBottom: 22,
  },
  unitHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 14,
    gap: 10,
  },
  unitTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  unitBadge: {
    fontSize: 10,
    fontWeight: '600',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  unitOrigin: {
    fontSize: 11,
    fontFamily: FONTS.mono,
    flexShrink: 1,
  },
  unitTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  unitRightMeta: {
    alignItems: 'flex-end',
    gap: 5,
    width: 60,
  },
  unitPct: {
    fontSize: 12,
    fontFamily: FONTS.mono,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  unitMiniBarTrack: {
    width: 56,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  unitMiniBarFill: {
    height: 4,
    borderRadius: 2,
  },
  nodeAnchor: {
    position: 'absolute',
    width: NODE_DIAMETER,
    height: NODE_DIAMETER,
    alignItems: 'center',
    justifyContent: 'center',
  },
  haloRing: {
    position: 'absolute',
    width: NODE_DIAMETER + 18,
    height: NODE_DIAMETER + 18,
    borderRadius: (NODE_DIAMETER + 18) / 2,
    borderWidth: 1.5,
  },
  disc: {
    width: NODE_DIAMETER,
    height: NODE_DIAMETER,
    borderRadius: NODE_DIAMETER / 2,
    borderWidth: 1.75,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  startPill: {
    position: 'absolute',
    top: -28,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1,
    zIndex: 10,
  },
  startText: {
    color: '#FAFAFA',
    fontSize: 10,
    fontFamily: FONTS.mono,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  decayBadge: {
    position: 'absolute',
    top: -4,
    right: -6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    zIndex: 10,
  },
  decayText: {
    color: '#09090B',
    fontSize: 10,
    fontFamily: FONTS.mono,
    fontWeight: '700',
  },
  checkBadge: {
    position: 'absolute',
    bottom: -2,
    right: -2,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  captionBox: {
    position: 'absolute',
    width: 112,
    top: 16,
  },
  captionTitle: {
    fontSize: 13,
    fontWeight: '600',
  },
  captionSub: {
    fontSize: 11,
    marginTop: 2,
  },
});
