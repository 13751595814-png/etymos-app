import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Link2,
  Sparkles,
  Target,
  X,
  Zap,
} from 'lucide-react-native';
import type { ConfusableClozeQuestion, ConfusableGroup, DiffSegment } from '@shared/types';
import { computeConfusableDiffs } from '@shared/diff';
import { useApp } from '@/store/AppContext';
import { FONTS, LAYOUT } from '@/theme/tokens';
import { ObsidianCard, OdometerNumber, PillBadge } from '@/components/ObsidianPrimitives';
import { speakEnglish } from '@/utils/speech';
import { triggerError, triggerLight, triggerSuccess } from '@/utils/haptics';

type LabMode = 'cloze' | 'match' | 'swipe';

export function ConfusableLabModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { palette, confusables, confusableMistakes, recordConfusableAttempt, generateConfusableVariants } = useApp();

  const [mode, setMode] = useState<LabMode>('cloze');
  const [onlyMistakes, setOnlyMistakes] = useState(false);
  const [groupIdx, setGroupIdx] = useState(0);
  const [qIdx, setQIdx] = useState(0);
  const [diffHighlightOn, setDiffHighlightOn] = useState(true);

  // Cloze state
  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [extraQuestions, setExtraQuestions] = useState<Record<string, ConfusableClozeQuestion[]>>({});
  const [loadingVariants, setLoadingVariants] = useState(false);
  const [variantError, setVariantError] = useState<string | null>(null);

  // Anchor review Bottom Sheet state
  const [mistakeAnchor, setMistakeAnchor] = useState<{
    chosen: string;
    correct: string;
    explanation: string;
  } | null>(null);

  // Match Grid state
  const [selectedLeft, setSelectedLeft] = useState<string | null>(null);
  const [matchedWords, setMatchedWords] = useState<string[]>([]);
  const [matchErrorPair, setMatchErrorPair] = useState<{ left: string; right: string } | null>(null);

  // Rapid Swipe state
  const [combo, setCombo] = useState(0);
  const [swipeMsLeft, setSwipeMsLeft] = useState(5000);
  const [swipePromptIdx, setSwipePromptIdx] = useState(0);

  const activeGroups = useMemo(() => {
    if (!onlyMistakes) return confusables;
    const missed = confusables
      .filter((g) => (confusableMistakes[g.id] ?? 0) > 0)
      .sort((a, b) => (confusableMistakes[b.id] ?? 0) - (confusableMistakes[a.id] ?? 0));
    return missed.length > 0 ? missed : confusables;
  }, [confusables, confusableMistakes, onlyMistakes]);

  const mistakeGroupCount = useMemo(
    () => Object.values(confusableMistakes).filter((n) => n > 0).length,
    [confusableMistakes]
  );

  const currentGroup: ConfusableGroup | undefined =
    activeGroups[groupIdx % Math.max(1, activeGroups.length)];

  const diffMap = useMemo<Record<string, DiffSegment[]>>(() => {
    if (!currentGroup) return {};
    return computeConfusableDiffs(currentGroup.words.map((w) => w.word));
  }, [currentGroup]);

  const allQuestions = useMemo(() => {
    if (!currentGroup) return [];
    return [...currentGroup.questions, ...(extraQuestions[currentGroup.id] ?? [])];
  }, [currentGroup, extraQuestions]);

  const currentQ = allQuestions[qIdx % Math.max(1, allQuestions.length)];

  // Match grid shuffled right column
  const matchItems = useMemo(() => {
    if (!currentGroup) return { left: [], right: [] };
    const left = currentGroup.words.slice(0, 4);
    const right = [...left].sort((a, b) => a.shortContrast.localeCompare(b.shortContrast));
    return { left, right };
  }, [currentGroup]);

  // Rapid swipe 5-second countdown
  useEffect(() => {
    if (!visible || mode !== 'swipe' || mistakeAnchor) return;
    setSwipeMsLeft(5000);
    const interval = setInterval(() => {
      setSwipeMsLeft((ms) => {
        if (ms <= 100) {
          setCombo(0);
          return 5000;
        }
        return ms - 100;
      });
    }, 100);
    return () => clearInterval(interval);
  }, [visible, mode, swipePromptIdx, groupIdx, mistakeAnchor]);

  if (!visible || !currentGroup) return null;

  const renderDiffWord = (word: string, fontSize = 18, forceHighlight = false) => {
    const showDiff = forceHighlight || diffHighlightOn;
    const segments = diffMap[word] ?? [{ text: word, isDiff: false }];
    return (
      <Text style={{ fontSize, fontWeight: '700', letterSpacing: 0.4 }}>
        {segments.map((seg, i) => (
          <Text
            key={i}
            style={{
              color: !showDiff
                ? palette.textPrimary
                : seg.isDiff
                ? palette.diffHighlight
                : palette.diffSame,
            }}
          >
            {seg.text}
          </Text>
        ))}
      </Text>
    );
  };

  const handleClozePick = (word: string) => {
    if (!currentQ) return;
    setSelectedWord(word);
    if (word.toLowerCase() === currentQ.answer.toLowerCase()) {
      triggerSuccess();
      recordConfusableAttempt(currentGroup.id, true);
      speakEnglish(currentQ.sentenceEn.replace('___', currentQ.answer));
      setTimeout(() => {
        setSelectedWord(null);
        if (qIdx + 1 < allQuestions.length) {
          setQIdx((q) => q + 1);
        } else {
          setQIdx(0);
          setGroupIdx((g) => (g + 1) % Math.max(1, activeGroups.length));
        }
      }, 850);
    } else {
      triggerError();
      recordConfusableAttempt(currentGroup.id, false);
      setMistakeAnchor({
        chosen: word,
        correct: currentQ.answer,
        explanation: currentQ.explanationZh,
      });
    }
  };

  const handleMatchRight = (targetWord: string) => {
    if (!selectedLeft) return;
    if (selectedLeft === targetWord) {
      triggerSuccess();
      recordConfusableAttempt(currentGroup.id, true);
      const nextMatched = [...matchedWords, targetWord];
      setMatchedWords(nextMatched);
      setSelectedLeft(null);
      setMatchErrorPair(null);
      if (nextMatched.length >= matchItems.left.length) {
        setTimeout(() => {
          setMatchedWords([]);
          setGroupIdx((g) => (g + 1) % Math.max(1, activeGroups.length));
        }, 650);
      }
    } else {
      triggerError();
      recordConfusableAttempt(currentGroup.id, false);
      setMatchErrorPair({ left: selectedLeft, right: targetWord });
      setMistakeAnchor({
        chosen: selectedLeft,
        correct: targetWord,
        explanation: currentGroup.mnemonicHook,
      });
      setTimeout(() => {
        setSelectedLeft(null);
        setMatchErrorPair(null);
      }, 450);
    }
  };

  const swipePair = currentGroup.words.slice(0, 2);
  const swipeTarget = swipePair[swipePromptIdx % Math.max(1, swipePair.length)];

  const handleRapidSwipe = (side: 'left' | 'right') => {
    const picked = side === 'left' ? swipePair[0] : swipePair[1];
    if (!picked || !swipeTarget) return;
    if (picked.word === swipeTarget.word) {
      triggerSuccess();
      recordConfusableAttempt(currentGroup.id, true);
      setCombo((c) => c + 1);
      setSwipePromptIdx((i) => i + 1);
      if (swipePromptIdx > 0 && swipePromptIdx % 3 === 2) {
        setGroupIdx((g) => (g + 1) % Math.max(1, activeGroups.length));
      }
    } else {
      triggerError();
      recordConfusableAttempt(currentGroup.id, false);
      setCombo(0);
      setMistakeAnchor({
        chosen: picked.word,
        correct: swipeTarget.word,
        explanation: currentGroup.mnemonicHook,
      });
    }
  };

  const handleGenerateVariants = async () => {
    if (loadingVariants) return;
    triggerLight();
    setLoadingVariants(true);
    setVariantError(null);
    try {
      const res = await generateConfusableVariants(currentGroup);
      if (!res.ok || res.questions.length === 0) {
        setVariantError(res.error ?? '变式题生成失败，请检查 AI API Key 配置');
        triggerError();
        return;
      }
      setExtraQuestions((prev) => ({
        ...prev,
        [currentGroup.id]: [...(prev[currentGroup.id] ?? []), ...res.questions],
      }));
      setMistakeAnchor(null);
      setSelectedWord(null);
      setMode('cloze');
      setQIdx(allQuestions.length);
      triggerSuccess();
    } finally {
      setLoadingVariants(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
        {/* Header + Diff Highlight / Naked Exam Mode Toggle */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: palette.bgSurface2 }]}>
            <X size={18} color={palette.textPrimary} />
          </Pressable>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: palette.textPrimary }]}>易错形近词实验室</Text>
            <Text style={[styles.subTitle, { color: palette.textMuted }]}>
              第 {groupIdx + 1} / {confusables.length} 组 · {currentGroup.diffNote}
            </Text>
          </View>
          <Pressable
            onPress={() => {
              triggerLight();
              setDiffHighlightOn((v) => !v);
            }}
            style={[
              styles.modePill,
              {
                backgroundColor: diffHighlightOn ? 'rgba(99,102,241,0.16)' : palette.bgSurface2,
                borderColor: diffHighlightOn ? palette.accentPrimary : palette.borderSubtle,
              },
            ]}
          >
            {diffHighlightOn ? (
              <Eye size={13} color={palette.accentPrimary} />
            ) : (
              <EyeOff size={13} color={palette.textSecondary} />
            )}
            <Text
              style={{
                fontSize: 11,
                fontWeight: '600',
                color: diffHighlightOn ? palette.accentPrimary : palette.textSecondary,
              }}
            >
              {diffHighlightOn ? '辅助高亮' : '裸考模式'}
            </Text>
          </Pressable>
        </View>

        {/* 3 Mode Switcher Pills */}
        <View style={styles.modeTabs}>
          {[
            { key: 'cloze' as LabMode, label: '语境狙击', Icon: Target },
            { key: 'match' as LabMode, label: '微光连线', Icon: Link2 },
            { key: 'swipe' as LabMode, label: '双词急滑', Icon: Zap },
          ].map(({ key, label, Icon }) => {
            const active = mode === key;
            return (
              <Pressable
                key={key}
                onPress={() => {
                  triggerLight();
                  setMode(key);
                  setSelectedWord(null);
                  setSelectedLeft(null);
                  setMatchedWords([]);
                }}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor: active ? 'rgba(99,102,241,0.18)' : palette.bgSurface1,
                    borderColor: active ? palette.accentPrimary : palette.borderSubtle,
                  },
                ]}
              >
                <Icon size={14} color={active ? palette.accentPrimary : palette.textSecondary} />
                <Text style={{ color: active ? palette.textPrimary : palette.textSecondary, fontSize: 12.5, fontWeight: '600' }}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Group Quick Switcher Strip + Personal Mistakes Filter */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 10 }}
          style={{ maxHeight: 44 }}
        >
          {mistakeGroupCount > 0 && (
            <Pressable
              onPress={() => {
                triggerLight();
                setOnlyMistakes((v) => !v);
                setGroupIdx(0);
                setQIdx(0);
              }}
              style={[
                styles.groupChip,
                {
                  backgroundColor: onlyMistakes ? 'rgba(244,63,94,0.18)' : palette.bgSurface1,
                  borderColor: onlyMistakes ? palette.danger : 'rgba(244,63,94,0.4)',
                },
              ]}
            >
              <Text style={{ color: palette.danger, fontSize: 11.5, fontWeight: '700' }}>
                {onlyMistakes ? `只看错题组 (${mistakeGroupCount})` : `个人易混 (${mistakeGroupCount})`}
              </Text>
            </Pressable>
          )}
          {activeGroups.slice(0, 24).map((g, i) => {
            const misses = confusableMistakes[g.id] ?? 0;
            return (
              <Pressable
                key={g.id}
                onPress={() => {
                  triggerLight();
                  setGroupIdx(i);
                  setQIdx(0);
                  setSelectedWord(null);
                  setMatchedWords([]);
                }}
                style={[
                  styles.groupChip,
                  {
                    backgroundColor: i === groupIdx % Math.max(1, activeGroups.length) ? palette.bgSurface2 : palette.bgSurface1,
                    borderColor: i === groupIdx % Math.max(1, activeGroups.length) ? palette.accentSecondary : palette.borderSubtle,
                  },
                ]}
              >
                <Text
                  style={{
                    color: i === groupIdx % Math.max(1, activeGroups.length) ? palette.accentSecondary : palette.textSecondary,
                    fontSize: 11.5,
                    fontFamily: FONTS.mono,
                  }}
                >
                  {g.words.map((w) => w.word).join(' / ')}{misses > 0 ? ` ×${misses}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* MODE 1: CLOZE DROP */}
        {mode === 'cloze' && currentQ && (
          <View style={styles.stage}>
            <ObsidianCard palette={palette} active style={{ gap: 14, padding: 20 }}>
              <View style={styles.rowBetween}>
                <PillBadge label="语境唯一线索填空" color={palette.accentSecondary} bgColor="rgba(45,212,191,0.14)" />
                <Text style={{ color: palette.textMuted, fontFamily: FONTS.mono, fontSize: 11 }}>
                  {qIdx + 1} / {allQuestions.length}
                </Text>
              </View>

              <Text style={[styles.clozeSentence, { color: palette.textPrimary }]}>
                {typeof currentQ.sentenceEn === 'string'
                  ? currentQ.sentenceEn.replace('___', selectedWord ? ` [ ${selectedWord} ] ` : '  ______  ')
                  : '______'}
              </Text>
              <Text style={{ color: palette.textSecondary, fontSize: 13.5, lineHeight: 20 }}>
                {currentQ.translationZh}
              </Text>
            </ObsidianCard>

            {/* Bottom Thumb Zone Confusable Pills */}
            <View style={{ gap: 10 }}>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>选择唯一契合语境的词：</Text>
              <View style={styles.pillGrid}>
                {currentGroup.words.map((item) => {
                  const isSelected = selectedWord === item.word;
                  const isCorrect = item.word.toLowerCase() === currentQ.answer.toLowerCase();
                  let border = palette.borderSubtle;
                  let bg = palette.bgSurface1;
                  if (isSelected) {
                    border = isCorrect ? palette.success : palette.danger;
                    bg = isCorrect ? 'rgba(16,185,129,0.16)' : 'rgba(244,63,94,0.16)';
                  }
                  return (
                    <Pressable
                      key={item.word}
                      onPress={() => handleClozePick(item.word)}
                      style={[styles.clozeOptionCard, { backgroundColor: bg, borderColor: border }]}
                    >
                      {renderDiffWord(item.word, 19)}
                      <Text style={{ color: palette.textMuted, fontSize: 11, fontFamily: FONTS.mono }}>
                        {item.pos} {item.usIpa}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        {/* MODE 2: MATCH GRID */}
        {mode === 'match' && (
          <View style={styles.stage}>
            <ObsidianCard palette={palette} style={{ gap: 8 }}>
              <Text style={{ color: palette.textSecondary, fontSize: 13 }}>
                先点左侧形近词，再点右侧极简反差释义，微光连线消除整组易混词。
              </Text>
              <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '600' }}>
                {currentGroup.mnemonicHook}
              </Text>
            </ObsidianCard>

            <View style={styles.matchBoard}>
              {/* Luminous SVG Connector Lines */}
              <Svg style={StyleSheet.absoluteFill} pointerEvents="none">
                {matchedWords.map((mw) => {
                  const li = matchItems.left.findIndex((x) => x.word === mw);
                  const ri = matchItems.right.findIndex((x) => x.word === mw);
                  if (li < 0 || ri < 0) return null;
                  const y1 = 30 + li * 74;
                  const y2 = 30 + ri * 74;
                  return (
                    <Path
                      key={mw}
                      d={`M 145 ${y1} C 180 ${y1}, 180 ${y2}, 215 ${y2}`}
                      stroke={palette.accentSecondary}
                      strokeWidth={2.5}
                      fill="none"
                    />
                  );
                })}
                {matchErrorPair && (() => {
                  const li = matchItems.left.findIndex((x) => x.word === matchErrorPair.left);
                  const ri = matchItems.right.findIndex((x) => x.word === matchErrorPair.right);
                  if (li < 0 || ri < 0) return null;
                  const y1 = 30 + li * 74;
                  const y2 = 30 + ri * 74;
                  return (
                    <Path
                      d={`M 145 ${y1} C 180 ${y1}, 180 ${y2}, 215 ${y2}`}
                      stroke={palette.danger}
                      strokeWidth={2.5}
                      fill="none"
                    />
                  );
                })()}
              </Svg>

              <View style={styles.matchCol}>
                {matchItems.left.map((item) => {
                  const done = matchedWords.includes(item.word);
                  const active = selectedLeft === item.word;
                  return (
                    <Pressable
                      key={item.word}
                      disabled={done}
                      onPress={() => {
                        triggerLight();
                        setSelectedLeft(item.word);
                      }}
                      style={[
                        styles.matchCard,
                        {
                          backgroundColor: done
                            ? 'rgba(45,212,191,0.12)'
                            : active
                            ? 'rgba(99,102,241,0.18)'
                            : palette.bgSurface1,
                          borderColor: done
                            ? palette.accentSecondary
                            : active
                            ? palette.accentPrimary
                            : palette.borderSubtle,
                          opacity: done ? 0.35 : 1,
                        },
                      ]}
                    >
                      {renderDiffWord(item.word, 16)}
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.matchCol}>
                {matchItems.right.map((item) => {
                  const done = matchedWords.includes(item.word);
                  return (
                    <Pressable
                      key={`r-${item.word}`}
                      disabled={done}
                      onPress={() => handleMatchRight(item.word)}
                      style={[
                        styles.matchCard,
                        {
                          backgroundColor: done ? 'rgba(45,212,191,0.12)' : palette.bgSurface1,
                          borderColor: done ? palette.accentSecondary : palette.borderSubtle,
                          opacity: done ? 0.35 : 1,
                        },
                      ]}
                    >
                      <Text style={{ color: palette.textPrimary, fontSize: 14, fontWeight: '600' }}>
                        {item.shortContrast}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>
        )}

        {/* MODE 3: RAPID SWIPE */}
        {mode === 'swipe' && swipeTarget && swipePair.length >= 2 && (
          <View style={styles.stage}>
            <View style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <Text style={{ color: palette.textMuted, fontSize: 12, fontFamily: FONTS.mono }}>
                  5s 极速盲判
                </Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={{ color: palette.textMuted, fontSize: 12 }}>COMBO</Text>
                  <OdometerNumber value={combo} suffix="x" size={20} color={palette.accentSecondary} />
                </View>
              </View>
              <View style={[styles.timerTrack, { backgroundColor: palette.trackLocked }]}>
                <View
                  style={[
                    styles.timerFill,
                    {
                      width: `${Math.max(0, (swipeMsLeft / 5000) * 100)}%`,
                      backgroundColor: swipeMsLeft < 1500 ? palette.danger : palette.accentSecondary,
                    },
                  ]}
                />
              </View>
            </View>

            <ObsidianCard palette={palette} active style={{ alignItems: 'center', paddingVertical: 42, gap: 12 }}>
              <PillBadge label={swipeTarget.pos} color={palette.accentPrimary} bgColor="rgba(99,102,241,0.14)" mono />
              <Text style={{ color: palette.textPrimary, fontSize: 30, fontWeight: '700' }}>
                {swipeTarget.shortContrast}
              </Text>
              <Text style={{ color: palette.textSecondary, fontSize: 13.5, textAlign: 'center' }}>
                {swipeTarget.fullMeaning}
              </Text>
            </ObsidianCard>

            <View style={styles.swipeChoiceRow}>
              <Pressable
                onPress={() => handleRapidSwipe('left')}
                style={[styles.swipeBtn, { backgroundColor: palette.bgSurface1, borderColor: palette.borderActive }]}
              >
                <ArrowLeft size={16} color={palette.accentPrimary} />
                {renderDiffWord(swipePair[0].word, 20)}
              </Pressable>
              <Pressable
                onPress={() => handleRapidSwipe('right')}
                style={[styles.swipeBtn, { backgroundColor: palette.bgSurface1, borderColor: palette.borderActive }]}
              >
                {renderDiffWord(swipePair[1].word, 20)}
                <ArrowRight size={16} color={palette.accentSecondary} />
              </Pressable>
            </View>
          </View>
        )}

        {/* MISTAKE ANCHOR REVIEW BOTTOM SHEET */}
        {mistakeAnchor && (
          <View style={styles.sheetBackdrop}>
            <View
              style={[
                styles.bottomSheet,
                {
                  backgroundColor: palette.bgSurface1,
                  borderColor: palette.borderActive,
                },
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <AlertTriangle size={17} color={palette.danger} />
                  <Text style={{ color: palette.textPrimary, fontSize: 16, fontWeight: '700' }}>
                    差异锚点复盘卡
                  </Text>
                </View>
                <Pressable onPress={() => { setMistakeAnchor(null); setSelectedWord(null); }}>
                  <X size={18} color={palette.textSecondary} />
                </Pressable>
              </View>

              <View style={styles.compareRow}>
                <ObsidianCard palette={palette} sub style={{ flex: 1, borderColor: 'rgba(244,63,94,0.4)' }}>
                  <Text style={{ color: palette.danger, fontSize: 11, fontWeight: '600' }}>你选的词</Text>
                  {renderDiffWord(mistakeAnchor.chosen, 20, true)}
                </ObsidianCard>
                <ObsidianCard palette={palette} sub style={{ flex: 1, borderColor: 'rgba(16,185,129,0.45)' }}>
                  <Text style={{ color: palette.success, fontSize: 11, fontWeight: '600' }}>正确答案</Text>
                  {renderDiffWord(mistakeAnchor.correct, 20, true)}
                </ObsidianCard>
              </View>

              <ObsidianCard palette={palette} sub style={{ borderLeftWidth: 2, borderLeftColor: palette.warning, gap: 4 }}>
                <Text style={{ color: palette.warning, fontSize: 11, fontWeight: '600' }}>
                  字母视觉钩子（{currentGroup.diffNote}）
                </Text>
                <Text style={{ color: palette.textPrimary, fontSize: 13.5, lineHeight: 20 }}>
                  {currentGroup.mnemonicHook}
                </Text>
                <Text style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 18, marginTop: 4 }}>
                  {mistakeAnchor.explanation}
                </Text>
              </ObsidianCard>

              {variantError && (
                <Text style={{ color: palette.danger, fontSize: 12, lineHeight: 18 }}>
                  {variantError}
                </Text>
              )}

              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Pressable
                  onPress={handleGenerateVariants}
                  style={[styles.sheetPrimaryBtn, { backgroundColor: palette.accentPrimary, flex: 1.4 }]}
                >
                  <Sparkles size={15} color="#FAFAFA" />
                  <Text style={{ color: '#FAFAFA', fontSize: 13.5, fontWeight: '600' }}>
                    {loadingVariants ? 'AI 出题中...' : 'AI 再出 2 道变式题'}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setMistakeAnchor(null);
                    setSelectedWord(null);
                  }}
                  style={[styles.sheetSecondaryBtn, { backgroundColor: palette.bgSurface2, flex: 1 }]}
                >
                  <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>继续挑战</Text>
                </Pressable>
              </View>
            </View>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 52, width: '100%', maxWidth: LAYOUT.iphoneWidth, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    gap: 10,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '700' },
  subTitle: { fontSize: 11, fontFamily: FONTS.mono, marginTop: 2 },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  modeTabs: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 8,
    marginBottom: 10,
  },
  tabChip: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  groupChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  stage: {
    flex: 1,
    paddingHorizontal: 16,
    paddingBottom: 28,
    justifyContent: 'space-between',
    gap: 16,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clozeSentence: { fontSize: 18, lineHeight: 28, fontWeight: '600' },
  pillGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  clozeOptionCard: {
    width: '48%',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    gap: 4,
  },
  matchBoard: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
  matchCol: { width: '44%', gap: 14 },
  matchCard: {
    height: 60,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  timerTrack: { height: 4, borderRadius: 2, overflow: 'hidden' },
  timerFill: { height: 4, borderRadius: 2 },
  swipeChoiceRow: { flexDirection: 'row', gap: 12 },
  swipeBtn: {
    flex: 1,
    height: 64,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'flex-end',
    zIndex: 80,
  },
  bottomSheet: {
    borderTopLeftRadius: LAYOUT.radiusModal,
    borderTopRightRadius: LAYOUT.radiusModal,
    borderTopWidth: 1,
    padding: 20,
    paddingBottom: 36,
    gap: 14,
  },
  compareRow: { flexDirection: 'row', gap: 10 },
  sheetPrimaryBtn: {
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  sheetSecondaryBtn: {
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
