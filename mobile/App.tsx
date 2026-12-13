import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { NodeType, RootUnit } from '@shared/types';
import { AppProvider, useApp } from '@/store/AppContext';
import { LAYOUT, SPRING } from '@/theme/tokens';
import {
  CircularRevealOverlay,
  FilmGrainOverlay,
  TopDynamicIslandFade,
} from '@/components/ObsidianPrimitives';
import { FloatingTabBar, type MainTab } from '@/components/FloatingTabBar';
import { UnitNodeSessionModal } from '@/components/FlashcardDeckModal';
import { DailyReviewModal } from '@/components/DailyReviewModal';
import { ConfusableLabModal } from '@/components/ConfusableLabModal';
import { AffixCheatSheetModal, RootIndexModal } from '@/components/ReferenceModals';
import { LearnScreen } from '@/screens/LearnScreen';
import { SnapScreen } from '@/screens/SnapScreen';
import { StatsScreen } from '@/screens/StatsScreen';
import { ProfileScreen } from '@/screens/ProfileScreen';

function EtymosShell() {
  const { ready, storageError, palette, revealThemeFlash, units, wordsMap } = useApp();
  const insets = useSafeAreaInsets();
  const dims = useWindowDimensions();

  const [activeTab, setActiveTab] = useState<MainTab>('learn');
  const [focusedUnitId, setFocusedUnitId] = useState<string | null>(null);
  const [activeUnitSession, setActiveUnitSession] = useState<{
    unit: RootUnit;
    node: NodeType;
    initialWordId?: string;
  } | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [confusableOpen, setConfusableOpen] = useState(false);
  const [rootIndexOpen, setRootIndexOpen] = useState(false);
  const [affixOpen, setAffixOpen] = useState(false);

  // Desktop Web previews inside an authentic iPhone 16 393x852 logical frame; iOS runs edge-to-edge
  const isDesktopWeb = Platform.OS === 'web' && dims.width > 460;
  const frameWidth = isDesktopWeb ? LAYOUT.iphoneWidth : dims.width;
  const topInset =
    Platform.OS === 'ios'
      ? Math.max(insets.top, 48)
      : isDesktopWeb
      ? 48
      : Math.max(insets.top, 16);
  const bottomInset = Platform.OS === 'ios' ? insets.bottom : isDesktopWeb ? 20 : 12;

  const anyImmersiveOpen =
    Boolean(activeUnitSession) || reviewOpen || confusableOpen;
  const anyModalOpen = anyImmersiveOpen || rootIndexOpen || affixOpen;

  // Dinggao-inspired 0.96 spatial depth scale behind open modals
  const bgDepthScale = useSharedValue(1);
  const bgDepthOpacity = useSharedValue(1);

  useEffect(() => {
    bgDepthScale.value = withSpring(anyModalOpen ? 0.96 : 1, SPRING.liquid);
    bgDepthOpacity.value = withTiming(anyModalOpen ? 0.62 : 1, { duration: 220 });
  }, [anyModalOpen]);

  const depthContainerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: bgDepthScale.value }],
    opacity: bgDepthOpacity.value,
  }));

  const handleQuickReviewWord = (wordId: string) => {
    const w = wordsMap[wordId];
    if (!w) {
      setReviewOpen(true);
      return;
    }
    const unit = units.find((u) => u.id === w.unitId) ?? units[0];
    if (unit) {
      setActiveUnitSession({
        unit,
        node: w.difficulty === '进阶引申' ? 'deep' : 'core',
        initialWordId: w.id,
      });
    } else {
      setReviewOpen(true);
    }
  };

  const innerContent = (
    <View
      style={[
        styles.phoneCanvas,
        {
          backgroundColor: palette.bgCanvas,
          width: isDesktopWeb ? LAYOUT.iphoneWidth : '100%',
          height: isDesktopWeb ? Math.min(LAYOUT.iphoneHeight, dims.height - 28) : '100%',
          borderRadius: isDesktopWeb ? 46 : 0,
          borderWidth: isDesktopWeb ? 1.5 : 0,
          borderColor: isDesktopWeb ? 'rgba(255,255,255,0.12)' : 'transparent',
        },
      ]}
    >
      <StatusBar style={palette.mode === 'obsidian' ? 'light' : 'dark'} />

      {/* Subtle Optical Dark Dynamic Island on desktop web preview */}
      {isDesktopWeb && (
        <View pointerEvents="none" style={styles.webDynamicIslandWrap}>
          <View
            style={[
              styles.webDynamicIsland,
              {
                borderColor: 'rgba(255,255,255,0.10)',
                borderTopColor: 'rgba(255,255,255,0.22)',
                borderBottomColor: 'rgba(56, 189, 248, 0.22)',
              },
            ]}
          >
            <View style={styles.islandDot} />
            <View style={styles.islandLens} />
          </View>
        </View>
      )}

      {/* Top 16pt Dynamic Island Fade Mask */}
      <TopDynamicIslandFade palette={palette} topOffset={topInset} />

      {/* 1.8% Film Grain Anti-Banding Layer */}
      <FilmGrainOverlay visible={palette.mode === 'obsidian'} />

      {/* Visible Storage Error Banner (P0 #6) */}
      {storageError && (
        <View
          style={{
            position: 'absolute',
            top: topInset + 4,
            left: 16,
            right: 16,
            zIndex: 70,
            backgroundColor: 'rgba(244, 63, 94, 0.92)',
            borderRadius: 12,
            paddingHorizontal: 12,
            paddingVertical: 8,
          }}
        >
          <Text style={{ color: '#FAFAFA', fontSize: 12, fontWeight: '600' }}>
            {storageError}
          </Text>
        </View>
      )}

      {!ready ? (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={palette.accentPrimary} />
          <Text style={{ color: palette.textSecondary, fontSize: 13, marginTop: 12 }}>
            正在初始化词根引擎与本地记忆库...
          </Text>
        </View>
      ) : (
        <Animated.View style={[{ flex: 1 }, depthContainerStyle]}>
          {activeTab === 'learn' && (
            <LearnScreen
              containerWidth={frameWidth}
              topInset={topInset}
              focusedUnitId={focusedUnitId}
              onOpenReview={() => setReviewOpen(true)}
              onOpenConfusable={() => setConfusableOpen(true)}
              onOpenRootIndex={() => setRootIndexOpen(true)}
              onOpenAffixes={() => setAffixOpen(true)}
              onSelectUnitNode={(unit, node) => setActiveUnitSession({ unit, node })}
            />
          )}
          {activeTab === 'snap' && <SnapScreen topInset={topInset} />}
          {activeTab === 'stats' && (
            <StatsScreen
              topInset={topInset}
              containerWidth={frameWidth}
              onQuickReviewWord={handleQuickReviewWord}
            />
          )}
          {activeTab === 'profile' && <ProfileScreen topInset={topInset} />}
        </Animated.View>
      )}

      {/* Floating Glass Pill Tab Bar (slides out in immersive modes) */}
      <FloatingTabBar
        activeTab={activeTab}
        onSelect={setActiveTab}
        hidden={anyImmersiveOpen}
        palette={palette}
        bottomInset={bottomInset}
        containerWidth={frameWidth}
      />

      {/* Immersive Modals */}
      <UnitNodeSessionModal
        visible={Boolean(activeUnitSession)}
        unit={activeUnitSession?.unit ?? null}
        nodeType={activeUnitSession?.node ?? 'intro'}
        initialWordId={activeUnitSession?.initialWordId ?? null}
        onClose={() => setActiveUnitSession(null)}
      />
      <DailyReviewModal visible={reviewOpen} onClose={() => setReviewOpen(false)} />
      <ConfusableLabModal visible={confusableOpen} onClose={() => setConfusableOpen(false)} />
      <RootIndexModal
        visible={rootIndexOpen}
        onClose={() => setRootIndexOpen(false)}
        onJumpToUnit={(u) => {
          setFocusedUnitId(u.id);
          setActiveTab('learn');
        }}
      />
      <AffixCheatSheetModal visible={affixOpen} onClose={() => setAffixOpen(false)} />

      {/* Circular Reveal Theme Switch Overlay */}
      <CircularRevealOverlay
        active={revealThemeFlash.active}
        targetColor={revealThemeFlash.color}
      />
    </View>
  );

  if (isDesktopWeb) {
    return <View style={styles.desktopBackdrop}>{innerContent}</View>;
  }
  return innerContent;
}

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || '未知界面异常' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <View
          style={{
            flex: 1,
            backgroundColor: '#09090B',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            gap: 14,
          }}
        >
          <Text style={{ color: '#FAFAFA', fontSize: 18, fontWeight: '700' }}>
            界面发生异常已自动拦截
          </Text>
          <Text style={{ color: '#A1A1AA', fontSize: 13, textAlign: 'center', lineHeight: 20 }}>
            {this.state.message}
          </Text>
          <Pressable
            onPress={() => this.setState({ hasError: false, message: '' })}
            style={{
              backgroundColor: '#6366F1',
              paddingHorizontal: 20,
              paddingVertical: 11,
              borderRadius: 14,
            }}
          >
            <Text style={{ color: '#FAFAFA', fontSize: 14, fontWeight: '600' }}>恢复界面</Text>
          </Pressable>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <AppErrorBoundary>
          <AppProvider>
            <EtymosShell />
          </AppProvider>
        </AppErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  desktopBackdrop: {
    flex: 1,
    backgroundColor: '#030305',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
  },
  phoneCanvas: {
    overflow: 'hidden',
    position: 'relative',
  },
  webDynamicIslandWrap: {
    position: 'absolute',
    top: 10,
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 60,
  },
  webDynamicIsland: {
    width: 118,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#050608',
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 11,
  },
  islandDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#38BDF8',
    shadowColor: '#38BDF8',
    shadowOpacity: 0.9,
    shadowRadius: 4,
  },
  islandLens: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#111420',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
  },
  loader: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
