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
import { ObsidianCard, PillBadge } from '@/components/ObsidianPrimitives';
import { triggerError, triggerLight, triggerSuccess } from '@/utils/haptics';

const PROVIDER_ORDER: AIProviderId[] = ['openai', 'gemini', 'deepseek', 'custom'];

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
        paddingTop: topInset + 14,
        paddingHorizontal: LAYOUT.pagePaddingH,
        paddingBottom: 120,
        gap: 14,
      }}
    >
      {/* Header */}
      <View style={styles.rowBetween}>
        <View>
          <Text style={[styles.eyebrow, { color: palette.accentSecondary }]}>
            PROFILE · BYOK & SIDELOAD VAULT
          </Text>
          <Text style={[styles.heading, { color: palette.textPrimary }]}>配置与保险箱</Text>
        </View>
        <PillBadge
          label={backendOnline ? '后端已连 8787' : '离线优先模式'}
          color={backendOnline ? palette.success : palette.textSecondary}
          bgColor={backendOnline ? 'rgba(16,185,129,0.14)' : palette.bgSurface1}
          mono
        />
      </View>

      {/* 1. SIDELOAD DATA VAULT (Top Priority Card for 7-day re-sign safety) */}
      <ObsidianCard palette={palette} active style={{ gap: 12 }}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
            <ShieldCheck size={18} color={palette.accentSecondary} />
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]} numberOfLines={1}>
              侧载数据保险箱
            </Text>
          </View>
          <PillBadge label="Single Target" color={palette.accentPrimary} bgColor="rgba(99,102,241,0.14)" mono />
        </View>

        <Text style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 19 }}>
          Sideloadly / AltStore 换签或重装会清空沙盒。建议每周一键导出完整 JSON 快照至 iOS「文件 / iCloud Drive」（出于安全，导出的快照自动剔除明文 API Key 与 WebDAV 密码）。
        </Text>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Pressable
            onPress={handleExportSnapshot}
            style={[styles.vaultBtn, { backgroundColor: palette.accentPrimary }]}
          >
            <Download size={15} color="#FAFAFA" />
            <Text style={{ color: '#FAFAFA', fontSize: 13, fontWeight: '600' }}>一键导出快照</Text>
          </Pressable>
          <Pressable
            onPress={handleImportSnapshotFile}
            style={[
              styles.vaultBtn,
              { backgroundColor: palette.bgSurface2, borderWidth: 1, borderColor: palette.borderSubtle },
            ]}
          >
            <Upload size={15} color={palette.textPrimary} />
            <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}>从备份还原</Text>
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

        {/* WebDAV Auto Incremental Backup Toggle */}
        <ObsidianCard palette={palette} sub style={{ gap: 8 }}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <CloudUpload size={15} color={palette.textSecondary} />
              <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}>
                WebDAV 自动增量同步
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
                { backgroundColor: palette.bgSurface1, color: palette.textPrimary, borderColor: palette.borderSubtle },
              ]}
            />
          )}
        </ObsidianCard>

        <Pressable
          onPress={() => {
            triggerLight();
            resetAllProgress();
            setVaultStatus('已清空所有闯关进度、复习记录与错题（保留 AI 与主题配置）');
          }}
          style={[
            styles.vaultBtn,
            {
              backgroundColor: 'rgba(244, 63, 94, 0.10)',
              borderWidth: 1,
              borderColor: 'rgba(244, 63, 94, 0.35)',
            },
          ]}
        >
          <Text style={{ color: palette.danger, fontSize: 12.5, fontWeight: '600' }}>
            清空学习进度（重新开始）
          </Text>
        </Pressable>

        {storageError && (
          <Text style={{ color: palette.danger, fontSize: 12, fontWeight: '600' }}>
            {storageError}
          </Text>
        )}

        {vaultStatus && (
          <Text style={{ color: palette.accentSecondary, fontSize: 12, fontWeight: '600' }}>
            {vaultStatus}
          </Text>
        )}
      </ObsidianCard>

      {/* 2. BYOK AI PROVIDER DASHBOARD */}
      <ObsidianCard palette={palette} style={{ gap: 12 }}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Cpu size={17} color={palette.accentPrimary} />
            <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
              AI API 仪表盘（BYOK 模式）
            </Text>
          </View>
          <PillBadge label={activeProvider.name} color={palette.accentPrimary} bgColor="rgba(99,102,241,0.14)" />
        </View>

        {/* Provider Selector Cards */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {PROVIDER_ORDER.map((id) => {
            const p = preferences.providers[id];
            const active = preferences.activeProviderId === id;
            return (
              <Pressable
                key={id}
                onPress={() => {
                  triggerLight();
                  updatePreferences({ activeProviderId: id });
                }}
                style={[
                  styles.providerChip,
                  {
                    backgroundColor: active ? 'rgba(99,102,241,0.18)' : palette.bgSurfaceSub,
                    borderColor: active ? palette.accentPrimary : palette.borderSubtle,
                  },
                ]}
              >
                <View
                  style={{
                    width: 7,
                    height: 7,
                    borderRadius: 4,
                    backgroundColor:
                      p.status === 'ready'
                        ? palette.success
                        : p.status === 'error'
                        ? palette.danger
                        : palette.textMuted,
                  }}
                />
                <Text style={{ color: palette.textPrimary, fontSize: 12.5, fontWeight: '600' }}>
                  {p.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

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

          <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>API Key（本地加密存储）</Text>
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
                <EyeOff size={16} color={palette.textSecondary} />
              ) : (
                <Eye size={16} color={palette.textSecondary} />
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
              <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>视觉拍照模型</Text>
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

          {/* Morphing Connectivity Test Button */}
          <Pressable
            onPress={() => handleTestProvider(activeProvider.id)}
            style={[
              styles.morphBtn,
              {
                backgroundColor:
                  activeProvider.status === 'ready'
                    ? 'rgba(16,185,129,0.16)'
                    : activeProvider.status === 'error'
                    ? 'rgba(244,63,94,0.14)'
                    : palette.accentPrimary,
                borderColor:
                  activeProvider.status === 'ready'
                    ? palette.success
                    : activeProvider.status === 'error'
                    ? palette.danger
                    : palette.accentPrimary,
              },
            ]}
          >
            {testingId === activeProvider.id ? (
              <ActivityIndicator size="small" color="#FAFAFA" />
            ) : activeProvider.status === 'ready' ? (
              <>
                <Check size={15} color={palette.success} />
                <Text style={{ color: palette.success, fontFamily: FONTS.mono, fontWeight: '700', fontSize: 13 }}>
                  {activeProvider.lastLatencyMs ?? 198} ms · Ready
                </Text>
              </>
            ) : (
              <>
                <RefreshCw size={14} color={activeProvider.status === 'error' ? palette.danger : '#FAFAFA'} />
                <Text
                  style={{
                    color: activeProvider.status === 'error' ? palette.danger : '#FAFAFA',
                    fontWeight: '600',
                    fontSize: 13,
                  }}
                >
                  {activeProvider.status === 'error' ? '重新测试连接' : '测试连通性'}
                </Text>
              </>
            )}
          </Pressable>
          {activeProvider.status === 'error' && activeProvider.lastError && (
            <Text style={{ color: palette.danger, fontSize: 11.5 }}>{activeProvider.lastError}</Text>
          )}
        </View>

        {/* Token & Cost Breakdown Card */}
        <ObsidianCard palette={palette} sub style={{ gap: 8 }}>
          <View style={styles.rowBetween}>
            <Text style={{ color: palette.textSecondary, fontSize: 12, fontWeight: '600' }}>
              本月 Token 与成本监控
            </Text>
            <Text style={{ color: palette.textPrimary, fontFamily: FONTS.mono, fontSize: 12, fontWeight: '700' }}>
              {tokenUsage.totalTokens.toLocaleString()} tok · ${tokenUsage.estimatedUsd.toFixed(3)}
            </Text>
          </View>
          <View style={[styles.tokenTrack, { backgroundColor: palette.trackLocked }]}>
            <View style={{ width: segSnap, height: 6, backgroundColor: palette.danger }} />
            <View style={{ width: segStory, height: 6, backgroundColor: palette.accentSecondary }} />
            <View style={{ width: segVar, height: 6, backgroundColor: palette.warning }} />
            <View style={{ width: segCtx, height: 6, backgroundColor: palette.accentPrimary }} />
          </View>
          <View style={styles.tokenLegend}>
            <Text style={[styles.legendTxt, { color: palette.danger }]}>错题解析</Text>
            <Text style={[styles.legendTxt, { color: palette.accentSecondary }]}>微故事重写</Text>
            <Text style={[styles.legendTxt, { color: palette.warning }]}>形近变式</Text>
            <Text style={[styles.legendTxt, { color: palette.accentPrimary }]}>串联短文</Text>
          </View>
        </ObsidianCard>
      </ObsidianCard>

      {/* 3. FOUR BUILT-IN AI WORK PROMPTS + STYLE PRESETS */}
      <ObsidianCard palette={palette} style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <FileCode2 size={17} color={palette.accentSecondary} />
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            软件内置 4 段 AI 工作指令与风格
          </Text>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>记忆小故事重写风格</Text>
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
                      backgroundColor: active ? 'rgba(45,212,191,0.16)' : palette.bgSurfaceSub,
                      borderColor: active ? palette.accentSecondary : palette.borderSubtle,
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
          <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>难词串联短文题材</Text>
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
                      backgroundColor: active ? 'rgba(99,102,241,0.16)' : palette.bgSurfaceSub,
                      borderColor: active ? palette.accentPrimary : palette.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: active ? palette.accentPrimary : palette.textSecondary, fontSize: 12 }}>
                    {g}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {PROMPT_LABELS.map((item) => {
          const isOpen = expandedPrompt === item.key;
          return (
            <ObsidianCard
              key={item.key}
              palette={palette}
              sub
              onPress={() => {
                triggerLight();
                setExpandedPrompt(isOpen ? null : item.key);
              }}
              style={{ gap: 8 }}
            >
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.textPrimary, fontSize: 13, fontWeight: '600' }}>
                    {item.title}
                  </Text>
                  <Text style={{ color: palette.textMuted, fontSize: 11.5, marginTop: 2 }}>
                    {item.desc}
                  </Text>
                </View>
                <Text style={{ color: palette.accentPrimary, fontSize: 11.5, fontWeight: '600' }}>
                  {isOpen ? '收起' : '编辑'}
                </Text>
              </View>
              {isOpen && (
                <View style={{ gap: 6 }}>
                  <TextInput
                    multiline
                    value={preferences.customPrompts[item.key]}
                    onChangeText={(val) => updatePrompt(item.key, val)}
                    style={[
                      styles.multiInput,
                      { backgroundColor: palette.bgSurface1, color: palette.textPrimary, borderColor: palette.borderSubtle },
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
            </ObsidianCard>
          );
        })}
      </ObsidianCard>

      {/* 4. APPEARANCE & MOTION PREFERENCES */}
      <ObsidianCard palette={palette} style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Palette size={17} color={palette.accentPrimary} />
          <Text style={[styles.sectionTitle, { color: palette.textPrimary }]}>
            视觉主题、强调色与物理动效
          </Text>
        </View>

        {/* Circular Reveal Theme Switch */}
        <Pressable
          onPress={() => {
            triggerLight();
            toggleThemeWithReveal();
          }}
          style={[styles.settingRow, { backgroundColor: palette.bgSurfaceSub, borderColor: palette.borderSubtle }]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {preferences.theme === 'obsidian' ? (
              <Moon size={16} color={palette.accentPrimary} />
            ) : (
              <Sun size={16} color={palette.warning} />
            )}
            <View>
              <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
                {preferences.theme === 'obsidian' ? 'Obsidian Dark 曜石深色' : 'Ink Paper 强光哑光纸白'}
              </Text>
              <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
                轻点触发圆形波纹扩散转场
              </Text>
            </View>
          </View>
          <PillBadge label="切换" color={palette.accentPrimary} bgColor="rgba(99,102,241,0.14)" />
        </Pressable>

        {/* Accent Color Swatches */}
        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: palette.textMuted }]}>全局微光强调色</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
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
                      borderColor: active ? ac.hex : palette.borderSubtle,
                    },
                  ]}
                >
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ac.hex }} />
                  <Text style={{ color: palette.textPrimary, fontSize: 12, fontWeight: '600' }}>
                    {ac.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Daily New & Review Target Steppers (P1 #12) */}
        <View style={{ gap: 10 }}>
          <View style={styles.rowBetween}>
            <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
              每日新词上限
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                onPress={() =>
                  updatePreferences({ dailyNewTarget: Math.max(5, preferences.dailyNewTarget - 5) })
                }
                style={[styles.eyeBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>-</Text>
              </Pressable>
              <Text style={{ color: palette.accentSecondary, fontFamily: FONTS.mono, fontWeight: '700', width: 32, textAlign: 'center' }}>
                {preferences.dailyNewTarget}
              </Text>
              <Pressable
                onPress={() =>
                  updatePreferences({ dailyNewTarget: Math.min(100, preferences.dailyNewTarget + 5) })
                }
                style={[styles.eyeBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>+</Text>
              </Pressable>
            </View>
          </View>

          <View style={styles.rowBetween}>
            <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
              每日复习上限
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable
                onPress={() =>
                  updatePreferences({
                    dailyReviewTarget: Math.max(10, preferences.dailyReviewTarget - 10),
                  })
                }
                style={[styles.eyeBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>-</Text>
              </Pressable>
              <Text style={{ color: palette.accentPrimary, fontFamily: FONTS.mono, fontWeight: '700', width: 32, textAlign: 'center' }}>
                {preferences.dailyReviewTarget}
              </Text>
              <Pressable
                onPress={() =>
                  updatePreferences({
                    dailyReviewTarget: Math.min(200, preferences.dailyReviewTarget + 10),
                  })
                }
                style={[styles.eyeBtn, { backgroundColor: palette.bgSurface2 }]}
              >
                <Text style={{ color: palette.textPrimary, fontWeight: '700' }}>+</Text>
              </Pressable>
            </View>
          </View>
        </View>

        {/* Motion & Haptics Switches */}
        <View style={styles.rowBetween}>
          <View>
            <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
              减弱动态省电模式（60Hz 优化）
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
              降低弹簧位移幅度与循环微光动画
            </Text>
          </View>
          <Switch
            value={preferences.motionLevel === 'reduced'}
            onValueChange={(v) => updatePreferences({ motionLevel: v ? 'reduced' : 'full' })}
            trackColor={{ false: palette.trackLocked, true: palette.accentPrimary }}
          />
        </View>

        <View style={styles.rowBetween}>
          <View>
            <Text style={{ color: palette.textPrimary, fontSize: 13.5, fontWeight: '600' }}>
              iOS Taptic Engine 细腻触觉反馈
            </Text>
            <Text style={{ color: palette.textMuted, fontSize: 11.5 }}>
              划卡、滚轮跳动、100% 满环震动反馈
            </Text>
          </View>
          <Switch
            value={preferences.hapticsEnabled}
            onValueChange={(v) => updatePreferences({ hapticsEnabled: v })}
            trackColor={{ false: palette.trackLocked, true: palette.accentSecondary }}
          />
        </View>
      </ObsidianCard>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  eyebrow: { fontFamily: FONTS.mono, fontSize: 10.5, fontWeight: '600', letterSpacing: 1 },
  heading: { fontSize: 24, fontWeight: '700', letterSpacing: -0.5 },
  sectionTitle: { fontSize: 14.5, fontWeight: '700' },
  vaultBtn: {
    flex: 1,
    height: 44,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  providerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  fieldLabel: { fontSize: 11.5, fontWeight: '600' },
  input: {
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
    fontFamily: FONTS.mono,
  },
  multiInput: {
    minHeight: 88,
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    fontSize: 12.5,
    lineHeight: 19,
    textAlignVertical: 'top',
  },
  keyInputRow: { flexDirection: 'row', gap: 8 },
  eyeBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  morphBtn: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  tokenTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
    flexDirection: 'row',
  },
  tokenLegend: { flexDirection: 'row', justifyContent: 'space-between' },
  legendTxt: { fontSize: 10.5, fontFamily: FONTS.mono },
  pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  settingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  accentChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
});
