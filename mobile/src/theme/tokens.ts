import { Platform } from 'react-native';
import type { AccentPreset, ThemeMode } from '@shared/types';

export interface ThemePalette {
  mode: ThemeMode;
  bgCanvas: string;
  bgSurface1: string;
  bgSurface2: string;
  bgSurfaceSub: string;
  bgGlass: string;
  borderSubtle: string;
  borderTopGlow: string;
  fresnelTop: string;
  fresnelBounce: string;
  borderActive: string;
  accentPrimary: string;
  accentSecondary: string;
  accentGlow: string;
  /** High-contrast foreground text on accentPrimary buttons (dark text on cyan/amber, white on indigo) */
  onAccentPrimary: string;
  success: string;
  warning: string;
  danger: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  morphemePrefix: string;
  morphemeRoot: string;
  morphemeSuffix: string;
  diffSame: string;
  diffHighlight: string;
  trackLocked: string;
}

const ACCENT_MAP: Record<
  AccentPreset,
  { darkPrimary: string; lightPrimary: string; secondary: string; glow: string }
> = {
  indigo: {
    darkPrimary: '#6366F1',
    lightPrimary: '#4F46E5',
    secondary: '#2DD4BF',
    glow: 'rgba(99, 102, 241, 0.36)',
  },
  cyan: {
    darkPrimary: '#2DD4BF',
    lightPrimary: '#0D9488',
    secondary: '#6366F1',
    glow: 'rgba(45, 212, 191, 0.34)',
  },
  amber: {
    darkPrimary: '#F59E0B',
    lightPrimary: '#D97706',
    secondary: '#2DD4BF',
    glow: 'rgba(245, 158, 11, 0.34)',
  },
};

export function getPalette(mode: ThemeMode, accent: AccentPreset): ThemePalette {
  const acc = ACCENT_MAP[accent] ?? ACCENT_MAP.indigo;
  const onAccentDark = accent === 'indigo' ? '#FAFAFA' : '#09090B';
  const onAccentLight = accent === 'amber' ? '#09090B' : '#FAFAFA';
  if (mode === 'ink_paper') {
    return {
      mode,
      bgCanvas: '#F4F4F5',
      bgSurface1: '#FFFFFF',
      bgSurface2: '#E4E4E7',
      bgSurfaceSub: '#F8F8FA',
      bgGlass: 'rgba(255, 255, 255, 0.78)',
      borderSubtle: 'rgba(0, 0, 0, 0.07)',
      borderTopGlow: 'rgba(255, 255, 255, 0.92)',
      fresnelTop: 'rgba(255, 255, 255, 0.95)',
      fresnelBounce: 'rgba(56, 189, 248, 0.24)',
      borderActive: 'rgba(79, 70, 229, 0.40)',
      accentPrimary: acc.lightPrimary,
      accentSecondary: acc.secondary === '#2DD4BF' ? '#0D9488' : acc.secondary,
      accentGlow: acc.glow,
      onAccentPrimary: onAccentLight,
      success: '#059669',
      warning: '#D97706',
      danger: '#E11D48',
      textPrimary: '#18181B',
      textSecondary: '#3F3F46',
      textMuted: '#63636E',
      morphemePrefix: '#4F46E5',
      morphemeRoot: '#0D9488',
      morphemeSuffix: '#52525B',
      diffSame: '#71717A',
      diffHighlight: acc.lightPrimary,
      trackLocked: '#D4D4D8',
    };
  }

  return {
    mode: 'obsidian',
    // +3.5% calibrated dark luminance elevation steps (no muddy drop shadows needed)
    bgCanvas: '#08090C',
    bgSurface1: '#111217',
    bgSurface2: '#1A1C24',
    bgSurfaceSub: '#15171F',
    bgGlass: 'rgba(18, 20, 28, 0.72)',
    borderSubtle: 'rgba(255, 255, 255, 0.065)',
    borderTopGlow: 'rgba(255, 255, 255, 0.16)',
    fresnelTop: 'rgba(255, 255, 255, 0.24)',
    fresnelBounce: 'rgba(56, 189, 248, 0.22)',
    borderActive: 'rgba(99, 102, 241, 0.44)',
    accentPrimary: acc.darkPrimary,
    accentSecondary: acc.secondary,
    accentGlow: acc.glow,
    onAccentPrimary: onAccentDark,
    success: '#10B981',
    warning: '#F59E0B',
    danger: '#F43F5E',
    textPrimary: '#FAFAFA',
    textSecondary: '#B4B4BE',
    textMuted: '#8B8B98',
    morphemePrefix: '#939DFB',
    morphemeRoot: '#2DD4BF',
    morphemeSuffix: '#B4B4BE',
    diffSame: '#8B8B98',
    diffHighlight: acc.darkPrimary,
    trackLocked: '#262832',
  };
}

export const LAYOUT = {
  pagePaddingH: 16,
  bentoGap: 12,
  cardPadding: 16,
  // Concentric geometry: Outer = Inner + Padding (e.g. 24 = 12 + 12 / 14 + 10)
  radiusModal: 34,
  radiusCard: 24,
  radiusSubCard: 14,
  radiusControl: 12,
  radiusPill: 999,
  topSafeFallback: 59,
  bottomSafeFallback: 34,
  tabBarHeight: 60,
  tabBarBottomOffset: 24,
  iphoneWidth: 393,
  iphoneHeight: 852,
} as const;

export const SPRING = {
  standard: { damping: 20, stiffness: 220, mass: 0.9 },
  // 240ms damped liquid settle (crisp, zero sloppy bounce)
  liquid: { damping: 23, stiffness: 290, mass: 0.82 },
  // 0.97 tactile press detent
  detent: { damping: 28, stiffness: 420, mass: 0.65 },
  soft: { damping: 24, stiffness: 180, mass: 1.0 },
  errorBounce: { damping: 12, stiffness: 320, mass: 0.8 },
} as const;

export const FONTS = {
  sans: Platform.select({
    ios: 'System',
    web: '"Inter", -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif',
    default: 'System',
  }),
  mono: Platform.select({
    ios: 'Menlo',
    web: '"JetBrains Mono", "SF Mono", ui-monospace, SFMono-Regular, monospace',
    default: 'monospace',
  }),
};
