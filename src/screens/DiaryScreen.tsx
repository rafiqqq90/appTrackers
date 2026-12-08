import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, Search, Trash2, X } from 'lucide-react-native';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { DatePickerField } from '../components/DatePickerField';
import { FormModal } from '../components/FormModal';
import { SyncStatusHeader } from '../components/SyncStatusHeader';
import { PullRefreshSpacer } from '../components/PullRefreshSpacer';
import { useScreenRefresh } from '../hooks/useScreenRefresh';
import { useAppStore } from '../store/useAppStore';
import type { DiaryEntry } from '../types/models';
import { formatDisplayDate } from '../utils/formatters';
import { getLocalDateString } from '../utils/id';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

export function DiaryScreen() {
  const { isDark, colors } = useThemeColors();
  const { fabIcon, fabBottom, iconSm } = useResponsive();
  const {
    scrollViewRef,
    isRefreshing,
    pullDistance,
    pullProgress,
    handleRefresh,
    onScroll,
    webPullHandlers,
  } = useScreenRefresh('Diari');
  const diaryEntries = useAppStore((s) => s.diaryEntries);
  const addDiaryEntry = useAppStore((s) => s.addDiaryEntry);
  const updateDiaryEntry = useAppStore((s) => s.updateDiaryEntry);
  const deleteDiaryEntry = useAppStore((s) => s.deleteDiaryEntry);

  const [query, setQuery] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [confirmDeleteVisible, setConfirmDeleteVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [entryDate, setEntryDate] = useState(getLocalDateString());
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tagsText, setTagsText] = useState('');

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return diaryEntries;
    return diaryEntries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(q) ||
        entry.content.toLowerCase().includes(q) ||
        entry.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [diaryEntries, query]);

  const groupedEntriesByDate = useMemo(() => {
    const map = new Map<string, DiaryEntry[]>();
    for (const entry of filteredEntries) {
      const list = map.get(entry.entryDate);
      if (list) {
        list.push(entry);
      } else {
        map.set(entry.entryDate, [entry]);
      }
    }
    return Array.from(map.entries())
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([dateIso, items]) => ({
        dateIso,
        items,
      }));
  }, [filteredEntries]);

  const openCreateModal = () => {
    setEditingId(null);
    setEntryDate(getLocalDateString());
    setTitle('');
    setContent('');
    setTagsText('');
    setModalVisible(true);
  };

  const openEditModal = (entry: DiaryEntry) => {
    setEditingId(entry.id);
    setEntryDate(entry.entryDate);
    setTitle(entry.title);
    setContent(entry.content);
    setTagsText(entry.tags.join(', '));
    setModalVisible(true);
  };

  const handleSave = () => {
    if (!title.trim() && !content.trim()) return;
    const tags = tagsText
      .split(',')
      .map((t) => t.trim().replace(/^#/, ''))
      .filter(Boolean);

    const payload = {
      entryDate: entryDate || getLocalDateString(),
      title: title.trim() || 'Catatan Harian',
      content: content.trim(),
      mood: null,
      tags,
    };

    if (editingId) {
      updateDiaryEntry(editingId, payload);
    } else {
      addDiaryEntry(payload);
    }

    setEditingId(null);
    setTitle('');
    setContent('');
    setTagsText('');
    setEntryDate(getLocalDateString());
    setModalVisible(false);
  };

  const fabIconColor = isDark ? '#0A0A0B' : '#FFFFFF';

  return (
    <SafeAreaView className="flex-1 bg-[#F7F7F8] dark:bg-[#0A0A0B]" edges={['top']}>
      <SyncStatusHeader
        title="Diari Harian"
        subtitle={`${diaryEntries.length} catatan`}
      />

      <View className="px-4 md:px-6 pt-3 pb-1 w-full">
        <View className="flex-row items-center bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-3.5 h-10 md:h-11">
          <Search size={iconSm} color={colors.icon} strokeWidth={1.8} />
          <TextInput
            placeholderTextColor={colors.placeholder}
            value={query}
            onChangeText={setQuery}
            placeholder="Cari kata kunci atau #tag (luar talian)..."
            className="flex-1 ml-2 text-[13px] text-zinc-900 dark:text-[#F4F4F5]"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8}>
              <X size={14} color={colors.icon} />
            </Pressable>
          ) : null}
        </View>
      </View>

      <PullRefreshSpacer
        pullDistance={pullDistance}
        pullProgress={pullProgress}
        isRefreshing={isRefreshing}
      />

      <ScrollView
        ref={scrollViewRef}
        className="flex-1"
        bounces
        decelerationRate="normal"
        overScrollMode="always"
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        {...webPullHandlers}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.icon}
            colors={[colors.iconStrong]}
          />
        }
        contentContainerClassName="px-4 md:px-6 pt-2 pb-28 gap-3 w-full"
      >
        {filteredEntries.length === 0 ? (
          <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center mt-2">
            <Text className="text-[14px] md:text-[15px] lg:text-[15.5px] font-medium text-zinc-800 dark:text-zinc-200">
              {query ? 'Tiada catatan sepadan' : 'Belum ada catatan diari'}
            </Text>
            <Text className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 text-center">
              Tekan + untuk tambah catatan.
            </Text>
          </View>
        ) : (
          <View className="gap-3">
            {groupedEntriesByDate.map((group) => {
              const isToday = group.dateIso === getLocalDateString();
              return (
                <View
                  key={group.dateIso}
                  className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden"
                >
                  {/* Date Card Header */}
                  <View className="px-4 py-2.5 bg-zinc-50/90 dark:bg-[#101012] border-b border-black/5 dark:border-white/5 flex-row items-center justify-between">
                    <View className="flex-row items-center gap-2">
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                      >
                        {formatDisplayDate(group.dateIso)}
                      </Text>
                      {isToday ? (
                        <View className="px-1.5 py-0.5 rounded bg-zinc-900 dark:bg-[#F4F4F5]">
                          <Text className="text-[10px] font-medium text-white dark:text-[#0A0A0B]">
                            Hari Ini
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[11px] text-zinc-400 dark:text-zinc-500"
                    >
                      {group.items.length} catatan
                    </Text>
                  </View>

                  {/* Entries for this date */}
                  {group.items.map((entry, idx) => (
                    <Pressable
                      key={entry.id}
                      onPress={() => openEditModal(entry)}
                      className={`py-3.5 px-4 ${
                        idx > 0
                          ? 'border-t border-black/5 dark:border-white/5'
                          : ''
                      }`}
                    >
                      <Text
                        numberOfLines={1}
                        className="text-[14px] md:text-[15px] lg:text-[15.5px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {entry.title}
                      </Text>

                      {entry.content ? (
                        <Text
                          numberOfLines={3}
                          className="text-[12.5px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed"
                        >
                          {entry.content}
                        </Text>
                      ) : null}

                      {entry.tags.length > 0 ? (
                        <View className="flex-row flex-wrap gap-1.5 mt-2.5">
                          {entry.tags.map((tag) => (
                            <View
                              key={tag}
                              className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]"
                            >
                              <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                                #{tag}
                              </Text>
                            </View>
                          ))}
                        </View>
                      ) : null}
                    </Pressable>
                  ))}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>

      {/* Minimalist FAB */}
      <Pressable
        onPress={openCreateModal}
        style={{ bottom: fabBottom }}
        className="absolute right-4 md:right-7 lg:right-8 w-12 h-12 md:w-13 md:h-13 lg:w-14 lg:h-14 rounded-2xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center shadow-lg"
      >
        <Plus size={fabIcon} color={fabIconColor} />
      </Pressable>

      {/* Modal Tambah / Kemas Kini Catatan */}
      <FormModal
        visible={modalVisible}
        title={editingId ? 'Kemas Kini Catatan' : 'Catatan Baru'}
        onClose={() => setModalVisible(false)}
        onDelete={editingId ? () => setConfirmDeleteVisible(true) : undefined}
        deleteLabel="Padam Catatan"
      >
            <View className="flex-row gap-3 mb-3">
              <View className="flex-1">
                <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Tajuk
                </Text>
                <TextInput
                  placeholderTextColor={colors.placeholder}
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Ringkasan hari ini..."
                  className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5]"
                />
              </View>
              <View className="w-36">
                <DatePickerField
                  label="Tarikh"
                  value={entryDate}
                  onChange={setEntryDate}
                />
              </View>
            </View>

            <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              Isi Catatan
            </Text>
            <TextInput
              placeholderTextColor={colors.placeholder}
              value={content}
              onChangeText={setContent}
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              placeholder="Tulis aktiviti, pencapaian atau refleksi anda..."
              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3 min-h-[96px]"
            />

            <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              Tag (pisah dengan koma)
            </Text>
            <TextInput
              placeholderTextColor={colors.placeholder}
              value={tagsText}
              onChangeText={setTagsText}
              placeholder="kerja, rumah, kesihatan"
              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-5"
            />

            <Pressable
              onPress={handleSave}
              className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 items-center"
            >
              <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[13.5px]">
                Simpan
              </Text>
            </Pressable>
      </FormModal>

      <ConfirmDeleteModal
        visible={confirmDeleteVisible}
        title="Padam Catatan Diari?"
        message={`Catatan "${title.trim() || 'ini'}" akan dipadam secara kekal. Adakah anda pasti?`}
        onCancel={() => setConfirmDeleteVisible(false)}
        onConfirm={() => {
          if (editingId) {
            deleteDiaryEntry(editingId);
          }
          setConfirmDeleteVisible(false);
          setEditingId(null);
          setModalVisible(false);
        }}
      />
    </SafeAreaView>
  );
}
