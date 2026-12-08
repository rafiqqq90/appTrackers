import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Folder,
  FolderPlus,
  MoreVertical,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react-native';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { PullRefreshSpacer } from '../components/PullRefreshSpacer';
import { useScreenRefresh } from '../hooks/useScreenRefresh';
import { DailyTaskHeatmap } from '../components/DailyTaskHeatmap';
import { DraggableFolderList } from '../components/DraggableFolderList';
import { FormModal } from '../components/FormModal';
import { SyncStatusHeader } from '../components/SyncStatusHeader';
import { TimePickerField } from '../components/TimePickerField';
import { useAppStore } from '../store/useAppStore';
import type { RecurrenceType, Task, TaskFolder } from '../types/models';
import {
  calculateDailyStreak,
  formatDaysOfWeek,
  formatMonthlyDays,
} from '../utils/formatters';
import { getLocalDateString } from '../utils/id';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

const RECURRENCE_OPTIONS: { value: RecurrenceType; label: string }[] = [
  { value: 'once', label: 'Sekali' },
  { value: 'daily', label: 'Harian' },
  { value: 'weekly', label: 'Mingguan' },
  { value: 'monthly', label: 'Bulanan' },
];

const WEEKDAY_OPTIONS: { value: number; label: string }[] = [
  { value: 1, label: 'Isn' },
  { value: 2, label: 'Sel' },
  { value: 3, label: 'Rab' },
  { value: 4, label: 'Kha' },
  { value: 5, label: 'Jum' },
  { value: 6, label: 'Sab' },
  { value: 7, label: 'Aha' },
];

const MONTH_DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => i + 1);

function getTaskRecurrenceLabel(task: Task): string {
  if (task.recurrenceType === 'weekly') {
    return formatDaysOfWeek(task.daysOfWeek);
  }
  if (task.recurrenceType === 'monthly') {
    return formatMonthlyDays(task.daysOfWeek);
  }
  return (
    RECURRENCE_OPTIONS.find((o) => o.value === task.recurrenceType)?.label ??
    task.recurrenceType
  );
}

export function TasksScreen() {
  const { isDark, colors } = useThemeColors();
  const { isPhone, fabIcon, fabBottom, iconSm } = useResponsive();
  const {
    scrollViewRef,
    isRefreshing,
    pullDistance,
    pullProgress,
    handleRefresh,
    onScroll,
    webPullHandlers,
  } = useScreenRefresh('Tugasan');
  const [gridContainerWidth, setGridContainerWidth] = useState(0);
  const gridCardWidth =
    !isPhone && gridContainerWidth > 0
      ? Math.floor((gridContainerWidth - 30) / 4)
      : undefined;
  const gridCardStyle: any = !isPhone
    ? gridCardWidth
      ? { width: gridCardWidth }
      : { width: '24%' }
    : undefined;
  const taskFolders = useAppStore((s) => s.taskFolders);
  const tasks = useAppStore((s) => s.tasks);
  const todayCompletions = useAppStore((s) => s.todayCompletions);
  const allCompletions = useAppStore((s) => s.allCompletions);
  const addTaskFolder = useAppStore((s) => s.addTaskFolder);
  const updateTaskFolder = useAppStore((s) => s.updateTaskFolder);
  const reorderTaskFolders = useAppStore((s) => s.reorderTaskFolders);
  const deleteTaskFolder = useAppStore((s) => s.deleteTaskFolder);
  const addTask = useAppStore((s) => s.addTask);
  const updateTask = useAppStore((s) => s.updateTask);
  const deleteTask = useAppStore((s) => s.deleteTask);
  const toggleTaskDoneToday = useAppStore((s) => s.toggleTaskDoneToday);

  const completedTaskIds = useMemo(
    () => new Set(todayCompletions.map((c) => c.taskId)),
    [todayCompletions]
  );

  const dailyStreakByTaskId = useMemo(() => {
    const map = new Map<string, number>();
    const todayIso = getLocalDateString();
    for (const t of tasks) {
      if (t.recurrenceType === 'daily') {
        map.set(t.id, calculateDailyStreak(t.id, allCompletions, todayIso));
      }
    }
    return map;
  }, [tasks, allCompletions]);

  const renderStreakBadge = (task: Task) => {
    if (task.recurrenceType !== 'daily') return null;
    const streak = dailyStreakByTaskId.get(task.id) ?? 0;
    if (streak <= 0) return null;
    return (
      <View className="flex-row items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-500/10 border border-orange-500/25">
        <Flame size={10} color="#F97316" strokeWidth={2.2} />
        <Text
          style={{ fontVariant: ['tabular-nums'] }}
          className="text-[10px] font-semibold text-orange-600 dark:text-orange-400"
        >
          {streak} hari
        </Text>
      </View>
    );
  };

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [isDraggingFolder, setIsDraggingFolder] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [taskViewFilter, setTaskViewFilter] = useState<'all' | 'unsettled'>('all');
  const [fabExpanded, setFabExpanded] = useState(false);
  const [fabMounted, setFabMounted] = useState(false);
  const fabAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (fabExpanded) {
      setFabMounted(true);
      Animated.spring(fabAnim, {
        toValue: 1,
        useNativeDriver: true,
        friction: 7,
        tension: 95,
      }).start();
    } else {
      Animated.timing(fabAnim, {
        toValue: 0,
        duration: 170,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) setFabMounted(false);
      });
    }
  }, [fabExpanded, fabAnim]);

  // Folder Modal State
  const [folderModalVisible, setFolderModalVisible] = useState(false);
  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [folderName, setFolderName] = useState('');

  // Delete Confirmation State
  const [pendingDelete, setPendingDelete] = useState<{
    type: 'folder' | 'task';
    title: string;
    message: string;
  } | null>(null);

  // Task Modal State
  const [taskModalVisible, setTaskModalVisible] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskFolderId, setEditingTaskFolderId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [recurrence, setRecurrence] = useState<RecurrenceType>('once');
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>([1, 4]);
  const [monthlyDays, setMonthlyDays] = useState<number[]>([new Date().getDate()]);
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('09:00');

  const folderMap = useMemo(() => {
    const map = new Map<string, TaskFolder>();
    for (const f of taskFolders) map.set(f.id, f);
    return map;
  }, [taskFolders]);

  const currentFolder = currentFolderId
    ? folderMap.get(currentFolderId) ?? null
    : null;

  const breadcrumbs = useMemo(() => {
    const chain: TaskFolder[] = [];
    let cursor = currentFolder;
    let safety = 0;
    while (cursor && safety < 20) {
      chain.unshift(cursor);
      cursor = cursor.parentId ? folderMap.get(cursor.parentId) ?? null : null;
      safety += 1;
    }
    return chain;
  }, [currentFolder, folderMap]);

  const childFolders = useMemo(
    () => taskFolders.filter((f) => (f.parentId ?? null) === currentFolderId),
    [taskFolders, currentFolderId]
  );

  const currentFolderTasks = useMemo(
    () => tasks.filter((t) => (t.folderId ?? null) === currentFolderId),
    [tasks, currentFolderId]
  );

  const getFolderCounts = (folderId: string) => {
    const subfolderCount = taskFolders.filter(
      (f) => f.parentId === folderId
    ).length;
    const taskCount = tasks.filter((t) => t.folderId === folderId).length;
    return { subfolderCount, taskCount };
  };

  const getFolderPath = (folderId: string | null): string => {
    if (!folderId) return '';
    const parts: string[] = [];
    let cursor = folderMap.get(folderId) ?? null;
    let safety = 0;
    while (cursor && safety < 20) {
      parts.unshift(cursor.name);
      cursor = cursor.parentId ? folderMap.get(cursor.parentId) ?? null : null;
      safety += 1;
    }
    return parts.join(' / ');
  };

  const unsettledAllTasks = useMemo(
    () => tasks.filter((t) => !completedTaskIds.has(t.id)),
    [tasks, completedTaskIds]
  );

  const settledAllTasks = useMemo(
    () => tasks.filter((t) => completedTaskIds.has(t.id)),
    [tasks, completedTaskIds]
  );

  const unsettledCurrentFolderTasks = useMemo(
    () => currentFolderTasks.filter((t) => !completedTaskIds.has(t.id)),
    [currentFolderTasks, completedTaskIds]
  );

  const settledCurrentFolderTasks = useMemo(
    () => currentFolderTasks.filter((t) => completedTaskIds.has(t.id)),
    [currentFolderTasks, completedTaskIds]
  );

  const unsettledTasksForScope = currentFolderId
    ? unsettledCurrentFolderTasks
    : unsettledAllTasks;

  const settledTasksForScope = currentFolderId
    ? settledCurrentFolderTasks
    : settledAllTasks;

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const isSearching = trimmedSearch.length > 0;

  const matchedFolders = useMemo(() => {
    if (!trimmedSearch || taskViewFilter === 'unsettled') return [];
    return taskFolders.filter((f) =>
      f.name.toLowerCase().includes(trimmedSearch)
    );
  }, [taskFolders, trimmedSearch, taskViewFilter]);

  const matchedTasks = useMemo(() => {
    if (!trimmedSearch) return [];
    const source = taskViewFilter === 'unsettled' ? unsettledAllTasks : tasks;
    return source.filter(
      (t) =>
        t.title.toLowerCase().includes(trimmedSearch) ||
        (t.description && t.description.toLowerCase().includes(trimmedSearch))
    );
  }, [tasks, unsettledAllTasks, trimmedSearch, taskViewFilter]);

  const openCreateFolderModal = () => {
    setEditingFolderId(null);
    setFolderName('');
    setFolderModalVisible(true);
  };

  const openEditCurrentFolderModal = () => {
    if (!currentFolder) return;
    setEditingFolderId(currentFolder.id);
    setFolderName(currentFolder.name);
    setFolderModalVisible(true);
  };

  const handleSaveFolder = () => {
    if (!folderName.trim()) return;
    if (editingFolderId) {
      updateTaskFolder(editingFolderId, { name: folderName.trim() });
    } else {
      addTaskFolder({
        name: folderName.trim(),
        parentId: currentFolderId,
      });
    }
    setEditingFolderId(null);
    setFolderName('');
    setFolderModalVisible(false);
  };

  const handleDeleteFolder = () => {
    if (!editingFolderId) return;
    const parentId = folderMap.get(editingFolderId)?.parentId ?? null;
    deleteTaskFolder(editingFolderId);
    setEditingFolderId(null);
    setFolderName('');
    setFolderModalVisible(false);
    setCurrentFolderId(parentId);
  };

  const openCreateTaskModal = () => {
    setEditingTaskId(null);
    setEditingTaskFolderId(currentFolderId);
    setTitle('');
    setDescription('');
    setRecurrence('once');
    setDaysOfWeek([1, 4]);
    setMonthlyDays([new Date().getDate()]);
    setStartTime('08:00');
    setEndTime('09:00');
    setTaskModalVisible(true);
  };

  const openEditTaskModal = (task: Task) => {
    setEditingTaskId(task.id);
    setEditingTaskFolderId(task.folderId ?? null);
    setTitle(task.title);
    setDescription(task.description ?? '');
    setRecurrence(task.recurrenceType);
    setDaysOfWeek(
      task.recurrenceType === 'weekly' && task.daysOfWeek.length > 0
        ? task.daysOfWeek
        : [1, 4]
    );
    setMonthlyDays(
      task.recurrenceType === 'monthly' && task.daysOfWeek.length > 0
        ? task.daysOfWeek
        : [new Date().getDate()]
    );
    setStartTime(task.startTime ?? '');
    setEndTime(task.endTime ?? '');
    setTaskModalVisible(true);
  };

  const toggleWeekday = (day: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const toggleMonthlyDay = (day: number) => {
    setMonthlyDays((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev;
      }
      return [...prev, day].sort((a, b) => a - b);
    });
  };

  const handleSaveTask = () => {
    if (!title.trim()) return;
    const targetFolderId = editingTaskId
      ? editingTaskFolderId ?? null
      : currentFolderId ?? null;
    const payload = {
      folderId: targetFolderId,
      title: title.trim(),
      description: description.trim() || null,
      recurrenceType: recurrence,
      daysOfWeek:
        recurrence === 'weekly'
          ? daysOfWeek
          : recurrence === 'monthly'
          ? monthlyDays
          : [],
      startTime: startTime.trim() || null,
      endTime: endTime.trim() || null,
      remindBeforeMins: 15,
    };

    if (editingTaskId) {
      updateTask(editingTaskId, payload);
    } else {
      addTask(payload);
    }

    setEditingTaskId(null);
    setEditingTaskFolderId(null);
    setTitle('');
    setDescription('');
    setTaskModalVisible(false);
  };

  const handleGoBack = () => {
    if (!currentFolder) return;
    setFabExpanded(false);
    setCurrentFolderId(currentFolder.parentId ?? null);
  };

  const fabIconColor = isDark ? '#0A0A0B' : '#FFFFFF';

  return (
    <SafeAreaView className="flex-1 bg-[#F7F7F8] dark:bg-[#0A0A0B]" edges={['top']}>
      <SyncStatusHeader
        title={currentFolder ? currentFolder.name : 'Tugasan'}
        subtitle={
          currentFolder
            ? `${childFolders.length} subfolder · ${currentFolderTasks.length} tugasan`
            : `${childFolders.length} folder${
                currentFolderTasks.length > 0
                  ? ` · ${currentFolderTasks.length} tugasan`
                  : ''
              }`
        }
      />

      {/* Compact Breadcrumb Bar when inside a folder */}
      {currentFolder ? (
        <View className="bg-zinc-100/70 dark:bg-[#101012] border-b border-zinc-200/80 dark:border-[#242428] px-4 py-2 flex-row items-center justify-between">
          <View className="flex-row items-center flex-1 mr-2">
            <Pressable
              onPress={handleGoBack}
              className="w-6 h-6 rounded-md bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#242428] items-center justify-center mr-2"
            >
              <ChevronLeft size={14} color={colors.iconStrong} />
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="items-center"
            >
              <Pressable onPress={() => setCurrentFolderId(null)}>
                <Text className="text-xs text-zinc-500 dark:text-zinc-400">
                  Folder
                </Text>
              </Pressable>
              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <View key={crumb.id} className="flex-row items-center">
                    <ChevronRight size={12} color={colors.iconMuted} />
                    <Pressable
                      onPress={() => setCurrentFolderId(crumb.id)}
                      disabled={isLast}
                    >
                      <Text
                        className={`text-xs ${
                          isLast
                            ? 'font-medium text-zinc-900 dark:text-[#F4F4F5]'
                            : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {crumb.name}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>
          </View>

          <Pressable
            onPress={openEditCurrentFolderModal}
            hitSlop={6}
            className="w-7 h-7 rounded-md bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#242428] items-center justify-center"
          >
            <MoreVertical size={14} color={colors.iconStrong} />
          </Pressable>
        </View>
      ) : null}

      {/* Search Bar: Cari Tugasan & Folder */}
      <View className="px-4 md:px-6 pt-1.5 md:pt-2.5 pb-1 w-full">
        <View className="flex-row items-center bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-3.5 h-10 md:h-11 gap-2">
          <Search size={iconSm} color={colors.icon} strokeWidth={1.8} />
          <TextInput
            placeholderTextColor={colors.placeholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Cari tugasan atau folder..."
            className="flex-1 text-[13px] text-zinc-900 dark:text-[#F4F4F5] py-0"
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => setSearchQuery('')}
              hitSlop={8}
              className="p-0.5"
            >
              <X size={15} color={colors.icon} />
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
        scrollEnabled={!isDraggingFolder}
        keyboardShouldPersistTaps="handled"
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
        contentContainerClassName="px-4 md:px-6 pt-2 pb-28 gap-4 w-full"
      >
        {/* Filter Option: Semua | Belum Selesai */}
        <View className="flex-row items-center gap-1.5">
          <Pressable
            onPress={() => setTaskViewFilter('all')}
            className={`px-3 py-1.5 rounded-lg border ${
              taskViewFilter === 'all'
                ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
            }`}
          >
            <Text
              className={`text-xs font-medium ${
                taskViewFilter === 'all'
                  ? 'text-white dark:text-[#0A0A0B]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Semua
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setTaskViewFilter('unsettled')}
            className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 ${
              taskViewFilter === 'unsettled'
                ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
            }`}
          >
            <Text
              className={`text-xs font-medium ${
                taskViewFilter === 'unsettled'
                  ? 'text-white dark:text-[#0A0A0B]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              Belum Selesai
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className={`text-[10.5px] ${
                taskViewFilter === 'unsettled'
                  ? 'text-zinc-300 dark:text-zinc-600'
                  : 'text-zinc-400 dark:text-zinc-500'
              }`}
            >
              {unsettledTasksForScope.length}
            </Text>
          </Pressable>
        </View>

        {/* SEARCH RESULTS MODE */}
        {isSearching ? (
          matchedFolders.length === 0 && matchedTasks.length === 0 ? (
            <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
              <View className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center mb-2.5">
                <Search size={17} color={colors.iconStrong} />
              </View>
              <Text className="text-[14px] md:text-[14.5px] lg:text-[15px] font-medium text-zinc-800 dark:text-zinc-200">
                Tiada hasil carian
              </Text>
              <Text className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                Tiada padanan untuk &ldquo;{searchQuery.trim()}&rdquo;.
              </Text>
            </View>
          ) : (
            <>
              {/* Matched Folders */}
              {matchedFolders.length > 0 ? (
                <View>
                  <View className="flex-row items-center justify-between px-0.5 mb-2">
                    <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Folder
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[11px] text-zinc-400 dark:text-zinc-500"
                    >
                      {matchedFolders.length}
                    </Text>
                  </View>

                  <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
                    {matchedFolders.map((folder, idx) => {
                      const counts = getFolderCounts(folder.id);
                      const parentPath = folder.parentId
                        ? getFolderPath(folder.parentId)
                        : '';
                      return (
                        <Pressable
                          key={folder.id}
                          onPress={() => {
                            setCurrentFolderId(folder.id);
                            setSearchQuery('');
                          }}
                          className={`py-3 px-4 flex-row items-center justify-between gap-3 ${
                            idx > 0
                              ? 'border-t border-black/5 dark:border-white/5'
                              : ''
                          }`}
                        >
                          <View className="flex-row items-center gap-3 flex-1 min-w-0">
                            <Folder size={16} color={colors.iconStrong} strokeWidth={1.8} />
                            <View className="flex-1 min-w-0">
                              <Text
                                numberOfLines={1}
                                className="text-[14px] md:text-[14.5px] lg:text-[15px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {folder.name}
                              </Text>
                              {parentPath ? (
                                <Text
                                  numberOfLines={1}
                                  className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5"
                                >
                                  {parentPath}
                                </Text>
                              ) : null}
                            </View>
                          </View>

                          <View className="flex-row items-center gap-2 shrink-0">
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[11.5px] text-zinc-400 dark:text-zinc-500"
                            >
                              {counts.subfolderCount > 0
                                ? `${counts.subfolderCount} sub · `
                                : ''}
                              {counts.taskCount} tugasan
                            </Text>
                            <ChevronRight size={14} color={colors.iconMuted} />
                          </View>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* Matched Tasks */}
              {matchedTasks.length > 0 ? (
                <View>
                  <View className="flex-row items-center justify-between px-0.5 mb-2">
                    <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Tugasan
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[11px] text-zinc-400 dark:text-zinc-500"
                    >
                      {matchedTasks.length}
                    </Text>
                  </View>

                  <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
                    {matchedTasks.map((task, idx) => {
                      const isOnce = task.recurrenceType === 'once';
                      const isDone = isOnce && completedTaskIds.has(task.id);
                      const recurrenceLabel = getTaskRecurrenceLabel(task);
                      const folderPath = getFolderPath(task.folderId);

                      return (
                        <View
                          key={task.id}
                          className={`flex-row items-center ${
                            idx > 0
                              ? 'border-t border-black/5 dark:border-white/5'
                              : ''
                          }`}
                        >
                          {isOnce ? (
                            <Pressable
                              onPress={() => toggleTaskDoneToday(task.id)}
                              className="pl-4 pr-2.5 py-3 justify-center"
                              hitSlop={8}
                            >
                              <View
                                className={`w-[17px] h-[17px] rounded-[5px] border items-center justify-center ${
                                  isDone
                                    ? 'bg-emerald-500 border-emerald-500'
                                    : 'border-zinc-300 dark:border-zinc-600'
                                }`}
                              >
                                {isDone ? (
                                  <Check size={11} color="#FFFFFF" strokeWidth={2.6} />
                                ) : null}
                              </View>
                            </Pressable>
                          ) : null}

                          <Pressable
                            onPress={() => openEditTaskModal(task)}
                            className={`flex-1 py-3 pr-4 flex-row items-center justify-between gap-3 ${
                              isOnce ? 'pl-0.5' : 'pl-4'
                            }`}
                          >
                            <View className="flex-1 min-w-0">
                              <View className="flex-row items-center gap-2 flex-wrap">
                                <Text
                                  numberOfLines={1}
                                  className={`text-[14px] md:text-[14.5px] lg:text-[15px] font-medium ${
                                    isDone
                                      ? 'line-through text-zinc-400 dark:text-zinc-500'
                                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                                  }`}
                                >
                                  {task.title}
                                </Text>

                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {recurrenceLabel}
                                  </Text>
                                </View>
                                {renderStreakBadge(task)}
                              </View>

                              {folderPath ? (
                                <View className="flex-row items-center gap-1 mt-0.5">
                                  <Folder size={10.5} color={colors.iconMuted} />
                                  <Text
                                    numberOfLines={1}
                                    className="text-[11px] text-zinc-400 dark:text-zinc-500 flex-1"
                                  >
                                    {folderPath}
                                  </Text>
                                </View>
                              ) : null}

                              {task.description ? (
                                <Text
                                  numberOfLines={1}
                                  className={`text-xs mt-0.5 ${
                                    isDone
                                      ? 'text-zinc-400 dark:text-zinc-600'
                                      : 'text-zinc-500 dark:text-zinc-400'
                                  }`}
                                >
                                  {task.description}
                                </Text>
                              ) : null}
                            </View>

                            {task.startTime ? (
                              <Text
                                style={{ fontVariant: ['tabular-nums'] }}
                                className="text-[11.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
                              >
                                {task.startTime}
                                {task.endTime ? ` – ${task.endTime}` : ''}
                              </Text>
                            ) : null}
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </>
          )
        ) : taskViewFilter === 'unsettled' ? (
          /* UNSETTLED TASKS VIEW (with Selesai section at the bottom) */
          <View className="gap-4">
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  {currentFolder
                    ? `Belum Selesai dalam ${currentFolder.name}`
                    : 'Tugasan Belum Selesai'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] text-zinc-400 dark:text-zinc-500"
                >
                  {unsettledTasksForScope.length}
                </Text>
              </View>

              {unsettledTasksForScope.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <View className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 items-center justify-center mb-2.5">
                    <Check size={18} color={colors.success} />
                  </View>
                  <Text className="text-[14px] md:text-[14.5px] lg:text-[15px] font-medium text-zinc-800 dark:text-zinc-200">
                    Semua tugasan sudah selesai
                  </Text>
                  <Text className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    Tiada tugasan yang belum diselesaikan buat masa ini.
                  </Text>
                </View>
              ) : (
                <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
                  {unsettledTasksForScope.map((task, idx) => {
                    const recurrenceLabel = getTaskRecurrenceLabel(task);
                    const folderPath = !currentFolder
                      ? getFolderPath(task.folderId)
                      : '';

                    return (
                      <View
                        key={task.id}
                        className={`flex-row items-center ${
                          idx > 0
                            ? 'border-t border-black/5 dark:border-white/5'
                            : ''
                        }`}
                      >
                        <Pressable
                          onPress={() => toggleTaskDoneToday(task.id)}
                          className="pl-4 pr-2.5 py-3 justify-center"
                          hitSlop={8}
                        >
                          <View className="w-[17px] h-[17px] rounded-[5px] border border-zinc-300 dark:border-zinc-600 items-center justify-center" />
                        </Pressable>

                        <Pressable
                          onPress={() => openEditTaskModal(task)}
                          className="flex-1 py-3 pr-4 pl-0.5 flex-row items-center justify-between gap-3"
                        >
                          <View className="flex-1 min-w-0">
                            <View className="flex-row items-center gap-2 flex-wrap">
                              <Text
                                numberOfLines={1}
                                className="text-[14px] md:text-[14.5px] lg:text-[15px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {task.title}
                              </Text>
                              <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                <Text className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                  {recurrenceLabel}
                                </Text>
                              </View>
                              {renderStreakBadge(task)}
                            </View>

                            {folderPath ? (
                              <View className="flex-row items-center gap-1 mt-0.5">
                                <Folder size={10.5} color={colors.iconMuted} />
                                <Text
                                  numberOfLines={1}
                                  className="text-[11px] text-zinc-400 dark:text-zinc-500 flex-1"
                                >
                                  {folderPath}
                                </Text>
                              </View>
                            ) : null}

                            {task.description ? (
                              <Text
                                numberOfLines={1}
                                className="text-xs mt-0.5 text-zinc-500 dark:text-zinc-400"
                              >
                                {task.description}
                              </Text>
                            ) : null}
                          </View>

                          {task.startTime ? (
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[11.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
                            >
                              {task.startTime}
                              {task.endTime ? ` – ${task.endTime}` : ''}
                            </Text>
                          ) : null}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Selesai Section at the bottom */}
            {settledTasksForScope.length > 0 ? (
              <View className="pt-2 border-t border-zinc-200/80 dark:border-[#242428]">
                <View className="flex-row items-center justify-between px-0.5 mb-2">
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Selesai
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[11px] text-zinc-400 dark:text-zinc-500"
                  >
                    {settledTasksForScope.length}
                  </Text>
                </View>

                <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden opacity-75">
                  {settledTasksForScope.map((task, idx) => {
                    const recurrenceLabel = getTaskRecurrenceLabel(task);
                    const folderPath = !currentFolder
                      ? getFolderPath(task.folderId)
                      : '';

                    return (
                      <View
                        key={task.id}
                        className={`flex-row items-center ${
                          idx > 0
                            ? 'border-t border-black/5 dark:border-white/5'
                            : ''
                        }`}
                      >
                        <Pressable
                          onPress={() => toggleTaskDoneToday(task.id)}
                          className="pl-4 pr-2.5 py-3 justify-center"
                          hitSlop={8}
                        >
                          <View className="w-[17px] h-[17px] rounded-[5px] border bg-emerald-500 border-emerald-500 items-center justify-center">
                            <Check size={11} color="#FFFFFF" strokeWidth={2.6} />
                          </View>
                        </Pressable>

                        <Pressable
                          onPress={() => openEditTaskModal(task)}
                          className="flex-1 py-3 pr-4 pl-0.5 flex-row items-center justify-between gap-3"
                        >
                          <View className="flex-1 min-w-0">
                            <View className="flex-row items-center gap-2 flex-wrap">
                              <Text
                                numberOfLines={1}
                                className="text-[14px] md:text-[14.5px] lg:text-[15px] font-medium line-through text-zinc-400 dark:text-zinc-500"
                              >
                                {task.title}
                              </Text>
                              <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                <Text className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                  {recurrenceLabel}
                                </Text>
                              </View>
                              {renderStreakBadge(task)}
                            </View>

                            {folderPath ? (
                              <View className="flex-row items-center gap-1 mt-0.5">
                                <Folder size={10.5} color={colors.iconMuted} />
                                <Text
                                  numberOfLines={1}
                                  className="text-[11px] text-zinc-400 dark:text-zinc-500 flex-1"
                                >
                                  {folderPath}
                                </Text>
                              </View>
                            ) : null}

                            {task.description ? (
                              <Text
                                numberOfLines={1}
                                className="text-xs mt-0.5 text-zinc-400 dark:text-zinc-600"
                              >
                                {task.description}
                              </Text>
                            ) : null}
                          </View>

                          {task.startTime ? (
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[11.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
                            >
                              {task.startTime}
                              {task.endTime ? ` – ${task.endTime}` : ''}
                            </Text>
                          ) : null}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        ) : /* ROOT LEVEL: Folders + Root Tasks */
        !currentFolder ? (
          childFolders.length === 0 && currentFolderTasks.length === 0 ? (
            <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center mt-2">
              <View className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center mb-3">
                <FolderPlus size={18} color={colors.iconStrong} />
              </View>
              <Text className="text-[14px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                Belum ada folder atau tugasan
              </Text>
              <Text className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 text-center leading-5">
                Tekan + untuk tambah folder atau tugasan.
              </Text>
            </View>
          ) : (
            <>
              {childFolders.length > 0 ? (
                <DraggableFolderList
                  folders={childFolders}
                  getCounts={getFolderCounts}
                  onOpenFolder={(id) => {
                    setFabExpanded(false);
                    setCurrentFolderId(id);
                  }}
                  onReorder={reorderTaskFolders}
                  onDragActiveChange={setIsDraggingFolder}
                />
              ) : null}

              {currentFolderTasks.length > 0 ? (
                <View>
                  <View className="flex-row items-center justify-between px-0.5 mb-2">
                    <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                      Tugasan
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[11px] text-zinc-400 dark:text-zinc-500"
                    >
                      {currentFolderTasks.length}
                    </Text>
                  </View>

                  <View
                    onLayout={(e) => {
                      const w = e.nativeEvent.layout.width;
                      if (w > 0 && Math.abs(w - gridContainerWidth) > 1) {
                        setGridContainerWidth(w);
                      }
                    }}
                    className={
                      !isPhone
                        ? 'flex-row flex-wrap gap-2.5'
                        : 'bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden'
                    }
                  >
                    {currentFolderTasks.map((task, idx) => {
                      const isOnce = task.recurrenceType === 'once';
                      const isDone = isOnce && completedTaskIds.has(task.id);
                      const recurrenceLabel = getTaskRecurrenceLabel(task);

                      return (
                        <View
                          key={task.id}
                          style={gridCardStyle}
                          className={
                            !isPhone
                              ? 'bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] flex-row items-center'
                              : `flex-row items-center ${
                                  idx > 0
                                    ? 'border-t border-black/5 dark:border-white/5'
                                    : ''
                                }`
                          }
                        >
                          {isOnce ? (
                            <Pressable
                              onPress={() => toggleTaskDoneToday(task.id)}
                              className="pl-4 pr-2.5 py-3 justify-center"
                              hitSlop={8}
                            >
                              <View
                                className={`w-[17px] h-[17px] rounded-[5px] border items-center justify-center ${
                                  isDone
                                    ? 'bg-emerald-500 border-emerald-500'
                                    : 'border-zinc-300 dark:border-zinc-600'
                                }`}
                              >
                                {isDone ? (
                                  <Check size={11} color="#FFFFFF" strokeWidth={2.6} />
                                ) : null}
                              </View>
                            </Pressable>
                          ) : null}

                          <Pressable
                            onPress={() => openEditTaskModal(task)}
                            className={`flex-1 py-3 pr-4 flex-row items-center justify-between gap-3 ${
                              isOnce ? 'pl-0.5' : 'pl-4'
                            }`}
                          >
                            <View className="flex-1 min-w-0">
                              <View className="flex-row items-center gap-2 flex-wrap">
                                <Text
                                  numberOfLines={1}
                                  className={`text-[14px] md:text-[14.5px] lg:text-[15px] font-medium ${
                                    isDone
                                      ? 'line-through text-zinc-400 dark:text-zinc-500'
                                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                                  }`}
                                >
                                  {task.title}
                                </Text>

                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {recurrenceLabel}
                                  </Text>
                                </View>
                                {renderStreakBadge(task)}
                              </View>

                              {task.description ? (
                                <Text
                                  numberOfLines={1}
                                  className={`text-xs mt-0.5 ${
                                    isDone
                                      ? 'text-zinc-400 dark:text-zinc-600'
                                      : 'text-zinc-500 dark:text-zinc-400'
                                  }`}
                                >
                                  {task.description}
                                </Text>
                              ) : null}
                            </View>

                            {task.startTime ? (
                              <Text
                                style={{ fontVariant: ['tabular-nums'] }}
                                className="text-[11.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
                              >
                                {task.startTime}
                                {task.endTime ? ` – ${task.endTime}` : ''}
                              </Text>
                            ) : null}
                          </Pressable>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </>
          )
        ) : (
          /* INSIDE A FOLDER: Subfolders + Tasks */
          <>
            {/* Subfolders Grouped List */}
            {childFolders.length > 0 ? (
              <View>
                <View className="flex-row items-center justify-between px-0.5 mb-2">
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Subfolder
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[11px] text-zinc-400 dark:text-zinc-500"
                  >
                    {childFolders.length}
                  </Text>
                </View>

                <View
                  onLayout={(e) => {
                    const w = e.nativeEvent.layout.width;
                    if (w > 0 && Math.abs(w - gridContainerWidth) > 1) {
                      setGridContainerWidth(w);
                    }
                  }}
                  className={
                    !isPhone
                      ? 'flex-row flex-wrap gap-2.5'
                      : 'bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden'
                  }
                >
                  {childFolders.map((folder, idx) => {
                    const counts = getFolderCounts(folder.id);
                    return (
                      <Pressable
                        key={folder.id}
                        onPress={() => setCurrentFolderId(folder.id)}
                        style={gridCardStyle}
                        className={
                          !isPhone
                            ? 'bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] py-3 px-3.5 flex-row items-center justify-between gap-2.5'
                            : `py-3 px-4 flex-row items-center justify-between gap-3 ${
                                idx > 0
                                  ? 'border-t border-black/5 dark:border-white/5'
                                  : ''
                              }`
                        }
                      >
                        <View className="flex-row items-center gap-3 flex-1 min-w-0">
                          <Folder size={16} color={colors.iconStrong} strokeWidth={1.8} />
                          <Text
                            numberOfLines={1}
                            className="text-[14px] md:text-[14.5px] lg:text-[15px] font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1"
                          >
                            {folder.name}
                          </Text>
                        </View>

                        <View className="flex-row items-center gap-2 shrink-0">
                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-[11.5px] text-zinc-400 dark:text-zinc-500"
                          >
                            {counts.subfolderCount > 0
                              ? `${counts.subfolderCount} sub · `
                              : ''}
                            {counts.taskCount} tugasan
                          </Text>
                          <ChevronRight size={14} color={colors.iconMuted} />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {/* Tasks Grouped List */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Tugasan
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[11px] text-zinc-400 dark:text-zinc-500"
                >
                  {currentFolderTasks.length}
                </Text>
              </View>

              {currentFolderTasks.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <Text className="text-[14px] md:text-[14.5px] lg:text-[15px] font-medium text-zinc-800 dark:text-zinc-200">
                    Belum ada tugasan dalam folder ini
                  </Text>
                  <Text className="text-xs text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    Tekan + untuk tambah tugasan atau subfolder.
                  </Text>
                </View>
              ) : (
                <View
                  onLayout={(e) => {
                    const w = e.nativeEvent.layout.width;
                    if (w > 0 && Math.abs(w - gridContainerWidth) > 1) {
                      setGridContainerWidth(w);
                    }
                  }}
                  className={
                    !isPhone
                      ? 'flex-row flex-wrap gap-2.5'
                      : 'bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden'
                  }
                >
                  {currentFolderTasks.map((task, idx) => {
                    const isOnce = task.recurrenceType === 'once';
                    const isDone = isOnce && completedTaskIds.has(task.id);
                    const recurrenceLabel = getTaskRecurrenceLabel(task);

                    return (
                      <View
                        key={task.id}
                        style={gridCardStyle}
                        className={
                          !isPhone
                            ? 'bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] flex-row items-center'
                            : `flex-row items-center ${
                                idx > 0
                                  ? 'border-t border-black/5 dark:border-white/5'
                                  : ''
                              }`
                        }
                      >
                        {isOnce ? (
                          <Pressable
                            onPress={() => toggleTaskDoneToday(task.id)}
                            className="pl-4 pr-2.5 py-3 justify-center"
                            hitSlop={8}
                          >
                            <View
                              className={`w-[17px] h-[17px] rounded-[5px] border items-center justify-center ${
                                isDone
                                  ? 'bg-emerald-500 border-emerald-500'
                                  : 'border-zinc-300 dark:border-zinc-600'
                              }`}
                            >
                              {isDone ? (
                                <Check size={11} color="#FFFFFF" strokeWidth={2.6} />
                              ) : null}
                            </View>
                          </Pressable>
                        ) : null}

                        <Pressable
                          onPress={() => openEditTaskModal(task)}
                          className={`flex-1 py-3 pr-4 flex-row items-center justify-between gap-3 ${
                            isOnce ? 'pl-0.5' : 'pl-4'
                          }`}
                        >
                          <View className="flex-1 min-w-0">
                            <View className="flex-row items-center gap-2 flex-wrap">
                              <Text
                                numberOfLines={1}
                                className={`text-[14px] md:text-[14.5px] lg:text-[15px] font-medium ${
                                  isDone
                                    ? 'line-through text-zinc-400 dark:text-zinc-500'
                                    : 'text-zinc-900 dark:text-[#F4F4F5]'
                                }`}
                              >
                                {task.title}
                              </Text>

                              <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                <Text className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                                  {recurrenceLabel}
                                </Text>
                              </View>
                              {renderStreakBadge(task)}
                            </View>

                            {task.description ? (
                              <Text
                                numberOfLines={1}
                                className={`text-xs mt-0.5 ${
                                  isDone
                                    ? 'text-zinc-400 dark:text-zinc-600'
                                    : 'text-zinc-500 dark:text-zinc-400'
                                }`}
                              >
                                {task.description}
                              </Text>
                            ) : null}
                          </View>

                          {task.startTime ? (
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[11.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
                            >
                              {task.startTime}
                              {task.endTime ? ` – ${task.endTime}` : ''}
                            </Text>
                          ) : null}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Animated Backdrop when Expandable FAB is open */}
      {fabMounted ? (
        <Animated.View
          pointerEvents={fabExpanded ? 'auto' : 'none'}
          style={{ opacity: fabAnim }}
          className="absolute inset-0 bg-black/25"
        >
          <Pressable
            onPress={() => setFabExpanded(false)}
            className="flex-1"
          />
        </Animated.View>
      ) : null}

      {/* Expandable Floating Action Button (works on both Root & Subfolders) */}
      <View
        style={{ bottom: fabBottom }}
        className="absolute right-4 md:right-7 lg:right-8 items-end gap-2.5"
      >
        {fabMounted ? (
          <>
            <Animated.View
              pointerEvents={fabExpanded ? 'auto' : 'none'}
              style={{
                opacity: fabAnim.interpolate({
                  inputRange: [0, 0.25, 1],
                  outputRange: [0, 0, 1],
                }),
                transform: [
                  {
                    translateY: fabAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [34, 0],
                    }),
                  },
                  {
                    scale: fabAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.84, 1],
                    }),
                  },
                ],
              }}
            >
              <Pressable
                onPress={() => {
                  setFabExpanded(false);
                  openCreateFolderModal();
                }}
                className="flex-row items-center gap-2.5 bg-white dark:bg-[#141416] border border-zinc-200 dark:border-[#242428] rounded-xl pl-3.5 pr-3 py-2.5 shadow-lg"
              >
                <Text className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                  {currentFolder ? 'Subfolder' : 'Folder Baru'}
                </Text>
                <View className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center">
                  <FolderPlus size={15} color={colors.iconStrong} />
                </View>
              </Pressable>
            </Animated.View>

            <Animated.View
              pointerEvents={fabExpanded ? 'auto' : 'none'}
              style={{
                opacity: fabAnim,
                transform: [
                  {
                    translateY: fabAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [18, 0],
                    }),
                  },
                  {
                    scale: fabAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.86, 1],
                    }),
                  },
                ],
              }}
            >
              <Pressable
                onPress={() => {
                  setFabExpanded(false);
                  openCreateTaskModal();
                }}
                className="flex-row items-center gap-2.5 bg-white dark:bg-[#141416] border border-zinc-200 dark:border-[#242428] rounded-xl pl-3.5 pr-3 py-2.5 shadow-lg"
              >
                <Text className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                  Tugasan Baru
                </Text>
                <View className="w-7 h-7 rounded-lg bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center">
                  <Plus size={15} color={fabIconColor} />
                </View>
              </Pressable>
            </Animated.View>
          </>
        ) : null}

        <Pressable
          onPress={() => setFabExpanded((prev) => !prev)}
          className="w-12 h-12 md:w-13 md:h-13 lg:w-14 lg:h-14 rounded-2xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center shadow-lg"
        >
          <Animated.View
            style={{
              transform: [
                {
                  rotate: fabAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: ['0deg', '45deg'],
                  }),
                },
              ],
            }}
          >
            <Plus size={fabIcon} color={fabIconColor} />
          </Animated.View>
        </Pressable>
      </View>

      {/* Modal Tambah / Kemas Kini Folder */}
      <FormModal
        visible={folderModalVisible}
        title={
          editingFolderId
            ? 'Kemas Kini Folder'
            : currentFolder
            ? `Subfolder dalam "${currentFolder.name}"`
            : 'Folder Baru'
        }
        onClose={() => setFolderModalVisible(false)}
        onDelete={
          editingFolderId
            ? () =>
                setPendingDelete({
                  type: 'folder',
                  title: 'Padam Folder & Isinya?',
                  message: `Folder "${folderName.trim() || 'ini'}" bersama semua subfolder dan tugasan di dalamnya akan dipadam. Adakah anda pasti?`,
                })
            : undefined
        }
        deleteLabel="Padam Folder"
        scrollable={false}
      >
            <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              Nama Folder
            </Text>
            <TextInput
              placeholderTextColor={colors.placeholder}
              value={folderName}
              onChangeText={setFolderName}
              placeholder="Cth: Rumah, Kerja, Dapur, Projek A"
              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-5"
            />

            <Pressable
              onPress={handleSaveFolder}
              className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 items-center"
            >
              <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[13.5px]">
                Simpan
              </Text>
            </Pressable>
      </FormModal>

      {/* Modal Tambah / Kemas Kini Tugasan */}
      <FormModal
        visible={taskModalVisible}
        title={editingTaskId ? 'Kemas Kini Tugasan' : 'Tugasan Baru'}
        onClose={() => setTaskModalVisible(false)}
        onDelete={
          editingTaskId
            ? () =>
                setPendingDelete({
                  type: 'task',
                  title: 'Padam Tugasan?',
                  message: `Tugasan "${title.trim() || 'ini'}" akan dipadam. Adakah anda pasti?`,
                })
            : undefined
        }
        deleteLabel="Padam Tugasan"
      >
            <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              Nama Tugasan
            </Text>
            <TextInput
              placeholderTextColor={colors.placeholder}
              value={title}
              onChangeText={setTitle}
              placeholder="Cth: Kemas Dapur / Semak Invois"
              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
            />

            <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              Penerangan (Pilihan)
            </Text>
            <TextInput
              placeholderTextColor={colors.placeholder}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              placeholder="Tambah nota atau butiran tugasan..."
              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[13.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3.5 min-h-[68px]"
            />

            <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              Kekerapan
            </Text>
            <View className="flex-row gap-1.5 mb-3.5 flex-wrap">
              {RECURRENCE_OPTIONS.map((opt) => {
                const active = recurrence === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setRecurrence(opt.value)}
                    className={`px-3 py-1.5 rounded-lg border ${
                      active
                        ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                        : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                    }`}
                  >
                    <Text
                      className={`text-xs font-medium ${
                        active
                          ? 'text-white dark:text-[#0A0A0B]'
                          : 'text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {recurrence === 'weekly' ? (
              <View className="mb-3.5">
                <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Pilih Hari
                </Text>
                <View className="flex-row gap-1.5 flex-wrap">
                  {WEEKDAY_OPTIONS.map((day) => {
                    const selected = daysOfWeek.includes(day.value);
                    return (
                      <Pressable
                        key={day.value}
                        onPress={() => toggleWeekday(day.value)}
                        className={`px-2.5 py-1.5 rounded-md border ${
                          selected
                            ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                            : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                        }`}
                      >
                        <Text
                          className={`text-xs font-medium ${
                            selected
                              ? 'text-white dark:text-[#0A0A0B]'
                              : 'text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {day.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            {recurrence === 'monthly' ? (
              <View className="mb-3.5">
                <View className="flex-row items-center justify-between mb-1.5">
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Pilih Hari Dalam Bulan
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[11px] text-zinc-400 dark:text-zinc-500"
                  >
                    {formatMonthlyDays(monthlyDays)}
                  </Text>
                </View>
                <View className="flex-row flex-wrap gap-1.5">
                  {MONTH_DAY_OPTIONS.map((day) => {
                    const selected = monthlyDays.includes(day);
                    return (
                      <Pressable
                        key={day}
                        onPress={() => toggleMonthlyDay(day)}
                        className={`w-9 h-8 rounded-md border items-center justify-center ${
                          selected
                            ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                            : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                        }`}
                      >
                        <Text
                          style={{ fontVariant: ['tabular-nums'] }}
                          className={`text-xs font-medium ${
                            selected
                              ? 'text-white dark:text-[#0A0A0B]'
                              : 'text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {day}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}

            <View className="flex-row gap-3 mb-5">
              <View className="flex-1">
                <TimePickerField
                  label="Masa Mula"
                  value={startTime}
                  onChange={setStartTime}
                  placeholder="Pilih masa mula"
                />
              </View>

              <View className="flex-1">
                <TimePickerField
                  label="Masa Tamat"
                  value={endTime}
                  onChange={setEndTime}
                  placeholder="Pilih masa tamat"
                />
              </View>
            </View>

            {editingTaskId && recurrence === 'daily' ? (
              <DailyTaskHeatmap
                taskId={editingTaskId}
                completions={allCompletions}
              />
            ) : null}

            <Pressable
              onPress={handleSaveTask}
              className="bg-zinc-900 dark:bg-[#F4F4F5] rounded-lg py-3 items-center"
            >
              <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[13.5px]">
                Simpan
              </Text>
            </Pressable>
      </FormModal>

      <ConfirmDeleteModal
        visible={Boolean(pendingDelete)}
        title={pendingDelete?.title ?? 'Sahkan Padam'}
        message={pendingDelete?.message ?? ''}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete?.type === 'folder') {
            handleDeleteFolder();
          } else if (pendingDelete?.type === 'task' && editingTaskId) {
            deleteTask(editingTaskId);
            setEditingTaskId(null);
            setTaskModalVisible(false);
          }
          setPendingDelete(null);
        }}
      />
    </SafeAreaView>
  );
}
