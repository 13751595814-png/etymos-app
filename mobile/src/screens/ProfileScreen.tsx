import React, { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import {
  Check,
  CloudUpload,
  Cpu,
  Download,
  Eye,
  EyeOff,
  FileCode2,
  Moon,
  Palette,
  RefreshCw,
  ShieldCheck,
  Sun,
  Upload,
} from 'lucide-react-native';
import type {
  AccentPreset,
  AIProviderId,
  AIPromptKey,
  AIStoryStyle,
  ContextStoryGenre,
} from '@shared/types';
import { BUILTIN_AI_PROMPTS, useApp } from '@/store/AppContext';
import { FONTS, LAYOUT } from '@/theme/tokens';
import {
  LiquidSegmentedControl,
  ObsidianCard,
  SpringPressable,
} from '@/components/ObsidianPrimitives';
import { triggerError, triggerLight, triggerSuccess } from '@/utils/haptics';

const PROVIDER_ORDER: AIProviderId[] = ['openai', 'gemini', 'deepseek', 'custom'];
const PROVIDER_SHORT_LABEL: Record<AIProviderId, string> = {
  openai: 'OpenAI',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  custom: '自定义',
};

const PROMPT_LABELS: Array<{ key: AIPromptKey; title: string; desc: string }> = [
  { key: 'snap_analyze', title: '① 错题拍照解析指令', desc: '固定三栏输出【原题文字】【错因与考点分析】【生词与短语】' },
  { key: 'story_rewrite', title: '② 记忆小故事重写指令', desc: '按偏好风格重写 60–80 字强画面感小故事' },
  { key: 'confusable_variants', title: '③ 形近词变式出题指令', desc: '答错形近词时当场生成 2 道唯一语境新填空题' },
  { key: 'context_story', title: '④ 难词串联短文指令', desc: '将当天忘掉的 8–10 个词串成 ≤150 词双语微读' },
];

const STORY_STYLES: AIStoryStyle[] = ['日常吐槽', '悬疑微场景', '科幻画面', '极简隐喻'];
const CONTEXT_GENRES: ContextStoryGenre[] = ['悬疑微小说', '科技快讯', '日常对话'];

export function ProfileScreen({ topInset }: { topInset: number }) {
  const {
    palette,
    storageError,
    preferences,
    tokenUsage,
    backendOnline,
    updatePreferences,
    updateProvider,
    updatePrompt,
    toggleThemeWithReveal,
    testAIConnection,
    exportVaultSnapshot,
    importVaultSnapshot,
    resetAllProgress,
  } = useApp();

  const [revealKey, setRevealKey] = useState(false);
  const [testingId, setTestingId] = useState<AIProviderId | null>(null);
  const [expandedPrompt, setExpandedPrompt] = useState<AIPromptKey | null>(null);
  const [vaultStatus, setVaultStatus] = useState<string | null>(null);
  const [importTextOpen, setImportTextOpen] = useState(false);
  const [importDraft, setImportDraft] = useState('');

  const activeProvider = preferences.providers[preferences.activeProviderId];

  const handleTestProvider = async (id: AIProviderId) => {
    if (testingId) return;
    triggerLight();
    setTestingId(id);
    const res = await testAIConnection(id);
    setTestingId(null);
    if (res.ok) triggerSuccess();
    else triggerError();
  };

  const handleExportSnapshot = async () => {
    triggerLight();
    const snapshot = exportVaultSnapshot();
    const jsonStr = JSON.stringify(snapshot, null, 2);
    const filename = `etymos-vault-${snapshot.exportedAt.slice(0, 10)}.json`;

    if (Platform.OS === 'web') {
      try {
        const blob = new Blob([jsonStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
        setVaultStatus(`已导出快照 ${filename}（${Math.round(jsonStr.length / 1024)} KB）`);
        triggerSuccess();
      } catch {
        setVaultStatus('导出失败，请检查浏览器下载权限');
      }
      return;
    }

    try {
      const targetUri = `${FileSystem.documentDirectory}${filename}`;
      await FileSystem.writeAsStringAsync(targetUri, jsonStr, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(targetUri, {
          mimeType: 'application/json',
          dialogTitle: '保存 Etymos 侧载数据快照到文件 / iCloud Drive',
        });
      }
      setVaultStatus(`快照已写入并呼出系统分享面板（${filename}）`);
      triggerSuccess();
    } catch {
      setVaultStatus('本地快照写入失败');
      triggerError();
    }
  };

  const handleImportSnapshotFile = async () => {
    triggerLight();
    if (Platform.OS === 'web') {
      setImportTextOpen((v) => !v);
      return;
    }
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'application/json',
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]?.uri) return;
      const content = await FileSystem.readAsStringAsync(picked.assets[0].uri);
      const res = importVaultSnapshot(content);
      setVaultStatus(res.message);
      if (res.ok) triggerSuccess();
      else triggerError();
    } catch {
      setVaultStatus('读取备份文件失败');
      triggerError();
    }
  };

  const totalTok = Math.max(1, tokenUsage.totalTokens);
  const segSnap = `${(tokenUsage.snapAnalyze / totalTok) * 100}%` as const;
  const segStory = `${(tokenUsage.storyRewrite / totalTok) * 100}%` as const;
  const segVar = `${(tokenUsage.confusableVariants / totalTok) * 100}%` as const;
  const segCtx = `${(tokenUsage.contextStory / totalTok) * 100}%` as const;

  return (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{
        paddingTop: topInset + 12,
        paddingHorizontal: LAYOUT.pagePaddingH,
        paddingBottom: 140,
        gap: 18,
      }}
    >
      {/* Minimal Header */}
      <View style={styles.headerRow}>
        <Text style={[styles.heading, { color: palette.textPrimary }]}>设置</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: backendOnline ? palette.success : palette.textMuted,
            }}
          />
          <Text style={{ color: palette.textMuted, fontSize: 12, fontFamily: FONTS.mono }}>
            {backendOnline ? '本地服务在线' : '离线优先'}
          </Text>
        </View>
      </View>

      {/* SECTION 1: DATA BACKUP & RESET (iOS Grouped List, Zero Nested Card Borders) */}
      <View style={styles.sectionBlock}>
        <Text style={[styles.groupLabel, { color: palette.textMuted }]}>数据备份</Text>
        <ObsidianCard palette={palette} style={{ padding: 0, overflow: 'hidden' }}>
          <View style={styles.groupPad}>
            <Text style={{ color: palette.textMuted, fontSize: 12, lineHeight: 18 }}>
              换签或重装前导出完整进度快照（自动剔除明文密钥）。
            </Text>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={handleExportSnapshot}
                style={[styles.vaultBtn, { backgroundColor: palette.accentPrimary }]}
              >
                <Download size={14} color="#FAFAFA" />
                <Text style={{ color: '#FAFAFA', fontSize: 13, fontWeight: '600' }}>导出快照</Text>
              </Pressable>
              <Pressable
                onPress={handleImportSnapshotFile}
                style={[styles.vaultBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Upload size={14} color={palette.textPrimary} />
                <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '500' }}>从备份还原</Text>
              </Pressable>
            </View>

            {importTextOpen && (
              <View style={{ gap: 8 }}>
                <TextInput
                  multiline
                  value={importDraft}
                  onChangeText={setImportDraft}
                  placeholder="粘贴导出的 Etymos .json 快照内容..."
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.multiInput,
                    { backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                  ]}
                />
                <Pressable
                  onPress={() => {
                    const res = importVaultSnapshot(importDraft);
                    setVaultStatus(res.message);
                    if (res.ok) {
                      setImportTextOpen(false);
                      setImportDraft('');
                      triggerSuccess();
                    } else {
                      triggerError();
                    }
                  }}
                  style={[styles.vaultBtn, { backgroundColor: palette.accentSecondary }]}
                >
                  <Text style={{ color: '#09090B', fontWeight: '700', fontSize: 13 }}>确认还原快照</Text>
                </Pressable>
              </View>
            )}
          </View>

          <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />

          {/* WebDAV Inline Row */}
          <View style={styles.groupPad}>
            <View style={styles.rowBetween}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <CloudUpload size={15} color={palette.textMuted} />
                <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '500' }}>
                  WebDAV 增量同步
                </Text>
              </View>
              <Switch
                value={preferences.webdav.enabled}
                onValueChange={(v) =>
                  updatePreferences({ webdav: { ...preferences.webdav, enabled: v } })
                }
                trackColor={{ false: palette.trackLocked, true: palette.accentPrimary }}
              />
            </View>
            {preferences.webdav.enabled && (
              <TextInput
                value={preferences.webdav.url}
                onChangeText={(url) =>
                  updatePreferences({ webdav: { ...preferences.webdav, url } })
                }
                placeholder="https://dav.jianguoyun.com/dav/etymos/"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                ]}
              />
            )}
          </View>

          <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />

          {/* Quiet Destructive Row */}
          <Pressable
            onPress={() => {
              triggerLight();
              resetAllProgress();
              setVaultStatus('已清空所有闯关进度、复习记录与错题（保留 AI 与主题配置）');
            }}
            style={styles.destructiveRow}
          >
            <Text style={{ color: palette.danger, fontSize: 13, fontWeight: '500' }}>
              清空学习进度
            </Text>
          </Pressable>

          {(storageError || vaultStatus) && (
            <>
              <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />
              <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 4 }}>
                {storageError && (
                  <Text style={{ color: palette.danger, fontSize: 12, fontWeight: '500' }}>
                    {storageError}
                  </Text>
                )}
                {vaultStatus && (
                  <Text style={{ color: palette.accentSecondary, fontSize: 12 }}>
                    {vaultStatus}
                  </Text>
                )}
              </View>
            </>
          )}
        </ObsidianCard>
      </View>

      {/* SECTION 2: BYOK AI MODEL INTERFACE */}
      <View style={styles.sectionBlock}>
        <Text style={[styles.groupLabel, { color: palette.textMuted }]}>AI 模型接口（BYOK）</Text>
        <ObsidianCard palette={palette} style={{ padding: 0, overflow: 'hidden' }}>
          <View style={styles.groupPad}>
            {/* Liquid Glass 4-Segment Provider Selector — Zero Clipping */}
            <LiquidSegmentedControl
              options={PROVIDER_ORDER.map((id) => {
                const p = preferences.providers[id];
                return {
                  key: id,
                  label: PROVIDER_SHORT_LABEL[id],
                  dotColor:
                    p.status === 'ready'
                      ? palette.success
                      : p.status === 'error'
                      ? palette.danger
                      : palette.textMuted,
                };
              })}
              value={preferences.activeProviderId}
              onChange={(next) => {
                triggerLight();
                updatePreferences({ activeProviderId: next });
              }}
              palette={palette}
            />

            {/* Active Provider Form */}
            <View style={{ gap: 8 }}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>Base URL</Text>
              <TextInput
                value={activeProvider.baseUrl}
                onChangeText={(baseUrl) => updateProvider(activeProvider.id, { baseUrl })}
                placeholder="https://api.openai.com/v1"
                placeholderTextColor={palette.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                ]}
              />

              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>API Key</Text>
              <View style={styles.keyInputRow}>
                <TextInput
                  secureTextEntry={!revealKey}
                  value={activeProvider.apiKey}
                  onChangeText={(apiKey) => updateProvider(activeProvider.id, { apiKey })}
                  placeholder="sk-..."
                  placeholderTextColor={palette.textMuted}
                  style={[
                    styles.input,
                    { flex: 1, backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                  ]}
                />
                <Pressable
                  onPress={() => setRevealKey((v) => !v)}
                  style={[styles.eyeBtn, { backgroundColor: palette.bgSurface2 }]}
                >
                  {revealKey ? (
                    <EyeOff size={15} color={palette.textSecondary} />
                  ) : (
                    <Eye size={15} color={palette.textSecondary} />
                  )}
                </Pressable>
              </View>

              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>文本模型</Text>
                  <TextInput
                    value={activeProvider.textModel}
                    onChangeText={(textModel) => updateProvider(activeProvider.id, { textModel })}
                    style={[
                      styles.input,
                      { backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                    ]}
                  />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>视觉模型</Text>
                  <TextInput
                    value={activeProvider.visionModel}
                    onChangeText={(visionModel) => updateProvider(activeProvider.id, { visionModel })}
                    style={[
                      styles.input,
                      { backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                    ]}
                  />
                </View>
              </View>

              {/* Morphing Connectivity Test Button with 0.97 Tactile Detent */}
              <SpringPressable
                onPress={() => handleTestProvider(activeProvider.id)}
                style={[
                  styles.morphBtn,
                  {
                    backgroundColor:
                      activeProvider.status === 'ready'
                        ? 'rgba(16,185,129,0.12)'
                        : activeProvider.status === 'error'
                        ? 'rgba(244,63,94,0.10)'
                        : palette.bgSurface2,
                    borderColor:
                      activeProvider.status === 'ready'
                        ? 'rgba(16,185,129,0.38)'
                        : activeProvider.status === 'error'
                        ? 'rgba(244,63,94,0.38)'
                        : palette.borderSubtle,
                    borderTopColor:
                      activeProvider.status === 'idle' ? palette.fresnelTop : undefined,
                  },
                ]}
              >
                {testingId === activeProvider.id ? (
                  <ActivityIndicator size="small" color={palette.textPrimary} />
                ) : activeProvider.status === 'ready' ? (
                  <>
                    <Check size={14} color={palette.success} />
                    <Text style={{ color: palette.success, fontFamily: FONTS.mono, fontWeight: '600', fontSize: 12.5 }}>
                      {activeProvider.lastLatencyMs ?? 198} ms · 已连通
                    </Text>
                  </>
                ) : (
                  <>
                    <RefreshCw size={13.5} color={activeProvider.status === 'error' ? palette.danger : palette.textPrimary} />
                    <Text
                      style={{
                        color: activeProvider.status === 'error' ? palette.danger : palette.textPrimary,
                        fontWeight: '600',
                        fontSize: 13,
                      }}
                    >
                      {activeProvider.status === 'error' ? '重新测试连接' : '测试连通性'}
                    </Text>
                  </>
                )}
              </SpringPressable>
              {activeProvider.status === 'error' && activeProvider.lastError && (
                <Text style={{ color: palette.danger, fontSize: 11.5 }}>{activeProvider.lastError}</Text>
              )}
            </View>
          </View>

          <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />

          {/* Borderless Token Usage Footer */}
          <View style={[styles.groupPad, { gap: 8 }]}>
            <View style={styles.rowBetween}>
              <Text style={{ color: palette.textMuted, fontSize: 12 }}>本月 Token 用量</Text>
              <Text style={{ color: palette.textSecondary, fontFamily: FONTS.mono, fontSize: 12 }}>
                {tokenUsage.totalTokens.toLocaleString()} tok · ${tokenUsage.estimatedUsd.toFixed(3)}
              </Text>
            </View>
            <View style={[styles.tokenTrack, { backgroundColor: palette.trackLocked }]}>
              <View style={{ width: segSnap, height: 4, backgroundColor: palette.danger }} />
              <View style={{ width: segStory, height: 4, backgroundColor: palette.accentSecondary }} />
              <View style={{ width: segVar, height: 4, backgroundColor: palette.warning }} />
              <View style={{ width: segCtx, height: 4, backgroundColor: palette.accentPrimary }} />
            </View>
          </View>
        </ObsidianCard>
      </View>

      {/* SECTION 3: BUILT-IN AI PROMPTS & STYLES */}
      <View style={styles.sectionBlock}>
        <Text style={[styles.groupLabel, { color: palette.textMuted }]}>内置 AI 指令与风格</Text>
        <ObsidianCard palette={palette} style={{ padding: 0, overflow: 'hidden' }}>
          <View style={styles.groupPad}>
            <View style={{ gap: 6 }}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>记忆故事风格</Text>
              <View style={styles.pillRow}>
                {STORY_STYLES.map((st) => {
                  const active = preferences.storyStyle === st;
                  return (
                    <Pressable
                      key={st}
                      onPress={() => {
                        triggerLight();
                        updatePreferences({ storyStyle: st });
                      }}
                      style={[
                        styles.miniChip,
                        {
                          backgroundColor: active ? 'rgba(45,212,191,0.12)' : palette.bgSurfaceSub,
                          borderColor: active ? 'rgba(45,212,191,0.4)' : 'transparent',
                        },
                      ]}
                    >
                      <Text style={{ color: active ? palette.accentSecondary : palette.textSecondary, fontSize: 12 }}>
                        {st}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>串联短文题材</Text>
              <View style={styles.pillRow}>
                {CONTEXT_GENRES.map((g) => {
                  const active = preferences.contextStoryGenre === g;
                  return (
                    <Pressable
                      key={g}
                      onPress={() => {
                        triggerLight();
                        updatePreferences({ contextStoryGenre: g });
                      }}
                      style={[
                        styles.miniChip,
                        {
                          backgroundColor: active ? 'rgba(99,102,241,0.14)' : palette.bgSurfaceSub,
                          borderColor: active ? 'rgba(99,102,241,0.4)' : 'transparent',
                        },
                      ]}
                    >
                      <Text style={{ color: active ? palette.textPrimary : palette.textSecondary, fontSize: 12 }}>
                        {g}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {PROMPT_LABELS.map((item) => {
            const isOpen = expandedPrompt === item.key;
            return (
              <React.Fragment key={item.key}>
                <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />
                <Pressable
                  onPress={() => {
                    triggerLight();
                    setExpandedPrompt(isOpen ? null : item.key);
                  }}
                  style={styles.promptRow}
                >
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '500' }}>
                        {item.title}
                      </Text>
                      <Text style={{ color: palette.textMuted, fontSize: 11.5, marginTop: 2 }} numberOfLines={1}>
                        {item.desc}
                      </Text>
                    </View>
                    <Text style={{ color: palette.textSecondary, fontSize: 12 }}>
                      {isOpen ? '收起' : '编辑'}
                    </Text>
                  </View>
                  {isOpen && (
                    <View style={{ gap: 6, marginTop: 8 }}>
                      <TextInput
                        multiline
                        value={preferences.customPrompts[item.key]}
                        onChangeText={(val) => updatePrompt(item.key, val)}
                        style={[
                          styles.multiInput,
                          { backgroundColor: palette.bgSurfaceSub, color: palette.textPrimary, borderColor: palette.borderSubtle },
                        ]}
                      />
                      <Pressable
                        onPress={() => updatePrompt(item.key, BUILTIN_AI_PROMPTS[item.key])}
                        style={{ alignSelf: 'flex-end' }}
                      >
                        <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>恢复默认模板</Text>
                      </Pressable>
                    </View>
                  )}
                </Pressable>
              </React.Fragment>
            );
          })}
        </ObsidianCard>
      </View>

      {/* SECTION 4: APPEARANCE & PREFERENCES (Clean iOS Grouped Rows) */}
      <View style={styles.sectionBlock}>
        <Text style={[styles.groupLabel, { color: palette.textMuted }]}>外观与偏好</Text>
        <ObsidianCard palette={palette} style={{ padding: 0, overflow: 'hidden' }}>
          {/* Theme Switch Row */}
          <Pressable
            onPress={() => {
              triggerLight();
              toggleThemeWithReveal();
            }}
            style={styles.groupedRow}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {preferences.theme === 'obsidian' ? (
                <Moon size={15} color={palette.textSecondary} />
              ) : (
                <Sun size={15} color={palette.warning} />
              )}
              <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '500' }}>
                {preferences.theme === 'obsidian' ? '曜石深色' : '哑光纸白'}
              </Text>
            </View>
            <Text style={{ color: palette.accentSecondary, fontSize: 12.5, fontWeight: '500' }}>切换</Text>
          </Pressable>

          <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />

          {/* Accent Color Swatches */}
          <View style={styles.groupPad}>
            <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>微光强调色</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(
                [
                  { key: 'indigo', label: '电光靛蓝', hex: '#6366F1' },
                  { key: 'cyan', label: '极光青', hex: '#2DD4BF' },
                  { key: 'amber', label: '琥珀金', hex: '#F59E0B' },
                ] as Array<{ key: AccentPreset; label: string; hex: string }>
              ).map((ac) => {
                const active = preferences.accent === ac.key;
                return (
                  <Pressable
                    key={ac.key}
                    onPress={() => {
                      triggerLight();
                      updatePreferences({ accent: ac.key });
                    }}
                    style={[
                      styles.accentChip,
                      {
                        backgroundColor: palette.bgSurfaceSub,
                        borderColor: active ? ac.hex : 'transparent',
                      },
                    ]}
                  >
                    <View style={{ width: 9, height: 9, borderRadius: 4.5, backgroundColor: ac.hex }} />
                    <Text style={{ color: active ? palette.textPrimary : palette.textSecondary, fontSize: 12 }}>
                      {ac.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />

          {/* Daily New Target */}
          <View style={styles.groupedRow}>
            <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '500' }}>每日新词上限</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                onPress={() =>
                  updatePreferences({ dailyNewTarget: Math.max(5, preferences.dailyNewTarget - 5) })
                }
                style={[styles.stepBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '600' }}>-</Text>
              </Pressable>
              <Text style={{ color: palette.textPrimary, fontFamily: FONTS.mono, fontWeight: '600', width: 28, textAlign: 'center' }}>
                {preferences.dailyNewTarget}
              </Text>
              <Pressable
                onPress={() =>
                  updatePreferences({ dailyNewTarget: Math.min(100, preferences.dailyNewTarget + 5) })
                }
                style={[styles.stepBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '600' }}>+</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />

          {/* Daily Review Target */}
          <View style={styles.groupedRow}>
            <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '500' }}>每日复习上限</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                onPress={() =>
                  updatePreferences({
                    dailyReviewTarget: Math.max(10, preferences.dailyReviewTarget - 10),
                  })
                }
                style={[styles.stepBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '600' }}>-</Text>
              </Pressable>
              <Text style={{ color: palette.textPrimary, fontFamily: FONTS.mono, fontWeight: '600', width: 28, textAlign: 'center' }}>
                {preferences.dailyReviewTarget}
              </Text>
              <Pressable
                onPress={() =>
                  updatePreferences({
                    dailyReviewTarget: Math.min(200, preferences.dailyReviewTarget + 10),
                  })
                }
                style={[styles.stepBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '600' }}>+</Text>
              </Pressable>
            </View>
          </View>

          <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />

          {/* Reduced Motion */}
          <View style={styles.groupedRow}>
            <View>
              <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '500' }}>减弱动态省电</Text>
              <Text style={{ color: palette.textMuted, fontSize: 11.5, marginTop: 1 }}>降低循环微光与位移</Text>
            </View>
            <Switch
              value={preferences.motionLevel === 'reduced'}
              onValueChange={(v) => updatePreferences({ motionLevel: v ? 'reduced' : 'full' })}
              trackColor={{ false: palette.trackLocked, true: palette.accentPrimary }}
            />
          </View>

          <View style={[styles.hairline, { backgroundColor: palette.borderSubtle }]} />

          {/* Haptics */}
          <View style={styles.groupedRow}>
            <View>
              <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '500' }}>触觉反馈</Text>
              <Text style={{ color: palette.textMuted, fontSize: 11.5, marginTop: 1 }}>划卡与满环震动提示</Text>
            </View>
            <Switch
              value={preferences.hapticsEnabled}
              onValueChange={(v) => updatePreferences({ hapticsEnabled: v })}
              trackColor={{ false: palette.trackLocked, true: palette.accentSecondary }}
            />
          </View>
        </ObsidianCard>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingVertical: 2 },
  heading: { fontSize: 23, fontWeight: '700', letterSpacing: -0.5 },
  sectionBlock: { gap: 8 },
  groupLabel: { fontSize: 12, fontWeight: '600', paddingLeft: 4, letterSpacing: 0.3 },
  groupPad: { padding: 16, gap: 12 },
  groupedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 13,
    gap: 10,
  },
  promptRow: {
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  destructiveRow: {
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hairline: { height: 1, width: '100%' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  vaultBtn: {
    flex: 1,
    height: 42,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  segmentTrack: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: 11,
    borderWidth: 1,
  },
  segmentBtn: {
    flex: 1,
    height: 32,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  fieldLabel: { fontSize: 11.5, fontWeight: '500' },
  input: {
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    fontSize: 12.5,
    fontFamily: FONTS.mono,
  },
  multiInput: {
    minHeight: 84,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    fontSize: 12.5,
    lineHeight: 19,
    textAlignVertical: 'top',
  },
  keyInputRow: { flexDirection: 'row', gap: 8 },
  eyeBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  morphBtn: {
    height: 40,
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    marginTop: 4,
  },
  tokenTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  miniChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  accentChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
  },
});
