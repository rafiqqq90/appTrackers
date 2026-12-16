import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Flame,
  Folder,
  FolderPlus,
  Funnel,
  GripVertical,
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
import { useLanguage } from '../i18n/useLanguage';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

function getRecurrenceOptions(isMs: boolean): { value: RecurrenceType; label: string }[] {
  return [
    { value: 'once', label: isMs ? 'Sekali' : 'Once' },
    { value: 'daily', label: isMs ? 'Harian' : 'Daily' },
    { value: 'weekly', label: isMs ? 'Mingguan' : 'Weekly' },
    { value: 'monthly', label: isMs ? 'Bulanan' : 'Monthly' },
  ];
}

function getWeekdayOptions(isMs: boolean): { value: number; label: string }[] {
  return [
    { value: 1, label: isMs ? 'Isn' : 'Mon' },
    { value: 2, label: isMs ? 'Sel' : 'Tue' },
    { value: 3, label: isMs ? 'Rab' : 'Wed' },
    { value: 4, label: isMs ? 'Kha' : 'Thu' },
    { value: 5, label: isMs ? 'Jum' : 'Fri' },
    { value: 6, label: isMs ? 'Sab' : 'Sat' },
    { value: 7, label: isMs ? 'Ahd' : 'Sun' },
  ];
}

const MONTH_DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => i + 1);

function getTaskRecurrenceLabel(task: Task, isMs: boolean): string {
  if (task.recurrenceType === 'weekly') {
    return formatDaysOfWeek(task.daysOfWeek);
  }
  if (task.recurrenceType === 'monthly') {
    return formatMonthlyDays(task.daysOfWeek);
  }
  return (
    getRecurrenceOptions(isMs).find((o) => o.value === task.recurrenceType)?.label ??
    task.recurrenceType
  );
}

export function TasksScreen() {
  const { language, isMs, pick } = useLanguage();
  const { isDark, colors } = useThemeColors();
  const recurrenceOptions = useMemo<{ value: RecurrenceType; label: string }[]>(
    () => [
      { value: 'once', label: pick('Once', 'Sekali') },
      { value: 'daily', label: pick('Daily', 'Harian') },
      { value: 'weekly', label: pick('Weekly', 'Mingguan') },
      { value: 'monthly', label: pick('Monthly', 'Bulanan') },
    ],
    [language]
  );
  const weekdayOptions = useMemo(() => getWeekdayOptions(isMs), [isMs]);
  const { width: screenWidth, isPhone, isDesktop, fabIcon, fabBottom, iconSm } = useResponsive();
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [taskViewFilter, setTaskViewFilter] = useState<'all' | 'unsettled'>('all');
  const [recurrenceFilter, setRecurrenceFilter] = useState<'all' | RecurrenceType>('all');
  const [frequencyFilterModalVisible, setFrequencyFilterModalVisible] = useState(false);
  const {
    scrollViewRef,
    isRefreshing,
    pullDistance,
    pullProgress,
    handleRefresh,
    onScroll,
    webPullHandlers,
  } = useScreenRefresh('Tasks');
  const [gridContainerWidth, setGridContainerWidth] = useState(0);
  const gridCols = isDesktop ? 4 : isPhone ? 1 : 2;
  const gridCardWidth =
    gridCols > 1 && gridContainerWidth > 0
      ? Math.floor((gridContainerWidth - 10 * (gridCols - 1)) / gridCols)
      : undefined;
  const gridCardStyle: any =
    gridCols > 1
      ? gridCardWidth
        ? { width: gridCardWidth }
        : { width: gridCols === 4 ? '24%' : '48.5%' }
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
          className="text-[12px] font-semibold text-orange-600 dark:text-orange-400"
        >
          {streak}{pick('d', 'h')}
        </Text>
      </View>
    );
  };

  const [isDraggingFolder, setIsDraggingFolder] = useState(false);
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
  const [initialFolderName, setInitialFolderName] = useState('');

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
  const [initialTaskForm, setInitialTaskForm] = useState('');

  const serializeTaskForm = (
    t: string,
    desc: string,
    rec: RecurrenceType,
    days: number[],
    mDays: number[],
    st: string,
    et: string
  ) =>
    JSON.stringify({
      t,
      desc,
      rec,
      days: rec === 'weekly' ? [...days].sort((a, b) => a - b) : [],
      mDays: rec === 'monthly' ? [...mDays].sort((a, b) => a - b) : [],
      st,
      et,
    });

  const hasUnsavedFolderChanges =
    folderModalVisible && folderName !== initialFolderName;

  const hasUnsavedTaskChanges =
    taskModalVisible &&
    serializeTaskForm(
      title,
      description,
      recurrence,
      daysOfWeek,
      monthlyDays,
      startTime,
      endTime
    ) !== initialTaskForm;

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

  const scopedAllTasks = currentFolderId ? currentFolderTasks : tasks;

  const recurrenceCounts = useMemo(() => {
    const counts: Record<RecurrenceType, number> = {
      once: 0,
      daily: 0,
      weekly: 0,
      biweekly: 0,
      monthly: 0,
    };
    for (const t of scopedAllTasks) {
      counts[t.recurrenceType] = (counts[t.recurrenceType] ?? 0) + 1;
    }
    return counts;
  }, [scopedAllTasks]);

  const totalUnsettledInScope = currentFolderId
    ? unsettledCurrentFolderTasks.length
    : unsettledAllTasks.length;

  const unsettledTasksForScope = useMemo(() => {
    const base = currentFolderId ? unsettledCurrentFolderTasks : unsettledAllTasks;
    if (recurrenceFilter === 'all') return base;
    return base.filter((t) => t.recurrenceType === recurrenceFilter);
  }, [currentFolderId, unsettledCurrentFolderTasks, unsettledAllTasks, recurrenceFilter]);

  const settledTasksForScope = useMemo(() => {
    const base = currentFolderId ? settledCurrentFolderTasks : settledAllTasks;
    if (recurrenceFilter === 'all') return base;
    return base.filter((t) => t.recurrenceType === recurrenceFilter);
  }, [currentFolderId, settledCurrentFolderTasks, settledAllTasks, recurrenceFilter]);

  const trimmedSearch = searchQuery.trim().toLowerCase();
  const isSearching = trimmedSearch.length > 0;

  const matchedFolders = useMemo(() => {
    if (!trimmedSearch || taskViewFilter === 'unsettled' || recurrenceFilter !== 'all') {
      return [];
    }
    return taskFolders.filter((f) =>
      f.name.toLowerCase().includes(trimmedSearch)
    );
  }, [taskFolders, trimmedSearch, taskViewFilter, recurrenceFilter]);

  const matchedTasks = useMemo(() => {
    if (!trimmedSearch) return [];
    const base = taskViewFilter === 'unsettled' ? unsettledAllTasks : tasks;
    const source =
      recurrenceFilter === 'all'
        ? base
        : base.filter((t) => t.recurrenceType === recurrenceFilter);
    return source.filter(
      (t) =>
        t.title.toLowerCase().includes(trimmedSearch) ||
        (t.description && t.description.toLowerCase().includes(trimmedSearch))
    );
  }, [tasks, unsettledAllTasks, trimmedSearch, taskViewFilter, recurrenceFilter]);

  const openCreateFolderModal = () => {
    setEditingFolderId(null);
    setFolderName('');
    setInitialFolderName('');
    setFolderModalVisible(true);
  };

  const openEditCurrentFolderModal = () => {
    if (!currentFolder) return;
    setEditingFolderId(currentFolder.id);
    setFolderName(currentFolder.name);
    setInitialFolderName(currentFolder.name);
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
    const defaultDays = [1, 4];
    const defaultMonthDays = [new Date().getDate()];
    const defaultRecurrence: RecurrenceType =
      recurrenceFilter !== 'all' ? recurrenceFilter : 'once';
    setEditingTaskId(null);
    setEditingTaskFolderId(currentFolderId);
    setTitle('');
    setDescription('');
    setRecurrence(defaultRecurrence);
    setDaysOfWeek(defaultDays);
    setMonthlyDays(defaultMonthDays);
    setStartTime('08:00');
    setEndTime('09:00');
    setInitialTaskForm(
      serializeTaskForm(
        '',
        '',
        defaultRecurrence,
        defaultDays,
        defaultMonthDays,
        '08:00',
        '09:00'
      )
    );
    setTaskModalVisible(true);
  };

  const openEditTaskModal = (task: Task) => {
    const initDesc = task.description ?? '';
    const initDays =
      task.recurrenceType === 'weekly' && task.daysOfWeek.length > 0
        ? task.daysOfWeek
        : [1, 4];
    const initMonthDays =
      task.recurrenceType === 'monthly' && task.daysOfWeek.length > 0
        ? task.daysOfWeek
        : [new Date().getDate()];
    const initStart = task.startTime ?? '';
    const initEnd = task.endTime ?? '';
    setEditingTaskId(task.id);
    setEditingTaskFolderId(task.folderId ?? null);
    setTitle(task.title);
    setDescription(initDesc);
    setRecurrence(task.recurrenceType);
    setDaysOfWeek(initDays);
    setMonthlyDays(initMonthDays);
    setStartTime(initStart);
    setEndTime(initEnd);
    setInitialTaskForm(
      serializeTaskForm(
        task.title,
        initDesc,
        task.recurrenceType,
        initDays,
        initMonthDays,
        initStart,
        initEnd
      )
    );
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

  // Precomputed parent folder view for live iOS-style swipe-back reveal underneath
  const parentFolderIdForBack = currentFolder?.parentId ?? null;
  const parentFolderForBack = useMemo(
    () =>
      parentFolderIdForBack
        ? taskFolders.find((f) => f.id === parentFolderIdForBack) ?? null
        : null,
    [taskFolders, parentFolderIdForBack]
  );
  const parentFoldersPreview = useMemo(
    () =>
      taskFolders
        .filter((f) => (f.parentId ?? null) === parentFolderIdForBack)
        .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [taskFolders, parentFolderIdForBack]
  );
  const parentTasksPreview = useMemo(
    () => tasks.filter((t) => (t.folderId ?? null) === parentFolderIdForBack),
    [tasks, parentFolderIdForBack]
  );

  // Full-width iOS-style swipe-to-go-back with live parent page visible underneath
  const [isSwipingBack, setIsSwipingBack] = useState(false);
  const swipeBackX = useRef(new Animated.Value(0)).current;
  const swipeDirectionRef = useRef<1 | -1>(1);
  const screenWidthRef = useRef(screenWidth || 390);
  screenWidthRef.current = screenWidth || 390;
  const canSwipeBackRef = useRef(false);
  canSwipeBackRef.current = Boolean(currentFolder) && !isDraggingFolder;
  const goBackRef = useRef(handleGoBack);
  goBackRef.current = handleGoBack;

  const swipeBackResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_evt, gs) =>
        canSwipeBackRef.current &&
        Math.abs(gs.dx) > 14 &&
        Math.abs(gs.dx) > Math.abs(gs.dy) * 1.5,
      onPanResponderGrant: (_evt, gs) => {
        swipeDirectionRef.current = gs.dx >= 0 ? 1 : -1;
        setIsSwipingBack(true);
      },
      onPanResponderMove: (_evt, gs) => {
        const w = screenWidthRef.current;
        const clamped = Math.max(-w, Math.min(w, gs.dx));
        swipeDirectionRef.current = clamped >= 0 ? 1 : -1;
        swipeBackX.setValue(clamped);
      },
      onPanResponderRelease: (_evt, gs) => {
        const w = screenWidthRef.current;
        const triggered =
          Math.abs(gs.dx) >= w * 0.28 || Math.abs(gs.vx) >= 0.5;
        if (triggered && canSwipeBackRef.current) {
          if (Platform.OS !== 'web') {
            try {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            } catch {
              // ignore
            }
          }
          const targetX = gs.dx >= 0 ? w : -w;
          Animated.timing(swipeBackX, {
            toValue: targetX,
            duration: 185,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start(() => {
            goBackRef.current();
            swipeBackX.setValue(0);
            setIsSwipingBack(false);
          });
        } else {
          Animated.spring(swipeBackX, {
            toValue: 0,
            damping: 22,
            stiffness: 240,
            useNativeDriver: true,
          }).start(() => {
            setIsSwipingBack(false);
          });
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(swipeBackX, {
          toValue: 0,
          damping: 22,
          stiffness: 240,
          useNativeDriver: true,
        }).start(() => {
          setIsSwipingBack(false);
        });
      },
    })
  ).current;

  const fabIconColor = isDark ? '#0A0A0B' : '#FFFFFF';
  const safeW = screenWidth || 390;
  const underOpacity = swipeBackX.interpolate({
    inputRange: [-safeW, 0, safeW],
    outputRange: [1, 0.78, 1],
    extrapolate: 'clamp',
  });
  const underTranslateX = swipeBackX.interpolate({
    inputRange: [-safeW, 0, safeW],
    outputRange: [0, 0, 0],
    extrapolate: 'clamp',
  });

  const parentBreadcrumbs = useMemo(() => {
    if (!parentFolderForBack) return [];
    const chain: TaskFolder[] = [];
    const visited = new Set<string>();
    let curr: TaskFolder | undefined = parentFolderForBack;
    while (curr && !visited.has(curr.id)) {
      visited.add(curr.id);
      chain.unshift(curr);
      const nextParentId: string | null = curr.parentId;
      curr = nextParentId
        ? taskFolders.find((f) => f.id === nextParentId)
        : undefined;
    }
    return chain;
  }, [parentFolderForBack, taskFolders]);

  return (
    <SafeAreaView className="flex-1 bg-[#F7F7F8] dark:bg-[#0A0A0B]" edges={['top']}>
      <View className="flex-1 overflow-hidden">
        {/* 100% Pixel-Identical Parent Page Underneath while Swiping Back */}
        {currentFolder && isSwipingBack ? (
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: colors.background,
              opacity: underOpacity,
              transform: [{ translateX: underTranslateX }],
            }}
          >
            <SyncStatusHeader
              title={parentFolderForBack ? parentFolderForBack.name : pick('Tasks', 'Tugasan')}
            />

            {parentFolderForBack ? (
              <View className="bg-zinc-100/70 dark:bg-[#101012] border-b border-zinc-200/80 dark:border-[#242428] px-4 py-2 flex-row items-center justify-between">
                <View className="flex-row items-center flex-1 mr-2">
                  <View className="w-6 h-6 rounded-md bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#242428] items-center justify-center mr-2">
                    <ChevronLeft size={14} color={colors.iconStrong} />
                  </View>
                  <View className="flex-row items-center">
                    <Text className="text-[14px] text-zinc-500 dark:text-zinc-400">
                      Folder
                    </Text>
                    {parentBreadcrumbs.map((crumb, idx) => {
                      const isLast = idx === parentBreadcrumbs.length - 1;
                      return (
                        <View key={crumb.id} className="flex-row items-center">
                          <ChevronRight size={12} color={colors.iconMuted} />
                          <Text
                            className={`text-[14px] ${
                              isLast
                                ? 'font-medium text-zinc-900 dark:text-[#F4F4F5]'
                                : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {crumb.name}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>
                <View className="w-7 h-7 rounded-md bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#242428] items-center justify-center">
                  <MoreVertical size={14} color={colors.iconStrong} />
                </View>
              </View>
            ) : null}

            {/* Exact Search Bar */}
            <View className="px-4 md:px-6 pt-1.5 md:pt-2.5 pb-1.5 w-full">
              <View className="flex-row items-center bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-4 py-3 md:py-3.5 min-h-[46px] md:min-h-[50px] gap-2.5">
                <Search size={iconSm} color={colors.icon} strokeWidth={1.8} />
                <Text className="text-[15px] text-zinc-400 dark:text-zinc-500">
                  {pick('Search', 'Cari')}
                </Text>
              </View>
            </View>

            <View className="flex-1 px-4 md:px-6 pt-2 pb-28 gap-4 w-full">
              {/* Exact Filter Pills: All | Tasks */}
              <View className="flex-row p-1 rounded-xl bg-zinc-200/75 dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428]">
                <View className="flex-1 py-2 px-3 rounded-lg items-center justify-center bg-white dark:bg-[#222227]">
                  <Text className="text-[14px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                    {pick('All', 'Semua')}
                  </Text>
                </View>
                <View className="flex-1 py-2 px-3 rounded-lg items-center justify-center flex-row gap-1.5">
                  <Text className="text-[14px] font-semibold text-zinc-500 dark:text-zinc-400">
                    {pick('Tasks', 'Tugasan')}
                  </Text>
                </View>
              </View>

              {/* Exact Parent Folders List */}
              {parentFoldersPreview.length > 0 ? (
                <View>
                  <View className="flex-row items-center justify-between px-0.5 mb-2">
                    <View className="flex-row items-center gap-2">
                      <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                        {parentFolderForBack ? pick('Subfolders', 'Subfolder') : pick('Folders', 'Folder')}
                      </Text>
                      {!parentFolderForBack ? (
                        <Text
                          style={{ fontVariant: ['tabular-nums'] }}
                          className="text-[13px] text-zinc-400 dark:text-zinc-500"
                        >
                          {parentFoldersPreview.length}
                        </Text>
                      ) : null}
                    </View>
                    {parentFolderForBack ? (
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-[13px] text-zinc-400 dark:text-zinc-500"
                      >
                        {parentFoldersPreview.length}
                      </Text>
                    ) : null}
                  </View>

                  <View
                    className={
                      !isPhone
                        ? 'flex-row flex-wrap gap-2.5'
                        : !parentFolderForBack
                        ? 'gap-2.5'
                        : 'bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden'
                    }
                  >
                    {parentFoldersPreview.map((f, idx) => {
                      const counts = getFolderCounts(f.id);
                      return (
                        <View
                          key={f.id}
                          style={gridCardStyle}
                          className={
                            !isPhone || !parentFolderForBack
                              ? 'rounded-xl p-3.5 border bg-white dark:bg-[#141416] border-zinc-200/90 dark:border-[#242428] flex-row items-center justify-between gap-2.5'
                              : `py-3 px-4 flex-row items-center justify-between gap-3 ${
                                  idx > 0
                                    ? 'border-t border-black/5 dark:border-white/5'
                                    : ''
                                }`
                          }
                        >
                          <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                            {!parentFolderForBack && parentFoldersPreview.length > 1 ? (
                              <View className="py-1.5 pr-0.5 -ml-1 items-center justify-center shrink-0">
                                <GripVertical size={16} color={colors.icon} />
                              </View>
                            ) : null}
                            <Folder size={18} color={colors.iconStrong} strokeWidth={1.8} />
                            <View className="flex-1 min-w-0">
                              <Text
                                numberOfLines={1}
                                className="text-[16px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {f.name}
                              </Text>
                              <Text
                                numberOfLines={1}
                                style={{ fontVariant: ['tabular-nums'] }}
                                className="text-[14px] text-zinc-500 dark:text-zinc-400 mt-0.5"
                              >
                                {counts.subfolderCount > 0
                                  ? `${counts.subfolderCount} subfolder · `
                                  : ''}
                                {counts.taskCount} {pick('tasks', 'tugasan')}
                              </Text>
                            </View>
                          </View>
                          <ChevronRight size={15} color={colors.icon} />
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}

              {/* Exact Parent Tasks List */}
              {parentTasksPreview.length > 0 ? (
                <View>
                  <View className="flex-row items-center justify-between px-0.5 mb-2">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                      {pick('Tasks', 'Tugasan')}
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[13px] text-zinc-400 dark:text-zinc-500"
                    >
                      {parentTasksPreview.length}
                    </Text>
                  </View>

                  <View
                    className={
                      !isPhone
                        ? 'flex-row flex-wrap gap-2.5'
                        : 'bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden'
                    }
                  >
                    {parentTasksPreview.map((t, idx) => {
                      const isOnce = t.recurrenceType === 'once';
                      const isDone = isOnce && completedTaskIds.has(t.id);
                      const recurrenceLabel = getTaskRecurrenceLabel(t, isMs);
                      return (
                        <View
                          key={t.id}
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
                            <View className="pl-4 pr-2.5 py-3 justify-center">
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
                            </View>
                          ) : null}

                          <View
                            className={`flex-1 py-3 pr-4 flex-row items-center justify-between gap-3 ${
                              isOnce ? 'pl-0.5' : 'pl-4'
                            }`}
                          >
                            <View className="flex-1 min-w-0">
                              <View className="flex-row items-center gap-2 flex-wrap">
                                <Text
                                  numberOfLines={1}
                                  className={`text-[16px] md:text-[16.5px] lg:text-[17px] font-medium ${
                                    isDone
                                      ? 'line-through text-zinc-400 dark:text-zinc-500'
                                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                                  }`}
                                >
                                  {t.title}
                                </Text>
                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {recurrenceLabel}
                                  </Text>
                                </View>
                                {renderStreakBadge(t)}
                              </View>
                              {t.description ? (
                                <Text
                                  numberOfLines={1}
                                  className="text-[14px] mt-0.5 text-zinc-500 dark:text-zinc-400"
                                >
                                  {t.description}
                                </Text>
                              ) : null}
                            </View>
                            {t.startTime ? (
                              <Text
                                style={{ fontVariant: ['tabular-nums'] }}
                                className="text-[13.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
                              >
                                {t.startTime}
                                {t.endTime ? ` – ${t.endTime}` : ''}
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              ) : null}
            </View>

            {/* Exact FAB button */}
            <View
              style={{ bottom: fabBottom }}
              className="absolute right-4 md:right-7 lg:right-8 w-12 h-12 md:w-13 md:h-13 lg:w-14 lg:h-14 rounded-2xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center shadow-lg"
            >
              <Plus size={fabIcon} color={fabIconColor} />
            </View>
          </Animated.View>
        ) : null}

        <Animated.View
          {...swipeBackResponder.panHandlers}
          style={{
            flex: 1,
            backgroundColor: colors.background,
            transform: [{ translateX: swipeBackX }],
            ...(isSwipingBack
              ? {
                  shadowColor: '#000',
                  shadowOpacity: 0.35,
                  shadowRadius: 16,
                  elevation: 14,
                }
              : {}),
          }}
        >
        <SyncStatusHeader
        title={currentFolder ? currentFolder.name : pick('Tasks', 'Tugasan')}
        subtitle={
          currentFolder
            ? `${childFolders.length} ${pick('subfolders', 'subfolder')} · ${currentFolderTasks.length} ${pick('tasks', 'tugasan')}`
            : `${childFolders.length} ${pick('folders', 'folder')}${
                currentFolderTasks.length > 0
                  ? ` · ${currentFolderTasks.length} ${pick('tasks', 'tugasan')}`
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
                <Text className="text-[14px] text-zinc-500 dark:text-zinc-400">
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
                        className={`text-[14px] ${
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

      {/* Search Bar: Carian */}
      <View
        style={{ width: isDesktop ? '80%' : '100%', alignSelf: 'center' }}
        className="px-4 md:px-6 pt-1.5 md:pt-2.5 pb-1.5"
      >
        <View className="flex-row items-center bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-4 py-3 md:py-3.5 min-h-[46px] md:min-h-[50px] gap-2.5">
          <Search size={iconSm} color={colors.icon} strokeWidth={1.8} />
          <TextInput
            placeholderTextColor={colors.placeholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder={pick('Search', 'Cari')}
            className="flex-1 text-[15px] text-zinc-900 dark:text-[#F4F4F5] py-0"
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
        contentContainerClassName="px-4 md:px-6 pt-2 pb-28 gap-4"
        contentContainerStyle={{
          width: isDesktop ? '80%' : '100%',
          alignSelf: 'center',
        }}
      >
        {/* Filter Option: All | Tasks | Filter (Frequency) */}
        <View className="flex-row items-center gap-1.5">
          <Pressable
            onPress={() => {
              setTaskViewFilter('all');
              setRecurrenceFilter('all');
            }}
            className={`px-3 py-1.5 rounded-lg border ${
              taskViewFilter === 'all' && recurrenceFilter === 'all'
                ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
            }`}
          >
            <Text
              className={`text-[14px] font-medium ${
                taskViewFilter === 'all' && recurrenceFilter === 'all'
                  ? 'text-white dark:text-[#0A0A0B]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {pick('All', 'Semua')}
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
              className={`text-[14px] font-medium ${
                taskViewFilter === 'unsettled'
                  ? 'text-white dark:text-[#0A0A0B]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {pick('Tasks', 'Tugasan')}
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className={`text-[12.5px] ${
                taskViewFilter === 'unsettled'
                  ? 'text-zinc-300 dark:text-zinc-600'
                  : 'text-zinc-400 dark:text-zinc-500'
              }`}
            >
              {totalUnsettledInScope}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setFrequencyFilterModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={pick('Filter by frequency', 'Tapis ikut kekerapan')}
            className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 ${
              recurrenceFilter !== 'all'
                ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
            }`}
          >
            <Funnel
              size={13}
              color={
                recurrenceFilter !== 'all'
                  ? isDark
                    ? '#0A0A0B'
                    : '#FFFFFF'
                  : colors.iconStrong
              }
              strokeWidth={2}
            />
            <Text
              numberOfLines={1}
              className={`text-[14px] font-medium ${
                recurrenceFilter !== 'all'
                  ? 'text-white dark:text-[#0A0A0B]'
                  : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {recurrenceFilter !== 'all'
                ? recurrenceOptions.find((o) => o.value === recurrenceFilter)?.label ??
                  recurrenceFilter
                : pick('Filter', 'Tapis')}
            </Text>
            {recurrenceFilter !== 'all' ? (
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[12.5px] text-zinc-300 dark:text-zinc-600"
              >
                {recurrenceCounts[recurrenceFilter] ?? 0}
              </Text>
            ) : null}
          </Pressable>
        </View>

        {/* SEARCH RESULTS MODE */}
        {isSearching ? (
          matchedFolders.length === 0 && matchedTasks.length === 0 ? (
            <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
              <View className="w-10 h-10 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center mb-2.5">
                <Search size={17} color={colors.iconStrong} />
              </View>
              <Text className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-800 dark:text-zinc-200">
                {pick('No search results', 'Tiada hasil carian')}
              </Text>
              <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                {pick(
                  `No matches for "${searchQuery.trim()}".`,
                  `Tiada padanan untuk "${searchQuery.trim()}".`
                )}
              </Text>
            </View>
          ) : (
            <>
              {/* Matched Folders */}
              {matchedFolders.length > 0 ? (
                <View>
                  <View className="flex-row items-center justify-between px-0.5 mb-2">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                      Folder
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[13px] text-zinc-400 dark:text-zinc-500"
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
                                className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {folder.name}
                              </Text>
                              {parentPath ? (
                                <Text
                                  numberOfLines={1}
                                  className="text-[13px] text-zinc-400 dark:text-zinc-500 mt-0.5"
                                >
                                  {parentPath}
                                </Text>
                              ) : null}
                            </View>
                          </View>

                          <View className="flex-row items-center gap-2 shrink-0">
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[13.5px] text-zinc-400 dark:text-zinc-500"
                            >
                              {counts.subfolderCount > 0
                                ? `${counts.subfolderCount} sub · `
                                : ''}
                              {counts.taskCount} {pick('tasks', 'tugasan')}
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
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                      {pick('Tasks', 'Tugasan')}
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[13px] text-zinc-400 dark:text-zinc-500"
                    >
                      {matchedTasks.length}
                    </Text>
                  </View>

                  <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
                    {matchedTasks.map((task, idx) => {
                      const isOnce = task.recurrenceType === 'once';
                      const isDone = isOnce && completedTaskIds.has(task.id);
                      const recurrenceLabel = getTaskRecurrenceLabel(task, isMs);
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
                                  className={`text-[16px] md:text-[16.5px] lg:text-[17px] font-medium ${
                                    isDone
                                      ? 'line-through text-zinc-400 dark:text-zinc-500'
                                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                                  }`}
                                >
                                  {task.title}
                                </Text>

                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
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
                                    className="text-[13px] text-zinc-400 dark:text-zinc-500 flex-1"
                                  >
                                    {folderPath}
                                  </Text>
                                </View>
                              ) : null}

                              {task.description ? (
                                <Text
                                  numberOfLines={1}
                                  className={`text-[14px] mt-0.5 ${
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
                                className="text-[13.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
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
        ) : taskViewFilter === 'unsettled' || recurrenceFilter !== 'all' ? (
          /* FILTERED / UNSETTLED TASKS VIEW (with Completed section at the bottom) */
          <View className="gap-4">
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {recurrenceFilter !== 'all'
                    ? `${
                        recurrenceOptions.find((o) => o.value === recurrenceFilter)
                          ?.label ?? recurrenceFilter
                      }${currentFolder ? ` · ${currentFolder.name}` : ''}`
                    : currentFolder
                    ? pick(`Tasks in ${currentFolder.name}`, `Tugasan dalam ${currentFolder.name}`)
                    : pick('Tasks', 'Tugasan')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13px] text-zinc-400 dark:text-zinc-500"
                >
                  {unsettledTasksForScope.length}
                </Text>
              </View>

              {unsettledTasksForScope.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <Text className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-800 dark:text-zinc-200">
                    {settledTasksForScope.length > 0
                      ? pick('All tasks completed', 'Semua tugasan telah selesai')
                      : recurrenceFilter !== 'all'
                      ? pick('No tasks found', 'Tiada tugasan ditemui')
                      : pick('All tasks completed', 'Semua tugasan telah selesai')}
                  </Text>
                  {settledTasksForScope.length === 0 && recurrenceFilter !== 'all' ? (
                    <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                      {pick('Tap + to add a task.', 'Tekan + untuk tambah tugasan.')}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
                  {unsettledTasksForScope.map((task, idx) => {
                    const recurrenceLabel = getTaskRecurrenceLabel(task, isMs);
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
                                className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {task.title}
                              </Text>
                              <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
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
                                  className="text-[13px] text-zinc-400 dark:text-zinc-500 flex-1"
                                >
                                  {folderPath}
                                </Text>
                              </View>
                            ) : null}

                            {task.description ? (
                              <Text
                                numberOfLines={1}
                                className="text-[14px] mt-0.5 text-zinc-500 dark:text-zinc-400"
                              >
                                {task.description}
                              </Text>
                            ) : null}
                          </View>

                          {task.startTime ? (
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[13.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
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
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                    {pick('Completed', 'Selesai')}
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[13px] text-zinc-400 dark:text-zinc-500"
                  >
                    {settledTasksForScope.length}
                  </Text>
                </View>

                <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden opacity-75">
                  {settledTasksForScope.map((task, idx) => {
                    const recurrenceLabel = getTaskRecurrenceLabel(task, isMs);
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
                                className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium line-through text-zinc-400 dark:text-zinc-500"
                              >
                                {task.title}
                              </Text>
                              <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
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
                                  className="text-[13px] text-zinc-400 dark:text-zinc-500 flex-1"
                                >
                                  {folderPath}
                                </Text>
                              </View>
                            ) : null}

                            {task.description ? (
                              <Text
                                numberOfLines={1}
                                className="text-[14px] mt-0.5 text-zinc-400 dark:text-zinc-600"
                              >
                                {task.description}
                              </Text>
                            ) : null}
                          </View>

                          {task.startTime ? (
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[13.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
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
              <Text className="text-[16px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                {pick('No folders or tasks yet', 'Belum ada folder atau tugasan')}
              </Text>
              <Text className="text-[14px] text-zinc-500 dark:text-zinc-400 mt-1 text-center leading-5">
                {pick('Tap + to add a folder or task.', 'Tekan + untuk tambah folder atau tugasan.')}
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
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                      {pick('Tasks', 'Tugasan')}
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[13px] text-zinc-400 dark:text-zinc-500"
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
                      const recurrenceLabel = getTaskRecurrenceLabel(task, isMs);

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
                                  className={`text-[16px] md:text-[16.5px] lg:text-[17px] font-medium ${
                                    isDone
                                      ? 'line-through text-zinc-400 dark:text-zinc-500'
                                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                                  }`}
                                >
                                  {task.title}
                                </Text>

                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {recurrenceLabel}
                                  </Text>
                                </View>
                                {renderStreakBadge(task)}
                              </View>

                              {task.description ? (
                                <Text
                                  numberOfLines={1}
                                  className={`text-[14px] mt-0.5 ${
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
                                className="text-[13.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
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
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                    Subfolder
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[13px] text-zinc-400 dark:text-zinc-500"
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
                            className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1"
                          >
                            {folder.name}
                          </Text>
                        </View>

                        <View className="flex-row items-center gap-2 shrink-0">
                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-[13.5px] text-zinc-400 dark:text-zinc-500"
                          >
                            {counts.subfolderCount > 0
                              ? `${counts.subfolderCount} sub · `
                              : ''}
                            {counts.taskCount} {pick('tasks', 'tugasan')}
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
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {pick('Tasks', 'Tugasan')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13px] text-zinc-400 dark:text-zinc-500"
                >
                  {currentFolderTasks.length}
                </Text>
              </View>

              {currentFolderTasks.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <Text className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-800 dark:text-zinc-200">
                    {pick('No tasks in this folder yet', 'Belum ada tugasan dalam folder ini')}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    {pick('Tap + to add a task or subfolder.', 'Tekan + untuk tambah tugasan atau subfolder.')}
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
                    const recurrenceLabel = getTaskRecurrenceLabel(task, isMs);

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
                                className={`text-[16px] md:text-[16.5px] lg:text-[17px] font-medium ${
                                  isDone
                                    ? 'line-through text-zinc-400 dark:text-zinc-500'
                                    : 'text-zinc-900 dark:text-[#F4F4F5]'
                                }`}
                              >
                                {task.title}
                              </Text>

                              <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                                  {recurrenceLabel}
                                </Text>
                              </View>
                              {renderStreakBadge(task)}
                            </View>

                            {task.description ? (
                              <Text
                                numberOfLines={1}
                                className={`text-[14px] mt-0.5 ${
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
                              className="text-[13.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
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
                <Text className="text-[14px] font-semibold text-zinc-800 dark:text-zinc-100">
                  {currentFolder ? pick('Subfolder', 'Subfolder') : pick('New Folder', 'Folder Baharu')}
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
                <Text className="text-[14px] font-semibold text-zinc-800 dark:text-zinc-100">
                  {pick('New Task', 'Tugasan Baharu')}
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

      {/* Add / Edit Folder Modal */}
      <FormModal
        visible={folderModalVisible}
        title={
          editingFolderId
            ? pick('Edit Folder', 'Edit Folder')
            : currentFolder
            ? pick(`Subfolder in "${currentFolder.name}"`, `Subfolder dalam "${currentFolder.name}"`)
            : pick('New Folder', 'Folder Baharu')
        }
        onClose={() => setFolderModalVisible(false)}
        onSave={handleSaveFolder}
        onDelete={
          editingFolderId
            ? () =>
                setPendingDelete({
                  type: 'folder',
                  title: pick('Delete Folder & Contents?', 'Padam Folder & Kandungan?'),
                  message: pick(
                    `Folder "${folderName.trim() || 'this'}" along with all subfolders and tasks inside will be deleted. Are you sure?`,
                    `Folder "${folderName.trim() || 'ini'}" bersama semua subfolder dan tugasan di dalamnya akan dipadam. Anda pasti?`
                  ),
                })
            : undefined
        }
        deleteLabel={pick('Delete Folder', 'Padam Folder')}
        scrollable={false}
        hasUnsavedChanges={hasUnsavedFolderChanges}
      >
            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              {pick('Folder Name', 'Nama Folder')}
            </Text>
            <TextInput
              placeholderTextColor={colors.placeholder}
              value={folderName}
              onChangeText={setFolderName}
              placeholder={pick(
                'e.g. Home, Work, Kitchen, Project A',
                'cth. Rumah, Kerja, Dapur, Projek A'
              )}
              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-5"
            />
      </FormModal>

      {/* Add / Edit Task Modal */}
      <FormModal
        visible={taskModalVisible}
        title={
          editingTaskId
            ? pick('Edit Task', 'Edit Tugasan')
            : pick('New Task', 'Tugasan Baharu')
        }
        onClose={() => setTaskModalVisible(false)}
        onSave={handleSaveTask}
        onDelete={
          editingTaskId
            ? () =>
                setPendingDelete({
                  type: 'task',
                  title: pick('Delete Task?', 'Padam Tugasan?'),
                  message: pick(
                    `Task "${title.trim() || 'this'}" will be deleted. Are you sure?`,
                    `Tugasan "${title.trim() || 'ini'}" akan dipadam. Anda pasti?`
                  ),
                })
            : undefined
        }
        deleteLabel={pick('Delete Task', 'Padam Tugasan')}
        hasUnsavedChanges={hasUnsavedTaskChanges}
      >
            {/* Frequency Segmented Tabs at the very top */}
            <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428] mb-4">
              {recurrenceOptions.map((opt) => {
                const active = recurrence === opt.value;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => setRecurrence(opt.value)}
                    className={`flex-1 py-2 px-1.5 rounded-lg items-center justify-center ${
                      active
                        ? 'bg-white dark:bg-[#222227] border border-zinc-200/80 dark:border-[#2E2E36]'
                        : ''
                    }`}
                  >
                    <Text
                      numberOfLines={1}
                      className={`text-[13.5px] font-semibold ${
                        active
                          ? 'text-zinc-900 dark:text-[#F4F4F5]'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              {pick('Task Name', 'Nama Tugasan')}
            </Text>
            <TextInput
              placeholderTextColor={colors.placeholder}
              value={title}
              onChangeText={setTitle}
              placeholder={pick(
                'e.g. Clean Kitchen / Review Invoices',
                'cth. Kemas Dapur / Semak Invois'
              )}
              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
            />

            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              {pick('Description (Optional)', 'Penerangan (Pilihan)')}
            </Text>
            <TextInput
              placeholderTextColor={colors.placeholder}
              value={description}
              onChangeText={setDescription}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              placeholder={pick(
                'Add notes or task details...',
                'Tambah nota atau butiran tugasan...'
              )}
              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3.5 min-h-[68px]"
            />

            {recurrence === 'weekly' ? (
              <View className="mb-3.5">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  {pick('Select Days', 'Pilih Hari')}
                </Text>
                <View className="flex-row gap-1.5 flex-wrap">
                  {weekdayOptions.map((day) => {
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
                          className={`text-[14px] font-medium ${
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
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                    {pick('Select Days of Month', 'Pilih Tarikh Bulanan')}
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[13px] text-zinc-400 dark:text-zinc-500"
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
                          className={`text-[14px] font-medium ${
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
                  label={pick('Start Time', 'Masa Mula')}
                  value={startTime}
                  onChange={setStartTime}
                  placeholder={pick('Select start time', 'Pilih masa mula')}
                />
              </View>

              <View className="flex-1">
                <TimePickerField
                  label={pick('End Time', 'Masa Tamat')}
                  value={endTime}
                  onChange={setEndTime}
                  placeholder={pick('Select end time', 'Pilih masa tamat')}
                />
              </View>
            </View>

            {editingTaskId && recurrence === 'daily' ? (
              <DailyTaskHeatmap
                taskId={editingTaskId}
                completions={allCompletions}
              />
            ) : null}
      </FormModal>

      {/* Frequency Filter Modal */}
      <FormModal
        visible={frequencyFilterModalVisible}
        title={pick('Frequency', 'Kekerapan')}
        onClose={() => setFrequencyFilterModalVisible(false)}
      >
        <View className="gap-2 pb-2">
          {recurrenceOptions.map((opt) => {
            const isSelected = recurrenceFilter === opt.value;
            const count = recurrenceCounts[opt.value] ?? 0;
            return (
              <Pressable
                key={opt.value}
                onPress={() => {
                  setRecurrenceFilter((prev) =>
                    prev === opt.value ? 'all' : opt.value
                  );
                  setFrequencyFilterModalVisible(false);
                }}
                className={`px-3.5 py-3 rounded-xl border flex-row items-center justify-between ${
                  isSelected
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                    : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200/80 dark:border-[#242428]'
                }`}
              >
                <Text
                  className={`text-[15px] ${
                    isSelected
                      ? 'font-semibold text-white dark:text-[#0A0A0B]'
                      : 'font-medium text-zinc-900 dark:text-[#F4F4F5]'
                  }`}
                >
                  {opt.label}
                </Text>
                <View className="flex-row items-center gap-2">
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className={`text-[13px] font-medium ${
                      isSelected
                        ? 'text-zinc-300 dark:text-zinc-600'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {count}
                  </Text>
                  {isSelected ? (
                    <Check
                      size={15}
                      color={isDark ? '#0A0A0B' : '#FFFFFF'}
                      strokeWidth={2.5}
                    />
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </FormModal>

      <ConfirmDeleteModal
        visible={Boolean(pendingDelete)}
        title={pendingDelete?.title ?? pick('Confirm Delete', 'Sahkan Padam')}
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
        </Animated.View>
      </View>
    </SafeAreaView>
  );
}
