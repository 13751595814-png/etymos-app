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
      {/* Collapsed Sticky Glass Pill when scrolled past Hero (>120pt) */}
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
              borderColor: palette.borderActive,
              backgroundColor: Platform.OS === 'web' ? palette.bgGlass : 'transparent',
            },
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
          paddingTop: topInset + 14,
          paddingHorizontal: LAYOUT.pagePaddingH,
          paddingBottom: 120,
          gap: 14,
        }}
      >
        {/* Brand Top Bar */}
        <View style={styles.brandRow}>
          <View>
            <Text style={[styles.brandEyebrow, { color: palette.accentSecondary }]}>
              ETYMOS · 3500 词
            </Text>
            <Text style={[styles.brandHeading, { color: palette.textPrimary }]}>词根星轨</Text>
          </View>
          <Pressable
            onPress={() => {
              triggerLight();
              onOpenAffixes();
            }}
            style={[
              styles.affixPill,
              { backgroundColor: palette.bgSurface1, borderColor: palette.borderSubtle },
            ]}
          >
            <Tag size={13} color={palette.accentPrimary} />
            <Text style={{ color: palette.textPrimary, fontSize: 12.5, fontWeight: '600' }}>
              词缀表 {affixes.length}
            </Text>
          </Pressable>
        </View>

        {/* Dynamic Hero Card: New/No-due users see direct Learn CTA; Returning users with due reviews see Review % Dashboard */}
        {!hasLockedReview && nextStudyTarget ? (
          <ObsidianCard palette={palette} active style={{ gap: 14, padding: 18 }}>
            <View style={styles.heroTopRow}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '600' }}>
                  今日学习 · {nextStudyTarget.unit.code}
                </Text>
                <Text style={{ color: palette.textPrimary, fontSize: 20, fontWeight: '700' }} numberOfLines={1}>
                  {nextStudyTarget.unit.title}
                </Text>
                <Text style={[styles.heroSubMono, { color: palette.textSecondary }]}>
                  今日新词 {dailySession.newLearnedToday} / {preferences.dailyNewTarget} · 约 5 min
                </Text>
              </View>
              <DualProgressRing
                size={54}
                outerPercent={Math.min(
                  100,
                  Math.round((dailySession.newLearnedToday / Math.max(1, preferences.dailyNewTarget)) * 100)
                )}
                innerPercent={0}
                palette={palette}
              />
            </View>

            <Pressable
              onPress={() => {
                triggerLight();
                onSelectUnitNode(nextStudyTarget.unit, nextStudyTarget.node);
              }}
              style={[
                styles.heroCta,
                { backgroundColor: palette.accentPrimary, justifyContent: 'center', height: 44, borderRadius: 14 },
              ]}
            >
              <Play size={14} color={palette.onAccentPrimary} fill={palette.onAccentPrimary} />
              <Text style={[styles.heroCtaTxt, { color: palette.onAccentPrimary, fontSize: 14 }]}>
                {dailySession.newLearnedToday > 0 ? '继续学习当前单元' : '开始学习本组单词'}
              </Text>
            </Pressable>
          </ObsidianCard>
        ) : (
          <ObsidianCard palette={palette} active style={{ gap: 14, padding: 18 }}>
            <View style={styles.heroTopRow}>
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ color: palette.textSecondary, fontSize: 12.5, fontWeight: '600' }}>
                    今日复习完成度
                  </Text>
                  {dailySession.bonusCount > 0 && (
                    <PillBadge
                      label={`+${dailySession.bonusCount} 额外巩固`}
                      color={palette.accentSecondary}
                      bgColor="rgba(45,212,191,0.14)"
                      mono
                    />
                  )}
                </View>
                <OdometerNumber
                  value={displayPct}
                  size={36}
                  color={
                    hasLockedReview && dailySession.percentage >= 100
                      ? palette.accentSecondary
                      : palette.textPrimary
                  }
                  reducedMotion={preferences.motionLevel === 'reduced'}
                />
                <Text style={[styles.heroSubMono, { color: palette.textSecondary }]}>
                  已复习 {dailySession.passedCount} / {dailySession.lockedTotal} 词 · 约 {estMin} min
                </Text>
              </View>

              <View style={{ alignItems: 'center', gap: 10 }}>
                <DualProgressRing
                  size={58}
                  outerPercent={displayPct}
                  innerPercent={hasLockedReview ? dailySession.firstPassRate : 0}
                  palette={palette}
                />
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
                      ? '再练薄弱词'
                      : dailySession.passedCount > 0
                      ? '继续复习'
                      : '开始复习'}
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* 3-Segment Anti-Frustration Progress Bar (4pt) */}
            <View style={{ gap: 6 }}>
              <View style={[styles.segTrack, { backgroundColor: palette.trackLocked }]}>
                <View style={{ width: cyanW, height: 4, backgroundColor: palette.accentSecondary }} />
                <View style={{ width: amberW, height: 4, backgroundColor: palette.warning }} />
              </View>
              <View style={styles.segLegend}>
                <Text style={[styles.legendItem, { color: palette.accentSecondary }]}>
                  已巩固 {dailySession.passedCount}
                </Text>
                <Text style={[styles.legendItem, { color: palette.warning }]}>
                  需要再练 {dailySession.relearningCount}
                </Text>
                <Text style={[styles.legendItem, { color: palette.textMuted }]}>
                  待复习 {dailySession.remainingCount}
                </Text>
              </View>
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
                backgroundColor: 'rgba(245, 158, 11, 0.10)',
                borderColor: 'rgba(245, 158, 11, 0.35)',
              },
            ]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Flame size={15} color={palette.warning} />
              <Text style={{ color: palette.warning, fontSize: 13, fontWeight: '600' }}>
                即将遗忘 · {decayCountTotal} 个词需要优先复习
              </Text>
            </View>
            <ChevronRight size={15} color={palette.warning} />
          </Pressable>
        )}

        {/* Quick Action Row: Confusable Lab + Root Index */}
        <View style={styles.quickRow}>
          <ObsidianCard
            palette={palette}
            onPress={() => {
              triggerLight();
              onOpenConfusable();
            }}
            style={styles.quickCard}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={[styles.quickIcon, { backgroundColor: 'rgba(99,102,241,0.16)' }]}>
                <Sparkles size={15} color={palette.accentPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
                  形近词实验室
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 11, fontFamily: FONTS.mono }}>
                  {confusables.length} 组易混词
                </Text>
              </View>
            </View>
          </ObsidianCard>

          <ObsidianCard
            palette={palette}
            onPress={() => {
              triggerLight();
              onOpenRootIndex();
            }}
            style={styles.quickCard}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={[styles.quickIcon, { backgroundColor: 'rgba(45,212,191,0.14)' }]}>
                <BookMarked size={15} color={palette.accentSecondary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
                  词根总览目录
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 11, fontFamily: FONTS.mono }}>
                  {units.length} 单元跳转
                </Text>
              </View>
            </View>
          </ObsidianCard>
        </View>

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
  },
  brandEyebrow: {
    fontFamily: FONTS.mono,
    fontSize: 10.5,
    fontWeight: '600',
    letterSpacing: 1,
  },
  brandHeading: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
  affixPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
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
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  heroCtaTxt: { color: '#FAFAFA', fontSize: 12.5, fontWeight: '600' },
  segTrack: {
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  segLegend: { flexDirection: 'row', justifyContent: 'space-between' },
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
  quickRow: { flexDirection: 'row', gap: 12 },
  quickCard: { flex: 1, padding: 12 },
  quickIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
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
