import React, { useEffect, useMemo, useState } from 'react';
import {
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import {
  Camera,
  Check,
  CheckCircle2,
  Image as ImageIcon,
  Plus,
  RotateCcw,
  ScanLine,
  Sparkles,
  X,
} from 'lucide-react-native';
import type { ErrorSnapRecord, SnapQuestionType, SnapStatus } from '@shared/types';
import { useApp } from '@/store/AppContext';
import { FONTS, LAYOUT } from '@/theme/tokens';
import {
  LiquidSegmentedControl,
  ObsidianCard,
  PillBadge,
  SpringPressable,
} from '@/components/ObsidianPrimitives';
import { triggerError, triggerLight, triggerMedium, triggerSuccess } from '@/utils/haptics';

const QUESTION_TYPES: Array<{ key: 'all' | SnapQuestionType; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'vocab', label: '词汇' },
  { key: 'cloze', label: '完形' },
  { key: 'reading', label: '阅读' },
  { key: 'grammar', label: '语法' },
];

export function SnapScreen({ topInset }: { topInset: number }) {
  const {
    palette,
    snaps,
    createErrorSnap,
    toggleSnapVocabAdded,
    markSnapRedoResult,
    analyzeErrorSnapAI,
  } = useApp();

  const [typeFilter, setTypeFilter] = useState<'all' | SnapQuestionType>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SnapStatus>('all');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [redoOpen, setRedoOpen] = useState(false);

  // Scanner flow state
  const [capturedUri, setCapturedUri] = useState<string | undefined>(undefined);
  const [capturedBase64, setCapturedBase64] = useState<string | undefined>(undefined);
  const [inputOcr, setInputOcr] = useState('');
  const [wrongChoice, setWrongChoice] = useState('');
  const [selectedQType, setSelectedQType] = useState<SnapQuestionType>('vocab');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [streamPreview, setStreamPreview] = useState('');
  const [parsedResult, setParsedResult] = useState<{
    ocrText: string;
    analysisMarkdown: string;
    extractedVocab: ErrorSnapRecord['extractedVocab'];
  } | null>(null);

  // Redo state
  const [redoIdx, setRedoIdx] = useState(0);
  const [redoRevealed, setRedoRevealed] = useState(false);
  const [archiveFlash, setArchiveFlash] = useState(false);

  const laserY = useSharedValue(0);

  useEffect(() => {
    if (scanning) {
      laserY.value = 0;
      laserY.value = withRepeat(
        withTiming(190, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
        -1,
        true
      );
    }
  }, [scanning]);

  const laserAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: laserY.value }],
  }));

  const filteredSnaps = useMemo(
    () =>
      snaps.filter((s) => {
        if (typeFilter !== 'all' && s.questionType !== typeFilter) return false;
        if (statusFilter !== 'all' && s.status !== statusFilter) return false;
        return true;
      }),
    [snaps, typeFilter, statusFilter]
  );

  const pendingSnaps = useMemo(() => snaps.filter((s) => s.status === 'pending'), [snaps]);

  const compressImage = async (
    uri: string,
    width?: number,
    height?: number
  ): Promise<{ ok: true; uri: string; base64: string } | { ok: false; error: string }> => {
    const qualities = [0.75, 0.55, 0.38];
    const maxSide = 1600;
    const resizeAction =
      width && height
        ? width >= height
          ? width > maxSide
            ? [{ resize: { width: maxSide } }]
            : []
          : height > maxSide
          ? [{ resize: { height: maxSide } }]
          : []
        : [{ resize: { width: 1200 } }];

    try {
      let workingUri = uri;
      let actions = resizeAction;
      for (const q of qualities) {
        let manipulated = await ImageManipulator.manipulateAsync(workingUri, actions, {
          compress: q,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        });
        // Always enforce longest side <= 1600px even when source dimensions were unavailable
        if (
          (typeof manipulated.width === 'number' && manipulated.width > maxSide) ||
          (typeof manipulated.height === 'number' && manipulated.height > maxSide)
        ) {
          const clampAction =
            (manipulated.width ?? 0) >= (manipulated.height ?? 0)
              ? [{ resize: { width: maxSide } }]
              : [{ resize: { height: maxSide } }];
          manipulated = await ImageManipulator.manipulateAsync(manipulated.uri, clampAction, {
            compress: q,
            format: ImageManipulator.SaveFormat.JPEG,
            base64: true,
          });
          workingUri = manipulated.uri;
          actions = [];
        }
        if (
          (typeof manipulated.width === 'number' && manipulated.width > maxSide) ||
          (typeof manipulated.height === 'number' && manipulated.height > maxSide)
        ) {
          return { ok: false, error: '图片分辨率超过 1600px 上限，请重新裁剪后重试' };
        }
        if (!manipulated.base64) continue;
        const estimatedBytes = Math.ceil((manipulated.base64.length * 3) / 4);
        if (estimatedBytes <= 250 * 1024 || q === qualities[qualities.length - 1]) {
          if (estimatedBytes > 250 * 1024) {
            return { ok: false, error: '图片压缩后仍超过 250KB，请裁剪题干区域后重试' };
          }
          const dataUri = `data:image/jpeg;base64,${manipulated.base64}`;
          setCapturedUri(manipulated.uri);
          setCapturedBase64(dataUri);
          setScanError(null);
          return { ok: true, uri: manipulated.uri, base64: dataUri };
        }
      }
      return { ok: false, error: '本地压图未生成有效图像数据' };
    } catch {
      return { ok: false, error: '图片压缩失败，请重新拍摄或选择清晰的题目截图' };
    }
  };

  const pickFromGallery = async () => {
    triggerLight();
    setScanError(null);
    if (Platform.OS === 'web') {
      setInputOcr(
        'After moving to the coastal city, Maya took almost three months to ___ to the humid climate.\nA. adopt   B. adapt   C. adept   D. adore'
      );
      setWrongChoice('A. adopt');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      quality: 0.85,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      const compressed = await compressImage(
        res.assets[0].uri,
        res.assets[0].width,
        res.assets[0].height
      );
      if (!compressed.ok) {
        setScanError(compressed.error);
        triggerError();
      }
    }
  };

  const launchCameraCapture = async () => {
    triggerMedium();
    setScanError(null);
    if (Platform.OS === 'web') {
      await runAIAnalysis();
      return;
    }
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      setScanError('未授予相机权限，请在系统设置中允许 Etymos 访问相机');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.85 });
    if (!res.canceled && res.assets[0]?.uri) {
      const compressed = await compressImage(
        res.assets[0].uri,
        res.assets[0].width,
        res.assets[0].height
      );
      if (!compressed.ok) {
        setScanError(compressed.error);
        triggerError();
        return;
      }
      await runAIAnalysis({ imageBase64: compressed.base64 });
    }
  };

  const runAIAnalysis = async (opts?: { imageBase64?: string; allowDemo?: boolean }) => {
    if (scanning) return;
    triggerMedium();
    setScanning(true);
    setScanError(null);
    setParsedResult(null);
    setStreamPreview('');
    try {
      const res = await analyzeErrorSnapAI(
        {
          ocrText: inputOcr,
          wrongChoice,
          imageBase64: opts?.imageBase64 ?? capturedBase64,
          allowDemo: opts?.allowDemo,
        },
        (chunk) => {
          setStreamPreview(chunk);
        }
      );
      if (!res.ok) {
        setScanError(res.error ?? 'AI 解析失败，请检查配置');
        triggerError();
        return;
      }
      setParsedResult({
        ocrText: res.ocrText,
        analysisMarkdown: res.analysisMarkdown,
        extractedVocab: res.extractedVocab,
      });
      if (res.ocrText) setInputOcr(res.ocrText);
      triggerSuccess();
    } finally {
      setScanning(false);
    }
  };

  const saveSnapToWall = () => {
    if (!parsedResult) return;
    triggerSuccess();
    createErrorSnap({
      questionType: selectedQType,
      ocrText: inputOcr || parsedResult.ocrText,
      wrongChoice: wrongChoice || undefined,
      analysisMarkdown: parsedResult.analysisMarkdown,
      extractedVocab: parsedResult.extractedVocab,
      // Embed compressed data URI so sideload JSON backups remain portable across reinstalls
      imageUri: capturedBase64 ?? capturedUri,
      tags: [selectedQType === 'vocab' ? '词汇辨析' : selectedQType === 'cloze' ? '完形' : '阅读'],
    });
    setScannerOpen(false);
    setParsedResult(null);
    setStreamPreview('');
    setScanError(null);
    setCapturedUri(undefined);
    setCapturedBase64(undefined);
    setInputOcr('');
    setWrongChoice('');
  };

  const currentRedo = pendingSnaps[redoIdx % Math.max(1, pendingSnaps.length)];

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: topInset + 12,
          paddingHorizontal: LAYOUT.pagePaddingH,
          paddingBottom: 140,
          gap: 14,
        }}
      >
        <View style={styles.headerRow}>
          <Text style={[styles.heading, { color: palette.textPrimary }]}>错题流</Text>
          {pendingSnaps.length > 0 && (
            <Pressable
              onPress={() => {
                triggerLight();
                setRedoIdx(0);
                setRedoRevealed(false);
                setRedoOpen(true);
              }}
              style={[
                styles.redoPill,
                { backgroundColor: 'rgba(45,212,191,0.12)', borderColor: 'rgba(45,212,191,0.35)' },
              ]}
            >
              <RotateCcw size={12.5} color={palette.accentSecondary} />
              <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '600' }}>
                重做 ({pendingSnaps.length})
              </Text>
            </Pressable>
          )}
        </View>

        {/* Calm Hero Launch Scanner Card */}
        <ObsidianCard
          palette={palette}
          onPress={() => {
            triggerLight();
            setScannerOpen(true);
          }}
          style={{ paddingHorizontal: 16, paddingVertical: 14 }}
        >
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
              <View style={[styles.camBadge, { backgroundColor: palette.accentPrimary }]}>
                <Camera size={18} color="#FAFAFA" strokeWidth={1.9} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: palette.textPrimary, fontSize: 15, fontWeight: '600' }}>
                  拍照或导入错题
                </Text>
                <Text style={{ color: palette.textMuted, fontSize: 12, marginTop: 2 }} numberOfLines={1}>
                  AI 三栏拆解错因 · 一键提取生词入复习池
                </Text>
              </View>
            </View>
            <ScanLine size={17} color={palette.textMuted} />
          </View>
        </ObsidianCard>

        {/* Liquid Glass 5-Segment Type Bar + Quiet Status Toggle */}
        <View style={{ gap: 10 }}>
          <LiquidSegmentedControl
            options={QUESTION_TYPES}
            value={typeFilter}
            onChange={(next) => {
              triggerLight();
              setTypeFilter(next);
            }}
            palette={palette}
          />

          <View style={styles.statusInlineRow}>
            <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
              共 {filteredSnaps.length} 条记录
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {(['all', 'pending', 'mastered'] as const).map((st) => {
                const active = statusFilter === st;
                const label = st === 'all' ? '全部' : st === 'pending' ? '待重做' : '已攻克';
                return (
                  <Pressable
                    key={st}
                    onPress={() => {
                      triggerLight();
                      setStatusFilter(st);
                    }}
                    hitSlop={6}
                  >
                    <Text
                      style={{
                        color: active ? palette.accentSecondary : palette.textMuted,
                        fontSize: 12,
                        fontWeight: active ? '600' : '400',
                      }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        {/* Error Card Wall or Balanced Empty State */}
        {filteredSnaps.length === 0 ? (
          <View
            style={[
              styles.emptyStateBox,
              { backgroundColor: palette.bgSurface1, borderColor: palette.borderSubtle },
            ]}
          >
            <View style={[styles.emptyIconCircle, { backgroundColor: palette.bgSurface2 }]}>
              <ScanLine size={22} color={palette.textMuted} strokeWidth={1.6} />
            </View>
            <Text style={{ color: palette.textPrimary, fontSize: 15, fontWeight: '600' }}>
              {snaps.length === 0 ? '还没有错题记录' : '当前筛选下暂无错题'}
            </Text>
            <Text
              style={{
                color: palette.textMuted,
                fontSize: 12.5,
                lineHeight: 19,
                textAlign: 'center',
                maxWidth: 240,
              }}
            >
              {snaps.length === 0
                ? '拍下试卷错题，自动分析错因考点，并将高频生词直接加入复习队列。'
                : '切换上方题型或状态筛选查看其他错题。'}
            </Text>
            {snaps.length === 0 && (
              <SpringPressable
                onPress={() => {
                  triggerLight();
                  setScannerOpen(true);
                }}
                style={[styles.emptyCta, { backgroundColor: palette.bgSurface2, borderColor: palette.borderSubtle, borderTopColor: palette.fresnelTop }]}
              >
                <Camera size={14} color={palette.textPrimary} />
                <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}>
                  扫描第一道错题
                </Text>
              </SpringPressable>
            )}
          </View>
        ) : (
        <View style={{ gap: 12 }}>
          {filteredSnaps.map((snap) => (
            <ObsidianCard key={snap.id} palette={palette} style={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <PillBadge
                    label={snap.status === 'mastered' ? '已攻克' : `曾错 ${snap.wrongCount} 次`}
                    color={snap.status === 'mastered' ? palette.success : palette.danger}
                    bgColor={
                      snap.status === 'mastered'
                        ? 'rgba(16,185,129,0.12)'
                        : 'rgba(244,63,94,0.12)'
                    }
                    mono
                  />
                  {snap.tags.slice(0, 2).map((t) => (
                    <PillBadge key={t} label={t} color={palette.textSecondary} bgColor={palette.bgSurface2} />
                  ))}
                </View>
                <Text style={{ color: palette.textMuted, fontFamily: FONTS.mono, fontSize: 10.5 }}>
                  {snap.createdAt.slice(0, 10)}
                </Text>
              </View>

              <Text style={{ color: palette.textPrimary, fontSize: 13.5, lineHeight: 20 }} numberOfLines={3}>
                {snap.ocrText}
              </Text>

              {snap.wrongChoice && (
                <View style={[styles.wrongPill, { backgroundColor: 'rgba(244,63,94,0.08)', borderColor: 'rgba(244,63,94,0.24)' }]}>
                  <Text style={{ color: palette.danger, fontSize: 12, fontWeight: '500' }}>
                    曾选错项：{snap.wrongChoice}
                  </Text>
                </View>
              )}

              <Text style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 19 }}>
                {snap.analysisMarkdown}
              </Text>

              {/* Extracted Vocab Pills -> One-tap add to Review Pool */}
              <View style={styles.vocabChipWrap}>
                {snap.extractedVocab.map((v) => (
                  <Pressable
                    key={v.term}
                    onPress={() => {
                      triggerLight();
                      toggleSnapVocabAdded(snap.id, v.term);
                    }}
                    style={[
                      styles.vocabChip,
                      {
                        backgroundColor: v.addedToReview
                          ? 'rgba(45,212,191,0.12)'
                          : palette.bgSurface2,
                        borderColor: v.addedToReview ? 'rgba(45,212,191,0.4)' : 'transparent',
                      },
                    ]}
                  >
                    {v.addedToReview ? (
                      <Check size={11} color={palette.accentSecondary} />
                    ) : (
                      <Plus size={11} color={palette.textMuted} />
                    )}
                    <Text style={{ color: palette.textPrimary, fontSize: 11.5, fontWeight: '600' }}>
                      {v.term}
                    </Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11 }}>{v.meaning}</Text>
                  </Pressable>
                ))}
              </View>
            </ObsidianCard>
          ))}
        </View>
        )}
      </ScrollView>

      {/* FULL-BLACK SCANNER & 3-COLUMN SSE ANALYSIS MODAL */}
      <Modal visible={scannerOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setScannerOpen(false)}>
        <View style={[styles.modalRoot, { backgroundColor: '#050507' }]}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setScannerOpen(false)} style={[styles.iconBtn, { backgroundColor: '#1C1E26' }]}>
              <X size={18} color="#FAFAFA" />
            </Pressable>
            <Text style={{ color: '#FAFAFA', fontSize: 15, fontWeight: '700' }}>
              全黑无界错题扫描流
            </Text>
            <Pressable onPress={pickFromGallery} style={[styles.iconBtn, { backgroundColor: '#1C1E26' }]}>
              <ImageIcon size={17} color={palette.accentSecondary} />
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 42 }}>
            {/* Viewfinder Box with 4 Glowing Corner Brackets + Laser Scan Beam */}
            <View style={styles.viewfinder}>
              <View style={[styles.corner, styles.cTL, { borderColor: palette.accentSecondary }]} />
              <View style={[styles.corner, styles.cTR, { borderColor: palette.accentSecondary }]} />
              <View style={[styles.corner, styles.cBL, { borderColor: palette.accentSecondary }]} />
              <View style={[styles.corner, styles.cBR, { borderColor: palette.accentSecondary }]} />

              {capturedUri ? (
                <Image source={{ uri: capturedUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              ) : (
                <View style={{ alignItems: 'center', gap: 8 }}>
                  <Camera size={32} color={palette.accentSecondary} strokeWidth={1.5} />
                  <Text style={{ color: '#A1A1AA', fontSize: 12.5 }}>
                    对准试卷错题拍照，或点右上角相册导入 / 下方粘贴题干
                  </Text>
                </View>
              )}

              {scanning && (
                <Animated.View
                  style={[
                    styles.laserBeam,
                    { backgroundColor: palette.accentSecondary },
                    laserAnim,
                  ]}
                />
              )}
            </View>

            {/* Quick OCR / Paste Input + Wrong Choice */}
            <ObsidianCard palette={palette} style={{ gap: 10 }}>
              <Text style={{ color: palette.textSecondary, fontSize: 12, fontWeight: '600' }}>
                原题文字（支持直接粘贴或识别后微调）
              </Text>
              <TextInput
                multiline
                value={inputOcr}
                onChangeText={setInputOcr}
                placeholder="可留空直接点下方快门体验 AI 三栏流式解析..."
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.ocrInput,
                  { backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                ]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={wrongChoice}
                  onChangeText={setWrongChoice}
                  placeholder="标记你的错选项（如 A. adopt）"
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.smallInput,
                    { flex: 1, backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                  ]}
                />
              </View>
            </ObsidianCard>

            {/* Actionable Scan Error Banner (never fabricates answers silently) */}
            {scanError && (
              <ObsidianCard palette={palette} style={{ borderColor: palette.danger, gap: 8 }}>
                <Text style={{ color: palette.danger, fontSize: 12.5, lineHeight: 19, fontWeight: '600' }}>
                  {scanError}
                </Text>
                <Pressable
                  onPress={() => runAIAnalysis({ allowDemo: true })}
                  style={[styles.revealBtn, { backgroundColor: palette.bgSurface2 }]}
                >
                  <Text style={{ color: palette.accentSecondary, fontSize: 12.5, fontWeight: '600' }}>
                    离线加载示例错题体验三栏解析
                  </Text>
                </Pressable>
              </ObsidianCard>
            )}

            {/* Streaming / Parsed 3-Column Result Cards */}
            {(scanning || streamPreview) && !parsedResult && (
              <ObsidianCard palette={palette} active style={{ gap: 8 }}>
                <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '600' }}>
                  AI 正在流式输出三栏解析...
                </Text>
                <Text style={{ color: palette.textPrimary, fontSize: 13, lineHeight: 20 }}>
                  {streamPreview || '激光扫描完成，正在连接模型解析错因与提取生词...'}
                </Text>
              </ObsidianCard>
            )}

            {parsedResult && (
              <View style={{ gap: 10 }}>
                <ObsidianCard palette={palette} style={{ gap: 6 }}>
                  <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '700' }}>
                    【原题文字】
                  </Text>
                  <Text style={{ color: palette.textPrimary, fontSize: 13.5, lineHeight: 20 }}>
                    {parsedResult.ocrText}
                  </Text>
                </ObsidianCard>
                <ObsidianCard palette={palette} style={{ gap: 6 }}>
                  <Text style={{ color: palette.accentPrimary, fontSize: 12, fontWeight: '700' }}>
                    【错因与考点分析】
                  </Text>
                  <Text style={{ color: palette.textSecondary, fontSize: 13, lineHeight: 20 }}>
                    {parsedResult.analysisMarkdown}
                  </Text>
                </ObsidianCard>
                <ObsidianCard palette={palette} active style={{ gap: 8 }}>
                  <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '700' }}>
                    【值得加入复习的生词与短语】
                  </Text>
                  <View style={styles.vocabChipWrap}>
                    {parsedResult.extractedVocab.map((v) => (
                      <View
                        key={v.term}
                        style={[
                          styles.vocabChip,
                          { backgroundColor: 'rgba(45,212,191,0.14)', borderColor: palette.accentSecondary },
                        ]}
                      >
                        <Check size={11} color={palette.accentSecondary} />
                        <Text style={{ color: palette.textPrimary, fontSize: 12, fontWeight: '600' }}>{v.term}</Text>
                        <Text style={{ color: palette.textSecondary, fontSize: 11 }}>{v.meaning}</Text>
                      </View>
                    ))}
                  </View>
                  <Pressable onPress={saveSnapToWall} style={[styles.saveBtn, { backgroundColor: palette.accentPrimary }]}>
                    <CheckCircle2 size={16} color="#FAFAFA" />
                    <Text style={{ color: '#FAFAFA', fontSize: 14, fontWeight: '600' }}>
                      保存错题并一键加入每日复习池
                    </Text>
                  </Pressable>
                </ObsidianCard>
              </View>
            )}

            {/* Bottom Thumb Zone Shutter Button */}
            <View style={{ alignItems: 'center', marginTop: 6 }}>
              <Pressable
                onPress={() => (capturedUri || inputOcr.trim() ? runAIAnalysis() : launchCameraCapture())}
                style={[styles.shutterRing, { borderColor: palette.accentSecondary }]}
              >
                <View style={[styles.shutterInner, { backgroundColor: palette.accentPrimary }]}>
                  <Sparkles size={22} color="#FAFAFA" />
                </View>
              </Pressable>
              <Text style={{ color: '#71717A', fontSize: 11.5, marginTop: 8 }}>
                {scanning ? '扫描解析中...' : '按下快门 · 启动激光扫描与 AI 解析'}
              </Text>
            </View>
          </ScrollView>
        </View>
      </Modal>

      {/* ERROR REDO DECK MODAL */}
      <Modal visible={redoOpen} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setRedoOpen(false)}>
        <View style={[styles.modalRoot, { backgroundColor: palette.bgCanvas }]}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setRedoOpen(false)} style={[styles.iconBtn, { backgroundColor: palette.bgSurface2 }]}>
              <X size={18} color={palette.textPrimary} />
            </Pressable>
            <Text style={{ color: palette.textPrimary, fontSize: 15, fontWeight: '700' }}>
              错题抽查重做（剩 {pendingSnaps.length} 题）
            </Text>
            <View style={{ width: 34 }} />
          </View>

          {currentRedo ? (
            <View style={{ flex: 1, padding: 16, justifyContent: 'space-between', paddingBottom: 32 }}>
              <ObsidianCard
                palette={palette}
                active={archiveFlash}
                style={{ flex: 1, justifyContent: 'space-between', borderColor: archiveFlash ? palette.accentSecondary : palette.borderSubtle }}
              >
                <View style={{ gap: 12 }}>
                  <PillBadge label="隐藏历史答案 · 独立重做" color={palette.warning} bgColor="rgba(245,158,11,0.14)" />
                  <Text style={{ color: palette.textPrimary, fontSize: 16, lineHeight: 25, fontWeight: '500' }}>
                    {currentRedo.ocrText}
                  </Text>
                </View>

                {redoRevealed ? (
                  <ObsidianCard palette={palette} sub style={{ gap: 6, borderLeftWidth: 2, borderLeftColor: palette.accentSecondary }}>
                    <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '700' }}>解析与正确思路</Text>
                    <Text style={{ color: palette.textSecondary, fontSize: 13, lineHeight: 20 }}>
                      {currentRedo.analysisMarkdown}
                    </Text>
                  </ObsidianCard>
                ) : (
                  <Pressable
                    onPress={() => {
                      triggerLight();
                      setRedoRevealed(true);
                    }}
                    style={[styles.revealBtn, { backgroundColor: palette.bgSurface2 }]}
                  >
                    <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
                      轻点展开核对解析
                    </Text>
                  </Pressable>
                )}
              </ObsidianCard>

              <View style={{ flexDirection: 'row', gap: 12, marginTop: 14 }}>
                <Pressable
                  onPress={() => {
                    triggerError();
                    markSnapRedoResult(currentRedo.id, false);
                    setRedoRevealed(false);
                    setRedoIdx((i) => i + 1);
                  }}
                  style={[styles.redoActionBtn, { backgroundColor: 'rgba(244,63,94,0.14)', borderColor: palette.danger }]}
                >
                  <Text style={{ color: palette.danger, fontWeight: '600' }}>仍不确定 · 留待再刷</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    triggerSuccess();
                    setArchiveFlash(true);
                    setTimeout(() => {
                      markSnapRedoResult(currentRedo.id, true);
                      setArchiveFlash(false);
                      setRedoRevealed(false);
                      if (pendingSnaps.length <= 1) setRedoOpen(false);
                    }, 360);
                  }}
                  style={[styles.redoActionBtn, { backgroundColor: 'rgba(45,212,191,0.16)', borderColor: palette.accentSecondary }]}
                >
                  <Text style={{ color: palette.accentSecondary, fontWeight: '600' }}>已彻底攻克 · 归档</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <CheckCircle2 size={40} color={palette.accentSecondary} />
              <Text style={{ color: palette.textPrimary, fontSize: 17, fontWeight: '700' }}>
                全部待重做错题已攻克归档
              </Text>
            </View>
          )}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 },
  heading: { fontSize: 23, fontWeight: '700', letterSpacing: -0.5 },
  redoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  camBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  segmentBtn: {
    flex: 1,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusInlineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  emptyStateBox: {
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 42,
    paddingHorizontal: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 6,
  },
  emptyIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyCta: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    height: 38,
    borderRadius: 999,
    borderWidth: 1,
  },
  wrongPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  vocabChipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  vocabChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  modalRoot: { flex: 1, paddingTop: 52 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewfinder: {
    height: 200,
    borderRadius: 20,
    backgroundColor: '#0B0C10',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  corner: { position: 'absolute', width: 22, height: 22 },
  cTL: { top: 12, left: 12, borderTopWidth: 2, borderLeftWidth: 2, borderTopLeftRadius: 6 },
  cTR: { top: 12, right: 12, borderTopWidth: 2, borderRightWidth: 2, borderTopRightRadius: 6 },
  cBL: { bottom: 12, left: 12, borderBottomWidth: 2, borderLeftWidth: 2, borderBottomLeftRadius: 6 },
  cBR: { bottom: 12, right: 12, borderBottomWidth: 2, borderRightWidth: 2, borderBottomRightRadius: 6 },
  laserBeam: {
    position: 'absolute',
    top: 0,
    left: 12,
    right: 12,
    height: 2.5,
    shadowColor: '#2DD4BF',
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  ocrInput: {
    minHeight: 74,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  smallInput: {
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  saveBtn: {
    height: 46,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  shutterRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  revealBtn: {
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  redoActionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
