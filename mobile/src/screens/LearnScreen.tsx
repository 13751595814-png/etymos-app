import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { BlurView } from 'expo-blur';
import {
  BookMarked,
  ChevronRight,
  Flame,
  Play,
  Sparkles,
  Tag,
} from 'lucide-react-native';
import type { NodeType, RootUnit } from '@shared/types';
import { useApp } from '@/store/AppContext';
import { FONTS, LAYOUT } from '@/theme/tokens';
import {
  DualProgressRing,
  ObsidianCard,
  OdometerNumber,
  PillBadge,
  SpringPressable,
} from '@/components/ObsidianPrimitives';
import { SCurveUnitPath } from '@/components/SCurveUnitPath';
import { triggerLight } from '@/utils/haptics';

export function LearnScreen({
  containerWidth,
  topInset,
  onOpenReview,
  onOpenConfusable,
  onOpenRootIndex,
  onOpenAffixes,
  onSelectUnitNode,
  focusedUnitId,
}: {
  containerWidth: number;
  topInset: number;
  onOpenReview: () => void;
  onOpenConfusable: () => void;
  onOpenRootIndex: () => void;
  onOpenAffixes: () => void;
  onSelectUnitNode: (unit: RootUnit, node: NodeType) => void;
  focusedUnitId?: string | null;
}) {
  const {
    palette,
    units,
    dailySession,
    unitProgressMap,
    confusables,
    affixes,
    preferences,
  } = useApp();

  const [scrolledPastHero, setScrolledPastHero] = useState(false);
  const [visibleUnitCount, setVisibleUnitCount] = useState(8);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    if (y > 120 && !scrolledPastHero) setScrolledPastHero(true);
    else if (y <= 105 && scrolledPastHero) setScrolledPastHero(false);
  };

  const displayedUnits = useMemo(() => {
    if (focusedUnitId) {
      const idx = units.findIndex((u) => u.id === focusedUnitId);
      if (idx >= 0) {
        return units.slice(idx, idx + 8);
      }
    }
    return units.slice(0, visibleUnitCount);
  }, [units, visibleUnitCount, focusedUnitId]);

  const decayCountTotal = useMemo(
    () =>
      Object.values(unitProgressMap).reduce(
        (sum, u) => sum + (u.isDecayWarning ? u.dueWordsCount : 0),
        0
      ),
    [unitProgressMap]
  );

  const hasLockedReview = dailySession.lockedTotal > 0;
  const displayPct = hasLockedReview ? dailySession.percentage : 0;
  const total = Math.max(1, dailySession.lockedTotal);
  const cyanW = `${Math.min(100, (dailySession.passedCount / total) * 100)}%` as const;
  const amberW = `${Math.min(100, (dailySession.relearningCount / total) * 100)}%` as const;
  const estMin = dailySession.queue.length === 0 ? 0 : Math.max(1, Math.ceil(dailySession.queue.length * 0.25));

  const isUnitUnlocked = (unit: RootUnit): boolean => {
    const gIdx = units.findIndex((u) => u.id === unit.id);
    if (gIdx <= 0) return true;
    if ((unitProgressMap[unit.id]?.completedNodes.length ?? 0) > 0) return true;
    const prevUnit = units[gIdx - 1];
    return Boolean(prevUnit && unitProgressMap[prevUnit.id]?.completedNodes.includes('boss'));
  };

  const nextStudyTarget = useMemo<{ unit: RootUnit; node: NodeType } | null>(() => {
    const order: NodeType[] = ['intro', 'core', 'deep', 'phrase', 'boss'];
    for (const u of units) {
      const done = unitProgressMap[u.id]?.completedNodes ?? [];
      const missing = order.find((n) => !done.includes(n));
      if (missing) return { unit: u, node: missing };
    }
    return units[0] ? { unit: units[0], node: 'intro' } : null;
  }, [units, unitProgressMap]);

  return (
    <View style={{ flex: 1 }}>
      {/* Collapsed Liquid Glass Sticky Pill when scrolled past Hero (>120pt) */}
      {scrolledPastHero && (
        <Pressable
          onPress={() => {
            triggerLight();
            onOpenReview();
          }}
          style={[
            styles.stickyPill,
            {
              top: topInset + 6,
              borderColor: palette.borderSubtle,
              borderTopColor: palette.fresnelTop,
              borderBottomColor: palette.mode === 'obsidian' ? palette.fresnelBounce : palette.borderSubtle,
              backgroundColor: Platform.OS === 'web' ? palette.bgGlass : 'transparent',
            },
            Platform.OS === 'web'
              ? ({
                  backdropFilter: 'blur(22px) saturate(180%)',
                  WebkitBackdropFilter: 'blur(22px) saturate(180%)',
                } as object)
              : undefined,
          ]}
        >
          {Platform.OS !== 'web' && (
            <BlurView
              intensity={34}
              tint={palette.mode === 'obsidian' ? 'dark' : 'light'}
              style={StyleSheet.absoluteFill}
            />
          )}
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: palette.bgGlass, opacity: 0.85 },
            ]}
          />
          <View style={styles.stickyPillContent}>
            <DualProgressRing
              size={28}
              outerPercent={displayPct}
              innerPercent={hasLockedReview ? dailySession.firstPassRate : 0}
              palette={palette}
            />
            <Text style={[styles.stickyPct, { color: palette.textPrimary }]}>
              {displayPct}%
            </Text>
            <Text style={[styles.stickyInfo, { color: palette.textSecondary }]} numberOfLines={1}>
              今日复习 {dailySession.passedCount}/{dailySession.lockedTotal}
            </Text>
            <View style={[styles.stickyBtn, { backgroundColor: palette.accentPrimary }]}>
              <Text style={styles.stickyBtnTxt}>继续</Text>
            </View>
          </View>
        </Pressable>
      )}

      <ScrollView
        onScroll={handleScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: topInset + 12,
          paddingHorizontal: LAYOUT.pagePaddingH,
          paddingBottom: 140,
          gap: 12,
        }}
      >
        {/* Minimal Brand Top Bar */}
        <View style={styles.brandRow}>
          <Text style={[styles.brandHeading, { color: palette.textPrimary }]}>词根星轨</Text>
          <View style={styles.headerActions}>
            <Pressable
              onPress={() => {
                triggerLight();
                onOpenRootIndex();
              }}
              style={[
                styles.headerIconPill,
                { backgroundColor: palette.bgSurface1, borderColor: palette.borderSubtle },
              ]}
            >
              <BookMarked size={13} color={palette.textSecondary} />
              <Text style={{ color: palette.textSecondary, fontSize: 12, fontWeight: '500' }}>
                目录
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                triggerLight();
                onOpenAffixes();
              }}
              style={[
                styles.headerIconPill,
                { backgroundColor: palette.bgSurface1, borderColor: palette.borderSubtle },
              ]}
            >
              <Tag size={13} color={palette.textSecondary} />
              <Text style={{ color: palette.textSecondary, fontSize: 12, fontWeight: '500' }}>
                词缀
              </Text>
            </Pressable>
          </View>
        </View>

        {/* Compact Single-Focus Hero Card (Zero duplication with Unit 01 below) */}
        {!hasLockedReview && nextStudyTarget ? (
          <ObsidianCard palette={palette} style={{ paddingHorizontal: 16, paddingVertical: 14 }}>
            <View style={styles.heroCompactRow}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: palette.textMuted, fontSize: 11.5, fontWeight: '500' }}>
                  今日新词目标
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                  <Text style={[styles.heroMetric, { color: palette.textPrimary }]}>
                    {dailySession.newLearnedToday}
                    <Text style={{ color: palette.textMuted, fontSize: 15, fontWeight: '500' }}>
                      {' '}/ {preferences.dailyNewTarget}
                    </Text>
                  </Text>
                  <Text style={[styles.heroSubMono, { color: palette.textMuted }]}>
                    · 约 5 min
                  </Text>
                </View>
              </View>

              <SpringPressable
                onPress={() => {
                  triggerLight();
                  onSelectUnitNode(nextStudyTarget.unit, nextStudyTarget.node);
                }}
                style={[styles.heroCta, { backgroundColor: palette.accentPrimary }]}
              >
                <Play size={12} color={palette.onAccentPrimary} fill={palette.onAccentPrimary} />
                <Text style={[styles.heroCtaTxt, { color: palette.onAccentPrimary }]}>
                  {dailySession.newLearnedToday > 0 ? '继续学习' : '开始学习'}
                </Text>
              </SpringPressable>
            </View>
          </ObsidianCard>
        ) : (
          <ObsidianCard palette={palette} style={{ gap: 12, paddingHorizontal: 16, paddingVertical: 14 }}>
            <View style={styles.heroTopRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5, fontWeight: '500' }}>
                    今日复习
                  </Text>
                  {dailySession.bonusCount > 0 && (
                    <PillBadge
                      label={`+${dailySession.bonusCount} 巩固`}
                      color={palette.accentSecondary}
                      bgColor="rgba(45,212,191,0.12)"
                      mono
                    />
                  )}
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 10 }}>
                  <OdometerNumber
                    value={displayPct}
                    size={30}
                    color={
                      hasLockedReview && dailySession.percentage >= 100
                        ? palette.accentSecondary
                        : palette.textPrimary
                    }
                    reducedMotion={preferences.motionLevel === 'reduced'}
                  />
                  <Text style={[styles.heroSubMono, { color: palette.textMuted }]}>
                    {dailySession.passedCount}/{dailySession.lockedTotal} · {estMin}m
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() => {
                  triggerLight();
                  onOpenReview();
                }}
                style={[styles.heroCta, { backgroundColor: palette.accentPrimary }]}
              >
                <Play size={12} color={palette.onAccentPrimary} fill={palette.onAccentPrimary} />
                <Text style={[styles.heroCtaTxt, { color: palette.onAccentPrimary }]}>
                  {dailySession.percentage >= 100
                    ? '巩固薄弱'
                    : dailySession.passedCount > 0
                    ? '继续复习'
                    : '开始复习'}
                </Text>
              </Pressable>
            </View>

            {/* Slim 3pt Anti-Frustration Progress Bar */}
            <View style={{ gap: 5 }}>
              <View style={[styles.segTrack, { backgroundColor: palette.trackLocked }]}>
                <View style={{ width: cyanW, height: 3, backgroundColor: palette.accentSecondary }} />
                <View style={{ width: amberW, height: 3, backgroundColor: palette.warning }} />
              </View>
              <Text style={[styles.legendItem, { color: palette.textMuted }]}>
                已巩固 {dailySession.passedCount} · 再练 {dailySession.relearningCount} · 待复习 {dailySession.remainingCount}
              </Text>
            </View>
          </ObsidianCard>
        )}

        {/* Conditional Memory Decay Rescue Capsule */}
        {decayCountTotal > 0 && (
          <Pressable
            onPress={() => {
              triggerLight();
              onOpenReview();
            }}
            style={[
              styles.rescueCapsule,
              {
                backgroundColor: 'rgba(245, 158, 11, 0.08)',
                borderColor: 'rgba(245, 158, 11, 0.25)',
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Flame size={14} color={palette.warning} />
              <Text style={{ color: palette.warning, fontSize: 12.5, fontWeight: '500' }}>
                {decayCountTotal} 个词即将遗忘，建议优先巩固
              </Text>
            </View>
            <ChevronRight size={14} color={palette.warning} />
          </Pressable>
        )}

        {/* Slim Single-Row Confusable Lab Entry with 0.97 Tactile Detent */}
        <SpringPressable
          onPress={() => {
            triggerLight();
            onOpenConfusable();
          }}
          style={[
            styles.slimLabRow,
            {
              backgroundColor: palette.bgSurface1,
              borderColor: palette.borderSubtle,
              borderTopColor: palette.borderTopGlow,
            },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 9 }}>
            <Sparkles size={14} color={palette.accentSecondary} />
            <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '500' }}>
              形近词辨析实验室
            </Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ color: palette.textMuted, fontSize: 12, fontFamily: FONTS.mono }}>
              {confusables.length} 组
            </Text>
            <ChevronRight size={14} color={palette.textMuted} />
          </View>
        </SpringPressable>

        {/* S-Curve Root Star Track Path */}
        <View style={{ marginTop: 4 }}>
          {displayedUnits.map((unit) => (
            <SCurveUnitPath
              key={unit.id}
              unit={unit}
              progress={unitProgressMap[unit.id]}
              unlocked={isUnitUnlocked(unit)}
              palette={palette}
              width={containerWidth}
              reducedMotion={preferences.motionLevel === 'reduced'}
              onSelectNode={onSelectUnitNode}
            />
          ))}

          {units.length > visibleUnitCount && !focusedUnitId && (
            <Pressable
              onPress={() => {
                triggerLight();
                setVisibleUnitCount((c) => Math.min(units.length, c + 8));
              }}
              style={[
                styles.loadMoreBtn,
                { backgroundColor: palette.bgSurface1, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={{ color: palette.textSecondary, fontSize: 13, fontWeight: '600' }}>
                展开更多词根单元（已显示 {displayedUnits.length} / {units.length}）
              </Text>
            </Pressable>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  stickyPill: {
    position: 'absolute',
    left: 16,
    right: 16,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    overflow: 'hidden',
    zIndex: 40,
  },
  stickyPillContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 10,
  },
  stickyPct: { fontFamily: FONTS.mono, fontSize: 14, fontWeight: '700' },
  stickyInfo: { flex: 1, fontSize: 12 },
  stickyBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  stickyBtnTxt: { color: '#FAFAFA', fontSize: 11.5, fontWeight: '600' },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  brandHeading: { fontSize: 23, fontWeight: '700', letterSpacing: -0.5 },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  heroCompactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroMetric: {
    fontFamily: FONTS.mono,
    fontSize: 24,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  heroSubMono: { fontFamily: FONTS.mono, fontSize: 12 },
  heroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    height: 38,
    borderRadius: 999,
  },
  heroCtaTxt: { color: '#FAFAFA', fontSize: 13, fontWeight: '600' },
  segTrack: {
    height: 3,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  legendItem: { fontSize: 11, fontFamily: FONTS.mono },
  rescueCapsule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
  },
  slimLabRow: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  loadMoreBtn: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
});
