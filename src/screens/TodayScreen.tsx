import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Flame,
  Folder,
  Funnel,
  Inbox,
  Repeat,
} from 'lucide-react-native';
import { DailyTaskHeatmap } from '../components/DailyTaskHeatmap';
import { FormModal } from '../components/FormModal';
import { getLeftDrawerWidth } from '../components/LeftSideDrawer';
import { ProgressRing } from '../components/ProgressRing';
import { SyncStatusHeader } from '../components/SyncStatusHeader';
import { useScreenRefresh } from '../hooks/useScreenRefresh';
import { useAppStore } from '../store/useAppStore';
import type { RecurrenceType, Task, TaskFolder } from '../types/models';
import { triggerAllTasksCompletedFeedback } from '../utils/celebrationFeedback';
import {
  calculateDailyStreak,
  daysUntilDate,
  formatCurrency,
  formatDaysOfWeek,
  formatDisplayDate,
  formatMonthlyDays,
  getNextBillingDateForSub,
  getSubscriptionCycleKey,
  isTaskScheduledForDate,
} from '../utils/formatters';
import { getLocalDateString } from '../utils/id';
import { useLanguage } from '../i18n/useLanguage';
import { useModalBackdropStore } from '../theme/useModalBackdrop';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

function getRecurrenceShortLabel(type: RecurrenceType, isMs: boolean): string {
  switch (type) {
    case 'daily':
      return isMs ? 'Harian' : 'Daily';
    case 'weekly':
      return isMs ? 'Mingguan' : 'Weekly';
    case 'biweekly':
      return isMs ? 'Dwimingguan' : 'Biweekly';
    case 'monthly':
      return isMs ? 'Bulanan' : 'Monthly';
    case 'once':
    default:
      return isMs ? 'Sekali' : 'Once';
  }
}

const UNASSIGNED_FOLDER_KEY = '__unassigned__';

interface FolderFilterNode {
  folder: TaskFolder;
  depth: number;
  totalCount: number;
  children: FolderFilterNode[];
}

function getTaskRecurrenceDetail(task: Task, isMs: boolean): string {
  if (task.recurrenceType === 'daily') {
    return isMs ? 'Harian (Setiap hari)' : 'Daily (Every day)';
  }
  if (task.recurrenceType === 'weekly') {
    return `${isMs ? 'Mingguan' : 'Weekly'} · ${formatDaysOfWeek(task.daysOfWeek)}`;
  }
  if (task.recurrenceType === 'biweekly') {
    return `${isMs ? 'Dwimingguan' : 'Biweekly'} · ${formatDaysOfWeek(task.daysOfWeek)}`;
  }
  if (task.recurrenceType === 'monthly') {
    return `${isMs ? 'Bulanan' : 'Monthly'} · ${formatMonthlyDays(task.daysOfWeek)}`;
  }
  return isMs ? 'Sekali' : 'Once';
}

export function TodayScreen() {
  const { isMs, pick } = useLanguage();
  const { isDark, colors } = useThemeColors();
  const { isDesktop, progressRingSize, iconMd } = useResponsive();
  const navigation = useNavigation<any>();
  const [selectedFolderTab, setSelectedFolderTab] = useState<string>('all');
  const [folderFilterModalVisible, setFolderFilterModalVisible] = useState(false);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(
    () => new Set()
  );
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const {
    scrollViewRef,
    isRefreshing,
    pullProgress,
    handleRefresh,
    onScroll,
    webPullHandlers,
  } = useScreenRefresh('Today');
  const tasks = useAppStore((s) => s.tasks);
  const taskFolders = useAppStore((s) => s.taskFolders);
  const todayCompletions = useAppStore((s) => s.todayCompletions);
  const allCompletions = useAppStore((s) => s.allCompletions);
  const subscriptions = useAppStore((s) => s.subscriptions);
  const debts = useAppStore((s) => s.debts);
  const toggleTaskDoneToday = useAppStore((s) => s.toggleTaskDoneToday);
  const toggleDebtSettled = useAppStore((s) => s.toggleDebtSettled);

  const todayTasks = useMemo(
    () =>
      tasks
        .filter((t) => isTaskScheduledForDate(t))
        .slice()
        .sort((a, b) => (a.startTime ?? '99:99').localeCompare(b.startTime ?? '99:99')),
    [tasks]
  );

  const completedIds = useMemo(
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
  const completedCount = todayTasks.filter((t) => completedIds.has(t.id)).length;
  const progressRatio = todayTasks.length > 0 ? completedCount / todayTasks.length : 0;
  const progressPct = Math.round(progressRatio * 100);

  const handleToggleTask = (taskId: string) => {
    const wasDone = completedIds.has(taskId);
    const willCompleteAll =
      !wasDone && todayTasks.length > 0 && completedCount + 1 >= todayTasks.length;

    toggleTaskDoneToday(taskId);

    if (willCompleteAll) {
      triggerAllTasksCompletedFeedback();
    }
  };

  const folderMap = useMemo(() => {
    const map = new Map<string, TaskFolder>();
    for (const f of taskFolders) {
      map.set(f.id, f);
    }
    return map;
  }, [taskFolders]);

  const getFolderPath = (folderId: string): string => {
    const parts: string[] = [];
    const visited = new Set<string>();
    let curr: TaskFolder | undefined = folderMap.get(folderId);
    while (curr && !visited.has(curr.id)) {
      visited.add(curr.id);
      parts.unshift(curr.name);
      curr = curr.parentId ? folderMap.get(curr.parentId) : undefined;
    }
    return parts.join(' / ');
  };

  const selectedTask = useMemo(
    () => (selectedTaskId ? tasks.find((t) => t.id === selectedTaskId) ?? null : null),
    [tasks, selectedTaskId]
  );

  const groupedTasks = useMemo(() => {
    const getFolderSortKey = (folderId: string): string => {
      const keys: string[] = [];
      const visited = new Set<string>();
      let curr: TaskFolder | undefined = folderMap.get(folderId);
      while (curr && !visited.has(curr.id)) {
        visited.add(curr.id);
        keys.unshift(String(curr.sortOrder ?? 0).padStart(6, '0') + '_' + curr.name.toLowerCase());
        curr = curr.parentId ? folderMap.get(curr.parentId) : undefined;
      }
      return keys.join('/');
    };

    const buckets = new Map<string, Task[]>();
    for (const task of todayTasks) {
      if (completedIds.has(task.id)) {
        continue;
      }
      const key =
        task.folderId && folderMap.has(task.folderId)
          ? task.folderId
          : UNASSIGNED_FOLDER_KEY;
      const list = buckets.get(key) ?? [];
      list.push(task);
      buckets.set(key, list);
    }

    return Array.from(buckets.entries())
      .map(([key, items]) => {
        const isUnassigned = key === UNASSIGNED_FOLDER_KEY;
        return {
          key,
          label: isUnassigned ? pick('No Folder', 'Tanpa Folder') : getFolderPath(key),
          isUnassigned,
          sortKey: isUnassigned ? 'zzzzzz' : getFolderSortKey(key),
          items,
        };
      })
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  }, [todayTasks, completedIds, folderMap, isMs]);

  const folderChildrenMap = useMemo(() => {
    const map = new Map<string | null, TaskFolder[]>();
    for (const f of taskFolders) {
      const parentKey = f.parentId && folderMap.has(f.parentId) ? f.parentId : null;
      const list = map.get(parentKey) ?? [];
      list.push(f);
      map.set(parentKey, list);
    }
    for (const list of map.values()) {
      list.sort(
        (a, b) =>
          (a.sortOrder ?? 0) - (b.sortOrder ?? 0) ||
          a.name.localeCompare(b.name)
      );
    }
    return map;
  }, [taskFolders, folderMap]);

  const directCountByFolder = useMemo(() => {
    const counts = new Map<string, number>();
    for (const group of groupedTasks) {
      counts.set(group.key, group.items.length);
    }
    return counts;
  }, [groupedTasks]);

  const folderFilterTree = useMemo<FolderFilterNode[]>(() => {
    const buildNodes = (
      parentId: string | null,
      depth: number,
      visited: Set<string>
    ): FolderFilterNode[] => {
      const childrenFolders = folderChildrenMap.get(parentId) ?? [];
      const nodes: FolderFilterNode[] = [];
      for (const folder of childrenFolders) {
        if (visited.has(folder.id)) continue;
        const nextVisited = new Set(visited);
        nextVisited.add(folder.id);
        const childNodes = buildNodes(folder.id, depth + 1, nextVisited);
        const directCount = directCountByFolder.get(folder.id) ?? 0;
        const childrenCount = childNodes.reduce((sum, c) => sum + c.totalCount, 0);
        nodes.push({
          folder,
          depth,
          totalCount: directCount + childrenCount,
          children: childNodes,
        });
      }
      return nodes;
    };
    return buildNodes(null, 0, new Set());
  }, [folderChildrenMap, directCountByFolder]);

  const unassignedRemainingCount = directCountByFolder.get(UNASSIGNED_FOLDER_KEY) ?? 0;

  useEffect(() => {
    if (selectedFolderTab === 'all') return;
    if (selectedFolderTab === UNASSIGNED_FOLDER_KEY) {
      if (unassignedRemainingCount === 0) {
        setSelectedFolderTab('all');
      }
      return;
    }
    if (!folderMap.has(selectedFolderTab)) {
      setSelectedFolderTab('all');
    }
  }, [selectedFolderTab, folderMap, unassignedRemainingCount]);

  const visibleTaskGroups = useMemo(() => {
    if (selectedFolderTab === 'all') return groupedTasks;
    if (selectedFolderTab === UNASSIGNED_FOLDER_KEY) {
      return groupedTasks.filter((g) => g.key === UNASSIGNED_FOLDER_KEY);
    }
    const matchingFolderIds = new Set<string>();
    const collectDescendants = (folderId: string) => {
      if (matchingFolderIds.has(folderId)) return;
      matchingFolderIds.add(folderId);
      const children = folderChildrenMap.get(folderId) ?? [];
      for (const child of children) {
        collectDescendants(child.id);
      }
    };
    collectDescendants(selectedFolderTab);
    return groupedTasks.filter((g) => matchingFolderIds.has(g.key));
  }, [groupedTasks, selectedFolderTab, folderChildrenMap]);

  const totalRemainingTasks = useMemo(
    () => groupedTasks.reduce((sum, g) => sum + g.items.length, 0),
    [groupedTasks]
  );

  const visibleRemainingTasks = useMemo(
    () => visibleTaskGroups.reduce((sum, g) => sum + g.items.length, 0),
    [visibleTaskGroups]
  );

  const selectedFolderLabel = useMemo(() => {
    if (selectedFolderTab === 'all') return null;
    if (selectedFolderTab === UNASSIGNED_FOLDER_KEY) return pick('No Folder', 'Tanpa Folder');
    return folderMap.has(selectedFolderTab)
      ? getFolderPath(selectedFolderTab)
      : null;
  }, [selectedFolderTab, folderMap, isMs]);

  const toggleFolderExpand = (folderId: string) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  };

  const upcomingSubs = useMemo(() => {
    const todayIso = getLocalDateString();
    return subscriptions
      .map((sub) => ({
        sub,
        nextDueIso: getNextBillingDateForSub(sub, todayIso),
      }))
      .filter(
        (item): item is { sub: (typeof subscriptions)[number]; nextDueIso: string } => {
          if (!item.nextDueIso) return false;
          const cycleKey = getSubscriptionCycleKey(item.sub, todayIso);
          if (item.sub.paidCycles?.[cycleKey]) return false;
          const days = daysUntilDate(item.nextDueIso);
          return days >= 0 && days <= 3;
        }
      )
      .sort((a, b) => daysUntilDate(a.nextDueIso) - daysUntilDate(b.nextDueIso));
  }, [subscriptions]);

  // Debt settlement alerts: trigger starting 3 days before dueDate (including overdue until settled)
  const dueDebtAlerts = useMemo(
    () =>
      debts
        .filter((debt) => {
          if (debt.isSettled || !debt.dueDate) return false;
          const days = daysUntilDate(debt.dueDate);
          return days <= 3;
        })
        .sort((a, b) => daysUntilDate(a.dueDate!) - daysUntilDate(b.dueDate!)),
    [debts]
  );

  // Threads-style left drawer state + 1:1 finger-tracking swipe-right to open
  const isFocused = useIsFocused();
  const openSheetCount = useModalBackdropStore((s) => s.openCount);
  const [menuDrawerVisible, setMenuDrawerVisible] = useState(false);
  const [isDrawerDragging, setIsDrawerDragging] = useState(false);

  const drawerWidth = getLeftDrawerWidth();
  const drawerTranslateX = useRef(new Animated.Value(-drawerWidth)).current;

  const edgeSwipePanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, gs) =>
          !menuDrawerVisible &&
          openSheetCount === 0 &&
          gs.dx > 12 &&
          Math.abs(gs.dx) > Math.abs(gs.dy) * 1.4,
        onMoveShouldSetPanResponder: (_, gs) =>
          !menuDrawerVisible &&
          openSheetCount === 0 &&
          gs.dx > 12 &&
          Math.abs(gs.dx) > Math.abs(gs.dy) * 1.4,
        onPanResponderGrant: () => {
          setIsDrawerDragging(true);
        },
        onPanResponderMove: (_, gs) => {
          const nextX = Math.max(-drawerWidth, Math.min(0, -drawerWidth + gs.dx));
          drawerTranslateX.setValue(nextX);
        },
        onPanResponderRelease: (_, gs) => {
          if (gs.dx > drawerWidth * 0.25 || gs.vx > 0.35) {
            setMenuDrawerVisible(true);
            setIsDrawerDragging(false);
          } else {
            Animated.timing(drawerTranslateX, {
              toValue: -drawerWidth,
              duration: 180,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }).start(() => {
              setIsDrawerDragging(false);
            });
          }
        },
        onPanResponderTerminate: () => {
          Animated.timing(drawerTranslateX, {
            toValue: -drawerWidth,
            duration: 160,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start(() => {
            setIsDrawerDragging(false);
          });
        },
      }),
    [menuDrawerVisible, openSheetCount, drawerWidth, drawerTranslateX]
  );

  // Web: 1:1 pointer & touch drag-right-to-open attached directly to window
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    if (!isFocused || menuDrawerVisible || openSheetCount > 0) return;

    let tracking = false;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;

    const shouldIgnoreTarget = (target: EventTarget | null) => {
      const el = target as HTMLElement | null;
      if (!el || typeof el.closest !== 'function') return false;
      return Boolean(
        el.closest('input, textarea, select, [data-no-drawer-swipe="true"]')
      );
    };

    const onStart = (x: number, y: number, target: EventTarget | null) => {
      if (shouldIgnoreTarget(target)) return;
      tracking = true;
      dragging = false;
      startX = x;
      startY = y;
      lastDx = 0;
    };

    const onMove = (x: number, y: number) => {
      if (!tracking) return;
      const dx = x - startX;
      const dy = y - startY;
      if (!dragging) {
        if (Math.abs(dy) > 20 && Math.abs(dy) > Math.abs(dx)) {
          tracking = false;
          return;
        }
        if (dx > 8 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          dragging = true;
          setIsDrawerDragging(true);
        } else {
          return;
        }
      }
      lastDx = Math.max(0, Math.min(drawerWidth, dx));
      drawerTranslateX.setValue(-drawerWidth + lastDx);
    };

    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (!dragging) return;
      dragging = false;

      if (lastDx > drawerWidth * 0.25) {
        setMenuDrawerVisible(true);
        setIsDrawerDragging(false);
      } else {
        Animated.timing(drawerTranslateX, {
          toValue: -drawerWidth,
          duration: 180,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }).start(() => {
          setIsDrawerDragging(false);
        });
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      onStart(e.clientX, e.clientY, e.target);
    };
    const handlePointerMove = (e: PointerEvent) => {
      onMove(e.clientX, e.clientY);
    };
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      onStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
    };
    const handleTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      onMove(e.touches[0].clientX, e.touches[0].clientY);
    };

    window.addEventListener('pointerdown', handlePointerDown, { passive: true });
    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', onEnd, { passive: true });
    window.addEventListener('pointercancel', onEnd, { passive: true });
    window.addEventListener('touchstart', handleTouchStart, { passive: true });
    window.addEventListener('touchmove', handleTouchMove, { passive: true });
    window.addEventListener('touchend', onEnd, { passive: true });
    window.addEventListener('touchcancel', onEnd, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      window.removeEventListener('touchstart', handleTouchStart);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [isFocused, menuDrawerVisible, openSheetCount, drawerWidth, drawerTranslateX]);

  return (
    <SafeAreaView
      className="flex-1 bg-[#F7F7F8] dark:bg-[#0A0A0B]"
      edges={['top']}
      {...(Platform.OS !== 'web' ? edgeSwipePanResponder.panHandlers : {})}
    >
      <SyncStatusHeader
        title="@BolehBoss"
        fancyTitle
        showBackup
        drawerVisible={menuDrawerVisible}
        onDrawerVisibleChange={setMenuDrawerVisible}
        drawerTranslateX={drawerTranslateX}
        isDrawerDragging={isDrawerDragging}
        isRefreshing={isRefreshing}
        pullProgress={pullProgress}
      />

      <ScrollView
        ref={scrollViewRef}
        className="flex-1"
        nestedScrollEnabled
        bounces
        decelerationRate="normal"
        overScrollMode="always"
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        {...webPullHandlers}
        contentContainerClassName="px-4 md:px-6 pt-3.5 pb-24 gap-4"
        contentContainerStyle={{
          width: isDesktop ? '80%' : '100%',
          alignSelf: 'center',
        }}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.icon}
            colors={[colors.iconStrong]}
          />
        }
      >
        {/* 1. Progress Summary Card — Neutral Surface Card (#141416 on #0A0A0B) + Things 3 Pie Ring + 4px Bar */}
        <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-4 py-3.5">
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-row items-center gap-3 flex-1 min-w-0">
              <ProgressRing progress={progressRatio} size={progressRingSize} />

              <View className="flex-1 min-w-0">
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[18px] md:text-[20px] lg:text-[21px] font-semibold tracking-tight text-zinc-900 dark:text-[#F4F4F5]"
                >
                  {completedCount}
                  <Text className="text-zinc-400 dark:text-zinc-500">
                    {' '}
                    / {todayTasks.length}{' '}
                  </Text>
                  {pick('Tasks Done', 'Tugasan Selesai')}
                </Text>
              </View>
            </View>
          </View>

          {/* Sleek 4px Progress Bar */}
          <View className="mt-3 h-1 w-full rounded-full bg-zinc-100 dark:bg-[#242428] overflow-hidden">
            <View
              style={{ width: `${progressPct}%` }}
              className="h-full rounded-full bg-emerald-500"
            />
          </View>
        </View>

        {/* 2. Tugasan Belum Selesai — Grouped by Folder */}
        <View>
          <View className="flex-row items-center justify-between px-0.5 mb-2">
            <Text className="text-[14px] font-semibold text-zinc-900 dark:text-white">
              {pick('Tasks', 'Tugasan')}
            </Text>
            <Pressable
              onPress={() => navigation.navigate('Tasks')}
              className="flex-row items-center gap-0.5"
            >
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                {pick('Manage All', 'Urus Semua')}
              </Text>
              <ChevronRight size={13} color={colors.icon} />
            </Pressable>
          </View>

          {groupedTasks.length > 0 || taskFolders.length > 0 ? (
            <View className="flex-row items-center gap-1.5 pb-2.5">
              <Pressable
                onPress={() => setSelectedFolderTab('all')}
                className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 shrink-0 ${
                  selectedFolderTab === 'all'
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                    : 'bg-white dark:bg-[#141416] border-zinc-200/90 dark:border-[#242428]'
                }`}
              >
                <Text
                  className={`text-[14px] font-semibold ${
                    selectedFolderTab === 'all'
                      ? 'text-white dark:text-[#0A0A0B]'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {pick('All', 'Semua')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-[12.5px] ${
                    selectedFolderTab === 'all'
                      ? 'text-zinc-300 dark:text-zinc-600'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  {totalRemainingTasks}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setFolderFilterModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel={pick('Filter by folder', 'Tapis mengikut folder')}
                className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 flex-shrink min-w-0 ${
                  selectedFolderTab !== 'all'
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                    : 'bg-white dark:bg-[#141416] border-zinc-200/90 dark:border-[#242428]'
                }`}
              >
                <Funnel
                  size={13}
                  color={
                    selectedFolderTab !== 'all'
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.iconStrong
                  }
                  strokeWidth={2}
                />
                <Text
                  numberOfLines={1}
                  className={`text-[14px] font-semibold flex-shrink ${
                    selectedFolderTab !== 'all'
                      ? 'text-white dark:text-[#0A0A0B]'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {selectedFolderLabel ?? pick('Folder', 'Folder')}
                </Text>
                {selectedFolderTab !== 'all' ? (
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[12.5px] text-zinc-300 dark:text-zinc-600 shrink-0"
                  >
                    {visibleRemainingTasks}
                  </Text>
                ) : null}
                <ChevronDown
                  size={13}
                  color={
                    selectedFolderTab !== 'all'
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.icon
                  }
                  strokeWidth={2}
                />
              </Pressable>
            </View>
          ) : null}

          {visibleTaskGroups.length === 0 ? (
            <View className="bg-white dark:bg-[#141416] rounded-xl px-4 py-5 border border-zinc-200/90 dark:border-[#242428] items-center">
              <Text className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-700 dark:text-zinc-300">
                {selectedFolderTab !== 'all'
                  ? pick('No remaining tasks in this folder', 'Tiada baki tugasan dalam folder ini')
                  : todayTasks.length > 0
                  ? pick('All tasks completed for today', 'Semua tugasan hari ini telah selesai')
                  : pick('No tasks for today', 'Tiada tugasan untuk hari ini')}
              </Text>
              {selectedFolderTab === 'all' && todayTasks.length === 0 ? (
                <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                  {pick('Add tasks in the Tasks tab.', 'Tambah tugasan di tab Tugasan.')}
                </Text>
              ) : null}
            </View>
          ) : (
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
              <ScrollView
                nestedScrollEnabled
                showsVerticalScrollIndicator
                style={{ maxHeight: isDesktop ? 460 : 420 }}
              >
              {visibleTaskGroups.map((group, groupIdx) => {
                const GroupIcon = group.isUnassigned ? Inbox : Folder;
                const showGroupHeader =
                  selectedFolderTab === 'all' ||
                  visibleTaskGroups.length > 1 ||
                  group.key !== selectedFolderTab;

                return (
                  <View
                    key={group.key}
                    className={
                      groupIdx > 0
                        ? 'border-t border-black/5 dark:border-white/5'
                        : ''
                    }
                  >
                    {showGroupHeader ? (
                      <View className="px-4 py-2 bg-zinc-50/90 dark:bg-[#101012] border-b border-black/5 dark:border-white/5 flex-row items-center justify-between gap-2">
                        <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
                          <GroupIcon
                            size={13}
                            color={group.isUnassigned ? colors.icon : colors.iconStrong}
                            strokeWidth={2}
                          />
                          <Text
                            numberOfLines={1}
                            className="text-[13.5px] font-semibold text-zinc-600 dark:text-zinc-300 flex-1"
                          >
                            {group.label}
                          </Text>
                        </View>
                        <Text
                          style={{ fontVariant: ['tabular-nums'] }}
                          className="text-[12.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
                        >
                          {group.items.length}
                        </Text>
                      </View>
                    ) : null}

                    {group.items.map((task, idx) => {
                      const isDone = completedIds.has(task.id);
                      const streak =
                        task.recurrenceType === 'daily'
                          ? dailyStreakByTaskId.get(task.id) ?? 0
                          : 0;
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
                            onPress={() => handleToggleTask(task.id)}
                            hitSlop={8}
                            accessibilityRole="checkbox"
                            accessibilityState={{ checked: isDone }}
                            accessibilityLabel={pick(`Toggle ${task.title}`, `Tandakan ${task.title}`)}
                            className="pl-4 pr-3 py-3.5 justify-center"
                          >
                            <View
                              className={`w-[19px] h-[19px] rounded-[5px] border items-center justify-center shrink-0 ${
                                isDone
                                  ? 'bg-emerald-500 border-emerald-500'
                                  : 'border-zinc-300 dark:border-zinc-600'
                              }`}
                            >
                              {isDone ? (
                                <Check size={12} color="#FFFFFF" strokeWidth={2.6} />
                              ) : null}
                            </View>
                          </Pressable>

                          <Pressable
                            onPress={() => setSelectedTaskId(task.id)}
                            className="flex-1 py-3.5 pr-4 pl-0.5 flex-row items-center justify-between gap-3"
                          >
                            <View className="flex-1 min-w-0">
                              <View className="flex-row items-center gap-1.5 flex-wrap">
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
                                  <Text className="text-[11.5px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {getRecurrenceShortLabel(task.recurrenceType, isMs)}
                                  </Text>
                                </View>
                                {streak > 0 ? (
                                  <View className="flex-row items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-500/10 border border-orange-500/25">
                                    <Flame size={10} color="#F97316" strokeWidth={2.2} />
                                    <Text
                                      style={{ fontVariant: ['tabular-nums'] }}
                                      className="text-[12px] font-semibold text-orange-600 dark:text-orange-400"
                                    >
                                      {streak}{pick('d', 'h')}
                                    </Text>
                                  </View>
                                ) : null}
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
                );
              })}
              </ScrollView>
            </View>
          )}
        </View>

        {/* 3. Komitmen (3 Hari) — Hidden until there are upcoming bills */}
        {upcomingSubs.length > 0 ? (
          <View>
            <View className="flex-row items-center justify-between px-0.5 mb-2">
              <View className="flex-row items-center gap-2">
                <Text className="text-[14px] font-semibold text-zinc-900 dark:text-white">
                  {pick('Commitments', 'Komitmen')}
                </Text>
                <View className="px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-[#1C1C1F]">
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[12px] text-zinc-600 dark:text-zinc-400"
                  >
                    {upcomingSubs.length}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() =>
                  navigation.navigate('Finance', {
                    section: 'perbelanjaan',
                    tab: 'komitmen',
                  })
                }
                className="flex-row items-center gap-0.5"
              >
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {pick('View All', 'Lihat Semua')}
                </Text>
                <ChevronRight size={13} color={colors.icon} />
              </Pressable>
            </View>

            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
              <ScrollView
                nestedScrollEnabled
                showsVerticalScrollIndicator
                style={{ maxHeight: 240 }}
              >
              {upcomingSubs.map(({ sub, nextDueIso }, idx) => {
                const days = daysUntilDate(nextDueIso);
                const isToday = days === 0;
                const isSoon = days > 0 && days <= 2;

                return (
                  <Pressable
                    key={sub.id}
                    onPress={() =>
                      navigation.navigate('Finance', {
                        section: 'perbelanjaan',
                        tab: 'komitmen',
                      })
                    }
                    className={`py-3 px-4 flex-row items-center justify-between gap-3 ${
                      idx > 0
                        ? 'border-t border-black/5 dark:border-white/5'
                        : ''
                    }`}
                  >
                    <View className="flex-row items-center gap-3 flex-1 min-w-0 pr-2">
                      <View
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          isToday ? 'bg-red-500' : 'bg-amber-500'
                        }`}
                      />

                      <View className="flex-row items-center gap-2 flex-wrap flex-1 min-w-0">
                        <Text
                          numberOfLines={1}
                          className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                        >
                          {sub.serviceName}
                        </Text>
                      </View>
                    </View>

                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[15px] font-medium text-zinc-900 dark:text-[#F4F4F5] shrink-0"
                    >
                      {formatCurrency(sub.amount, sub.currency)}
                    </Text>
                  </Pressable>
                );
              })}
              </ScrollView>
            </View>
          </View>
        ) : null}

        {/* 3b. Hutang (3 Hari Sebelum Tarikh Jangka Bayar) — Hidden until there are due debts */}
        {dueDebtAlerts.length > 0 ? (
          <View>
            <View className="flex-row items-center justify-between px-0.5 mb-2">
              <View className="flex-row items-center gap-2">
                <Text className="text-[14px] font-semibold text-zinc-900 dark:text-white">
                  {pick('Debts', 'Hutang')}
                </Text>
                <View className="px-1.5 py-0.5 rounded bg-amber-500/15 dark:bg-amber-500/15">
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[12px] font-semibold text-amber-700 dark:text-amber-400"
                  >
                    {dueDebtAlerts.length}
                  </Text>
                </View>
              </View>

              <Pressable
                onPress={() =>
                  navigation.navigate('Finance', {
                    section: 'hutang',
                  })
                }
                className="flex-row items-center gap-0.5"
              >
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {pick('View All', 'Lihat Semua')}
                </Text>
                <ChevronRight size={13} color={colors.icon} />
              </Pressable>
            </View>

            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
              <ScrollView
                nestedScrollEnabled
                showsVerticalScrollIndicator
                style={{ maxHeight: 285 }}
              >
              {dueDebtAlerts.map((debt, idx) => {
                const days = daysUntilDate(debt.dueDate!);
                const isUrgent = days <= 0;
                const remaining = Math.max(0, debt.amount - debt.paidAmount);

                return (
                  <View
                    key={debt.id}
                    className={`flex-row items-center ${
                      idx > 0
                        ? 'border-t border-black/5 dark:border-white/5'
                        : ''
                    }`}
                  >
                    <Pressable
                      onPress={() => toggleDebtSettled(debt.id)}
                      hitSlop={8}
                      className="pl-4 pr-2.5 py-3 justify-center"
                    >
                      <View
                        className={`w-[17px] h-[17px] rounded-[5px] border items-center justify-center ${
                          isUrgent ? 'border-red-500' : 'border-amber-500'
                        }`}
                      />
                    </Pressable>

                    <Pressable
                      onPress={() =>
                        navigation.navigate('Finance', {
                          section: 'hutang',
                          debtTab: debt.debtType === 'given' ? 'memberi' : 'berhutang',
                        })
                      }
                      className="flex-1 py-3 pr-4 pl-0.5 flex-row items-center justify-between gap-3"
                    >
                      <View className="flex-1 min-w-0 pr-2">
                        <View className="flex-row items-center gap-2 flex-wrap">
                          <Text
                            numberOfLines={1}
                            className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                          >
                            {debt.personName}
                          </Text>

                          <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                            <Text className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                              {debt.debtType === 'given'
                                ? pick('Lent', 'Memberi')
                                : pick('Owed', 'Berhutang')}
                            </Text>
                          </View>
                        </View>

                        {debt.title ? (
                          <Text
                            numberOfLines={1}
                            className="text-[13.5px] text-zinc-500 dark:text-zinc-500 mt-0.5"
                          >
                            {debt.title}
                          </Text>
                        ) : null}
                      </View>

                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-[15px] font-medium text-zinc-900 dark:text-[#F4F4F5] shrink-0"
                      >
                        {formatCurrency(remaining, debt.currency)}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
              </ScrollView>
            </View>
          </View>
        ) : null}

        {/* 4. Notes Shortcut — Compact Neutral Row */}
        <Pressable
          onPress={() => navigation.navigate('Notes')}
          className="bg-white dark:bg-[#141416] rounded-xl py-3 px-4 border border-zinc-200/90 dark:border-[#242428] flex-row items-center justify-between gap-3"
        >
          <View className="flex-row items-center gap-3 flex-1 min-w-0">
            <View className="w-9 h-9 md:w-10 md:h-10 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30] items-center justify-center shrink-0">
              <BookOpen size={iconMd} color={colors.iconStrong} strokeWidth={1.8} />
            </View>
            <View className="flex-1 min-w-0">
              <Text className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]">
                {pick("Write Today's Note", 'Tulis Nota Hari Ini')}
              </Text>
            </View>
          </View>

          <View className="flex-row items-center gap-1 shrink-0">
            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
              {pick('Open', 'Buka')}
            </Text>
            <ArrowRight size={13} color={colors.icon} />
          </View>
        </Pressable>
      </ScrollView>

      {/* Filter Folder & Subfolder Modal */}
      <FormModal
        visible={folderFilterModalVisible}
        title={pick('Filter Folder', 'Tapis Folder')}
        onClose={() => setFolderFilterModalVisible(false)}
        fullHeight={false}
      >
        <View className="gap-3">
          {/* All Tasks */}
          <Pressable
            onPress={() => {
              setSelectedFolderTab('all');
              setFolderFilterModalVisible(false);
            }}
            className={`px-3.5 py-3 rounded-xl border flex-row items-center justify-between gap-3 ${
              selectedFolderTab === 'all'
                ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
            }`}
          >
            <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
              <Funnel
                size={15}
                color={
                  selectedFolderTab === 'all'
                    ? isDark
                      ? '#0A0A0B'
                      : '#FFFFFF'
                    : colors.iconStrong
                }
                strokeWidth={2}
              />
              <Text
                className={`text-[15px] font-semibold ${
                  selectedFolderTab === 'all'
                    ? 'text-white dark:text-[#0A0A0B]'
                    : 'text-zinc-900 dark:text-[#F4F4F5]'
                }`}
              >
                {pick('All Tasks', 'Semua Tugasan')}
              </Text>
            </View>
            <View className="flex-row items-center gap-2 shrink-0">
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className={`text-[13px] font-medium ${
                  selectedFolderTab === 'all'
                    ? 'text-zinc-300 dark:text-zinc-600'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {totalRemainingTasks}
              </Text>
              {selectedFolderTab === 'all' ? (
                <Check
                  size={15}
                  color={isDark ? '#0A0A0B' : '#FFFFFF'}
                  strokeWidth={2.5}
                />
              ) : null}
            </View>
          </Pressable>

          {/* Senarai Folder & Subfolder */}
          {folderFilterTree.length > 0 ? (
            <View>
              <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400 px-0.5 mb-2">
                {pick('Folders & Subfolders', 'Folder & Subfolder')}
              </Text>
              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl overflow-hidden">
                {(() => {
                  const rows: React.ReactNode[] = [];
                  const renderNode = (node: FolderFilterNode) => {
                    const isSelected = selectedFolderTab === node.folder.id;
                    const hasChildren = node.children.length > 0;
                    const isExpanded = expandedFolderIds.has(node.folder.id);
                    const isFirst = rows.length === 0;

                    rows.push(
                      <View
                        key={node.folder.id}
                        className={`flex-row items-center ${
                          !isFirst
                            ? 'border-t border-black/5 dark:border-white/5'
                            : ''
                        } ${
                          isSelected
                            ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                            : ''
                        }`}
                      >
                        <View
                          style={{ paddingLeft: 12 + node.depth * 20 }}
                          className="flex-row items-center flex-1 min-w-0"
                        >
                          {hasChildren ? (
                            <Pressable
                              onPress={() => toggleFolderExpand(node.folder.id)}
                              hitSlop={8}
                              accessibilityRole="button"
                              accessibilityLabel={
                                isExpanded
                                  ? pick(`Collapse ${node.folder.name}`, `Tutup ${node.folder.name}`)
                                  : pick(`Expand ${node.folder.name}`, `Buka ${node.folder.name}`)
                              }
                              className="p-1.5 mr-1 rounded-md justify-center items-center"
                            >
                              {isExpanded ? (
                                <ChevronDown
                                  size={14}
                                  color={
                                    isSelected
                                      ? isDark
                                        ? '#0A0A0B'
                                        : '#FFFFFF'
                                      : colors.icon
                                  }
                                  strokeWidth={2}
                                />
                              ) : (
                                <ChevronRight
                                  size={14}
                                  color={
                                    isSelected
                                      ? isDark
                                        ? '#0A0A0B'
                                        : '#FFFFFF'
                                      : colors.icon
                                  }
                                  strokeWidth={2}
                                />
                              )}
                            </Pressable>
                          ) : (
                            <View className="w-6 mr-1" />
                          )}

                          <Pressable
                            onPress={() => {
                              setSelectedFolderTab(node.folder.id);
                              setFolderFilterModalVisible(false);
                            }}
                            className="flex-1 py-3 pr-3.5 flex-row items-center justify-between gap-2.5 min-w-0"
                          >
                            <View className="flex-row items-center gap-2 flex-1 min-w-0">
                              <Folder
                                size={15}
                                color={
                                  isSelected
                                    ? isDark
                                      ? '#0A0A0B'
                                      : '#FFFFFF'
                                    : node.totalCount > 0
                                    ? colors.iconStrong
                                    : colors.icon
                                }
                                strokeWidth={1.9}
                              />
                              <Text
                                numberOfLines={1}
                                className={`text-[15px] flex-1 ${
                                  isSelected
                                    ? 'font-semibold text-white dark:text-[#0A0A0B]'
                                    : node.totalCount > 0
                                    ? 'font-medium text-zinc-900 dark:text-[#F4F4F5]'
                                    : 'font-normal text-zinc-400 dark:text-zinc-500'
                                }`}
                              >
                                {node.folder.name}
                              </Text>
                            </View>

                            <View className="flex-row items-center gap-2 shrink-0">
                              <Text
                                style={{ fontVariant: ['tabular-nums'] }}
                                className={`text-[13px] ${
                                  isSelected
                                    ? 'text-zinc-300 dark:text-zinc-600 font-medium'
                                    : node.totalCount > 0
                                    ? 'text-zinc-500 dark:text-zinc-400 font-medium'
                                    : 'text-zinc-400 dark:text-zinc-600'
                                }`}
                              >
                                {node.totalCount}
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
                        </View>
                      </View>
                    );

                    if (hasChildren && isExpanded) {
                      for (const child of node.children) {
                        renderNode(child);
                      }
                    }
                  };

                  for (const rootNode of folderFilterTree) {
                    renderNode(rootNode);
                  }
                  return rows;
                })()}
              </View>
            </View>
          ) : null}

          {/* Tanpa Folder */}
          {unassignedRemainingCount > 0 ? (
            <Pressable
              onPress={() => {
                setSelectedFolderTab(UNASSIGNED_FOLDER_KEY);
                setFolderFilterModalVisible(false);
              }}
              className={`px-3.5 py-3 rounded-xl border flex-row items-center justify-between gap-3 ${
                selectedFolderTab === UNASSIGNED_FOLDER_KEY
                  ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                  : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
              }`}
            >
              <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                <Inbox
                  size={15}
                  color={
                    selectedFolderTab === UNASSIGNED_FOLDER_KEY
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.icon
                  }
                  strokeWidth={2}
                />
                <Text
                  className={`text-[15px] font-medium ${
                    selectedFolderTab === UNASSIGNED_FOLDER_KEY
                      ? 'text-white dark:text-[#0A0A0B] font-semibold'
                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                  }`}
                >
                  {pick('No Folder', 'Tanpa Folder')}
                </Text>
              </View>
              <View className="flex-row items-center gap-2 shrink-0">
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-[13px] font-medium ${
                    selectedFolderTab === UNASSIGNED_FOLDER_KEY
                      ? 'text-zinc-300 dark:text-zinc-600'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  {unassignedRemainingCount}
                </Text>
                {selectedFolderTab === UNASSIGNED_FOLDER_KEY ? (
                  <Check
                    size={15}
                    color={isDark ? '#0A0A0B' : '#FFFFFF'}
                    strokeWidth={2.5}
                  />
                ) : null}
              </View>
            </Pressable>
          ) : null}
        </View>
      </FormModal>

      {/* Task Details Modal */}
      <FormModal
        visible={Boolean(selectedTask)}
        title={pick('Task Details', 'Butiran Tugasan')}
        onClose={() => setSelectedTaskId(null)}
      >
        {selectedTask ? (() => {
          const isDone = completedIds.has(selectedTask.id);
          const streak =
            selectedTask.recurrenceType === 'daily'
              ? dailyStreakByTaskId.get(selectedTask.id) ?? 0
              : 0;
          const folderLabel =
            selectedTask.folderId && folderMap.has(selectedTask.folderId)
              ? getFolderPath(selectedTask.folderId)
              : pick('No Folder', 'Tanpa Folder');
          const FolderIcon =
            selectedTask.folderId && folderMap.has(selectedTask.folderId)
              ? Folder
              : Inbox;

          return (
            <View className="gap-4">
              {/* Status & Badges */}
              <View className="flex-row items-center gap-2 flex-wrap">
                <View
                  className={`px-2.5 py-1 rounded-md border flex-row items-center gap-1.5 ${
                    isDone
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : 'bg-zinc-100 dark:bg-[#1C1C1F] border-zinc-200/80 dark:border-[#2A2A30]'
                  }`}
                >
                  <View
                    className={`w-1.5 h-1.5 rounded-full ${
                      isDone ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                  />
                  <Text
                    className={`text-[13px] font-semibold ${
                      isDone
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-zinc-600 dark:text-zinc-300'
                    }`}
                  >
                    {isDone
                      ? pick('Completed Today', 'Selesai Hari Ini')
                      : pick('Pending', 'Belum Selesai')}
                  </Text>
                </View>

                <View className="px-2.5 py-1 rounded-md bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30]">
                  <Text className="text-[13px] font-medium text-zinc-600 dark:text-zinc-300">
                    {getRecurrenceShortLabel(selectedTask.recurrenceType, isMs)}
                  </Text>
                </View>

                {streak > 0 ? (
                  <View className="flex-row items-center gap-1 px-2.5 py-1 rounded-md bg-orange-500/10 border border-orange-500/25">
                    <Flame size={12} color="#F97316" strokeWidth={2.2} />
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[13px] font-semibold text-orange-600 dark:text-orange-400"
                    >
                      {streak} {pick('days', 'hari')}
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Task Name */}
              <View>
                <Text className="text-[13.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  {pick('Task Name', 'Nama Tugasan')}
                </Text>
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3.5 py-3">
                  <Text className="text-[16px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                    {selectedTask.title}
                  </Text>
                </View>
              </View>

              {/* Description */}
              <View>
                <Text className="text-[13.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  {pick('Description', 'Penerangan')}
                </Text>
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3.5 py-3 min-h-[64px]">
                  <Text
                    className={`text-[15px] leading-6 ${
                      selectedTask.description
                        ? 'text-zinc-800 dark:text-zinc-200'
                        : 'text-zinc-400 dark:text-zinc-500 italic'
                    }`}
                  >
                    {selectedTask.description || pick('No description', 'Tiada penerangan')}
                  </Text>
                </View>
              </View>

              {/* Folder, Recurrence & Time Info */}
              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl overflow-hidden">
                <View className="px-3.5 py-3 flex-row items-center justify-between gap-3">
                  <View className="flex-row items-center gap-2 shrink-0">
                    <FolderIcon size={15} color={colors.icon} strokeWidth={1.8} />
                    <Text className="text-[14px] text-zinc-500 dark:text-zinc-400">
                      {pick('Folder', 'Folder')}
                    </Text>
                  </View>
                  <Text
                    numberOfLines={1}
                    className="text-[14.5px] font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1 text-right"
                  >
                    {folderLabel}
                  </Text>
                </View>

                <View className="px-3.5 py-3 border-t border-black/5 dark:border-white/5 flex-row items-center justify-between gap-3">
                  <View className="flex-row items-center gap-2 shrink-0">
                    <Repeat size={15} color={colors.icon} strokeWidth={1.8} />
                    <Text className="text-[14px] text-zinc-500 dark:text-zinc-400">
                      {pick('Frequency', 'Kekerapan')}
                    </Text>
                  </View>
                  <Text className="text-[14.5px] font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1 text-right">
                    {getTaskRecurrenceDetail(selectedTask, isMs)}
                  </Text>
                </View>

                <View className="px-3.5 py-3 border-t border-black/5 dark:border-white/5 flex-row items-center justify-between gap-3">
                  <View className="flex-row items-center gap-2 shrink-0">
                    <Clock size={15} color={colors.icon} strokeWidth={1.8} />
                    <Text className="text-[14px] text-zinc-500 dark:text-zinc-400">
                      {pick('Time', 'Masa')}
                    </Text>
                  </View>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className={`text-[14.5px] font-medium text-right ${
                      selectedTask.startTime
                        ? 'text-zinc-900 dark:text-[#F4F4F5]'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    {selectedTask.startTime
                      ? `${selectedTask.startTime}${
                          selectedTask.endTime ? ` – ${selectedTask.endTime}` : ''
                        }`
                      : pick('No time set', 'Tiada masa ditetapkan')}
                  </Text>
                </View>
              </View>

              {/* Daily Task Heatmap */}
              {selectedTask.recurrenceType === 'daily' ? (
                <DailyTaskHeatmap
                  taskId={selectedTask.id}
                  completions={allCompletions}
                />
              ) : null}

              {/* Action Button */}
              <Pressable
                onPress={() => {
                  const wasDone = completedIds.has(selectedTask.id);
                  handleToggleTask(selectedTask.id);
                  if (!wasDone) {
                    setSelectedTaskId(null);
                  }
                }}
                className={`rounded-lg py-3 flex-row items-center justify-center gap-2 ${
                  isDone
                    ? 'bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]'
                    : 'bg-zinc-900 dark:bg-[#F4F4F5]'
                }`}
              >
                <Check
                  size={16}
                  color={isDone ? colors.iconStrong : colors.background}
                  strokeWidth={2.4}
                />
                <Text
                  className={`font-semibold text-[15.5px] ${
                    isDone
                      ? 'text-zinc-800 dark:text-zinc-200'
                      : 'text-white dark:text-[#0A0A0B]'
                  }`}
                >
                  {isDone
                    ? pick('Mark as Pending', 'Tanda Belum Selesai')
                    : pick('Mark as Done', 'Tanda Selesai')}
                </Text>
              </Pressable>
            </View>
          );
        })() : null}
      </FormModal>
    </SafeAreaView>
  );
}
