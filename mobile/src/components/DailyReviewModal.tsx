import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpenText,
  Camera,
  CheckCircle2,
  Headphones,
  Play,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react-native';
import type { ReviewGrade, WordEntry } from '@shared/types';
import { useApp } from '@/store/AppContext';
import { FONTS, LAYOUT, SPRING } from '@/theme/tokens';
import {
  AudioWaveform,
  ObsidianCard,
  OdometerNumber,
  PillBadge,
} from '@/components/ObsidianPrimitives';
import { speakChinese, speakEnglish, stopSpeaking } from '@/utils/speech';
import { triggerLight, triggerMedium, triggerSelection, triggerSuccess } from '@/utils/haptics';

export function DailyReviewModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const {
    palette,
    dailySession,
    wordsMap,
    reviewStates,
    snaps,
    preferences,
    submitReviewCard,
    startBonusConsolidation,
    generateContextStory,
  } = useApp();

  const [verified, setVerified] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [snapPreviewId, setSnapPreviewId] = useState<string | null>(null);
  const [contextStoryText, setContextStoryText] = useState('');
  const [contextStoryError, setContextStoryError] = useState<string | null>(null);
  const [generatingStory, setGeneratingStory] = useState(false);
  const [storyTooltipWord, setStoryTooltipWord] = useState<WordEntry | null>(null);
  const [ambientPlaying, setAmbientPlaying] = useState(false);

  const insets = useSafeAreaInsets();
  const cardShownAtRef = useRef<number>(Date.now());
  const ambientTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearRippleScale = useSharedValue(0.6);
  const clearRippleOpacity = useSharedValue(0);

  const currentWordId = dailySession.queue[0];
  const currentWord = currentWordId ? wordsMap[currentWordId] : undefined;
  const currentState = reviewStates.find((s) => s.wordId === currentWordId);
  const linkedSnap = currentState?.fromSnapId
    ? snaps.find((sn) => sn.id === currentState.fromSnapId)
    : undefined;

  const isDailyClear = dailySession.queue.length === 0;

  useEffect(() => {
    if (visible && currentWord) {
      cardShownAtRef.current = Date.now();
      setVerified(false);
      setSpeaking(true);
      speakEnglish(currentWord.spelling, 0.92, () => setSpeaking(false));
    }
  }, [visible, currentWordId]);

  useEffect(() => {
    if (visible && isDailyClear) {
      triggerSuccess();
      clearRippleScale.value = 0.4;
      clearRippleOpacity.value = 0.85;
      clearRippleScale.value = withSpring(2.2, SPRING.soft);
      clearRippleOpacity.value = withTiming(0, { duration: 700 });
    }
  }, [visible, isDailyClear]);

  useEffect(() => {
    return () => {
      if (ambientTimerRef.current) clearTimeout(ambientTimerRef.current);
      stopSpeaking();
    };
  }, []);

  const rippleAnim = useAnimatedStyle(() => ({
    transform: [{ scale: clearRippleScale.value }],
    opacity: clearRippleOpacity.value,
  }));

  const handleClose = () => {
    setAmbientPlaying(false);
    if (ambientTimerRef.current) clearTimeout(ambientTimerRef.current);
    stopSpeaking();
    setSnapPreviewId(null);
    setStoryTooltipWord(null);
    onClose();
  };

  const handleGrade = (grade: ReviewGrade) => {
    if (!currentWord) return;
    const elapsed = Date.now() - cardShownAtRef.current;
    if (grade === 'good') triggerSelection();
    else triggerMedium();
    submitReviewCard(currentWord.id, grade, elapsed);
    setVerified(false);
  };

  const handleGenerateContextStory = async () => {
    if (generatingStory) return;
    triggerLight();
    setGeneratingStory(true);
    setContextStoryError(null);
    setContextStoryText('');
    try {
      const res = await generateContextStory(dailySession.forgottenTodayIds, (chunk) => {
        setContextStoryText(chunk);
      });
      if (!res.ok) {
        setContextStoryError(res.error ?? '请先在「配置」页填写 AI API Key');
      }
    } finally {
      setGeneratingStory(false);
    }
  };

  const panX = useSharedValue(0);
  const panY = useSharedValue(0);

  const cardPanGesture = Gesture.Pan()
    .onUpdate((e) => {
      'worklet';
      panX.value = e.translationX;
      panY.value = Math.min(20, e.translationY);
    })
    .onEnd((e) => {
      'worklet';
      if (e.translationX > 95) {
        panX.value = withTiming(360, { duration: 160 }, (done) => {
          'worklet';
          if (done) {
            panX.value = 0;
            panY.value = 0;
            runOnJS(handleGrade)('good');
          }
        });
      } else if (e.translationX < -95) {
        panX.value = withTiming(-360, { duration: 160 }, (done) => {
          'worklet';
          if (done) {
            panX.value = 0;
            panY.value = 0;
            runOnJS(handleGrade)('again');
          }
        });
      } else if (e.translationY < -85) {
        panY.value = withTiming(-320, { duration: 160 }, (done) => {
          'worklet';
          if (done) {
            panX.value = 0;
            panY.value = 0;
            runOnJS(handleGrade)('hard');
          }
        });
      } else {
        panX.value = withSpring(0, SPRING.standard);
        panY.value = withSpring(0, SPRING.standard);
      }
    });

  const panAnimStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: panX.value },
      { translateY: panY.value },
      { rotate: `${Math.max(-12, Math.min(12, panX.value / 24))}deg` },
    ],
  }));

  // Ambient Audio Loop (磨耳朵随身听: English -> 2s pause -> Chinese -> Example)
  const toggleAmbientMode = () => {
    if (ambientPlaying) {
      setAmbientPlaying(false);
      if (ambientTimerRef.current) clearTimeout(ambientTimerRef.current);
      stopSpeaking();
      return;
    }
    if (!currentWord) return;
    setAmbientPlaying(true);
    const runCycle = (w: WordEntry) => {
      speakEnglish(w.spelling, 0.88, () => {
        ambientTimerRef.current = setTimeout(() => {
          speakChinese(w.shortMeaning, 1.0, () => {
            ambientTimerRef.current = setTimeout(() => {
              speakEnglish(w.examples.dailyEn, 0.9, () => {
                setAmbientPlaying(false);
              });
            }, 600);
          });
        }, 2000);
      });
    };
    runCycle(currentWord);
  };

  // Render bolded target words inside AI Context Story with tap-to-inspect glass tooltip
  const renderInteractiveStory = (text: string) => {
    const parts = text.split(/(\*\*[^*]+\*\*)/g);
    return (
      <Text style={[styles.storyBody, { color: palette.textPrimary }]}>
        {parts.map((seg, i) => {
          if (seg.startsWith('**') && seg.endsWith('**')) {
            const clean = seg.slice(2, -2);
            const found = Object.values(wordsMap).find(
              (w) => w.spelling.toLowerCase() === clean.toLowerCase()
            );
            return (
              <Text
                key={i}
                onPress={() => {
                  if (found) {
                    triggerLight();
                    setStoryTooltipWord(found);
                  }
                }}
                style={{
                  color: palette.accentSecondary,
                  fontWeight: '700',
                  textDecorationLine: 'underline',
                }}
              >
                {clean}
              </Text>
            );
          }
          return <Text key={i}>{seg}</Text>;
        })}
      </Text>
    );
  };

  if (!visible) return null;

  const pct = dailySession.percentage;
  const total = Math.max(1, dailySession.lockedTotal);
  const cyanW = `${Math.min(100, (dailySession.passedCount / total) * 100)}%` as const;
  const amberW = `${Math.min(100, (dailySession.relearningCount / total) * 100)}%` as const;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={handleClose}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: palette.bgCanvas }}>
      <View style={[styles.root, { backgroundColor: palette.bgCanvas, paddingTop: Math.max(insets.top + 8, 52) }]}>
        {/* Top 3pt Luminous Progress Bar directly below Dynamic Island */}
        <View style={[styles.topProgressTrack, { backgroundColor: palette.trackLocked }]}>
          <View style={[styles.topProgressFill, { width: `${pct}%`, backgroundColor: palette.accentSecondary }]} />
        </View>

        {/* Header Row with Live Odometer Percentage */}
        <View style={styles.headerRow}>
          <Pressable onPress={handleClose} style={[styles.iconBtn, { backgroundColor: palette.bgSurface2 }]}>
            <X size={18} color={palette.textPrimary} />
          </Pressable>

          <View style={{ alignItems: 'center' }}>
            <Text style={[styles.headerTitle, { color: palette.textPrimary }]}>每日主动回忆</Text>
            <Text style={[styles.headerSub, { color: palette.textMuted }]}>
              已通过 {dailySession.passedCount} / 锁定 {dailySession.lockedTotal} 词
              {dailySession.bonusCount > 0 ? ` · +${dailySession.bonusCount} 额外巩固` : ''}
            </Text>
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <OdometerNumber
              value={pct}
              size={22}
              color={pct >= 100 ? palette.accentSecondary : palette.textPrimary}
              reducedMotion={preferences.motionLevel === 'reduced'}
            />
          </View>
        </View>

        {/* 3-Segment Anti-Frustration Progress Bar */}
        <View style={styles.segBarWrap}>
          <View style={[styles.segTrack, { backgroundColor: palette.trackLocked }]}>
            <View style={{ width: cyanW, height: 4, backgroundColor: palette.accentSecondary }} />
            <View style={{ width: amberW, height: 4, backgroundColor: palette.warning }} />
          </View>
          <View style={styles.segLegendRow}>
            <Text style={[styles.segLegend, { color: palette.accentSecondary }]}>
              已巩固 {dailySession.passedCount}
            </Text>
            <Text style={[styles.segLegend, { color: palette.warning }]}>
              需要再练 {dailySession.relearningCount}
            </Text>
            <Text style={[styles.segLegend, { color: palette.textMuted }]}>
              待复习 {dailySession.remainingCount}
            </Text>
          </View>
        </View>

        {dailySession.lockedTotal === 0 && dailySession.queue.length === 0 ? (
          <View style={{ flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center' }}>
            <ObsidianCard palette={palette} active style={{ width: '100%', alignItems: 'center', gap: 14, paddingVertical: 28 }}>
              <CheckCircle2 size={36} color={palette.accentPrimary} strokeWidth={1.8} />
              <Text style={[styles.clearHeading, { color: palette.textPrimary }]}>今日暂无待复习词条</Text>
              <Text style={[styles.clearSub, { color: palette.textSecondary, textAlign: 'center', lineHeight: 20 }]}>
                你还没有积累到期旧词。先回「闯关」完成 Unit 01 词根星轨学习，系统将按智能间隔复习自动安排每日复习。
              </Text>
              <Pressable
                onPress={handleClose}
                style={[styles.primaryBtn, { backgroundColor: palette.accentPrimary, width: '100%' }]}
              >
                <Text style={[styles.primaryBtnText, { color: palette.onAccentPrimary }]}>返回词根星轨开始学习</Text>
              </Pressable>
            </ObsidianCard>
          </View>
        ) : isDailyClear ? (
          /* 100% DAILY CLEAR CONVERGENCE + AI CONTEXT STORY */
          <ScrollView contentContainerStyle={styles.clearContainer} showsVerticalScrollIndicator={false}>
            <View style={styles.rippleStage}>
              <Animated.View
                pointerEvents="none"
                style={[
                  styles.rippleCircle,
                  { borderColor: palette.accentSecondary },
                  rippleAnim,
                ]}
              />
              <View
                style={[
                  styles.clearBadge,
                  {
                    backgroundColor: 'rgba(45, 212, 191, 0.14)',
                    borderColor: palette.accentSecondary,
                  },
                ]}
              >
                <CheckCircle2 size={38} color={palette.accentSecondary} strokeWidth={2} />
              </View>
            </View>

            <Text style={[styles.clearHeading, { color: palette.textPrimary }]}>今日复习 100% 达成</Text>
            <Text style={[styles.clearSub, { color: palette.textSecondary }]}>
              记忆曲线已稳固 · 明日预计到期 {dailySession.tomorrowDueEstimate} 词
            </Text>

            {/* Settlement Bento Grid */}
            <View style={styles.bentoRow}>
              <ObsidianCard palette={palette} style={{ flex: 1, gap: 4 }}>
                <Text style={[styles.metricLabel, { color: palette.textMuted }]}>一次通过率</Text>
                <Text style={[styles.metricVal, { color: palette.accentSecondary }]}>
                  {dailySession.firstPassRate}%
                </Text>
              </ObsidianCard>
              <ObsidianCard palette={palette} style={{ flex: 1, gap: 4 }}>
                <Text style={[styles.metricLabel, { color: palette.textMuted }]}>平均反应耗时</Text>
                <Text style={[styles.metricVal, { color: palette.textPrimary }]}>
                  {(dailySession.avgResponseMs / 1000).toFixed(1)}s
                </Text>
              </ObsidianCard>
            </View>

            {/* AI Context Story Micro-Reader Card */}
            <ObsidianCard palette={palette} active style={{ width: '100%', gap: 12 }}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <BookOpenText size={17} color={palette.accentSecondary} />
                  <Text style={[styles.cardTitle, { color: palette.textPrimary }]}>
                    难词串联微读卡 ({preferences.contextStoryGenre})
                  </Text>
                </View>
                <PillBadge
                  label="<=150词"
                  color={palette.accentSecondary}
                  bgColor="rgba(45,212,191,0.12)"
                  mono
                />
              </View>

              <Text style={{ fontSize: 12.5, color: palette.textSecondary, lineHeight: 19 }}>
                把今日模糊/遗忘的难词串联成一篇语境微小说，轻点高亮单词弹出释义气泡。
              </Text>

              {contextStoryError && (
                <Text style={{ color: palette.danger, fontSize: 12, lineHeight: 18 }}>
                  {contextStoryError}
                </Text>
              )}

              {contextStoryText ? (
                <ObsidianCard palette={palette} sub style={{ gap: 10 }}>
                  {renderInteractiveStory(contextStoryText)}
                  {storyTooltipWord && (
                    <View
                      style={[
                        styles.storyTooltip,
                        { backgroundColor: palette.bgGlass, borderColor: palette.borderActive },
                      ]}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={{ color: palette.accentSecondary, fontWeight: '700', fontSize: 13 }}>
                          {storyTooltipWord.spelling} {storyTooltipWord.usIpa}
                        </Text>
                        <Pressable onPress={() => setStoryTooltipWord(null)}>
                          <X size={14} color={palette.textMuted} />
                        </Pressable>
                      </View>
                      <Text style={{ color: palette.textPrimary, fontSize: 13 }}>
                        {storyTooltipWord.pos} {storyTooltipWord.shortMeaning} · {storyTooltipWord.evolutionChain}
                      </Text>
                    </View>
                  )}
                </ObsidianCard>
              ) : null}

              <Pressable
                onPress={handleGenerateContextStory}
                style={[styles.primaryBtn, { backgroundColor: palette.accentPrimary }]}
              >
                <Sparkles size={15} color="#FAFAFA" />
                <Text style={styles.primaryBtnText}>
                  {generatingStory
                    ? 'AI 正在串联今日难词...'
                    : contextStoryText
                    ? '重新生成串联微读'
                    : '生成今日难词串联短文'}
                </Text>
              </Pressable>
            </ObsidianCard>

            {/* Overflow Bonus Consolidation */}
            <Pressable
              onPress={() => {
                triggerLight();
                startBonusConsolidation();
              }}
              style={[
                styles.secondaryBtn,
                { backgroundColor: palette.bgSurface2, borderColor: palette.borderSubtle },
              ]}
            >
              <Text style={{ color: palette.textPrimary, fontWeight: '600', fontSize: 14 }}>
                再练薄弱词（+额外巩固）
              </Text>
            </Pressable>
          </ScrollView>
        ) : currentWord ? (
          /* TWO-STAGE RAPID ACTIVE RECALL CARD */
          <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: 26, justifyContent: 'space-between' }}>
            {/* Ambient Audio Mini Strip */}
            <View style={styles.rowBetween}>
              <PillBadge
                label={
                  currentState
                    ? `间隔 ${currentState.lastIntervalDays} 天 · 曾错 ${currentState.lapses} 次`
                    : '首次巩固'
                }
                color={currentState && currentState.lapses > 0 ? palette.warning : palette.textSecondary}
                bgColor={palette.bgSurface2}
                mono
              />
              <Pressable
                onPress={toggleAmbientMode}
                style={[
                  styles.ambientPill,
                  {
                    backgroundColor: ambientPlaying ? 'rgba(45,212,191,0.16)' : palette.bgSurface2,
                    borderColor: ambientPlaying ? palette.accentSecondary : palette.borderSubtle,
                  },
                ]}
              >
                <Headphones size={13} color={ambientPlaying ? palette.accentSecondary : palette.textSecondary} />
                <Text
                  style={{
                    fontSize: 11,
                    fontWeight: '600',
                    color: ambientPlaying ? palette.accentSecondary : palette.textSecondary,
                  }}
                >
                  {ambientPlaying ? '磨耳朵播报中' : '磨耳朵随身听'}
                </Text>
                {ambientPlaying ? (
                  <Square size={10} color={palette.accentSecondary} />
                ) : (
                  <Play size={10} color={palette.textSecondary} />
                )}
              </Pressable>
            </View>

            {/* Recall / Verify Card with Pan Swipe Gesture (Left=Again, Up=Hard, Right=Good) */}
            <GestureDetector gesture={cardPanGesture}>
              <Animated.View style={[{ flex: 1, marginVertical: 14 }, panAnimStyle]}>
                <Pressable
                  onPress={() => {
                    triggerLight();
                    setVerified(true);
                  }}
                  style={{ flex: 1 }}
                >
                  <ObsidianCard palette={palette} active={verified} style={{ flex: 1, justifyContent: 'space-between' }}>
                <View style={{ alignItems: 'center', gap: 12, paddingTop: 18 }}>
                  <Text style={[styles.recallWord, { color: palette.textPrimary }]}>
                    {currentWord.spelling}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setSpeaking(true);
                      speakEnglish(currentWord.spelling, 0.9, () => setSpeaking(false));
                    }}
                    style={[styles.ipaChip, { backgroundColor: palette.bgSurface2 }]}
                  >
                    <Volume2 size={15} color={palette.accentSecondary} />
                    <Text style={[styles.ipaMono, { color: palette.textSecondary }]}>
                      {currentWord.usIpa}
                    </Text>
                    <AudioWaveform playing={speaking} color={palette.accentSecondary} />
                  </Pressable>
                </View>

                {/* Cloze sentence always visible on front */}
                <ObsidianCard palette={palette} sub style={{ gap: 6 }}>
                  <Text style={[styles.tinyLabel, { color: palette.textMuted }]}>主动回忆语境句</Text>
                  <Text style={[styles.clozeEn, { color: palette.textPrimary }]}>
                    {currentWord.examples.clozeEn}
                  </Text>
                </ObsidianCard>

                {/* Tap-to-verify reveal block */}
                {verified ? (
                  <View style={{ gap: 10 }}>
                    <ObsidianCard palette={palette} sub style={{ gap: 6, borderLeftWidth: 2, borderLeftColor: palette.accentSecondary }}>
                      <Text style={[styles.verifiedDef, { color: palette.textPrimary }]}>
                        {currentWord.pos} {currentWord.shortMeaning} · {currentWord.fullMeaning}
                      </Text>
                      <Text style={{ color: palette.accentPrimary, fontSize: 12.5, fontWeight: '600' }}>
                        {currentWord.evolutionChain}
                      </Text>
                      <Text style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 19 }}>
                        {currentWord.memoryStory}
                      </Text>
                    </ObsidianCard>

                    {linkedSnap && (
                      <Pressable
                        onPress={() => setSnapPreviewId(linkedSnap.id)}
                        style={[styles.snapOriginBadge, { backgroundColor: 'rgba(244,63,94,0.12)', borderColor: 'rgba(244,63,94,0.35)' }]}
                      >
                        <Camera size={13} color={palette.danger} />
                        <Text style={{ color: palette.danger, fontSize: 12, fontWeight: '600' }}>
                          源自错题拍照 · 轻点查看原题切片
                        </Text>
                      </Pressable>
                    )}
                  </View>
                ) : (
                  <View style={{ alignItems: 'center', paddingVertical: 14 }}>
                    <Text style={{ color: palette.textMuted, fontSize: 13 }}>
                      轻点卡片任意区域展开验证释义与词根公式
                    </Text>
                  </View>
                )}
                  </ObsidianCard>
                </Pressable>
              </Animated.View>
            </GestureDetector>

            {/* Bottom Thumb Zone Controls */}
            <View style={styles.thumbRow}>
              <Pressable
                onPress={() => handleGrade('again')}
                style={[styles.gradeBtn, { backgroundColor: 'rgba(244,63,94,0.12)', borderColor: 'rgba(244,63,94,0.4)' }]}
              >
                <ArrowLeft size={16} color={palette.danger} />
                <Text style={[styles.gradeTxt, { color: palette.danger }]}>忘记 · 回炉</Text>
              </Pressable>
              <Pressable
                onPress={() => handleGrade('hard')}
                style={[styles.gradeBtn, { backgroundColor: 'rgba(245,158,11,0.12)', borderColor: 'rgba(245,158,11,0.4)' }]}
              >
                <ArrowUp size={16} color={palette.warning} />
                <Text style={[styles.gradeTxt, { color: palette.warning }]}>模糊</Text>
              </Pressable>
              <Pressable
                onPress={() => handleGrade('good')}
                style={[styles.gradeBtn, { backgroundColor: 'rgba(45,212,191,0.16)', borderColor: 'rgba(45,212,191,0.45)' }]}
              >
                <ArrowRight size={16} color={palette.accentSecondary} />
                <Text style={[styles.gradeTxt, { color: palette.accentSecondary }]}>记住</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Linked Error Snap Mini Overlay */}
        {snapPreviewId && linkedSnap && (
          <View style={styles.overlayBackdrop}>
            <ObsidianCard palette={palette} active style={{ width: '90%', gap: 12 }}>
              <View style={styles.rowBetween}>
                <Text style={{ color: palette.textPrimary, fontSize: 15, fontWeight: '700' }}>
                  原错题切片
                </Text>
                <Pressable onPress={() => setSnapPreviewId(null)}>
                  <X size={18} color={palette.textSecondary} />
                </Pressable>
              </View>
              <Text style={{ color: palette.textPrimary, fontSize: 13.5, lineHeight: 20 }}>
                {linkedSnap.ocrText}
              </Text>
              {linkedSnap.wrongChoice && (
                <Text style={{ color: palette.danger, fontSize: 12.5, fontWeight: '600' }}>
                  曾选错项：{linkedSnap.wrongChoice}
                </Text>
              )}
              <Text style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 19 }}>
                {linkedSnap.analysisMarkdown}
              </Text>
            </ObsidianCard>
          </View>
        )}
      </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 52, width: '100%', maxWidth: LAYOUT.iphoneWidth, alignSelf: 'center' },
  topProgressTrack: { height: 3, width: '100%' },
  topProgressFill: { height: 3 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 15, fontWeight: '600' },
  headerSub: { fontSize: 11, fontFamily: FONTS.mono, marginTop: 2 },
  segBarWrap: { paddingHorizontal: 16, marginBottom: 12, gap: 5 },
  segTrack: {
    height: 4,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  segLegendRow: { flexDirection: 'row', justifyContent: 'space-between' },
  segLegend: { fontSize: 11, fontFamily: FONTS.mono },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  ambientPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  recallWord: { fontSize: 36, fontWeight: '700', letterSpacing: -0.6 },
  ipaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
  },
  ipaMono: { fontFamily: FONTS.mono, fontSize: 13 },
  tinyLabel: { fontSize: 11, fontWeight: '600' },
  clozeEn: { fontSize: 15, lineHeight: 22, fontWeight: '500' },
  verifiedDef: { fontSize: 15, fontWeight: '600', lineHeight: 21 },
  snapOriginBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  thumbRow: { flexDirection: 'row', gap: 10 },
  gradeBtn: {
    flex: 1,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  gradeTxt: { fontSize: 14, fontWeight: '600' },
  clearContainer: {
    padding: 16,
    alignItems: 'center',
    gap: 14,
    paddingBottom: 44,
  },
  rippleStage: {
    width: 110,
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  rippleCircle: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 2,
  },
  clearBadge: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearHeading: { fontSize: 22, fontWeight: '700' },
  clearSub: { fontSize: 13.5 },
  bentoRow: { flexDirection: 'row', gap: 12, width: '100%' },
  metricLabel: { fontSize: 12 },
  metricVal: { fontSize: 26, fontFamily: FONTS.mono, fontWeight: '700' },
  cardTitle: { fontSize: 14.5, fontWeight: '600' },
  storyBody: { fontSize: 14, lineHeight: 23 },
  storyTooltip: {
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    gap: 4,
  },
  primaryBtn: {
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryBtnText: { color: '#FAFAFA', fontSize: 14, fontWeight: '600' },
  secondaryBtn: {
    width: '100%',
    height: 46,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
});
