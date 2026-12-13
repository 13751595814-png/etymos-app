import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Line, Text as SvgText } from 'react-native-svg';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  GitBranch,
  Layers,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react-native';
import type {
  BossPrefixQuiz,
  MorphemePart,
  NodeType,
  PhraseEntry,
  ReviewGrade,
  RootUnit,
  WordEntry,
} from '@shared/types';
import { useApp } from '@/store/AppContext';
import { FONTS, LAYOUT, SPRING } from '@/theme/tokens';
import { AudioWaveform, ObsidianCard, PillBadge } from '@/components/ObsidianPrimitives';
import { EtymologyVisualCard } from '@/components/EtymologyVisualCard';
import { speakEnglish } from '@/utils/speech';
import { triggerError, triggerLight, triggerMedium, triggerSuccess } from '@/utils/haptics';

/**
 * Fullscreen modal handling all 5 unit cognitive nodes:
 * - intro: Root Origin Story Card (80-120 chars + imagery anchor)
 * - core / deep: 4-Dimension Root Flashcard Deck (with depth stack, 3D flip, morpheme tooltip, Etymology Star Graph, AI story rewrite)
 * - phrase: Unit High-Frequency Phrase Deck (pattern, shortMeaning, pitfallTip, cloze, bilingual example)
 * - boss: Unit Boss Prefix Spelling Quiz (4 prefix options -> target word + explanation)
 */
export function UnitNodeSessionModal({
  visible,
  unit,
  nodeType,
  initialWordId,
  onClose,
}: {
  visible: boolean;
  unit: RootUnit | null;
  nodeType: NodeType;
  initialWordId?: string | null;
  onClose: () => void;
}) {
  const {
    palette,
    wordsMap,
    phrases,
    bossQuizzes,
    preferences,
    completeUnitNode,
    recordStudyGrade,
    saveNodeCheckpoint,
    nodeCheckpoints,
    remainingNewQuota,
    enqueueWordForReview,
    rewriteWordStory,
    reviewStates,
  } = useApp();

  const [index, setIndex] = useState(0);
  const [phraseRevealed, setPhraseRevealed] = useState(false);
  const [quotaBypassed, setQuotaBypassed] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [selectedMorpheme, setSelectedMorpheme] = useState<MorphemePart | null>(null);
  const [speaking, setSpeaking] = useState(false);
  const [revealedDailyZh, setRevealedDailyZh] = useState(false);
  const [revealedExamZh, setRevealedExamZh] = useState(false);
  const [revealedClozeZh, setRevealedClozeZh] = useState(false);
  const [showStarGraph, setShowStarGraph] = useState(false);
  const [aiStoryOverride, setAiStoryOverride] = useState<Record<string, string>>({});
  const [storyError, setStoryError] = useState<string | null>(null);
  const [rewriting, setRewriting] = useState(false);
  const [bossChoice, setBossChoice] = useState<string | null>(null);
  const [bossCorrectCount, setBossCorrectCount] = useState(0);
  const [bossFailed, setBossFailed] = useState(false);
  const [finished, setFinished] = useState(false);
  const [dragMood, setDragMood] = useState<'none' | 'again' | 'hard' | 'good'>('none');

  const insets = useSafeAreaInsets();
  const flipVal = useSharedValue(0);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);

  const unitWords = useMemo(() => {
    if (!unit) return [];
    const all = unit.wordIds.map((id) => wordsMap[id]).filter(Boolean);
    if (nodeType === 'core') {
      const core = all.filter((w) => w.difficulty === '基础高频');
      return core.length > 0 ? core : all.slice(0, Math.ceil(all.length / 2));
    }
    if (nodeType === 'deep') {
      const deep = all.filter((w) => w.difficulty === '进阶引申');
      return deep.length > 0 ? deep : all.slice(Math.floor(all.length / 2));
    }
    return all;
  }, [unit, wordsMap, nodeType]);

  const unitPhrases = useMemo(() => {
    if (!unit) return [];
    const byIds = phrases.filter((p) => unit.phraseIds.includes(p.id) || p.unitId === unit.id);
    return byIds.length > 0 ? byIds : phrases.slice(0, 5);
  }, [unit, phrases]);

  const unitBossQuizzes = useMemo(() => {
    if (!unit) return [];
    const byIds = bossQuizzes.filter((q) => unit.bossQuizIds.includes(q.id) || q.unitId === unit.id);
    return byIds.length > 0 ? byIds : bossQuizzes.slice(0, 4);
  }, [unit, bossQuizzes]);

  const resetCardUi = () => {
    setFlipped(false);
    setPhraseRevealed(false);
    flipVal.value = withSpring(0, SPRING.standard);
    setSelectedMorpheme(null);
    setRevealedDailyZh(false);
    setRevealedExamZh(false);
    setRevealedClozeZh(false);
    setBossChoice(null);
    setDragMood('none');
  };

  // Restore saved resume checkpoint or jump to requested initialWordId when modal opens
  useEffect(() => {
    if (!visible || !unit) return;
    setQuotaBypassed(false);
    if (initialWordId) {
      const found = unitWords.findIndex((w) => w.id === initialWordId);
      if (found >= 0) {
        setIndex(found);
        return;
      }
    }
    const savedIdx = nodeCheckpoints[`${unit.id}:${nodeType}`] ?? 0;
    const maxLen =
      nodeType === 'phrase'
        ? unitPhrases.length
        : nodeType === 'boss'
        ? unitBossQuizzes.length
        : unitWords.length;
    setIndex(maxLen > 0 ? Math.min(savedIdx, maxLen - 1) : 0);
  }, [visible, unit?.id, nodeType, initialWordId]);

  const handleClose = () => {
    if (unit && !finished && index > 0 && (nodeType === 'core' || nodeType === 'deep' || nodeType === 'phrase')) {
      saveNodeCheckpoint(unit.id, nodeType, index);
    }
    setIndex(0);
    setFinished(false);
    setBossFailed(false);
    setBossCorrectCount(0);
    setShowStarGraph(false);
    setStoryError(null);
    resetCardUi();
    onClose();
  };

  const finishNode = () => {
    if (!unit) return;
    if (nodeType === 'boss' && unitBossQuizzes.length > 0) {
      const passNeeded = Math.ceil(unitBossQuizzes.length * 0.6);
      if (bossCorrectCount < passNeeded) {
        triggerError();
        setBossFailed(true);
        return;
      }
    }
    triggerSuccess();
    completeUnitNode(unit.id, nodeType);
    setFinished(true);
  };

  const toggleFlip = () => {
    triggerLight();
    const next = !flipped;
    setFlipped(next);
    flipVal.value = withSpring(next ? 1 : 0, SPRING.standard);
  };

  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${interpolate(flipVal.value, [0, 1], [0, 180])}deg` }],
    opacity: interpolate(flipVal.value, [0, 0.49, 0.5, 1], [1, 1, 0, 0]),
  }));

  const backStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${interpolate(flipVal.value, [0, 1], [180, 360])}deg` }],
    opacity: interpolate(flipVal.value, [0, 0.5, 0.51, 1], [0, 0, 1, 1]),
  }));

  const panTiltStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: panX.value },
      { translateY: panY.value },
      { rotate: `${Math.max(-12, Math.min(12, panX.value / 24))}deg` },
    ],
  }));

  if (!visible || !unit) return null;

  const currentWord: WordEntry | undefined = unitWords[index];
  const currentPhrase: PhraseEntry | undefined = unitPhrases[index];
  const currentBoss: BossPrefixQuiz | undefined = unitBossQuizzes[index];
  const siblingWords = unit.wordIds.map((id) => wordsMap[id]).filter(Boolean).slice(0, 12);
  const masteredSet = new Set(reviewStates.filter((s) => s.reps > 0).map((s) => s.wordId));

  const playWordAudio = (text: string) => {
    setSpeaking(true);
    speakEnglish(text, 0.9, () => setSpeaking(false));
  };

  const handleWordGrade = (grade: ReviewGrade) => {
    triggerMedium();
    setDragMood(grade);
    if (currentWord) {
      recordStudyGrade(currentWord.id, grade);
    }
    setTimeout(() => {
      if (index + 1 >= unitWords.length) {
        finishNode();
      } else {
        const nextIdx = index + 1;
        setIndex(nextIdx);
        if (unit) saveNodeCheckpoint(unit.id, nodeType, nextIdx);
        resetCardUi();
      }
    }, 180);
  };

  const flashcardPan = Gesture.Pan()
    .enabled(!flipped)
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
            runOnJS(handleWordGrade)('good');
          }
        });
      } else if (e.translationX < -95) {
        panX.value = withTiming(-360, { duration: 160 }, (done) => {
          'worklet';
          if (done) {
            panX.value = 0;
            panY.value = 0;
            runOnJS(handleWordGrade)('again');
          }
        });
      } else if (e.translationY < -85) {
        panY.value = withTiming(-320, { duration: 160 }, (done) => {
          'worklet';
          if (done) {
            panX.value = 0;
            panY.value = 0;
            runOnJS(handleWordGrade)('hard');
          }
        });
      } else {
        panX.value = withSpring(0, SPRING.standard);
        panY.value = withSpring(0, SPRING.standard);
      }
    });

  const handleRewriteStory = async (word: WordEntry) => {
    if (rewriting) return;
    triggerLight();
    setRewriting(true);
    setStoryError(null);
    try {
      const res = await rewriteWordStory(word, preferences.storyStyle, (chunk) => {
        setAiStoryOverride((prev) => ({ ...prev, [word.id]: chunk }));
      });
      if (!res.ok) {
        setStoryError(res.error ?? '请先在「配置」页填写 AI API Key');
      }
    } finally {
      setRewriting(false);
    }
  };

  const moodTint =
    dragMood === 'again'
      ? 'rgba(244, 63, 94, 0.16)'
      : dragMood === 'hard'
      ? 'rgba(245, 158, 11, 0.16)'
      : dragMood === 'good'
      ? 'rgba(45, 212, 191, 0.16)'
      : 'transparent';

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={handleClose}>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: palette.bgCanvas }}>
        <View style={[styles.root, { backgroundColor: palette.bgCanvas, paddingTop: Math.max(insets.top + 8, 52) }]}>
        {/* Ambient swipe glow */}
        {dragMood !== 'none' && (
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: moodTint }]} />
        )}

        {/* Top Bar */}
        <View style={[styles.topBar, { borderBottomColor: palette.borderSubtle }]}>
          <Pressable onPress={handleClose} style={[styles.closeBtn, { backgroundColor: palette.bgSurface2 }]}>
            <X size={18} color={palette.textPrimary} strokeWidth={1.8} />
          </Pressable>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[styles.topUnitLabel, { color: palette.textPrimary }]} numberOfLines={1}>
              {unit.code} · {unit.coreMeaning}
            </Text>
            <Text style={[styles.topSubLabel, { color: palette.textMuted }]}>
              {nodeType === 'intro'
                ? '词根起源卡'
                : nodeType === 'core'
                ? `基础高频族 · ${Math.min(index + 1, unitWords.length)} / ${unitWords.length}`
                : nodeType === 'deep'
                ? `进阶引申族 · ${Math.min(index + 1, unitWords.length)} / ${unitWords.length}`
                : nodeType === 'phrase'
                ? `高频短语 · ${Math.min(index + 1, unitPhrases.length)} / ${unitPhrases.length}`
                : `Boss 拼词试炼 · ${Math.min(index + 1, unitBossQuizzes.length)} / ${unitBossQuizzes.length}`}
            </Text>
          </View>
          <View style={{ width: 34 }} />
        </View>

        {/* BOSS FAILED RETRY SCREEN */}
        {bossFailed ? (
          <View style={styles.centerBox}>
            <ObsidianCard palette={palette} style={{ width: '100%', alignItems: 'center', gap: 14, paddingVertical: 28, borderColor: palette.danger }}>
              <Text style={[styles.doneTitle, { color: palette.danger }]}>试炼未达通关线</Text>
              <Text style={[styles.doneDesc, { color: palette.textSecondary }]}>
                本轮命中 {bossCorrectCount} / {unitBossQuizzes.length} 题（需至少答对 60% 才可点亮本单元）。
              </Text>
              <Pressable
                onPress={() => {
                  setIndex(0);
                  setBossChoice(null);
                  setBossCorrectCount(0);
                  setBossFailed(false);
                }}
                style={[styles.primaryCta, { backgroundColor: palette.accentPrimary, width: '100%' }]}
              >
                <Text style={styles.primaryCtaText}>重新挑战 Boss 试炼</Text>
              </Pressable>
            </ObsidianCard>
          </View>
        ) : finished ? (
          <View style={styles.centerBox}>
            <ObsidianCard palette={palette} active style={{ width: '100%', alignItems: 'center', gap: 14, paddingVertical: 28 }}>
              <View style={[styles.doneHalo, { backgroundColor: 'rgba(45, 212, 191, 0.16)', borderColor: palette.accentSecondary }]}>
                <Check size={32} color={palette.accentSecondary} strokeWidth={2.4} />
              </View>
              <Text style={[styles.doneTitle, { color: palette.textPrimary }]}>节点通关</Text>
              <Text style={[styles.doneDesc, { color: palette.textSecondary }]}>
                {nodeType === 'boss'
                  ? `Boss 拼词试炼完成 · 命中 ${bossCorrectCount} / ${unitBossQuizzes.length} 题，本单元星轨已点亮。`
                  : '新掌握词条已归入明日复习池，不拉低今日复习百分比。'}
              </Text>
              <Pressable
                onPress={handleClose}
                style={[styles.primaryCta, { backgroundColor: palette.accentPrimary, width: '100%' }]}
              >
                <Text style={styles.primaryCtaText}>返回星轨路径</Text>
              </Pressable>
            </ObsidianCard>
          </View>
        ) : nodeType === 'intro' ? (
          /* 1. ROOT ORIGIN CARD */
          <ScrollView contentContainerStyle={styles.scrollBody}>
            <ObsidianCard palette={palette} active style={{ gap: 16, padding: 20 }}>
              <View style={styles.rowBetween}>
                <PillBadge
                  label={unit.kind === 'root' ? '拉丁 / 希腊词根' : '古英语基础主题'}
                  color={unit.kind === 'root' ? palette.accentSecondary : palette.warning}
                  bgColor={
                    unit.kind === 'root'
                      ? 'rgba(45, 212, 191, 0.14)'
                      : 'rgba(245, 158, 11, 0.14)'
                  }
                />
                <PillBadge
                  label={unit.imageryTag}
                  color={palette.textSecondary}
                  bgColor={palette.bgSurface2}
                />
              </View>

              <View style={{ paddingVertical: 14, alignItems: 'center', gap: 8 }}>
                <Text style={[styles.heroRoot, { color: palette.accentSecondary }]}>{unit.code}</Text>
                <Text style={[styles.heroMeaning, { color: palette.textPrimary }]}>{unit.coreMeaning}</Text>
                <Text style={[styles.heroOriginLang, { color: palette.textMuted }]}>{unit.originLanguage}</Text>
              </View>

              <ObsidianCard palette={palette} sub style={{ borderLeftWidth: 2, borderLeftColor: palette.accentSecondary }}>
                <Text style={[styles.subLabel, { color: palette.accentSecondary }]}>起源意象故事</Text>
                <Text style={[styles.storyText, { color: palette.textPrimary }]}>{unit.originStory}</Text>
              </ObsidianCard>

              {/* Visual Diagram Preview in Unit Origin Card (e.g. hydrogen for -hydr-) */}
              {siblingWords.length > 0 && (
                <EtymologyVisualCard
                  word={
                    siblingWords.find((w) => w.spelling.toLowerCase() === 'hydrogen') ??
                    siblingWords[0]
                  }
                  unit={unit}
                  palette={palette}
                />
              )}

              <View style={{ gap: 8 }}>
                <Text style={[styles.subLabel, { color: palette.textSecondary }]}>
                  本单元词族预览（{unit.wordIds.length} 词）
                </Text>
                <View style={styles.chipWrap}>
                  {siblingWords.map((w) => (
                    <View key={w.id} style={[styles.previewPill, { backgroundColor: palette.bgSurface2, borderColor: palette.borderSubtle }]}>
                      <Text style={[styles.previewWord, { color: palette.textPrimary }]}>{w.spelling}</Text>
                      <Text style={[styles.previewMean, { color: palette.textMuted }]}>{w.shortMeaning}</Text>
                    </View>
                  ))}
                </View>
              </View>

              <Pressable onPress={finishNode} style={[styles.primaryCta, { backgroundColor: palette.accentPrimary }]}>
                <Sparkles size={16} color={palette.onAccentPrimary} strokeWidth={2} />
                <Text style={[styles.primaryCtaText, { color: palette.onAccentPrimary }]}>开始学习本组单词</Text>
              </Pressable>
            </ObsidianCard>
          </ScrollView>
        ) : nodeType === 'phrase' && currentPhrase ? (
          /* 4. PHRASE NODE — Blind-First Active Recall (Cloze First -> Tap to Reveal Pattern & Explanation) */
          <ScrollView contentContainerStyle={styles.scrollBody}>
            <ObsidianCard palette={palette} active style={{ gap: 14, padding: 20 }}>
              <View style={styles.rowBetween}>
                <PillBadge
                  label={
                    currentPhrase.category === 'core_verb'
                      ? '核心动词短语'
                      : currentPhrase.category === 'prep_collocation'
                      ? '高频介词搭配'
                      : currentPhrase.category === 'root_derived'
                      ? '词根衍生搭配'
                      : '易混近义短语'
                  }
                  color={palette.accentSecondary}
                  bgColor="rgba(45, 212, 191, 0.14)"
                />
                {phraseRevealed && (
                  <Pressable onPress={() => playWordAudio(currentPhrase.pattern)}>
                    <Volume2 size={18} color={palette.accentSecondary} />
                  </Pressable>
                )}
              </View>

              {/* Step 1: Always present the cloze sentence FIRST without spoiling the phrase */}
              <ObsidianCard palette={palette} sub style={{ gap: 8 }}>
                <Text style={[styles.subLabel, { color: palette.accentSecondary }]}>
                  语境填空自测 · 先想出空格里的固定搭配
                </Text>
                <Text style={[styles.exampleEn, { color: palette.textPrimary }]}>
                  {currentPhrase.clozeEn}
                </Text>
                <Text style={[styles.exampleZh, { color: palette.textSecondary }]}>
                  提示句意：{currentPhrase.clozeZh}
                </Text>
              </ObsidianCard>

              {!phraseRevealed ? (
                <Pressable
                  onPress={() => {
                    triggerLight();
                    setPhraseRevealed(true);
                    playWordAudio(currentPhrase.pattern);
                  }}
                  style={[styles.primaryCta, { backgroundColor: palette.accentPrimary }]}
                >
                  <Text style={[styles.primaryCtaText, { color: palette.onAccentPrimary }]}>
                    点击揭晓短语与解析
                  </Text>
                </Pressable>
              ) : (
                <>
                  <View style={{ gap: 4 }}>
                    <Text style={[styles.phrasePattern, { color: palette.textPrimary }]}>
                      {currentPhrase.pattern}
                    </Text>
                    <Text style={[styles.phraseShort, { color: palette.accentSecondary }]}>
                      {currentPhrase.shortMeaning}（空格答案：{currentPhrase.clozeAnswer}）
                    </Text>
                  </View>

                  <ObsidianCard palette={palette} sub style={{ borderLeftWidth: 2, borderLeftColor: palette.warning }}>
                    <Text style={[styles.subLabel, { color: palette.warning }]}>易错用法提醒</Text>
                    <Text style={[styles.bodyText, { color: palette.textPrimary }]}>{currentPhrase.pitfallTip}</Text>
                  </ObsidianCard>

                  <ObsidianCard palette={palette} sub style={{ gap: 4 }}>
                    <Text style={[styles.subLabel, { color: palette.textMuted }]}>完整地道例句</Text>
                    <Text style={[styles.exampleEn, { color: palette.textPrimary }]}>{currentPhrase.exampleEn}</Text>
                    <Text style={[styles.exampleZh, { color: palette.textSecondary }]}>{currentPhrase.exampleZh}</Text>
                  </ObsidianCard>

                  <Pressable
                    onPress={() => {
                      triggerLight();
                      if (index + 1 >= unitPhrases.length) finishNode();
                      else {
                        const nextIdx = index + 1;
                        setIndex(nextIdx);
                        saveNodeCheckpoint(unit.id, 'phrase', nextIdx);
                        setPhraseRevealed(false);
                      }
                    }}
                    style={[styles.primaryCta, { backgroundColor: palette.accentPrimary }]}
                  >
                    <Text style={[styles.primaryCtaText, { color: palette.onAccentPrimary }]}>
                      {index + 1 >= unitPhrases.length ? '完成本组高频短语' : '下一条短语'}
                    </Text>
                  </Pressable>
                </>
              )}
            </ObsidianCard>
          </ScrollView>
        ) : nodeType === 'boss' && currentBoss ? (
          /* 5. BOSS PREFIX SPELLING QUIZ */
          <ScrollView contentContainerStyle={styles.scrollBody}>
            <ObsidianCard palette={palette} active style={{ gap: 16, padding: 20 }}>
              <PillBadge
                label={unit.kind === 'old_english_theme' ? 'BOSS 古英语词义试炼' : 'BOSS 词根拼词试炼'}
                color={palette.warning}
                bgColor="rgba(245,158,11,0.14)"
              />
              <Text style={[styles.bossPrompt, { color: palette.textSecondary }]}>
                {unit.kind === 'old_english_theme'
                  ? '根据中文释义与主题语境，选出正确的古英语基础词（严禁拆伪词根）：'
                  : '根据中文释义与核心词根，选出正确前缀拼成目标词：'}
              </Text>

              <View style={[styles.bossFormulaBox, { backgroundColor: palette.bgSurfaceSub, borderColor: palette.borderSubtle }]}>
                <Text style={[styles.bossMeaning, { color: palette.textPrimary }]}>{currentBoss.meaningZh}</Text>
                {unit.kind === 'old_english_theme' ? (
                  <View style={styles.bossEquationRow}>
                    <Text style={[styles.bossRootCode, { color: palette.warning }]}>
                      {currentBoss.coreRoot} · {currentBoss.rootMeaning}
                    </Text>
                  </View>
                ) : (
                  <View style={styles.bossEquationRow}>
                    <View
                      style={[
                        styles.bossSlot,
                        {
                          borderColor: bossChoice
                            ? bossChoice === currentBoss.correctOption
                              ? palette.success
                              : palette.danger
                            : palette.accentPrimary,
                        },
                      ]}
                    >
                      <Text style={[styles.bossSlotText, { color: palette.accentPrimary }]}>
                        {bossChoice ?? '___'}
                      </Text>
                    </View>
                    <Text style={[styles.bossPlus, { color: palette.textMuted }]}>+</Text>
                    <Text style={[styles.bossRootCode, { color: palette.accentSecondary }]}>
                      {currentBoss.coreRoot} ({currentBoss.rootMeaning})
                    </Text>
                  </View>
                )}
              </View>

              <View style={styles.bossGrid}>
                {currentBoss.options.map((opt) => {
                  const chosen = bossChoice === opt;
                  const isCorrect = opt === currentBoss.correctOption;
                  let bg = palette.bgSurface2;
                  let border = palette.borderSubtle;
                  if (bossChoice) {
                    if (isCorrect) {
                      bg = 'rgba(16, 185, 129, 0.18)';
                      border = palette.success;
                    } else if (chosen) {
                      bg = 'rgba(244, 63, 94, 0.18)';
                      border = palette.danger;
                    }
                  }
                  return (
                    <Pressable
                      key={opt}
                      disabled={Boolean(bossChoice)}
                      onPress={() => {
                        setBossChoice(opt);
                        if (opt === currentBoss.correctOption) {
                          triggerSuccess();
                          setBossCorrectCount((c) => c + 1);
                          playWordAudio(currentBoss.targetWord);
                        } else {
                          triggerError();
                        }
                      }}
                      style={[styles.bossOptBtn, { backgroundColor: bg, borderColor: border }]}
                    >
                      <Text style={[styles.bossOptText, { color: palette.textPrimary }]}>{opt}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {bossChoice && (
                <ObsidianCard palette={palette} sub style={{ borderLeftWidth: 2, borderLeftColor: palette.accentSecondary }}>
                  <Text style={[styles.subLabel, { color: palette.accentSecondary }]}>
                    目标词：{currentBoss.targetWord}
                  </Text>
                  <Text style={[styles.bodyText, { color: palette.textPrimary }]}>{currentBoss.explanationZh}</Text>
                </ObsidianCard>
              )}

              {bossChoice && (
                <Pressable
                  onPress={() => {
                    if (index + 1 >= unitBossQuizzes.length) finishNode();
                    else {
                      setIndex((i) => i + 1);
                      setBossChoice(null);
                    }
                  }}
                  style={[styles.primaryCta, { backgroundColor: palette.accentPrimary }]}
                >
                  <Text style={styles.primaryCtaText}>
                    {index + 1 >= unitBossQuizzes.length ? '通关点亮本单元' : '下一道拼词题'}
                  </Text>
                </Pressable>
              )}
            </ObsidianCard>
          </ScrollView>
        ) : (nodeType === 'core' || nodeType === 'deep') && remainingNewQuota <= 0 && !quotaBypassed && !initialWordId ? (
          /* Daily New Word Target Reached Gate (enforces preferences.dailyNewTarget cleanly with optional continue) */
          <View style={styles.centerBox}>
            <ObsidianCard palette={palette} active style={{ width: '100%', alignItems: 'center', gap: 14, paddingVertical: 28 }}>
              <Text style={[styles.doneTitle, { color: palette.accentSecondary }]}>今日新词目标已达成</Text>
              <Text style={[styles.doneDesc, { color: palette.textSecondary }]}>
                今天已学满 {preferences.dailyNewTarget} 个新词（可在「配置」中调整上限）。当前卡片进度已自动保存，随时可续学。
              </Text>
              <Pressable
                onPress={handleClose}
                style={[styles.primaryCta, { backgroundColor: palette.accentPrimary, width: '100%' }]}
              >
                <Text style={[styles.primaryCtaText, { color: palette.onAccentPrimary }]}>先休息 · 返回星轨</Text>
              </Pressable>
              <Pressable
                onPress={() => setQuotaBypassed(true)}
                style={[styles.flipHintBtn, { backgroundColor: palette.bgSurface2, width: '100%' }]}
              >
                <Text style={{ color: palette.textSecondary, fontSize: 13, fontWeight: '600' }}>
                  状态不错 · 额外加练这一组
                </Text>
              </Pressable>
            </ObsidianCard>
          </View>
        ) : currentWord ? (
          /* 2 & 3. FOUR-DIMENSION ROOT FLASHCARD DECK */
          <View style={{ flex: 1, paddingHorizontal: 16, paddingBottom: 24 }}>
            {/* Depth stack preview cards behind active card (0.94 & 0.88 scale) */}
            <View style={{ flex: 1, justifyContent: 'center' }}>
              {index + 2 < unitWords.length && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.depthCard,
                    {
                      backgroundColor: palette.bgSurface1,
                      borderColor: palette.borderSubtle,
                      transform: [{ scale: 0.88 }, { translateY: -22 }],
                      opacity: 0.35,
                    },
                  ]}
                />
              )}
              {index + 1 < unitWords.length && (
                <View
                  pointerEvents="none"
                  style={[
                    styles.depthCard,
                    {
                      backgroundColor: palette.bgSurface1,
                      borderColor: palette.borderSubtle,
                      transform: [{ scale: 0.94 }, { translateY: -11 }],
                      opacity: 0.6,
                    },
                  ]}
                />
              )}

              {/* Active 3D Flip Card Container with Pan Swipe */}
              <GestureDetector gesture={flashcardPan}>
                <Animated.View style={[{ flex: 1, marginTop: 12, marginBottom: 12 }, panTiltStyle]}>
                {/* FRONT FACE */}
                <Animated.View
                  pointerEvents={flipped ? 'none' : 'auto'}
                  style={[
                    StyleSheet.absoluteFill,
                    styles.cardFace,
                    {
                      backgroundColor: palette.bgSurface1,
                      borderColor: palette.borderSubtle,
                      borderTopColor: palette.borderTopGlow,
                    },
                    frontStyle,
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <PillBadge
                      label={currentWord.difficulty}
                      color={currentWord.difficulty === '基础高频' ? palette.accentSecondary : palette.accentPrimary}
                      bgColor={
                        currentWord.difficulty === '基础高频'
                          ? 'rgba(45, 212, 191, 0.14)'
                          : 'rgba(99, 102, 241, 0.14)'
                      }
                    />
                    <PillBadge
                      label={currentWord.pos}
                      color={palette.textSecondary}
                      bgColor={palette.bgSurface2}
                      mono
                    />
                  </View>

                  <View style={styles.frontHero}>
                    {/* Line 1: Full intact spelling */}
                    <Text
                      style={[styles.fullWordHero, { color: palette.textPrimary }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {currentWord.spelling}
                    </Text>

                    {/* Line 2: Color-coded interactive morpheme breakdown */}
                    <View style={styles.morphemeRow}>
                      {currentWord.morphemes.map((part, pIdx) => {
                        const color =
                          part.role === 'prefix'
                            ? palette.morphemePrefix
                            : part.role === 'root'
                            ? palette.morphemeRoot
                            : part.role === 'suffix'
                            ? palette.morphemeSuffix
                            : palette.warning;
                        const isBaseOnly =
                          currentWord.morphemes.length === 1 && part.role === 'base';
                        return (
                          <React.Fragment key={`${part.text}-${pIdx}`}>
                            {pIdx > 0 && (
                              <Text style={[styles.morphemePlus, { color: palette.textMuted }]}>
                                +
                              </Text>
                            )}
                            <Pressable
                              onPress={() => {
                                triggerLight();
                                setSelectedMorpheme((prev) => (prev === part ? null : part));
                              }}
                              style={[
                                styles.morphemeChip,
                                {
                                  backgroundColor:
                                    part.role === 'root'
                                      ? 'rgba(45, 212, 191, 0.14)'
                                      : isBaseOnly
                                      ? 'rgba(245, 158, 11, 0.12)'
                                      : palette.bgSurface2,
                                  borderColor:
                                    part.role === 'root'
                                      ? 'rgba(45, 212, 191, 0.42)'
                                      : isBaseOnly
                                      ? 'rgba(245, 158, 11, 0.35)'
                                      : palette.borderSubtle,
                                  borderWidth: 1,
                                },
                              ]}
                            >
                              <Text style={[styles.morphemeText, { color }]}>
                                {isBaseOnly ? '古英语基础词' : part.text}
                              </Text>
                            </Pressable>
                          </React.Fragment>
                        );
                      })}
                    </View>

                    {/* Floating glass morpheme tooltip */}
                    {selectedMorpheme ? (
                      <View
                        style={[
                          styles.tooltipGlass,
                          { backgroundColor: palette.bgGlass, borderColor: palette.borderActive },
                        ]}
                      >
                        <Text style={[styles.tooltipText, { color: palette.textPrimary }]}>
                          {selectedMorpheme.text} = {selectedMorpheme.meaning}
                        </Text>
                      </View>
                    ) : (
                      <Text style={[styles.hintTiny, { color: palette.textMuted }]}>
                        轻点任意彩色词缀查看构词含义
                      </Text>
                    )}

                    {/* US IPA + Animated Waveform */}
                    <Pressable
                      onPress={() => playWordAudio(currentWord.spelling)}
                      style={[styles.ipaPill, { backgroundColor: palette.bgSurface2, borderColor: palette.borderSubtle }]}
                    >
                      <Volume2 size={15} color={palette.accentSecondary} strokeWidth={1.8} />
                      <Text style={[styles.ipaText, { color: palette.textSecondary }]}>{currentWord.usIpa}</Text>
                      <AudioWaveform playing={speaking} color={palette.accentSecondary} />
                    </Pressable>
                  </View>

                  {/* Cloze context preview */}
                  <ObsidianCard
                    palette={palette}
                    sub
                    onPress={() => setRevealedClozeZh((v) => !v)}
                    style={{ gap: 6 }}
                  >
                    <Text style={[styles.subLabel, { color: palette.textMuted }]}>
                      语境挖空自测（轻点消散翻译）
                    </Text>
                    <Text style={[styles.exampleEn, { color: palette.textPrimary }]}>
                      {currentWord.examples.clozeEn}
                    </Text>
                    <Text
                      style={[
                        styles.exampleZh,
                        { color: palette.textSecondary, opacity: revealedClozeZh ? 1 : 0.15 },
                      ]}
                    >
                      {currentWord.examples.clozeZh}
                    </Text>
                  </ObsidianCard>

                  <Pressable onPress={toggleFlip} style={[styles.flipHintBtn, { backgroundColor: palette.bgSurface2 }]}>
                    <RotateCcw size={14} color={palette.accentPrimary} />
                    <Text style={[styles.flipHintText, { color: palette.textPrimary }]}>
                      点击查看解析（图解 · 演化 · 词源 · 例句）
                    </Text>
                  </Pressable>
                </Animated.View>

                {/* BACK FACE: 4 Nested Bento Sub-cards */}
                <Animated.View
                  pointerEvents={flipped ? 'auto' : 'none'}
                  style={[
                    StyleSheet.absoluteFill,
                    styles.cardFace,
                    {
                      backgroundColor: palette.bgSurface1,
                      borderColor: palette.borderActive,
                    },
                    backStyle,
                  ]}
                >
                  <View style={[styles.rowBetween, { marginBottom: 8 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
                      <Text style={[styles.backWordTitle, { color: palette.textPrimary }]}>
                        {currentWord.spelling}
                      </Text>
                      <Text style={[styles.ipaSmall, { color: palette.textMuted }]}>{currentWord.usIpa}</Text>
                    </View>
                    <Pressable onPress={toggleFlip} style={[styles.miniPillBtn, { backgroundColor: palette.bgSurface2 }]}>
                      <RotateCcw size={13} color={palette.textSecondary} />
                      <Text style={{ color: palette.textSecondary, fontSize: 11 }}>正面</Text>
                    </Pressable>
                  </View>

                  <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 12 }}>
                    {/* Sub-card 0: Visual Etymology Diagram (Pure Vector SVG, Zero AI Image Gen) */}
                    <EtymologyVisualCard word={currentWord} unit={unit} palette={palette} />

                    {/* Sub-card 1: Evolution Chain & Definitions */}
                    <ObsidianCard palette={palette} sub style={{ gap: 6 }}>
                      <Text style={[styles.subLabel, { color: palette.accentSecondary }]}>
                        1 · 意象演化与词义
                      </Text>
                      <Text style={[styles.evolutionText, { color: palette.accentPrimary }]}>
                        {currentWord.evolutionChain}
                      </Text>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.shortDefBadge, { color: palette.textPrimary }]}>
                          {currentWord.pos} {currentWord.shortMeaning}
                        </Text>
                        <Text style={[styles.morphemeSummaryTiny, { color: palette.textMuted }]}>
                          {currentWord.morphemeSummary}
                        </Text>
                      </View>
                      <Text style={[styles.bodyText, { color: palette.textSecondary }]}>
                        {currentWord.fullMeaning}
                      </Text>
                    </ObsidianCard>

                    {/* Sub-card 2: Etymology Timeline + Sibling Pills + Star Graph */}
                    <ObsidianCard palette={palette} sub style={{ gap: 8 }}>
                      <View style={styles.rowBetween}>
                        <Text style={[styles.subLabel, { color: palette.accentSecondary }]}>
                          2 · 词源解码与同根星图
                        </Text>
                        <Pressable
                          onPress={() => {
                            triggerLight();
                            setShowStarGraph((v) => !v);
                          }}
                          style={[styles.miniPillBtn, { backgroundColor: palette.bgSurface2 }]}
                        >
                          <GitBranch size={12} color={palette.accentPrimary} />
                          <Text style={{ color: palette.accentPrimary, fontSize: 11, fontWeight: '600' }}>
                            {showStarGraph ? '收起星图' : '词族星图'}
                          </Text>
                        </Pressable>
                      </View>
                      <Text style={[styles.etymPath, { color: palette.textPrimary }]}>
                        {currentWord.etymologyPath}
                      </Text>

                      {/* Expandable Etymology Star Graph */}
                      {showStarGraph && (
                        <View style={{ alignItems: 'center', paddingVertical: 6 }}>
                          <Svg width={296} height={190}>
                            {siblingWords.slice(0, 6).map((sw, sIdx) => {
                              const angle = (sIdx / Math.min(6, siblingWords.length)) * Math.PI * 2 - Math.PI / 2;
                              const cx = 148 + Math.cos(angle) * 96;
                              const cy = 95 + Math.sin(angle) * 66;
                              const isMastered = masteredSet.has(sw.id) || sw.id === currentWord.id;
                              return (
                                <React.Fragment key={sw.id}>
                                  <Line
                                    x1={148}
                                    y1={95}
                                    x2={cx}
                                    y2={cy}
                                    stroke={isMastered ? palette.accentSecondary : palette.trackLocked}
                                    strokeWidth={1.4}
                                  />
                                  <Circle
                                    cx={cx}
                                    cy={cy}
                                    r={18}
                                    fill={isMastered ? 'rgba(45, 212, 191, 0.22)' : palette.bgSurface2}
                                    stroke={isMastered ? palette.accentSecondary : palette.textMuted}
                                    strokeWidth={1.4}
                                    onPress={() => {
                                      triggerLight();
                                      enqueueWordForReview(sw.id);
                                    }}
                                  />
                                  <SvgText
                                    x={cx}
                                    y={cy + 3}
                                    fill={palette.textPrimary}
                                    fontSize="9"
                                    textAnchor="middle"
                                  >
                                    {sw.spelling.slice(0, 9)}
                                  </SvgText>
                                </React.Fragment>
                              );
                            })}
                            <Circle
                              cx={148}
                              cy={95}
                              r={26}
                              fill="rgba(99, 102, 241, 0.26)"
                              stroke={palette.accentPrimary}
                              strokeWidth={2}
                            />
                            <SvgText
                              x={148}
                              y={98}
                              fill={palette.textPrimary}
                              fontSize="10"
                              fontWeight="bold"
                              textAnchor="middle"
                            >
                              {unit.code.slice(0, 8)}
                            </SvgText>
                          </Svg>
                          <Text style={{ fontSize: 10, color: palette.textMuted }}>
                            青色常亮 = 已掌握 · 轻点暗灰节点加入明日复习队列
                          </Text>
                        </View>
                      )}

                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                        {siblingWords.map((sw) => {
                          const activeSib = sw.id === currentWord.id;
                          return (
                            <Pressable
                              key={sw.id}
                              onPress={() => {
                                const targetIdx = unitWords.findIndex((u) => u.id === sw.id);
                                if (targetIdx >= 0) {
                                  triggerLight();
                                  setIndex(targetIdx);
                                }
                              }}
                              style={[
                                styles.sibPill,
                                {
                                  backgroundColor: activeSib
                                    ? 'rgba(45, 212, 191, 0.16)'
                                    : palette.bgSurface2,
                                  borderColor: activeSib ? palette.accentSecondary : palette.borderSubtle,
                                },
                              ]}
                            >
                              <View
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: 3,
                                  backgroundColor: masteredSet.has(sw.id)
                                    ? palette.accentSecondary
                                    : palette.textMuted,
                                }}
                              />
                              <Text style={{ color: palette.textPrimary, fontSize: 12 }}>{sw.spelling}</Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </ObsidianCard>

                    {/* Sub-card 3: Memory Micro-Story + AI Rewrite */}
                    <ObsidianCard
                      palette={palette}
                      sub
                      style={{ borderLeftWidth: 2, borderLeftColor: palette.accentSecondary, gap: 6 }}
                    >
                      <View style={styles.rowBetween}>
                        <Text style={[styles.subLabel, { color: palette.accentSecondary }]}>
                          3 · 通俗微故事（{preferences.storyStyle}）
                        </Text>
                        <Pressable
                          onPress={() => handleRewriteStory(currentWord)}
                          style={[styles.miniPillBtn, { backgroundColor: palette.bgSurface2 }]}
                        >
                          <RefreshCw size={12} color={palette.accentSecondary} />
                          <Text style={{ color: palette.accentSecondary, fontSize: 11 }}>
                            {rewriting ? '重写中...' : 'AI 重写'}
                          </Text>
                        </Pressable>
                      </View>
                      <Text style={[styles.storyText, { color: palette.textPrimary }]}>
                        {aiStoryOverride[currentWord.id] ?? currentWord.memoryStory}
                      </Text>
                      {storyError && (
                        <Text style={{ color: palette.danger, fontSize: 11.5 }}>{storyError}</Text>
                      )}
                    </ObsidianCard>

                    {/* Sub-card 4: Layered Examples (Daily + Gaokao Reading, tap to unblur zh) */}
                    <ObsidianCard palette={palette} sub style={{ gap: 10 }}>
                      <Text style={[styles.subLabel, { color: palette.accentSecondary }]}>
                        4 · 分层语境例句（轻点例句消散翻译）
                      </Text>
                      <Pressable onPress={() => setRevealedDailyZh((v) => !v)} style={{ gap: 4 }}>
                        <Text style={[styles.exampleTag, { color: palette.textMuted }]}>地道日常</Text>
                        <Text style={[styles.exampleEn, { color: palette.textPrimary }]}>
                          {currentWord.examples.dailyEn}
                        </Text>
                        <Text
                          style={[
                            styles.exampleZh,
                            { color: palette.textSecondary, opacity: revealedDailyZh ? 1 : 0.14 },
                          ]}
                        >
                          {currentWord.examples.dailyZh}
                        </Text>
                      </Pressable>

                      <View style={{ height: 1, backgroundColor: palette.borderSubtle }} />

                      <Pressable onPress={() => setRevealedExamZh((v) => !v)} style={{ gap: 4 }}>
                        <Text style={[styles.exampleTag, { color: palette.accentPrimary }]}>高考真题难度</Text>
                        <Text style={[styles.exampleEn, { color: palette.textPrimary }]}>
                          {currentWord.examples.examEn}
                        </Text>
                        <Text
                          style={[
                            styles.exampleZh,
                            { color: palette.textSecondary, opacity: revealedExamZh ? 1 : 0.14 },
                          ]}
                        >
                          {currentWord.examples.examZh}
                        </Text>
                      </Pressable>
                    </ObsidianCard>
                  </ScrollView>
                </Animated.View>
              </Animated.View>
              </GestureDetector>
            </View>

            {/* Bottom 45% Thumb Zone Action Dock (Swipe Left / Up / Right equivalents) */}
            <View style={styles.thumbDock}>
              <Pressable
                onPress={() => handleWordGrade('again')}
                style={[styles.gradeBtn, { borderColor: 'rgba(244,63,94,0.4)', backgroundColor: 'rgba(244,63,94,0.12)' }]}
              >
                <ArrowLeft size={16} color={palette.danger} />
                <Text style={[styles.gradeLabel, { color: palette.danger }]}>陌生</Text>
              </Pressable>
              <Pressable
                onPress={() => handleWordGrade('hard')}
                style={[styles.gradeBtn, { borderColor: 'rgba(245,158,11,0.4)', backgroundColor: 'rgba(245,158,11,0.12)' }]}
              >
                <ArrowUp size={16} color={palette.warning} />
                <Text style={[styles.gradeLabel, { color: palette.warning }]}>模糊</Text>
              </Pressable>
              <Pressable
                onPress={() => handleWordGrade('good')}
                style={[styles.gradeBtn, { borderColor: 'rgba(45,212,191,0.45)', backgroundColor: 'rgba(45,212,191,0.14)' }]}
              >
                <ArrowRight size={16} color={palette.accentSecondary} />
                <Text style={[styles.gradeLabel, { color: palette.accentSecondary }]}>斩掉</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 52, width: '100%', maxWidth: LAYOUT.iphoneWidth, alignSelf: 'center' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topUnitLabel: { fontSize: 15, fontWeight: '600' },
  topSubLabel: { fontSize: 11, fontFamily: FONTS.mono, marginTop: 2 },
  scrollBody: { padding: 16, paddingBottom: 42 },
  centerBox: { flex: 1, padding: 20, justifyContent: 'center', alignItems: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  heroRoot: { fontSize: 36, fontFamily: FONTS.mono, fontWeight: '700' },
  heroMeaning: { fontSize: 20, fontWeight: '600' },
  heroOriginLang: { fontSize: 12, fontFamily: FONTS.mono },
  subLabel: { fontSize: 11, fontWeight: '600', letterSpacing: 0.4 },
  storyText: { fontSize: 15, lineHeight: 23 },
  bodyText: { fontSize: 14.5, lineHeight: 22 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  previewPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
  },
  previewWord: { fontSize: 13, fontWeight: '600' },
  previewMean: { fontSize: 11 },
  primaryCta: {
    height: 48,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 6,
  },
  primaryCtaText: { color: '#FAFAFA', fontSize: 15, fontWeight: '600' },
  doneHalo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTitle: { fontSize: 22, fontWeight: '700' },
  doneDesc: { fontSize: 14, textAlign: 'center', lineHeight: 21 },
  depthCard: {
    position: 'absolute',
    top: 12,
    left: 0,
    right: 0,
    bottom: 12,
    borderRadius: LAYOUT.radiusCard,
    borderWidth: 1,
  },
  cardFace: {
    borderRadius: LAYOUT.radiusCard,
    borderWidth: 1,
    padding: 18,
    justifyContent: 'space-between',
    backfaceVisibility: 'hidden',
  },
  frontHero: { alignItems: 'center', gap: 12, paddingVertical: 14 },
  fullWordHero: {
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: -0.6,
    textAlign: 'center',
  },
  morphemeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  morphemePlus: {
    fontFamily: FONTS.mono,
    fontSize: 13,
    fontWeight: '600',
  },
  morphemeChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 9 },
  morphemeText: {
    fontFamily: FONTS.mono,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  tooltipGlass: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  tooltipText: { fontSize: 12, fontWeight: '600' },
  hintTiny: { fontSize: 11 },
  ipaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  ipaText: { fontFamily: FONTS.mono, fontSize: 13 },
  ipaSmall: { fontFamily: FONTS.mono, fontSize: 12 },
  exampleEn: { fontSize: 16.5, lineHeight: 24, fontWeight: '500' },
  exampleZh: { fontSize: 14, lineHeight: 21 },
  exampleTag: { fontSize: 11, fontWeight: '600' },
  flipHintBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
  },
  flipHintText: { fontSize: 12, fontWeight: '500' },
  backWordTitle: { fontSize: 22, fontWeight: '700' },
  miniPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  evolutionText: { fontSize: 13.5, fontWeight: '600' },
  shortDefBadge: { fontSize: 15, fontWeight: '700' },
  morphemeSummaryTiny: { fontSize: 11, fontFamily: FONTS.mono },
  etymPath: { fontSize: 12.5, lineHeight: 19 },
  sibPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  thumbDock: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 4,
  },
  gradeBtn: {
    flex: 1,
    height: 50,
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  gradeLabel: { fontSize: 14, fontWeight: '600' },
  phrasePattern: { fontSize: 24, fontWeight: '700' },
  phraseShort: { fontSize: 16, fontWeight: '600' },
  bossPrompt: { fontSize: 13.5, lineHeight: 20 },
  bossFormulaBox: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 10,
  },
  bossMeaning: { fontSize: 20, fontWeight: '700' },
  bossEquationRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bossSlot: {
    minWidth: 72,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    alignItems: 'center',
  },
  bossSlotText: { fontFamily: FONTS.mono, fontSize: 16, fontWeight: '700' },
  bossPlus: { fontSize: 16, fontWeight: '600' },
  bossRootCode: { fontFamily: FONTS.mono, fontSize: 15, fontWeight: '600' },
  bossGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  bossOptBtn: {
    width: '48%',
    height: 50,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bossOptText: { fontFamily: FONTS.mono, fontSize: 16, fontWeight: '600' },
});
