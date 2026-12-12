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
  borderActive: string;
  accentPrimary: string;
  accentSecondary: string;
  accentGlow: string;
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
  if (mode === 'ink_paper') {
    return {
      mode,
      bgCanvas: '#F4F4F5',
      bgSurface1: '#FFFFFF',
      bgSurface2: '#E4E4E7',
      bgSurfaceSub: '#F8F8FA',
      bgGlass: 'rgba(255, 255, 255, 0.84)',
      borderSubtle: 'rgba(0, 0, 0, 0.07)',
      borderTopGlow: 'rgba(0, 0, 0, 0.12)',
      borderActive: 'rgba(79, 70, 229, 0.42)',
      accentPrimary: acc.lightPrimary,
      accentSecondary: acc.secondary === '#2DD4BF' ? '#0D9488' : acc.secondary,
      accentGlow: acc.glow,
      success: '#059669',
      warning: '#D97706',
      danger: '#E11D48',
      textPrimary: '#18181B',
      textSecondary: '#52525B',
      textMuted: '#A1A1AA',
      morphemePrefix: '#4F46E5',
      morphemeRoot: '#0D9488',
      morphemeSuffix: '#71717A',
      diffSame: '#A1A1AA',
      diffHighlight: acc.lightPrimary,
      trackLocked: '#D4D4D8',
    };
  }

  return {
    mode: 'obsidian',
    bgCanvas: '#09090B',
    bgSurface1: '#131419',
    bgSurface2: '#1C1E26',
    bgSurfaceSub: '#181A22',
    bgGlass: 'rgba(24, 26, 34, 0.78)',
    borderSubtle: 'rgba(255, 255, 255, 0.06)',
    borderTopGlow: 'rgba(255, 255, 255, 0.12)',
    borderActive: 'rgba(99, 102, 241, 0.45)',
    accentPrimary: acc.darkPrimary,
    accentSecondary: acc.secondary,
    accentGlow: acc.glow,
    success: '#10B981',
    warning: '#F59E0B',
    danger: '#F43F5E',
    textPrimary: '#FAFAFA',
    textSecondary: '#A1A1AA',
    textMuted: '#52525B',
    morphemePrefix: '#818CF8',
    morphemeRoot: '#2DD4BF',
    morphemeSuffix: '#A1A1AA',
    diffSame: '#71717A',
    diffHighlight: acc.darkPrimary,
    trackLocked: '#27272A',
  };
}

export const LAYOUT = {
  pagePaddingH: 16,
  bentoGap: 12,
  cardPadding: 16,
  radiusModal: 34,
  radiusCard: 22,
  radiusSubCard: 14,
  radiusPill: 999,
  topSafeFallback: 59,
  bottomSafeFallback: 34,
  tabBarHeight: 58,
  tabBarBottomOffset: 24,
  iphoneWidth: 393,
  iphoneHeight: 852,
} as const;

export const SPRING = {
  standard: { damping: 20, stiffness: 220, mass: 0.9 },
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
