import React from 'react';
import { StyleSheet, View } from 'react-native';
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
import type { ThemePalette } from '@/theme/tokens';
import {
  PrefixDirectionGlyph,
  resolveRootGlyph,
  VectorGlyph,
} from '@/components/EtymologyGlyphs';

/**
 * Extract a crisp 2-4 char gloss from a verbose dictionary meaning so SVG labels NEVER clip
 */
function shortGloss(raw: string, fallback = '词素'): string {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/（[^）]*）/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/表示|构成|具有某种|具有|用于|名词后缀|动词后缀|形容词后缀|副词后缀/g, '')
    .split(/[;；、,，/或]/)[0]
    ?.replace(/的$/, '')
    ?.trim();
  const pick = cleaned || raw.trim();
  const chars = Array.from(pick);
  return (chars.length <= 4 ? pick : chars.slice(0, 4).join('')) || fallback;
}

/**
 * 极简无框版词根矢量图解（沿用 hydrogen 设计语言，零套娃边框，零文字截断）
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
  const isHydrogen = word.spelling.toLowerCase() === 'hydrogen';

  return (
    <View
      style={[
        styles.wrap,
        {
          backgroundColor: palette.mode === 'obsidian' ? '#0D0E13' : '#F4F5F8',
        },
      ]}
    >
      {isHydrogen ? (
        <HydrogenMinimalDiagram palette={palette} />
      ) : (
        <UniversalMinimalDiagram word={word} unit={unit} palette={palette} />
      )}
    </View>
  );
}

function HydrogenMinimalDiagram({ palette }: { palette: ThemePalette }) {
  const isDark = palette.mode === 'obsidian';
  const tileBg = isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF';
  const tileStroke = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
  const cyan = palette.accentSecondary;
  const indigo = palette.morphemePrefix;
  const textMain = palette.textPrimary;
  const textSub = palette.textMuted;

  return (
    <Svg width="100%" height={138} viewBox="0 0 320 138">
      <Defs>
        <LinearGradient id="hArrowMin" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={cyan} stopOpacity="0.85" />
          <Stop offset="1" stopColor={indigo} stopOpacity="0.85" />
        </LinearGradient>
      </Defs>

      {/* Block 1: hydro- */}
      <G>
        <Rect x={8} y={10} width={84} height={96} rx={14} fill={tileBg} stroke={tileStroke} strokeWidth={1} />
        <VectorGlyph kind="drop" cx={50} cy={44} color={cyan} accent={indigo} />
        <SvgText x={50} y={81} fill={cyan} fontSize="12" fontWeight="bold" textAnchor="middle">
          hydro-
        </SvgText>
        <SvgText x={50} y={96} fill={textSub} fontSize="10" textAnchor="middle">
          水
        </SvgText>
      </G>

      <SvgText x={101} y={62} fill={textSub} fontSize="14" textAnchor="middle">+</SvgText>

      {/* Block 2: -gen */}
      <G>
        <Rect x={110} y={10} width={84} height={96} rx={14} fill={tileBg} stroke={tileStroke} strokeWidth={1} />
        <VectorGlyph kind="genesis" cx={152} cy={44} color={indigo} accent={cyan} />
        <SvgText x={152} y={81} fill={indigo} fontSize="12" fontWeight="bold" textAnchor="middle">
          -gen
        </SvgText>
        <SvgText x={152} y={96} fill={textSub} fontSize="10" textAnchor="middle">
          产生
        </SvgText>
      </G>

      {/* Arrow */}
      <G>
        <Line x1={199} y1={58} x2={217} y2={58} stroke="url(#hArrowMin)" strokeWidth={1.8} strokeLinecap="round" />
        <Path d="M 213 53.5 L 218.5 58 L 213 62.5" stroke={cyan} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </G>

      {/* Block 3: H2O -> hydrogen */}
      <G>
        <Rect x={224} y={10} width={88} height={96} rx={14} fill={tileBg} stroke={cyan} strokeOpacity={0.32} strokeWidth={1} />
        <Line x1={268} y1={35} x2={251} y2={55} stroke={cyan} strokeWidth={1.8} strokeOpacity={0.75} />
        <Line x1={268} y1={35} x2={285} y2={55} stroke={cyan} strokeWidth={1.8} strokeOpacity={0.75} />
        <Circle cx={268} cy={35} r={10} fill="rgba(99, 102, 241, 0.2)" stroke={indigo} strokeWidth={1.5} />
        <SvgText x={268} y={38.5} fill={textMain} fontSize="9" fontWeight="bold" textAnchor="middle">O</SvgText>
        <Circle cx={251} cy={55} r={8.5} fill="rgba(45, 212, 191, 0.2)" stroke={cyan} strokeWidth={1.5} />
        <SvgText x={251} y={58} fill={cyan} fontSize="8.5" fontWeight="bold" textAnchor="middle">H</SvgText>
        <Circle cx={285} cy={55} r={8.5} fill="rgba(45, 212, 191, 0.2)" stroke={cyan} strokeWidth={1.5} />
        <SvgText x={285} y={58} fill={cyan} fontSize="8.5" fontWeight="bold" textAnchor="middle">H</SvgText>
        <SvgText x={268} y={81} fill={textMain} fontSize="11.5" fontWeight="bold" textAnchor="middle">hydrogen</SvgText>
        <SvgText x={268} y={96} fill={cyan} fontSize="10" textAnchor="middle">氢 · 生水</SvgText>
      </G>

      <SvgText x={160} y={126} fill={textSub} fontSize="10" textAnchor="middle">
        2 H₂ + O₂ → 2 H₂O · 燃烧生成水的元素
      </SvgText>
    </Svg>
  );
}

function UniversalMinimalDiagram({
  word,
  unit,
  palette,
}: {
  word: WordEntry;
  unit?: RootUnit;
  palette: ThemePalette;
}) {
  const isDark = palette.mode === 'obsidian';
  const tileBg = isDark ? 'rgba(255,255,255,0.03)' : '#FFFFFF';
  const tileStroke = isDark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
  const cyan = palette.accentSecondary;
  const indigo = palette.morphemePrefix;
  const textMain = palette.textPrimary;
  const textSub = palette.textMuted;

  const rootGlyph = resolveRootGlyph(unit?.id, unit?.code ?? word.spelling);
  const prefixPart = word.morphemes.find((m) => m.role === 'prefix');
  const rootPart = word.morphemes.find((m) => m.role === 'root');
  const suffixPart = word.morphemes.find((m) => m.role === 'suffix');
  const isMultiPart = Boolean(rootPart && (prefixPart || suffixPart));

  if (isMultiPart && rootPart) {
    const leftIsPrefix = Boolean(prefixPart);
    const leftText = leftIsPrefix ? prefixPart!.text : rootPart.text;
    const leftSub = shortGloss(leftIsPrefix ? prefixPart!.meaning : rootPart.meaning, leftIsPrefix ? '前缀' : '词根');
    const midText = leftIsPrefix ? rootPart.text : suffixPart!.text;
    const midSub = shortGloss(leftIsPrefix ? rootPart.meaning : suffixPart!.meaning, leftIsPrefix ? '词根' : '词性');
    const compactFormula = word.morphemes
      .slice(0, 3)
      .map((m) => `${m.text}(${shortGloss(m.meaning)})`)
      .join(' + ');

    return (
      <Svg width="100%" height={138} viewBox="0 0 320 138">
        <Defs>
          <LinearGradient id="uniArrowMin" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={indigo} stopOpacity="0.8" />
            <Stop offset="1" stopColor={cyan} stopOpacity="0.85" />
          </LinearGradient>
        </Defs>

        {/* Block 1 */}
        <G>
          <Rect x={8} y={10} width={84} height={96} rx={14} fill={tileBg} stroke={tileStroke} strokeWidth={1} />
          {leftIsPrefix ? (
            <PrefixDirectionGlyph prefix={leftText} cx={50} cy={44} color={indigo} accent={cyan} />
          ) : (
            <VectorGlyph kind={rootGlyph} cx={50} cy={44} color={cyan} accent={indigo} />
          )}
          <SvgText x={50} y={81} fill={leftIsPrefix ? textMain : cyan} fontSize="12" fontWeight="bold" textAnchor="middle">
            {leftText.slice(0, 8)}
          </SvgText>
          <SvgText x={50} y={96} fill={textSub} fontSize="10" textAnchor="middle">
            {leftSub}
          </SvgText>
        </G>

        <SvgText x={101} y={62} fill={textSub} fontSize="14" textAnchor="middle">+</SvgText>

        {/* Block 2 */}
        <G>
          <Rect
            x={110}
            y={10}
            width={84}
            height={96}
            rx={14}
            fill={tileBg}
            stroke={leftIsPrefix ? cyan : tileStroke}
            strokeOpacity={leftIsPrefix ? 0.35 : 1}
            strokeWidth={1}
          />
          {leftIsPrefix ? (
            <VectorGlyph kind={rootGlyph} cx={152} cy={44} color={cyan} accent={indigo} />
          ) : (
            <VectorGlyph kind="genesis" cx={152} cy={44} color={indigo} accent={cyan} />
          )}
          <SvgText x={152} y={81} fill={leftIsPrefix ? cyan : textMain} fontSize="12" fontWeight="bold" textAnchor="middle">
            {midText.slice(0, 8)}
          </SvgText>
          <SvgText x={152} y={96} fill={textSub} fontSize="10" textAnchor="middle">
            {midSub}
          </SvgText>
        </G>

        {/* Arrow */}
        <G>
          <Line x1={199} y1={58} x2={217} y2={58} stroke="url(#uniArrowMin)" strokeWidth={1.8} strokeLinecap="round" />
          <Path d="M 213 53.5 L 218.5 58 L 213 62.5" stroke={cyan} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </G>

        {/* Block 3: Clean meaning emblem */}
        <G>
          <Rect x={224} y={10} width={88} height={96} rx={14} fill={tileBg} stroke={tileStroke} strokeWidth={1} />
          <Circle cx={268} cy={44} r={20} fill="rgba(45, 212, 191, 0.12)" stroke={cyan} strokeOpacity={0.45} strokeWidth={1.2} />
          <SvgText x={268} y={48} fill={cyan} fontSize="11.5" fontWeight="bold" textAnchor="middle">
            {word.shortMeaning.slice(0, 4)}
          </SvgText>
          <SvgText x={268} y={81} fill={textMain} fontSize="11" fontWeight="bold" textAnchor="middle">
            {word.spelling.slice(0, 11)}
          </SvgText>
          <SvgText x={268} y={96} fill={textSub} fontSize="10" textAnchor="middle">
            {word.pos}
          </SvgText>
        </G>

        <SvgText x={160} y={126} fill={textSub} fontSize="10" textAnchor="middle">
          {compactFormula.slice(0, 38)}
        </SvgText>
      </Svg>
    );
  }

  // Old English / Base word: quiet 2-block visual anchor
  const isOldEnglish = unit?.kind === 'old_english_theme' || !rootPart;
  const col = isOldEnglish ? palette.warning : cyan;

  return (
    <Svg width="100%" height={124} viewBox="0 0 320 124">
      <G>
        <Rect x={10} y={10} width={130} height={86} rx={14} fill={tileBg} stroke={tileStroke} strokeWidth={1} />
        <VectorGlyph kind={rootGlyph} cx={75} cy={42} color={col} accent={indigo} />
        <SvgText x={75} y={76} fill={textMain} fontSize="12.5" fontWeight="bold" textAnchor="middle">
          {word.spelling.slice(0, 13)}
        </SvgText>
        <SvgText x={75} y={90} fill={textSub} fontSize="9.5" textAnchor="middle">
          {isOldEnglish ? '古英语原生词' : shortGloss(unit?.coreMeaning ?? '', '词根')}
        </SvgText>
      </G>

      <G>
        <Line x1={147} y1={53} x2={171} y2={53} stroke={cyan} strokeOpacity={0.75} strokeWidth={1.8} strokeLinecap="round" />
        <Path d="M 166.5 48.5 L 172 53 L 166.5 57.5" stroke={cyan} strokeOpacity={0.75} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </G>

      <G>
        <Rect x={180} y={10} width={130} height={86} rx={14} fill={tileBg} stroke={tileStroke} strokeWidth={1} />
        <Circle cx={245} cy={42} r={20} fill="rgba(45, 212, 191, 0.10)" stroke={cyan} strokeOpacity={0.4} strokeWidth={1.2} />
        <SvgText x={245} y={46} fill={cyan} fontSize="12" fontWeight="bold" textAnchor="middle">
          {word.shortMeaning.slice(0, 5)}
        </SvgText>
        <SvgText x={245} y={76} fill={textMain} fontSize="11" fontWeight="bold" textAnchor="middle">
          {word.pos}
        </SvgText>
        <SvgText x={245} y={90} fill={textSub} fontSize="9.5" textAnchor="middle">
          {shortGloss(unit?.imageryTag ?? '', '核心意象')}
        </SvgText>
      </G>

      <SvgText x={160} y={114} fill={textSub} fontSize="9.5" textAnchor="middle">
        {isOldEnglish ? '古英语基础词 · 结合生活场景整词记忆' : word.etymologyPath.slice(0, 32)}
      </SvgText>
    </Svg>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 4,
    overflow: 'hidden',
  },
});
