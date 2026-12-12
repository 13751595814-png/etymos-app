import React, { useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BookMarked, Search, Tag, X } from 'lucide-react-native';
import type { AffixKind, RootUnit, UnitKind } from '@shared/types';
import { useApp } from '@/store/AppContext';
import { FONTS } from '@/theme/tokens';
import { ObsidianCard, PillBadge } from '@/components/ObsidianPrimitives';
import { triggerLight } from '@/utils/haptics';

/**
 * 词根总览目录（支持搜索 160 个词根与古英语主题单元，一键跳转）
 */
export function RootIndexModal({
  visible,
  onClose,
  onJumpToUnit,
}: {
  visible: boolean;
  onClose: () => void;
  onJumpToUnit: (unit: RootUnit) => void;
}) {
  const { palette, units, unitProgressMap } = useApp();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | UnitKind>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return units.filter((u) => {
      if (filter !== 'all' && u.kind !== filter) return false;
      if (!q) return true;
      return (
        u.code.toLowerCase().includes(q) ||
        u.title.toLowerCase().includes(q) ||
        u.coreMeaning.toLowerCase().includes(q) ||
        u.originLanguage.toLowerCase().includes(q)
      );
    });
  }, [units, query, filter]);

  const rootCount = units.filter((u) => u.kind === 'root').length;
  const oeCount = units.filter((u) => u.kind === 'old_english_theme').length;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <BookMarked size={18} color={palette.accentSecondary} />
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              词根与古英语总览（{units.length} 单元）
            </Text>
          </View>
          <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: palette.bgSurface2 }]}>
            <X size={18} color={palette.textPrimary} />
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <View style={[styles.searchBox, { backgroundColor: palette.bgSurface1, borderColor: palette.borderSubtle }]}>
            <Search size={15} color={palette.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索词根 -tract- / 意象 / 古英语主题..."
              placeholderTextColor={palette.textMuted}
              style={[styles.searchInput, { color: palette.textPrimary }]}
            />
          </View>
          <View style={styles.filterRow}>
            {[
              { k: 'all' as const, label: `全部 (${units.length})` },
              { k: 'root' as const, label: `拉丁/希腊词根 (${rootCount})` },
              { k: 'old_english_theme' as const, label: `古英语基础主题 (${oeCount})` },
            ].map((item) => {
              const active = filter === item.k;
              return (
                <Pressable
                  key={item.k}
                  onPress={() => {
                    triggerLight();
                    setFilter(item.k);
                  }}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? 'rgba(99,102,241,0.18)' : palette.bgSurface1,
                      borderColor: active ? palette.accentPrimary : palette.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: active ? palette.textPrimary : palette.textSecondary, fontSize: 11.5, fontWeight: '600' }}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 10 }}
          renderItem={({ item }) => {
            const prog = unitProgressMap[item.id];
            const pct = prog ? Math.round((prog.completedNodes.length / 5) * 100) : 0;
            return (
              <ObsidianCard
                palette={palette}
                onPress={() => {
                  triggerLight();
                  onJumpToUnit(item);
                  onClose();
                }}
                style={{ gap: 6 }}
              >
                <View style={styles.rowBetween}>
                  <Text style={{ color: palette.textPrimary, fontSize: 15, fontWeight: '600', flex: 1 }} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <PillBadge
                    label={`${item.wordIds.length} 词 · ${pct}%`}
                    color={item.kind === 'root' ? palette.accentSecondary : palette.warning}
                    bgColor={palette.bgSurface2}
                    mono
                  />
                </View>
                <Text style={{ color: palette.textSecondary, fontSize: 12.5, lineHeight: 19 }} numberOfLines={2}>
                  {item.originStory}
                </Text>
              </ObsidianCard>
            );
          }}
        />
      </View>
    </Modal>
  );
}

/**
 * 常用词缀速查表（80-120 高中高频前缀与后缀）
 */
export function AffixCheatSheetModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { palette, affixes } = useApp();
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | AffixKind>('all');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return affixes.filter((a) => {
      if (kind !== 'all' && a.kind !== kind) return false;
      if (!q) return true;
      return (
        a.affix.toLowerCase().includes(q) ||
        a.coreMeaning.toLowerCase().includes(q) ||
        a.posEffect.toLowerCase().includes(q) ||
        a.examples.some((ex) => ex.word.toLowerCase().includes(q))
      );
    });
  }, [affixes, query, kind]);

  const prefixCount = affixes.filter((a) => a.kind === 'prefix').length;
  const suffixCount = affixes.filter((a) => a.kind === 'suffix').length;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={[styles.root, { backgroundColor: palette.bgCanvas }]}>
        <View style={styles.header}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Tag size={18} color={palette.accentPrimary} />
            <Text style={[styles.title, { color: palette.textPrimary }]}>
              高中常用词缀速查表（{affixes.length} 枚）
            </Text>
          </View>
          <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: palette.bgSurface2 }]}>
            <X size={18} color={palette.textPrimary} />
          </Pressable>
        </View>

        <View style={styles.searchWrap}>
          <View style={[styles.searchBox, { backgroundColor: palette.bgSurface1, borderColor: palette.borderSubtle }]}>
            <Search size={15} color={palette.textMuted} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="搜索 re- / -tion / 含义 / 例词..."
              placeholderTextColor={palette.textMuted}
              style={[styles.searchInput, { color: palette.textPrimary }]}
            />
          </View>
          <View style={styles.filterRow}>
            {[
              { k: 'all' as const, label: `全部 (${affixes.length})` },
              { k: 'prefix' as const, label: `前缀 (${prefixCount})` },
              { k: 'suffix' as const, label: `后缀 (${suffixCount})` },
            ].map((item) => {
              const active = kind === item.k;
              return (
                <Pressable
                  key={item.k}
                  onPress={() => {
                    triggerLight();
                    setKind(item.k);
                  }}
                  style={[
                    styles.filterPill,
                    {
                      backgroundColor: active ? 'rgba(99,102,241,0.18)' : palette.bgSurface1,
                      borderColor: active ? palette.accentPrimary : palette.borderSubtle,
                    },
                  ]}
                >
                  <Text style={{ color: active ? palette.textPrimary : palette.textSecondary, fontSize: 11.5, fontWeight: '600' }}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 10 }}
          renderItem={({ item }) => (
            <ObsidianCard palette={palette} style={{ gap: 8 }}>
              <View style={styles.rowBetween}>
                <Text
                  style={{
                    color: item.kind === 'prefix' ? palette.morphemePrefix : palette.accentSecondary,
                    fontSize: 18,
                    fontFamily: FONTS.mono,
                    fontWeight: '700',
                  }}
                >
                  {item.affix}
                </Text>
                <PillBadge
                  label={item.kind === 'prefix' ? '前缀' : '后缀'}
                  color={item.kind === 'prefix' ? palette.morphemePrefix : palette.accentSecondary}
                  bgColor={palette.bgSurface2}
                />
              </View>
              <Text style={{ color: palette.textPrimary, fontSize: 14, fontWeight: '600' }}>
                核心含义：{item.coreMeaning}
              </Text>
              <Text style={{ color: palette.textSecondary, fontSize: 12.5 }}>
                词性影响：{item.posEffect}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {item.examples.map((ex, i) => (
                  <View
                    key={i}
                    style={[styles.exChip, { backgroundColor: palette.bgSurfaceSub, borderColor: palette.borderSubtle }]}
                  >
                    <Text style={{ color: palette.textPrimary, fontSize: 12.5, fontWeight: '600' }}>{ex.word}</Text>
                    <Text style={{ color: palette.textMuted, fontSize: 11 }}>{ex.meaning}</Text>
                  </View>
                ))}
              </View>
            </ObsidianCard>
          )}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingTop: 22 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  title: { fontSize: 16, fontWeight: '700' },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: { paddingHorizontal: 16, gap: 10, marginBottom: 12 },
  searchBox: {
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 13.5 },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  filterPill: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  exChip: {
    flex: 1,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    gap: 2,
  },
});
