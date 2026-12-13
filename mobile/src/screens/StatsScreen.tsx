import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Polygon,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import {
  AlertCircle,
  Flame,
  SlidersHorizontal,
  Sparkles,
  TrendingUp,
} from 'lucide-react-native';
import { useApp } from '@/store/AppContext';
import { FONTS, LAYOUT } from '@/theme/tokens';
import { ObsidianCard, PillBadge } from '@/components/ObsidianPrimitives';
import { triggerLight, triggerSelection, triggerSuccess } from '@/utils/haptics';

export function StatsScreen({
  topInset,
  containerWidth,
  onQuickReviewWord,
}: {
  topInset: number;
  containerWidth: number;
  onQuickReviewWord: (wordId: string) => void;
}) {
  const { palette, stats, smoothFutureReviewLoad } = useApp();

  const [selectedHeatIdx, setSelectedHeatIdx] = useState<number>(stats.heatmap.length - 1);
  const [selectedCurveIdx, setSelectedCurveIdx] = useState<number>(stats.retentionCurve.length - 1);
  const [smoothNotice, setSmoothNotice] = useState<string | null>(null);

  const selectedHeat = stats.heatmap[selectedHeatIdx] ?? stats.heatmap[stats.heatmap.length - 1];
  const selectedCurve =
    stats.retentionCurve[selectedCurveIdx] ??
    stats.retentionCurve[stats.retentionCurve.length - 1];

  const chartW = Math.max(260, containerWidth - LAYOUT.pagePaddingH * 2 - 32);
  const chartH = 112;

  // Build smooth Bezier retention area path
  const maxVal = Math.max(
    10,
    ...stats.retentionCurve.map((p) => p.mastered + p.fading)
  );
  const curvePts = stats.retentionCurve.map((p, idx) => {
    const x = (idx / Math.max(1, stats.retentionCurve.length - 1)) * chartW;
    const y = chartH - 12 - (p.mastered / maxVal) * (chartH - 24);
    return { x, y, point: p };
  });

  const linePath = curvePts.reduce((acc, pt, i) => {
    if (i === 0) return `M ${pt.x} ${pt.y}`;
    const prev = curvePts[i - 1];
    const cx = (prev.x + pt.x) / 2;
    return `${acc} C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`;
  }, '');
  const areaPath =
    curvePts.length > 0
      ? `${linePath} L ${curvePts[curvePts.length - 1].x} ${chartH} L ${curvePts[0].x} ${chartH} Z`
      : '';

  const maxForecast = Math.max(45, ...stats.forecast7Days.map((d) => d.dueCount));
  const hasOverload = stats.forecast7Days.some((d) => d.isOverloaded);

  // 5-axis radar polygon coordinates
  const radarAxes = [
    { label: '词汇量', val: stats.radar.vocabulary },
    { label: '短语', val: stats.radar.phrases },
    { label: '形近辨析', val: stats.radar.confusables },
    { label: '错题攻克', val: stats.radar.snapMastery },
    { label: '反应速度', val: stats.radar.responseSpeed },
  ];
  const radarCenter = 70;
  const radarRadius = 46;
  const radarPolyPoints = radarAxes
    .map((a, idx) => {
      const ang = (idx / 5) * Math.PI * 2 - Math.PI / 2;
      const r = (Math.max(15, Math.min(100, a.val)) / 100) * radarRadius;
      return `${radarCenter + Math.cos(ang) * r},${radarCenter + Math.sin(ang) * r}`;
    })
    .join(' ');

  const ringProgress = (curr: number, target: number) =>
    Math.min(1, Math.max(0.05, curr / Math.max(1, target)));

  const handleSmoothLoad = () => {
    triggerSuccess();
    const moved = smoothFutureReviewLoad();
    setSmoothNotice(
      moved > 0
        ? `已将 ${moved} 个非紧急到期词前后错峰分摊，降低高峰日负载`
        : '未来 7 天复习负载已处于平滑区间'
    );
    setTimeout(() => setSmoothNotice(null), 3200);
  };

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        paddingTop: topInset + 14,
        paddingHorizontal: LAYOUT.pagePaddingH,
        paddingBottom: 120,
        gap: LAYOUT.bentoGap,
      }}
    >
      {/* Top Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.eyebrow, { color: palette.accentSecondary }]}>
            STATS · BENTO ANALYTICS
          </Text>
          <Text style={[styles.heading, { color: palette.textPrimary }]}>记忆数据看板</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <PillBadge
            label={`连续 ${stats.streakDays} 天`}
            color={palette.accentSecondary}
            bgColor="rgba(45,212,191,0.14)"
            mono
          />
          <PillBadge
            label={`累计 ${stats.totalMastered} 词`}
            color={palette.accentPrimary}
            bgColor="rgba(99,102,241,0.14)"
            mono
          />
        </View>
      </View>

      {/* BENTO 1 (2x1): Annual Study Heatmap */}
      <ObsidianCard palette={palette} style={{ gap: 10 }}>
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>学习热力图（近 12 周）</Text>
          {selectedHeat && (
            <Text style={[styles.monoSub, { color: palette.accentSecondary }]}>
              {selectedHeat.date} · {selectedHeat.count} 词 · {selectedHeat.minutes} min
            </Text>
          )}
        </View>

        <View style={styles.heatGrid}>
          {stats.heatmap.map((cell, idx) => {
            const alphas = [0.06, 0.24, 0.48, 0.72, 0.96];
            const isSel = idx === selectedHeatIdx;
            return (
              <Pressable
                key={cell.date}
                onPress={() => {
                  triggerSelection();
                  setSelectedHeatIdx(idx);
                }}
                style={[
                  styles.heatCell,
                  {
                    backgroundColor:
                      cell.level === 0
                        ? palette.trackLocked
                        : `rgba(45, 212, 191, ${alphas[cell.level]})`,
                    borderWidth: isSel ? 1.5 : 0,
                    borderColor: palette.textPrimary,
                  },
                ]}
              />
            );
          })}
        </View>
      </ObsidianCard>

      {/* BENTO 2 (2x1): Memory Retention & Vocabulary Curve (Scrubbable) */}
      <ObsidianCard palette={palette} style={{ gap: 10 }}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TrendingUp size={15} color={palette.accentPrimary} />
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              记忆保持率与词汇曲线
            </Text>
          </View>
          {selectedCurve && (
            <PillBadge
              label={`${selectedCurve.retentionRate}% 保持`}
              color={palette.accentSecondary}
              bgColor="rgba(45,212,191,0.14)"
              mono
            />
          )}
        </View>

        {selectedCurve && (
          <View style={styles.curveMetaRow}>
            <Text style={[styles.monoTiny, { color: palette.textMuted }]}>{selectedCurve.date}</Text>
            <Text style={[styles.monoTiny, { color: palette.accentSecondary }]}>
              已掌握 {selectedCurve.mastered}
            </Text>
            <Text style={[styles.monoTiny, { color: palette.warning }]}>
              遗忘边缘 {selectedCurve.fading}
            </Text>
            <Text style={[styles.monoTiny, { color: palette.accentPrimary }]}>
              新学 {selectedCurve.newLearned}
            </Text>
          </View>
        )}

        <View>
          <Svg width={chartW} height={chartH}>
            <Defs>
              <LinearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={palette.accentPrimary} stopOpacity="0.42" />
                <Stop offset="1" stopColor={palette.accentPrimary} stopOpacity="0.02" />
              </LinearGradient>
            </Defs>
            {areaPath ? <Path d={areaPath} fill="url(#areaGrad)" /> : null}
            {linePath ? (
              <Path d={linePath} stroke={palette.accentPrimary} strokeWidth={2.2} fill="none" />
            ) : null}
            {curvePts[selectedCurveIdx] && (
              <>
                <Line
                  x1={curvePts[selectedCurveIdx].x}
                  y1={6}
                  x2={curvePts[selectedCurveIdx].x}
                  y2={chartH}
                  stroke={palette.accentSecondary}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                />
                <Circle
                  cx={curvePts[selectedCurveIdx].x}
                  cy={curvePts[selectedCurveIdx].y}
                  r={4.5}
                  fill={palette.accentSecondary}
                  stroke={palette.bgSurface1}
                  strokeWidth={2}
                />
              </>
            )}
          </Svg>
          {/* Touch scrub row */}
          <View style={styles.scrubRow}>
            {stats.retentionCurve.map((pt, i) => (
              <Pressable
                key={pt.date}
                onPress={() => {
                  triggerSelection();
                  setSelectedCurveIdx(i);
                }}
                style={{ flex: 1, height: 22, alignItems: 'center', justifyContent: 'center' }}
              >
                <View
                  style={{
                    width: i === selectedCurveIdx ? 10 : 4,
                    height: 3,
                    borderRadius: 2,
                    backgroundColor:
                      i === selectedCurveIdx ? palette.accentSecondary : palette.trackLocked,
                  }}
                />
              </Pressable>
            ))}
          </View>
        </View>
      </ObsidianCard>

      {/* BENTO 3 & 4 (1x1 + 1x1): Today 3-Rings + Last 7 Days Review Rate */}
      <View style={styles.twoColRow}>
        {/* Today 3 Concentric Rings */}
        <ObsidianCard palette={palette} style={styles.halfCard}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>今日目标三环</Text>
          <View style={{ alignItems: 'center', marginVertical: 4 }}>
            <Svg width={116} height={116}>
              {[
                {
                  r: 48,
                  color: palette.accentPrimary,
                  p: ringProgress(stats.todayRings.newWords.current, stats.todayRings.newWords.target),
                },
                {
                  r: 36,
                  color: palette.accentSecondary,
                  p: ringProgress(stats.todayRings.review.current, stats.todayRings.review.target),
                },
                {
                  r: 24,
                  color: palette.warning,
                  p: ringProgress(stats.todayRings.snapRedo.current, stats.todayRings.snapRedo.target),
                },
              ].map((ring, idx) => {
                const c = 2 * Math.PI * ring.r;
                return (
                  <React.Fragment key={idx}>
                    <Circle
                      cx={58}
                      cy={58}
                      r={ring.r}
                      stroke={palette.trackLocked}
                      strokeWidth={7}
                      fill="none"
                    />
                    <Circle
                      cx={58}
                      cy={58}
                      r={ring.r}
                      stroke={ring.color}
                      strokeWidth={7}
                      strokeLinecap="round"
                      strokeDasharray={`${c} ${c}`}
                      strokeDashoffset={c * (1 - ring.p)}
                      fill="none"
                      rotation="-90"
                      origin="58, 58"
                    />
                  </React.Fragment>
                );
              })}
            </Svg>
          </View>
          <View style={{ gap: 2 }}>
            <Text style={[styles.monoTiny, { color: palette.accentPrimary }]}>
              新词 {stats.todayRings.newWords.current}/{stats.todayRings.newWords.target}
            </Text>
            <Text style={[styles.monoTiny, { color: palette.accentSecondary }]}>
              复习 {stats.todayRings.review.current}/{stats.todayRings.review.target}
            </Text>
            <Text style={[styles.monoTiny, { color: palette.warning }]}>
              错题 {stats.todayRings.snapRedo.current}/{stats.todayRings.snapRedo.target}
            </Text>
          </View>
        </ObsidianCard>

        {/* Last 7 Days Review Completion Bars */}
        <ObsidianCard palette={palette} style={styles.halfCard}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>近 7 日复习率</Text>
          <View style={styles.sevenBarWrap}>
            {stats.last7DaysRates.map((d) => (
              <View key={d.date} style={styles.sevenBarCol}>
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: d.completed100 ? palette.accentSecondary : 'transparent',
                    marginBottom: 4,
                  }}
                />
                <View style={[styles.barTrack, { backgroundColor: palette.trackLocked }]}>
                  <View
                    style={[
                      styles.barFill,
                      {
                        height: `${Math.max(8, d.percentage)}%`,
                        backgroundColor: d.completed100
                          ? palette.accentSecondary
                          : palette.textMuted,
                      },
                    ]}
                  />
                </View>
                <Text style={[styles.barLabel, { color: palette.textMuted }]}>{d.label}</Text>
              </View>
            ))}
          </View>
          <Text style={[styles.monoTiny, { color: palette.textSecondary }]}>
            青点 = 达成 100% 满环
          </Text>
        </ObsidianCard>
      </View>

      {/* BENTO 5 & Summary (1x1 Radar + 1x1 Mastery Highlights) */}
      <View style={styles.twoColRow}>
        <ObsidianCard palette={palette} style={styles.halfCard}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>五维能力雷达</Text>
          {stats.radar.vocabulary === 0 &&
          stats.radar.phrases === 0 &&
          stats.radar.confusables === 0 &&
          stats.radar.snapMastery === 0 &&
          stats.radar.responseSpeed === 0 ? (
            <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', paddingVertical: 28 }}>
              <Text style={{ color: palette.textMuted, fontSize: 12.5, textAlign: 'center', lineHeight: 19 }}>
                暂无数据{'\n'}完成首次学习后自动生成能力画像
              </Text>
            </View>
          ) : (
            <View style={{ alignItems: 'center' }}>
            <Svg width={140} height={140}>
              {[0.35, 0.68, 1].map((ratio, rIdx) => {
                const pts = radarAxes
                  .map((_, i) => {
                    const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
                    return `${radarCenter + Math.cos(ang) * radarRadius * ratio},${
                      radarCenter + Math.sin(ang) * radarRadius * ratio
                    }`;
                  })
                  .join(' ');
                return (
                  <Polygon
                    key={rIdx}
                    points={pts}
                    fill="none"
                    stroke={palette.trackLocked}
                    strokeWidth={1}
                  />
                );
              })}
              <Polygon
                points={radarPolyPoints}
                fill="rgba(99, 102, 241, 0.28)"
                stroke={palette.accentPrimary}
                strokeWidth={1.8}
              />
              {radarAxes.map((a, i) => {
                const ang = (i / 5) * Math.PI * 2 - Math.PI / 2;
                const lx = radarCenter + Math.cos(ang) * (radarRadius + 15);
                const ly = radarCenter + Math.sin(ang) * (radarRadius + 13);
                return (
                  <SvgText
                    key={a.label}
                    x={lx}
                    y={ly + 3}
                    fill={palette.textSecondary}
                    fontSize="9"
                    textAnchor="middle"
                  >
                    {a.label}
                  </SvgText>
                );
              })}
            </Svg>
            </View>
          )}
        </ObsidianCard>

        <ObsidianCard palette={palette} style={[styles.halfCard, { justifyContent: 'space-between' }]}>
          <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>核心指标速览</Text>
          <View style={{ gap: 10 }}>
            <View>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>词汇量指数</Text>
              <Text style={[styles.bigStat, { color: palette.textPrimary }]}>
                {stats.radar.vocabulary}
                <Text style={{ fontSize: 12, color: palette.textMuted }}> /100</Text>
              </Text>
            </View>
            <View>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>形近词抗混淆</Text>
              <Text style={[styles.bigStat, { color: palette.accentSecondary }]}>
                {stats.radar.confusables}%
              </Text>
            </View>
            <View>
              <Text style={{ color: palette.textMuted, fontSize: 11 }}>反应敏捷度</Text>
              <Text style={[styles.bigStat, { color: palette.accentPrimary }]}>
                {stats.radar.responseSpeed}
              </Text>
            </View>
          </View>
        </ObsidianCard>
      </View>

      {/* BENTO 6 (2x1): Next 7 Days Review Load Forecast + Smooth Load Button */}
      <ObsidianCard palette={palette} style={{ gap: 12 }}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <SlidersHorizontal size={15} color={hasOverload ? palette.warning : palette.accentSecondary} />
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
              未来 7 天复习负载预测
            </Text>
          </View>
          <Pressable
            onPress={handleSmoothLoad}
            style={[
              styles.smoothBtn,
              {
                backgroundColor: hasOverload
                  ? 'rgba(245, 158, 11, 0.16)'
                  : 'rgba(45, 212, 191, 0.14)',
                borderColor: hasOverload ? palette.warning : palette.accentSecondary,
              },
            ]}
          >
            <Sparkles size={12} color={hasOverload ? palette.warning : palette.accentSecondary} />
            <Text
              style={{
                color: hasOverload ? palette.warning : palette.accentSecondary,
                fontSize: 11.5,
                fontWeight: '600',
              }}
            >
              平滑分摊
            </Text>
          </Pressable>
        </View>

        <View style={styles.forecastRow}>
          {stats.forecast7Days.map((day) => {
            const pctH = Math.max(14, Math.min(100, (day.dueCount / maxForecast) * 100));
            return (
              <View key={day.date} style={styles.forecastCol}>
                <Text
                  style={[
                    styles.monoTiny,
                    { color: day.isOverloaded ? palette.warning : palette.textSecondary },
                  ]}
                >
                  {day.dueCount}
                </Text>
                <View style={[styles.forecastTrack, { backgroundColor: palette.trackLocked }]}>
                  <View
                    style={{
                      width: '100%',
                      height: `${pctH}%`,
                      borderRadius: 6,
                      backgroundColor: day.isOverloaded
                        ? palette.warning
                        : palette.accentPrimary,
                    }}
                  />
                </View>
                <Text style={[styles.barLabel, { color: palette.textMuted }]}>{day.label}</Text>
              </View>
            );
          })}
        </View>

        {smoothNotice && (
          <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '600' }}>
            {smoothNotice}
          </Text>
        )}
      </ObsidianCard>

      {/* BENTO 7 (2x1): High-Frequency Forget Blacklist */}
      <ObsidianCard palette={palette} style={{ gap: 10 }}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Flame size={15} color={palette.danger} />
            <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>高频遗忘黑名单</Text>
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 11 }}>点击即刻速记</Text>
        </View>

        {stats.blacklist.length === 0 ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 }}>
            <AlertCircle size={14} color={palette.textMuted} />
            <Text style={{ color: palette.textMuted, fontSize: 12.5 }}>
              暂无反复遗忘词条，继续保持极佳记忆保持率。
            </Text>
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {stats.blacklist.map((item) => (
              <Pressable
                key={item.wordId}
                onPress={() => {
                  triggerLight();
                  onQuickReviewWord(item.wordId);
                }}
                style={[
                  styles.blackCard,
                  { backgroundColor: palette.bgSurfaceSub, borderColor: 'rgba(244,63,94,0.32)' },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: palette.textPrimary, fontSize: 15, fontWeight: '700' }}>
                    {item.spelling}
                  </Text>
                  <Text style={{ color: palette.danger, fontFamily: FONTS.mono, fontSize: 11, fontWeight: '700' }}>
                    ×{item.lapses}
                  </Text>
                </View>
                <Text style={{ color: palette.textSecondary, fontSize: 12 }} numberOfLines={1}>
                  {item.shortMeaning}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </ObsidianCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { fontFamily: FONTS.mono, fontSize: 10.5, fontWeight: '600', letterSpacing: 1 },
  heading: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardTitle: { fontSize: 14, fontWeight: '600' },
  monoSub: { fontFamily: FONTS.mono, fontSize: 11, fontWeight: '600' },
  monoTiny: { fontFamily: FONTS.mono, fontSize: 11 },
  heatGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
  },
  heatCell: {
    width: 12,
    height: 12,
    borderRadius: 3.5,
  },
  curveMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  scrubRow: {
    flexDirection: 'row',
    marginTop: 2,
  },
  twoColRow: {
    flexDirection: 'row',
    gap: LAYOUT.bentoGap,
  },
  halfCard: {
    flex: 1,
    gap: 8,
  },
  sevenBarWrap: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 112,
    paddingTop: 4,
  },
  sevenBarCol: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  barTrack: {
    width: 10,
    height: 76,
    borderRadius: 5,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  barFill: {
    width: '100%',
    borderRadius: 5,
  },
  barLabel: {
    fontSize: 10,
    fontFamily: FONTS.mono,
  },
  bigStat: {
    fontSize: 24,
    fontFamily: FONTS.mono,
    fontWeight: '700',
  },
  smoothBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  forecastRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    height: 98,
    gap: 8,
  },
  forecastCol: {
    flex: 1,
    alignItems: 'center',
    gap: 5,
  },
  forecastTrack: {
    width: '72%',
    height: 62,
    borderRadius: 6,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  blackCard: {
    width: 132,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 6,
  },
});
