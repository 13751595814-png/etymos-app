import React from 'react';
import { Circle, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';

export type GlyphKind =
  | 'pull' | 'eye' | 'ship' | 'guide' | 'loupe' | 'speak' | 'press' | 'throw'
  | 'send' | 'carry' | 'pin' | 'build' | 'form' | 'turn' | 'walk' | 'push'
  | 'stretch' | 'grip' | 'write' | 'run' | 'gear' | 'grasp' | 'craft' | 'wheel'
  | 'stand' | 'arrive' | 'voice' | 'graph' | 'logic' | 'dna' | 'globe' | 'clock'
  | 'self' | 'radar' | 'micro' | 'sound' | 'sun' | 'flame' | 'drop' | 'shield'
  | 'trust' | 'flag' | 'flow' | 'stairs' | 'map' | 'hand' | 'anchor' | 'brain'
  | 'mind' | 'tiny' | 'star' | 'order' | 'heart' | 'foot' | 'pendulum' | 'burst'
  | 'fill' | 'fold' | 'crack' | 'chain' | 'pulse' | 'guard' | 'seal' | 'mirror'
  | 'solo' | 'prism' | 'wind' | 'knot' | 'take' | 'touch' | 'hourglass' | 'fence'
  | 'terrain' | 'witness' | 'weave' | 'twist' | 'share' | 'thrust' | 'city' | 'void'
  | 'diamond' | 'shuffle' | 'check' | 'road' | 'trophy' | 'leaf' | 'spiral' | 'calendar'
  | 'ear' | 'good' | 'cut' | 'fall' | 'hundred' | 'target' | 'blade' | 'bell'
  | 'horn' | 'lock' | 'bulb' | 'body' | 'sprout' | 'care' | 'crowd' | 'scale'
  | 'wander' | 'boil' | 'bend' | 'fort' | 'shatter' | 'pour' | 'genesis' | 'gift'
  | 'weight' | 'house' | 'stick' | 'soil' | 'gavel' | 'law' | 'hammer'
  | 'food' | 'cloud' | 'family' | 'link' | 'bird' | 'tree' | 'shirt' | 'book'
  | 'bag' | 'med' | 'sport' | 'ruler';

/**
 * Complete 160-unit mapping: 120 core Latin/Greek roots + 40 Old English basic themes
 */
export const UNIT_GLYPH_MAP: Record<string, GlyphKind> = {
  'unit-001': 'pull', 'unit-002': 'eye', 'unit-003': 'ship', 'unit-004': 'guide',
  'unit-005': 'loupe', 'unit-006': 'speak', 'unit-007': 'press', 'unit-008': 'throw',
  'unit-009': 'send', 'unit-010': 'carry', 'unit-011': 'pin', 'unit-012': 'build',
  'unit-013': 'form', 'unit-014': 'turn', 'unit-015': 'walk', 'unit-016': 'push',
  'unit-017': 'stretch', 'unit-018': 'grip', 'unit-019': 'write', 'unit-020': 'run',
  'unit-021': 'gear', 'unit-022': 'grasp', 'unit-023': 'craft', 'unit-024': 'wheel',
  'unit-025': 'stand', 'unit-026': 'arrive', 'unit-027': 'voice', 'unit-028': 'graph',
  'unit-029': 'logic', 'unit-030': 'dna', 'unit-031': 'globe', 'unit-032': 'clock',
  'unit-033': 'self', 'unit-034': 'radar', 'unit-035': 'micro', 'unit-036': 'sound',
  'unit-037': 'sun', 'unit-038': 'flame', 'unit-039': 'drop', 'unit-040': 'shield',
  'unit-041': 'trust', 'unit-042': 'flag', 'unit-043': 'flow', 'unit-044': 'stairs',
  'unit-045': 'map', 'unit-046': 'hand', 'unit-047': 'anchor', 'unit-048': 'brain',
  'unit-049': 'mind', 'unit-050': 'tiny', 'unit-051': 'star', 'unit-052': 'order',
  'unit-053': 'heart', 'unit-054': 'foot', 'unit-055': 'pendulum', 'unit-056': 'burst',
  'unit-057': 'fill', 'unit-058': 'fold', 'unit-059': 'crack', 'unit-060': 'chain',
  'unit-061': 'pulse', 'unit-062': 'guard', 'unit-063': 'seal', 'unit-064': 'mirror',
  'unit-065': 'solo', 'unit-066': 'prism', 'unit-067': 'wind', 'unit-068': 'knot',
  'unit-069': 'take', 'unit-070': 'touch', 'unit-071': 'hourglass', 'unit-072': 'fence',
  'unit-073': 'terrain', 'unit-074': 'witness', 'unit-075': 'weave', 'unit-076': 'twist',
  'unit-077': 'share', 'unit-078': 'thrust', 'unit-079': 'city', 'unit-080': 'void',
  'unit-081': 'diamond', 'unit-082': 'shuffle', 'unit-083': 'check', 'unit-084': 'road',
  'unit-085': 'trophy', 'unit-086': 'leaf', 'unit-087': 'spiral', 'unit-088': 'calendar',
  'unit-089': 'ear', 'unit-090': 'good', 'unit-091': 'cut', 'unit-092': 'fall',
  'unit-093': 'hundred', 'unit-094': 'target', 'unit-095': 'blade', 'unit-096': 'bell',
  'unit-097': 'horn', 'unit-098': 'lock', 'unit-099': 'bulb', 'unit-100': 'heart',
  'unit-101': 'body', 'unit-102': 'sprout', 'unit-103': 'care', 'unit-104': 'crowd',
  'unit-105': 'scale', 'unit-106': 'wander', 'unit-107': 'boil', 'unit-108': 'bend',
  'unit-109': 'fort', 'unit-110': 'shatter', 'unit-111': 'pour', 'unit-112': 'genesis',
  'unit-113': 'gift', 'unit-114': 'weight', 'unit-115': 'house', 'unit-116': 'stick',
  'unit-117': 'soil', 'unit-118': 'gavel', 'unit-119': 'law', 'unit-120': 'hammer',
  // 40 Old English basic themes
  'unit-121': 'food', 'unit-122': 'cloud', 'unit-123': 'body', 'unit-124': 'family',
  'unit-125': 'house', 'unit-126': 'clock', 'unit-127': 'link', 'unit-128': 'road',
  'unit-129': 'self', 'unit-130': 'sprout', 'unit-131': 'prism', 'unit-132': 'heart',
  'unit-133': 'run', 'unit-134': 'flow', 'unit-135': 'terrain', 'unit-136': 'bird',
  'unit-137': 'tree', 'unit-138': 'shirt', 'unit-139': 'food', 'unit-140': 'book',
  'unit-141': 'speak', 'unit-142': 'hammer', 'unit-143': 'bag', 'unit-144': 'bulb',
  'unit-145': 'med', 'unit-146': 'scale', 'unit-147': 'sport', 'unit-148': 'gift',
  'unit-149': 'ruler', 'unit-150': 'hand', 'unit-151': 'house', 'unit-152': 'trust',
  'unit-153': 'turn', 'unit-154': 'check', 'unit-155': 'map', 'unit-156': 'build',
  'unit-157': 'craft', 'unit-158': 'sun', 'unit-159': 'globe', 'unit-160': 'chain',
};

/**
 * Resolve semantic glyph from unitId or root text
 */
export function resolveRootGlyph(unitId?: string, text?: string): GlyphKind {
  if (unitId && UNIT_GLYPH_MAP[unitId]) return UNIT_GLYPH_MAP[unitId];
  const t = (text ?? '').toLowerCase();
  if (/hydr|aqua/.test(t)) return 'drop';
  if (/gen|nat|born/.test(t)) return 'genesis';
  if (/tract|drag/.test(t)) return 'pull';
  if (/vis|vid|spec|opt/.test(t)) return 'eye';
  if (/port|fer/.test(t)) return 'ship';
  if (/duc|duct/.test(t)) return 'guide';
  if (/dict|log|voc|phon/.test(t)) return 'speak';
  if (/press/.test(t)) return 'press';
  if (/ject/.test(t)) return 'throw';
  if (/mit|miss/.test(t)) return 'send';
  if (/struct|build/.test(t)) return 'build';
  if (/rupt|frag|fract/.test(t)) return 'crack';
  if (/therm|ferv|fire/.test(t)) return 'flame';
  if (/phot|lum|sol/.test(t)) return 'sun';
  if (/chron|temp/.test(t)) return 'clock';
  if (/bio|viv|vit/.test(t)) return 'dna';
  if (/geo|terr|hum/.test(t)) return 'globe';
  if (/graph|scrib|script/.test(t)) return 'write';
  return 'star';
}

/**
 * Minimalist glowing Obsidian-Dark vector glyph rendered inside a 48x48 box centered at (cx, cy)
 */
export function VectorGlyph({
  kind,
  cx,
  cy,
  color,
  accent,
}: {
  kind: GlyphKind;
  cx: number;
  cy: number;
  color: string;
  accent: string;
}) {
  return (
    <G transform={`translate(${cx - 24}, ${cy - 24})`}>
      {renderGlyphPaths(kind, color, accent)}
    </G>
  );
}

function renderGlyphPaths(kind: GlyphKind, c: string, a: string): React.ReactNode {
  switch (kind) {
    case 'drop':
      return (
        <>
          <Path d="M 10 38 Q 24 43 38 38" stroke={c} strokeOpacity={0.4} strokeWidth={1.4} fill="none" strokeLinecap="round" />
          <Path d="M 24 6 C 24 6 10 23 10 31 C 10 38.7 16.3 44 24 44 C 31.7 44 38 38.7 38 31 C 38 23 24 6 24 6 Z" fill={c} fillOpacity={0.2} stroke={c} strokeWidth={2} />
          <Path d="M 18 29 C 18 33.5 20.5 36.5 23.5 37.5" stroke="#FAFAFA" strokeOpacity={0.7} strokeWidth={1.6} strokeLinecap="round" fill="none" />
        </>
      );
    case 'genesis':
    case 'star':
      return (
        <>
          <Circle cx={24} cy={24} r={17} fill="none" stroke={c} strokeOpacity={0.35} strokeDasharray="3 3" strokeWidth={1.4} />
          <Path d="M 24 7 L 28 20 L 41 24 L 28 28 L 24 41 L 20 28 L 7 24 L 20 20 Z" fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.8} strokeLinejoin="round" />
          <Circle cx={37} cy={12} r={2} fill={a} />
        </>
      );
    case 'pull':
      return (
        <>
          <Path d="M 12 12 L 12 28 C 12 35 17 40 24 40 C 31 40 36 35 36 28 L 36 12" fill="none" stroke={c} strokeWidth={3} strokeLinecap="round" />
          <Line x1={9} y1={16} x2={15} y2={16} stroke={a} strokeWidth={2.5} />
          <Line x1={33} y1={16} x2={39} y2={16} stroke={a} strokeWidth={2.5} />
          <Path d="M 24 6 L 24 24 M 19 19 L 24 25 L 29 19" stroke={a} strokeWidth={1.8} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'eye':
      return (
        <>
          <Path d="M 5 24 C 11 13 37 13 43 24 C 37 35 11 35 5 24 Z" fill={c} fillOpacity={0.16} stroke={c} strokeWidth={1.9} />
          <Circle cx={24} cy={24} r={7} fill={a} fillOpacity={0.28} stroke={c} strokeWidth={1.8} />
          <Circle cx={24} cy={24} r={2.5} fill="#FAFAFA" />
        </>
      );
    case 'loupe':
      return (
        <>
          <Circle cx={21} cy={21} r={12} fill={c} fillOpacity={0.16} stroke={c} strokeWidth={2} />
          <Line x1={30} y1={30} x2={41} y2={41} stroke={a} strokeWidth={3} strokeLinecap="round" />
          <Circle cx={18} cy={18} r={3} fill="#FAFAFA" fillOpacity={0.5} />
        </>
      );
    case 'ship':
    case 'carry':
      return (
        <>
          <Path d="M 8 28 L 40 28 L 35 38 L 13 38 Z" fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.8} strokeLinejoin="round" />
          <Rect x={17} y={16} width={14} height={12} rx={2} fill={a} fillOpacity={0.22} stroke={a} strokeWidth={1.6} />
          <Path d="M 6 42 Q 15 39 24 42 Q 33 45 42 42" stroke={c} strokeOpacity={0.6} strokeWidth={1.5} fill="none" />
        </>
      );
    case 'guide':
    case 'road':
      return (
        <>
          <Path d="M 10 38 C 12 24 36 26 36 10" stroke={c} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Path d="M 31 14 L 36 9 L 41 14" stroke={a} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={10} cy={38} r={3.5} fill={c} />
        </>
      );
    case 'speak':
    case 'voice':
    case 'sound':
      return (
        <>
          <Path d="M 9 18 L 17 18 L 27 10 L 27 38 L 17 30 L 9 30 Z" fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.8} strokeLinejoin="round" />
          <Path d="M 32 17 Q 37 24 32 31" stroke={a} strokeWidth={1.8} fill="none" strokeLinecap="round" />
          <Path d="M 36 13 Q 43 24 36 35" stroke={c} strokeOpacity={0.6} strokeWidth={1.6} fill="none" strokeLinecap="round" />
        </>
      );
    case 'press':
    case 'weight':
      return (
        <>
          <Line x1={24} y1={6} x2={24} y2={24} stroke={a} strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M 18 18 L 24 25 L 30 18" stroke={a} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Rect x={10} y={29} width={28} height={9} rx={3} fill={c} fillOpacity={0.24} stroke={c} strokeWidth={1.8} />
        </>
      );
    case 'throw':
      return (
        <>
          <Path d="M 8 36 Q 22 6 39 20" stroke={c} strokeWidth={2} strokeDasharray="4 3" fill="none" />
          <Circle cx={39} cy={20} r={4.5} fill={a} fillOpacity={0.35} stroke={a} strokeWidth={1.8} />
          <Circle cx={8} cy={36} r={3} fill={c} />
        </>
      );
    case 'send':
    case 'push':
    case 'thrust':
      return (
        <>
          <Path d="M 7 24 L 39 11 L 31 37 L 23 27 Z" fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.8} strokeLinejoin="round" />
          <Line x1={23} y1={27} x2={39} y2={11} stroke={a} strokeWidth={1.5} />
        </>
      );
    case 'build':
    case 'city':
    case 'fort':
      return (
        <>
          <Rect x={9} y={26} width={13} height={13} rx={2} fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.7} />
          <Rect x={26} y={26} width={13} height={13} rx={2} fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.7} />
          <Rect x={17} y={10} width={14} height={13} rx={2} fill={a} fillOpacity={0.26} stroke={a} strokeWidth={1.7} />
        </>
      );
    case 'crack':
    case 'shatter':
      return (
        <>
          <Path d="M 27 7 L 17 23 L 25 23 L 19 41 L 34 21 L 25 21 Z" fill={a} fillOpacity={0.28} stroke={c} strokeWidth={1.8} strokeLinejoin="round" />
        </>
      );
    case 'turn':
    case 'spiral':
    case 'twist':
      return (
        <>
          <Path d="M 35 18 A 12 12 0 1 0 36 28" stroke={c} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Path d="M 31 12 L 36 18 L 30 21" stroke={a} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'clock':
    case 'hourglass':
    case 'calendar':
      return (
        <>
          <Circle cx={24} cy={24} r={16} fill={c} fillOpacity={0.14} stroke={c} strokeWidth={1.9} />
          <Line x1={24} y1={24} x2={24} y2={14} stroke={a} strokeWidth={2} strokeLinecap="round" />
          <Line x1={24} y1={24} x2={32} y2={27} stroke={c} strokeWidth={2} strokeLinecap="round" />
          <Circle cx={24} cy={24} r={2} fill="#FAFAFA" />
        </>
      );
    case 'sun':
    case 'bulb':
      return (
        <>
          <Circle cx={24} cy={24} r={9} fill={c} fillOpacity={0.24} stroke={c} strokeWidth={2} />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => {
            const rad = (deg * Math.PI) / 180;
            return (
              <Line
                key={deg}
                x1={24 + Math.cos(rad) * 13}
                y1={24 + Math.sin(rad) * 13}
                x2={24 + Math.cos(rad) * 18}
                y2={24 + Math.sin(rad) * 18}
                stroke={a}
                strokeWidth={1.8}
                strokeLinecap="round"
              />
            );
          })}
        </>
      );
    case 'flame':
    case 'boil':
      return (
        <>
          <Path d="M 24 7 C 32 16 37 22 37 30 C 37 37.5 31.2 42 24 42 C 16.8 42 11 37.5 11 30 C 11 23 16 17 20 13 C 20 17 22 19 24 19 C 26 15 24 7 24 7 Z" fill={a} fillOpacity={0.24} stroke={c} strokeWidth={1.9} />
        </>
      );
    case 'globe':
    case 'terrain':
    case 'soil':
      return (
        <>
          <Circle cx={24} cy={24} r={16} fill={c} fillOpacity={0.14} stroke={c} strokeWidth={1.8} />
          <Path d="M 8 24 L 40 24 M 24 8 C 18 14 18 34 24 40 M 24 8 C 30 14 30 34 24 40" stroke={a} strokeWidth={1.4} fill="none" />
        </>
      );
    case 'dna':
    case 'leaf':
    case 'sprout':
    case 'tree':
      return (
        <>
          <Path d="M 24 40 L 24 20" stroke={c} strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M 24 24 C 13 24 11 13 11 13 C 11 13 22 11 24 24 Z" fill={c} fillOpacity={0.28} stroke={c} strokeWidth={1.6} />
          <Path d="M 24 20 C 35 20 37 10 37 10 C 37 10 26 9 24 20 Z" fill={a} fillOpacity={0.28} stroke={a} strokeWidth={1.6} />
        </>
      );
    case 'write':
    case 'book':
    case 'graph':
      return (
        <>
          <Path d="M 11 37 L 15 26 L 31 10 L 38 17 L 22 33 Z" fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.8} strokeLinejoin="round" />
          <Line x1={10} y1={41} x2={38} y2={41} stroke={a} strokeWidth={1.8} strokeLinecap="round" />
        </>
      );
    case 'heart':
    case 'care':
      return (
        <>
          <Path d="M 24 39 C 24 39 9 29 9 18 C 9 12.5 13.5 9 18 9 C 21 9 23 11 24 13 C 25 11 27 9 30 9 C 34.5 9 39 12.5 39 18 C 39 29 24 39 24 39 Z" fill={a} fillOpacity={0.22} stroke={c} strokeWidth={1.9} />
        </>
      );
    case 'shield':
    case 'guard':
    case 'law':
      return (
        <>
          <Path d="M 24 7 L 38 13 L 38 25 C 38 33 31 38 24 42 C 17 38 10 33 10 25 L 10 13 Z" fill={c} fillOpacity={0.18} stroke={c} strokeWidth={1.9} strokeLinejoin="round" />
          <Path d="M 18 24 L 22.5 28.5 L 31 19" stroke={a} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'scale':
    case 'gavel':
      return (
        <>
          <Line x1={24} y1={10} x2={24} y2={38} stroke={c} strokeWidth={2} />
          <Line x1={10} y1={16} x2={38} y2={16} stroke={a} strokeWidth={2} strokeLinecap="round" />
          <Path d="M 8 28 L 13 16 L 18 28 Z" fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.4} />
          <Path d="M 30 28 L 35 16 L 40 28 Z" fill={c} fillOpacity={0.22} stroke={c} strokeWidth={1.4} />
          <Line x1={16} y1={38} x2={32} y2={38} stroke={c} strokeWidth={2} strokeLinecap="round" />
        </>
      );
    case 'flow':
    case 'wind':
    case 'pulse':
      return (
        <>
          <Path d="M 6 18 Q 15 11 24 18 Q 33 25 42 18" stroke={c} strokeWidth={2} fill="none" strokeLinecap="round" />
          <Path d="M 6 28 Q 15 21 24 28 Q 33 35 42 28" stroke={a} strokeWidth={2} fill="none" strokeLinecap="round" />
          <Path d="M 10 37 Q 19 32 28 37 Q 35 41 40 37" stroke={c} strokeOpacity={0.5} strokeWidth={1.6} fill="none" strokeLinecap="round" />
        </>
      );
    case 'lock':
      return (
        <>
          <Path d="M 16 21 L 16 15 A 8 8 0 0 1 32 15 L 32 21" fill="none" stroke={a} strokeWidth={2} />
          <Rect x={12} y={21} width={24} height={18} rx={4} fill={c} fillOpacity={0.2} stroke={c} strokeWidth={1.9} />
          <Circle cx={24} cy={30} r={2.5} fill={a} />
        </>
      );
    case 'chain':
    case 'link':
    case 'stick':
      return (
        <>
          <Rect x={8} y={18} width={18} height={12} rx={6} fill={c} fillOpacity={0.18} stroke={c} strokeWidth={1.9} />
          <Rect x={22} y={18} width={18} height={12} rx={6} fill={a} fillOpacity={0.18} stroke={a} strokeWidth={1.9} />
        </>
      );
    case 'stretch':
      return (
        <>
          <Line x1={8} y1={24} x2={40} y2={24} stroke={c} strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M 14 18 L 7 24 L 14 30" stroke={a} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M 34 18 L 41 24 L 34 30" stroke={a} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'stairs':
      return (
        <>
          <Path d="M 9 38 L 9 30 L 19 30 L 19 22 L 29 22 L 29 14 L 39 14 L 39 38 Z" fill={c} fillOpacity={0.2} stroke={c} strokeWidth={1.8} strokeLinejoin="round" />
          <Path d="M 12 22 L 28 10" stroke={a} strokeWidth={1.8} strokeLinecap="round" />
        </>
      );
    case 'target':
    case 'self':
    case 'radar':
      return (
        <>
          <Circle cx={24} cy={24} r={16} fill="none" stroke={c} strokeOpacity={0.45} strokeWidth={1.6} />
          <Circle cx={24} cy={24} r={10} fill={c} fillOpacity={0.18} stroke={c} strokeWidth={1.7} />
          <Circle cx={24} cy={24} r={3.5} fill={a} />
        </>
      );
    case 'diamond':
    case 'prism':
      return (
        <Polygon points="24,7 40,22 24,41 8,22" fill={c} fillOpacity={0.2} stroke={c} strokeWidth={1.9} strokeLinejoin="round" />
      );
    case 'cut':
    case 'blade':
      return (
        <>
          <Line x1={10} y1={38} x2={38} y2={10} stroke={c} strokeWidth={2.4} strokeLinecap="round" />
          <Line x1={14} y1={14} x2={34} y2={34} stroke={a} strokeWidth={1.8} strokeDasharray="3 3" />
        </>
      );
    case 'house':
    case 'family':
      return (
        <>
          <Path d="M 8 24 L 24 10 L 40 24" fill="none" stroke={a} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
          <Rect x={13} y={24} width={22} height={15} rx={2} fill={c} fillOpacity={0.2} stroke={c} strokeWidth={1.8} />
        </>
      );
    case 'cloud':
      return (
        <Path d="M 14 35 L 35 35 C 39 35 42 32 42 28 C 42 24.5 39.5 22 36 21.5 C 35 15.5 30 12 24 12 C 18.5 12 14 16 13.5 21.5 C 9.5 22 7 25 7 28.5 C 7 32.2 10 35 14 35 Z" fill={c} fillOpacity={0.2} stroke={c} strokeWidth={1.9} />
      );
    case 'check':
    case 'good':
    case 'witness':
      return (
        <>
          <Circle cx={24} cy={24} r={15} fill={c} fillOpacity={0.16} stroke={c} strokeWidth={1.8} />
          <Path d="M 16 24 L 22 30 L 33 17" stroke={a} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </>
      );
    case 'hundred':
      return (
        <>
          <Rect x={8} y={12} width={32} height={24} rx={8} fill={c} fillOpacity={0.18} stroke={c} strokeWidth={1.8} />
          <SvgText x={24} y={29} fill={a} fontSize="13" fontWeight="bold" textAnchor="middle">100</SvgText>
        </>
      );
    default:
      // Crisp geometric emblem fallback tailored by semantic family
      return (
        <>
          <Circle cx={24} cy={24} r={15} fill={c} fillOpacity={0.16} stroke={c} strokeWidth={1.8} />
          <Polygon points="24,13 33,24 24,35 15,24" fill={a} fillOpacity={0.28} stroke={a} strokeWidth={1.6} />
          <Circle cx={24} cy={24} r={2.5} fill="#FAFAFA" />
        </>
      );
  }
}

/**
 * Prefix Direction Glyph (matches the hydrogen blueprint visual language!)
 * Shows directional force vectors: ex- (outward), re- (backward/again), at-/ad- (toward),
 * dis-/de- (apart/down), con-/com- (together), sub- (under), trans- (across), pre-/pro- (forward), un-/in- (negate/into)
 */
export function PrefixDirectionGlyph({
  prefix,
  cx,
  cy,
  color,
  accent,
}: {
  prefix: string;
  cx: number;
  cy: number;
  color: string;
  accent: string;
}) {
  const p = prefix.toLowerCase().replace(/-/g, '');
  let content: React.ReactNode;

  if (/^(ex|e|ef|out)$/.test(p)) {
    // Outward bursting arrow
    content = (
      <>
        <Rect x={10} y={14} width={16} height={20} rx={4} fill={color} fillOpacity={0.16} stroke={color} strokeWidth={1.6} />
        <Line x1={22} y1={24} x2={40} y2={24} stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M 34 18 L 41 24 L 34 30" stroke={accent} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  } else if (/^(re|retro|back)$/.test(p)) {
    // U-turn backward arrow
    content = (
      <>
        <Path d="M 34 32 L 18 32 A 8 8 0 0 1 18 16 L 34 16" fill="none" stroke={color} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M 29 11 L 35 16 L 29 21" stroke={accent} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  } else if (/^(ad|at|ac|af|ag|al|ap|ar|as|to)$/.test(p)) {
    // Converging arrow toward target dot
    content = (
      <>
        <Line x1={8} y1={24} x2={27} y2={24} stroke={color} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M 21 18 L 28 24 L 21 30" stroke={color} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={35} cy={24} r={5.5} fill={accent} fillOpacity={0.28} stroke={accent} strokeWidth={1.8} />
      </>
    );
  } else if (/^(dis|di|dif|se|apart)$/.test(p)) {
    // Diverging split arrows
    content = (
      <>
        <Circle cx={24} cy={24} r={3.5} fill={color} />
        <Line x1={20} y1={24} x2={8} y2={15} stroke={accent} strokeWidth={2} strokeLinecap="round" />
        <Line x1={28} y1={24} x2={40} y2={15} stroke={accent} strokeWidth={2} strokeLinecap="round" />
        <Line x1={20} y1={24} x2={8} y2={33} stroke={color} strokeWidth={2} strokeLinecap="round" />
        <Line x1={28} y1={24} x2={40} y2={33} stroke={color} strokeWidth={2} strokeLinecap="round" />
      </>
    );
  } else if (/^(con|com|co|col|cor|sym|syn)$/.test(p)) {
    // Two arrows merging into center
    content = (
      <>
        <Line x1={7} y1={24} x2={19} y2={24} stroke={color} strokeWidth={2} strokeLinecap="round" />
        <Line x1={41} y1={24} x2={29} y2={24} stroke={color} strokeWidth={2} strokeLinecap="round" />
        <Circle cx={24} cy={24} r={6} fill={accent} fillOpacity={0.26} stroke={accent} strokeWidth={1.8} />
      </>
    );
  } else if (/^(sub|suc|suf|sup|sus|under|de)$/.test(p)) {
    // Downward arrow below baseline
    content = (
      <>
        <Line x1={9} y1={16} x2={39} y2={16} stroke={color} strokeOpacity={0.5} strokeWidth={1.6} strokeDasharray="3 3" />
        <Line x1={24} y1={16} x2={24} y2={37} stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M 18 31 L 24 38 L 30 31" stroke={accent} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  } else if (/^(trans|tra|per|dia|inter)$/.test(p)) {
    // Bridge arrow crossing barrier
    content = (
      <>
        <Line x1={24} y1={10} x2={24} y2={38} stroke={color} strokeOpacity={0.45} strokeWidth={2} strokeDasharray="3 3" />
        <Path d="M 8 29 Q 24 10 40 24" fill="none" stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M 35 19 L 41 24 L 35 28" stroke={accent} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  } else if (/^(pre|pro|fore|ante|super|over)$/.test(p)) {
    // Forward / upward thrust arrow
    content = (
      <>
        <Line x1={10} y1={32} x2={36} y2={14} stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M 29 13 L 37 13 L 35 21" stroke={accent} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  } else if (/^(un|non|anti|counter|mis|im|il|ir)$/.test(p)) {
    // Negation slash ring
    content = (
      <>
        <Circle cx={24} cy={24} r={13} fill={color} fillOpacity={0.14} stroke={color} strokeWidth={1.9} />
        <Line x1={15} y1={33} x2={33} y2={15} stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
      </>
    );
  } else {
    // Default inward/modifier arrow (in-, en-, ab-, ob-, etc.)
    content = (
      <>
        <Circle cx={24} cy={24} r={13} fill={color} fillOpacity={0.14} stroke={color} strokeDasharray="3 3" strokeWidth={1.6} />
        <Path d="M 13 24 L 33 24 M 27 18 L 34 24 L 27 30" stroke={accent} strokeWidth={2.2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      </>
    );
  }

  return <G transform={`translate(${cx - 24}, ${cy - 24})`}>{content}</G>;
}
