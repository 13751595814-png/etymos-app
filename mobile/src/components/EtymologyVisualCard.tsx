import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from 'react-native-svg';
import type { RootUnit, WordEntry } from '@shared/types';
import { FONTS, type ThemePalette } from '@/theme/tokens';
import { ObsidianCard, PillBadge } from '@/components/ObsidianPrimitives';
import {
  PrefixDirectionGlyph,
  resolveRootGlyph,
  VectorGlyph,
} from '@/components/EtymologyGlyphs';

/**
 * 全量词根简易矢量图解模块（沿用 hydrogen 蓝图三段式设计语言）
 * - 纯本地 react-native-svg 矢量渲染，零 AI 生图模型依赖，100% 离线 @3x 高清
 * - 覆盖全部 120 个核心词根意象图元 + 全部常用前缀方向箭头 + 40 个古英语主题图标
 */
export function EtymologyVisualCard({
  word,
  unit,
  palette,
}: {
  word: WordEntry;
  unit?: RootUnit;
  palette: ThemePalette;
}) {
  const key = word.spelling.toLowerCase();
  const isHydrogen = key === 'hydrogen';
  const hasRootSplit = word.morphemes.some((m) => m.role === 'root');

  return (
    <ObsidianCard palette={palette} sub style={{ gap: 10 }}>
      <View style={styles.headerRow}>
        <Text style={[styles.label, { color: palette.accentSecondary }]}>
          图解词根 · 简易意象图
        </Text>
        <PillBadge
          label={
            isHydrogen
              ? '手绘分子图解'
              : hasRootSplit
              ? '词根矢量意象'
              : '场景意象图'
          }
          color={hasRootSplit || isHydrogen ? palette.accentSecondary : palette.warning}
          bgColor={
            hasRootSplit || isHydrogen
              ? 'rgba(45, 212, 191, 0.14)'
              : 'rgba(245, 158, 11, 0.14)'
          }
          mono
        />
      </View>

      <View
        style={[
          styles.canvasBox,
          {
            backgroundColor: palette.mode === 'obsidian' ? '#0D0E13' : '#F1F2F6',
            borderColor: palette.borderSubtle,
          },
        ]}
      >
        {isHydrogen ? (
          <HydrogenDiagram palette={palette} />
        ) : (
          <UniversalBlueprintDiagram word={word} unit={unit} palette={palette} />
        )}
      </View>

      <Text style={[styles.caption, { color: palette.textSecondary }]}>
        {isHydrogen
          ? 'hydro-（水）+ -gen（产生）→ 燃烧后能“产生水”的气体 → 氢（H₂）'
          : word.evolutionChain}
      </Text>
    </ObsidianCard>
  );
}

/**
 * 标杆样板图：hydrogen = hydro-(水) + -gen(产生) → 氢 (H₂ + O → H₂O)
 */
function HydrogenDiagram({ palette }: { palette: ThemePalette }) {
  const isDark = palette.mode === 'obsidian';
  const cardFill = isDark ? '#151720' : '#FFFFFF';
  const strokeSub = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
  const gridDot = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
  const cyan = palette.accentSecondary;
  const indigo = palette.morphemePrefix;
  const textMain = palette.textPrimary;
  const textSub = palette.textSecondary;

  return (
    <Svg width="100%" height={164} viewBox="0 0 320 164">
      <Defs>
        <LinearGradient id="flowArrowGrad" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={cyan} />
          <Stop offset="1" stopColor={indigo} />
        </LinearGradient>
      </Defs>

      {[20, 60, 100, 140, 180, 220, 260, 300].map((gx) =>
        [20, 56, 92, 128].map((gy) => (
          <Circle key={`${gx}-${gy}`} cx={gx} cy={gy} r={1} fill={gridDot} />
        ))
      )}

      {/* BLOCK 1: hydro- (Water droplet) */}
      <G>
        <Rect x={10} y={18} width={80} height={110} rx={14} fill={cardFill} stroke={cyan} strokeOpacity={0.48} strokeWidth={1.2} />
        <VectorGlyph kind="drop" cx={50} cy={56} color={cyan} accent={indigo} />
        <SvgText x={50} y={100} fill={cyan} fontSize="12" fontWeight="bold" textAnchor="middle">
          hydro-
        </SvgText>
        <SvgText x={50} y={116} fill={textSub} fontSize="10" textAnchor="middle">
          水 (hydōr)
        </SvgText>
      </G>

      <SvgText x={100} y={77} fill={textSub} fontSize="15" fontWeight="bold" textAnchor="middle">
        +
      </SvgText>

      {/* BLOCK 2: -gen (Generate / Birth spark) */}
      <G>
        <Rect x={110} y={18} width={80} height={110} rx={14} fill={cardFill} stroke={indigo} strokeOpacity={0.48} strokeWidth={1.2} />
        <VectorGlyph kind="genesis" cx={150} cy={56} color={indigo} accent={cyan} />
        <SvgText x={150} y={100} fill={indigo} fontSize="12" fontWeight="bold" textAnchor="middle">
          -gen
        </SvgText>
        <SvgText x={150} y={116} fill={textSub} fontSize="10" textAnchor="middle">
          产生 (genēs)
        </SvgText>
      </G>

      {/* ARROW */}
      <G>
        <Line x1={194} y1={72} x2={216} y2={72} stroke="url(#flowArrowGrad)" strokeWidth={2} strokeLinecap="round" />
        <Path d="M 212 67 L 218 72 L 212 77" stroke={cyan} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <SvgText x={206} y={60} fill={palette.warning} fontSize="8.5" textAnchor="middle">
          生水
        </SvgText>
      </G>

      {/* BLOCK 3: H2O Molecule -> Hydrogen */}
      <G>
        <Rect x={222} y={18} width={88} height={110} rx={14} fill={cardFill} stroke={strokeSub} strokeWidth={1.2} />
        <Line x1={266} y1={48} x2={246} y2={70} stroke={cyan} strokeWidth={2} strokeOpacity={0.8} />
        <Line x1={266} y1={48} x2={286} y2={70} stroke={cyan} strokeWidth={2} strokeOpacity={0.8} />
        <Circle cx={266} cy={48} r={12} fill="rgba(99, 102, 241, 0.22)" stroke={indigo} strokeWidth={1.8} />
        <SvgText x={266} y={52} fill={textMain} fontSize="10" fontWeight="bold" textAnchor="middle">O</SvgText>
        <Circle cx={246} cy={70} r={10} fill="rgba(45, 212, 191, 0.26)" stroke={cyan} strokeWidth={1.8} />
        <SvgText x={246} y={73.5} fill={cyan} fontSize="9.5" fontWeight="bold" textAnchor="middle">H</SvgText>
        <Circle cx={286} cy={70} r={10} fill="rgba(45, 212, 191, 0.26)" stroke={cyan} strokeWidth={1.8} />
        <SvgText x={286} y={73.5} fill={cyan} fontSize="9.5" fontWeight="bold" textAnchor="middle">H</SvgText>
        <SvgText x={266} y={100} fill={textMain} fontSize="12" fontWeight="bold" textAnchor="middle">hydrogen</SvgText>
        <SvgText x={266} y={116} fill={cyan} fontSize="10" fontWeight="bold" textAnchor="middle">氢 · 生水之气</SvgText>
      </G>

      <Rect x={10} y={136} width={300} height={20} rx={6} fill={isDark ? 'rgba(45, 212, 191, 0.08)' : 'rgba(13, 148, 136, 0.08)'} />
      <SvgText x={160} y={149.5} fill={textSub} fontSize="9.5" textAnchor="middle">
        2 H₂ + O₂ → 2 H₂O  |  词根直译：生水之素 = 氢
      </SvgText>
    </Svg>
  );
}

/**
 * 全量 120 核心词根 + 前缀方向 + 40 古英语主题 — 统一 hydrogen 蓝图风格三段图解
 */
function UniversalBlueprintDiagram({
  word,
  unit,
  palette,
}: {
  word: WordEntry;
  unit?: RootUnit;
  palette: ThemePalette;
}) {
  const isDark = palette.mode === 'obsidian';
  const cardFill = isDark ? '#151720' : '#FFFFFF';
  const strokeSub = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
  const gridDot = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
  const cyan = palette.accentSecondary;
  const indigo = palette.morphemePrefix;
  const amber = palette.warning;
  const textMain = palette.textPrimary;
  const textSub = palette.textSecondary;

  const rootGlyph = resolveRootGlyph(unit?.id, unit?.code ?? word.spelling);
  const prefixPart = word.morphemes.find((m) => m.role === 'prefix');
  const rootPart = word.morphemes.find((m) => m.role === 'root');
  const suffixPart = word.morphemes.find((m) => m.role === 'suffix');
  const isMultiPart = Boolean(rootPart && (prefixPart || suffixPart));

  // Case A: Genuine multi-part root word -> Hydrogen 3-block blueprint ([Prefix/Root] + [Root/Suffix] -> [Target Word])
  if (isMultiPart && rootPart) {
    const leftIsPrefix = Boolean(prefixPart);
    const leftText = leftIsPrefix ? prefixPart!.text : rootPart.text;
    const leftSub = (leftIsPrefix ? prefixPart!.meaning : rootPart.meaning).slice(0, 7);
    const midText = leftIsPrefix ? rootPart.text : suffixPart!.text;
    const midSub = (leftIsPrefix ? rootPart.meaning : suffixPart!.meaning).slice(0, 7);
    const formulaLine = `${word.morphemeSummary} → ${word.shortMeaning}`.slice(0, 38);

    return (
      <Svg width="100%" height={164} viewBox="0 0 320 164">
        <Defs>
          <LinearGradient id="uniArrow" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={indigo} />
            <Stop offset="1" stopColor={cyan} />
          </LinearGradient>
        </Defs>

        {[20, 60, 100, 140, 180, 220, 260, 300].map((gx) =>
          [20, 56, 92, 128].map((gy) => (
            <Circle key={`${gx}-${gy}`} cx={gx} cy={gy} r={1} fill={gridDot} />
          ))
        )}

        {/* BLOCK 1: Prefix Direction OR Root Imagery */}
        <G>
          <Rect
            x={10}
            y={18}
            width={80}
            height={110}
            rx={14}
            fill={cardFill}
            stroke={leftIsPrefix ? indigo : cyan}
            strokeOpacity={0.48}
            strokeWidth={1.2}
          />
          {leftIsPrefix ? (
            <PrefixDirectionGlyph prefix={leftText} cx={50} cy={56} color={indigo} accent={cyan} />
          ) : (
            <VectorGlyph kind={rootGlyph} cx={50} cy={56} color={cyan} accent={indigo} />
          )}
          <SvgText x={50} y={100} fill={leftIsPrefix ? indigo : cyan} fontSize="12" fontWeight="bold" textAnchor="middle">
            {leftText.slice(0, 9)}
          </SvgText>
          <SvgText x={50} y={116} fill={textSub} fontSize="9.5" textAnchor="middle">
            {leftSub}
          </SvgText>
        </G>

        <SvgText x={100} y={77} fill={textSub} fontSize="15" fontWeight="bold" textAnchor="middle">
          +
        </SvgText>

        {/* BLOCK 2: Root Imagery OR Suffix Role */}
        <G>
          <Rect
            x={110}
            y={18}
            width={80}
            height={110}
            rx={14}
            fill={cardFill}
            stroke={leftIsPrefix ? cyan : indigo}
            strokeOpacity={0.48}
            strokeWidth={1.2}
          />
          {leftIsPrefix ? (
            <VectorGlyph kind={rootGlyph} cx={150} cy={56} color={cyan} accent={indigo} />
          ) : (
            <VectorGlyph kind="genesis" cx={150} cy={56} color={indigo} accent={cyan} />
          )}
          <SvgText x={150} y={100} fill={leftIsPrefix ? cyan : indigo} fontSize="12" fontWeight="bold" textAnchor="middle">
            {midText.slice(0, 9)}
          </SvgText>
          <SvgText x={150} y={116} fill={textSub} fontSize="9.5" textAnchor="middle">
            {midSub}
          </SvgText>
        </G>

        {/* ARROW */}
        <G>
          <Line x1={194} y1={72} x2={216} y2={72} stroke="url(#uniArrow)" strokeWidth={2} strokeLinecap="round" />
          <Path d="M 212 67 L 218 72 L 212 77" stroke={cyan} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" fill="none" />
          <SvgText x={206} y={60} fill={amber} fontSize="8.5" textAnchor="middle">
            合成
          </SvgText>
        </G>

        {/* BLOCK 3: Combined Meaning Card */}
        <G>
          <Rect x={222} y={18} width={88} height={110} rx={14} fill={cardFill} stroke={strokeSub} strokeWidth={1.2} />
          <Circle cx={266} cy={54} r={20} fill="rgba(45, 212, 191, 0.14)" stroke={cyan} strokeOpacity={0.6} strokeWidth={1.5} />
          <SvgText x={266} y={58} fill={cyan} fontSize="11.5" fontWeight="bold" textAnchor="middle">
            {word.shortMeaning.slice(0, 5)}
          </SvgText>
          <SvgText x={266} y={100} fill={textMain} fontSize="11" fontWeight="bold" textAnchor="middle">
            {word.spelling.slice(0, 11)}
          </SvgText>
          <SvgText x={266} y={116} fill={textSub} fontSize="9.5" textAnchor="middle">
            {word.pos} · {unit?.code?.slice(0, 8) ?? '词根'}
          </SvgText>
        </G>

        <Rect x={10} y={136} width={300} height={20} rx={6} fill={isDark ? 'rgba(45, 212, 191, 0.08)' : 'rgba(13, 148, 136, 0.08)'} />
        <SvgText x={160} y={149.5} fill={textSub} fontSize="9.5" textAnchor="middle">
          {formulaLine}
        </SvgText>
      </Svg>
    );
  }

  // Case B: Pure Root Word (no prefix/suffix) or Old English Basic Theme Word -> 2-panel Hydrogen Blueprint
  const isOldEnglish = unit?.kind === 'old_english_theme' || !rootPart;
  const primaryAccent = isOldEnglish ? amber : cyan;

  return (
    <Svg width="100%" height={152} viewBox="0 0 320 152">
      {[20, 60, 100, 140, 180, 220, 260, 300].map((gx) =>
        [20, 56, 92, 124].map((gy) => (
          <Circle key={`${gx}-${gy}`} cx={gx} cy={gy} r={1} fill={gridDot} />
        ))
      )}

      {/* LEFT: Theme / Root Imagery */}
      <G>
        <Rect x={12} y={16} width={126} height={102} rx={14} fill={cardFill} stroke={primaryAccent} strokeOpacity={0.5} strokeWidth={1.3} />
        <VectorGlyph kind={rootGlyph} cx={75} cy={52} color={primaryAccent} accent={indigo} />
        <SvgText x={75} y={92} fill={textMain} fontSize="13" fontWeight="bold" textAnchor="middle">
          {word.spelling.slice(0, 13)}
        </SvgText>
        <SvgText x={75} y={108} fill={primaryAccent} fontSize="9.5" textAnchor="middle">
          {isOldEnglish ? '古英语原生基础词' : `核心词根 ${unit?.code ?? ''}`}
        </SvgText>
      </G>

      {/* ARROW */}
      <G>
        <Line x1={144} y1={67} x2={174} y2={67} stroke={cyan} strokeWidth={2} strokeLinecap="round" />
        <Path d="M 169 62 L 175 67 L 169 72" stroke={cyan} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <SvgText x={159} y={56} fill={textSub} fontSize="8.5" textAnchor="middle">
          核心义
        </SvgText>
      </G>

      {/* RIGHT: Meaning Anchor */}
      <G>
        <Rect x={182} y={16} width={126} height={102} rx={14} fill={cardFill} stroke={cyan} strokeOpacity={0.45} strokeWidth={1.3} />
        <Circle cx={245} cy={52} r={22} fill="rgba(45, 212, 191, 0.14)" stroke={cyan} strokeWidth={1.6} />
        <SvgText x={245} y={56} fill={cyan} fontSize="13" fontWeight="bold" textAnchor="middle">
          {word.shortMeaning.slice(0, 5)}
        </SvgText>
        <SvgText x={245} y={92} fill={textMain} fontSize="10.5" fontWeight="bold" textAnchor="middle">
          {word.pos} · {unit?.imageryTag?.slice(0, 8) ?? '核心意象'}
        </SvgText>
        <SvgText x={245} y={108} fill={textSub} fontSize="9" textAnchor="middle">
          {word.etymologyPath.slice(0, 16)}
        </SvgText>
      </G>

      <Rect x={12} y={125} width={296} height={19} rx={6} fill={isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)'} />
      <SvgText x={160} y={138} fill={textSub} fontSize="9.5" textAnchor="middle">
        {isOldEnglish ? '古英语原生词（不强拆伪词根）· 直接结合生活场景记忆' : word.morphemeSummary.slice(0, 34)}
      </SvgText>
    </Svg>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  canvasBox: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    paddingVertical: 4,
  },
  caption: {
    fontSize: 12.5,
    fontFamily: FONTS.sans,
    lineHeight: 19,
  },
});
