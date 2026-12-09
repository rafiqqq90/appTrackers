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
  ChevronRight,
  Flame,
  Folder,
  Inbox,
} from 'lucide-react-native';
import { getLeftDrawerWidth } from '../components/LeftSideDrawer';
import { ProgressRing } from '../components/ProgressRing';
import { SyncStatusHeader } from '../components/SyncStatusHeader';
import { TaskCompleteCelebration } from '../components/TaskCompleteCelebration';
import { useScreenRefresh } from '../hooks/useScreenRefresh';
import { useAppStore } from '../store/useAppStore';
import type { RecurrenceType, Task, TaskFolder } from '../types/models';
import { triggerAllTasksCompletedFeedback } from '../utils/celebrationFeedback';
import {
  calculateDailyStreak,
  daysUntilDate,
  formatCurrency,
  formatDisplayDate,
  getNextBillingDateForSub,
  getSubscriptionCycleKey,
  isTaskScheduledForDate,
} from '../utils/formatters';
import { getLocalDateString } from '../utils/id';
import { useModalBackdropStore } from '../theme/useModalBackdrop';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

const RECURRENCE_SHORT_LABEL: Record<RecurrenceType, string> = {
  daily: 'Harian',
  weekly: 'Mingguan',
  biweekly: '2 Minggu',
  monthly: 'Bulanan',
  once: 'Sekali',
};

const UNASSIGNED_FOLDER_KEY = '__unassigned__';

export function TodayScreen() {
  const { colors } = useThemeColors();
  const { progressRingSize, iconMd } = useResponsive();
  const navigation = useNavigation<any>();
  const [selectedFolderTab, setSelectedFolderTab] = useState<string>('all');
  const [showCelebration, setShowCelebration] = useState(false);
  const {
    scrollViewRef,
    isRefreshing,
    pullProgress,
    handleRefresh,
    onScroll,
    webPullHandlers,
  } = useScreenRefresh('Hari Ini');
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
      setShowCelebration(true);
    }
  };

  const groupedTasks = useMemo(() => {
    const folderMap = new Map<string, TaskFolder>();
    for (const f of taskFolders) {
      folderMap.set(f.id, f);
    }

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
          label: isUnassigned ? 'Tanpa Folder' : getFolderPath(key),
          isUnassigned,
          sortKey: isUnassigned ? 'zzzzzz' : getFolderSortKey(key),
          items,
        };
      })
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
  }, [todayTasks, completedIds, taskFolders]);

  useEffect(() => {
    if (
      selectedFolderTab !== 'all' &&
      !groupedTasks.some((g) => g.key === selectedFolderTab)
    ) {
      setSelectedFolderTab('all');
    }
  }, [groupedTasks, selectedFolderTab]);

  const visibleTaskGroups = useMemo(() => {
    if (selectedFolderTab === 'all') return groupedTasks;
    return groupedTasks.filter((g) => g.key === selectedFolderTab);
  }, [groupedTasks, selectedFolderTab]);

  const totalRemainingTasks = useMemo(
    () => groupedTasks.reduce((sum, g) => sum + g.items.length, 0),
    [groupedTasks]
  );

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
        contentContainerClassName="px-4 md:px-6 pt-3.5 pb-24 gap-4 w-full"
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.icon}
            colors={[colors.iconStrong]}
          />
        }
      >
        {/* 1. Fokus Harian — Neutral Surface Card (#141416 on #0A0A0B) + Things 3 Pie Ring + 4px Bar */}
        <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-4 py-3.5">
          <View className="flex-row items-center justify-between gap-3">
            <View className="flex-row items-center gap-3 flex-1 min-w-0">
              <ProgressRing progress={progressRatio} size={progressRingSize} />

              <View className="flex-1 min-w-0">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  Fokus Harian
                </Text>

                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[18px] md:text-[20px] lg:text-[21px] font-semibold tracking-tight text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
                >
                  {completedCount}
                  <Text className="text-zinc-400 dark:text-zinc-500">
                    {' '}
                    / {todayTasks.length}{' '}
                  </Text>
                  Tugasan Siap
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
              Tugasan
            </Text>
            <Pressable
              onPress={() => navigation.navigate('Tugasan')}
              className="flex-row items-center gap-0.5"
            >
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                Urus Semua
              </Text>
              <ChevronRight size={13} color={colors.icon} />
            </Pressable>
          </View>

          {groupedTasks.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-1.5 pb-2.5"
            >
              <Pressable
                onPress={() => setSelectedFolderTab('all')}
                className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 ${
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
                  Semua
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

              {groupedTasks.map((group) => {
                const active = selectedFolderTab === group.key;
                const TabIcon = group.isUnassigned ? Inbox : Folder;
                return (
                  <Pressable
                    key={group.key}
                    onPress={() => setSelectedFolderTab(group.key)}
                    className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 ${
                      active
                        ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                        : 'bg-white dark:bg-[#141416] border-zinc-200/90 dark:border-[#242428]'
                    }`}
                  >
                    <TabIcon
                      size={12}
                      color={active ? '#0A0A0B' : colors.icon}
                      strokeWidth={2}
                    />
                    <Text
                      numberOfLines={1}
                      className={`text-[14px] font-semibold ${
                        active
                          ? 'text-white dark:text-[#0A0A0B]'
                          : 'text-zinc-600 dark:text-zinc-400'
                      }`}
                    >
                      {group.label}
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className={`text-[12.5px] ${
                        active
                          ? 'text-zinc-300 dark:text-zinc-600'
                          : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    >
                      {group.items.length}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {groupedTasks.length === 0 ? (
            <View className="bg-white dark:bg-[#141416] rounded-xl px-4 py-5 border border-zinc-200/90 dark:border-[#242428] items-center">
              <Text className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-700 dark:text-zinc-300">
                {todayTasks.length > 0
                  ? 'Semua tugasan hari ini selesai'
                  : 'Tiada tugasan hari ini'}
              </Text>
              {todayTasks.length === 0 ? (
                <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                  Tambah di tab Tugasan.
                </Text>
              ) : null}
            </View>
          ) : (
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
              <ScrollView
                nestedScrollEnabled
                showsVerticalScrollIndicator
                style={{ maxHeight: 320 }}
              >
              {visibleTaskGroups.map((group, groupIdx) => {
                const GroupIcon = group.isUnassigned ? Inbox : Folder;

                return (
                  <View
                    key={group.key}
                    className={
                      groupIdx > 0
                        ? 'border-t border-black/5 dark:border-white/5'
                        : ''
                    }
                  >
                    {selectedFolderTab === 'all' ? (
                      <View className="px-4 py-1.5 bg-zinc-50/90 dark:bg-[#101012] border-b border-black/5 dark:border-white/5 flex-row items-center justify-between gap-2">
                        <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
                          <GroupIcon
                            size={12}
                            color={group.isUnassigned ? colors.icon : colors.iconStrong}
                            strokeWidth={2}
                          />
                          <Text
                            numberOfLines={1}
                            className="text-[13px] font-semibold text-zinc-600 dark:text-zinc-300 flex-1"
                          >
                            {group.label}
                          </Text>
                        </View>
                        <Text
                          style={{ fontVariant: ['tabular-nums'] }}
                          className="text-[12px] text-zinc-400 dark:text-zinc-500 shrink-0"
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
                        <Pressable
                          key={task.id}
                          onPress={() => handleToggleTask(task.id)}
                          className={`py-3 px-4 flex-row items-center justify-between gap-3 ${
                            idx > 0
                              ? 'border-t border-black/5 dark:border-white/5'
                              : ''
                          }`}
                        >
                          <View className="flex-row items-center gap-3 flex-1 min-w-0">
                            <View
                              className={`w-[17px] h-[17px] rounded-[5px] border items-center justify-center shrink-0 ${
                                isDone
                                  ? 'bg-emerald-500 border-emerald-500'
                                  : 'border-zinc-300 dark:border-zinc-600'
                              }`}
                            >
                              {isDone ? (
                                <Check size={11} color="#FFFFFF" strokeWidth={2.6} />
                              ) : null}
                            </View>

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
                                    {RECURRENCE_SHORT_LABEL[task.recurrenceType]}
                                  </Text>
                                </View>
                                {streak > 0 ? (
                                  <View className="flex-row items-center gap-0.5 px-1.5 py-0.5 rounded bg-orange-500/10 border border-orange-500/25">
                                    <Flame size={10} color="#F97316" strokeWidth={2.2} />
                                    <Text
                                      style={{ fontVariant: ['tabular-nums'] }}
                                      className="text-[12px] font-semibold text-orange-600 dark:text-orange-400"
                                    >
                                      {streak}h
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
                  Komitmen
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
                  navigation.navigate('Kewangan', {
                    section: 'perbelanjaan',
                    tab: 'komitmen',
                  })
                }
                className="flex-row items-center gap-0.5"
              >
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  Lihat Semua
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
                      navigation.navigate('Kewangan', {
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
                  Hutang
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
                  navigation.navigate('Kewangan', {
                    section: 'hutang',
                  })
                }
                className="flex-row items-center gap-0.5"
              >
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  Lihat Semua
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
                        navigation.navigate('Kewangan', {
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
                              {debt.debtType === 'given' ? 'Memberi Hutang' : 'Berhutang'}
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

        {/* 4. Pintasan Diari — Compact Neutral Row */}
        <Pressable
          onPress={() => navigation.navigate('Diari')}
          className="bg-white dark:bg-[#141416] rounded-xl py-3 px-4 border border-zinc-200/90 dark:border-[#242428] flex-row items-center justify-between gap-3"
        >
          <View className="flex-row items-center gap-3 flex-1 min-w-0">
            <View className="w-9 h-9 md:w-10 md:h-10 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30] items-center justify-center shrink-0">
              <BookOpen size={iconMd} color={colors.iconStrong} strokeWidth={1.8} />
            </View>
            <View className="flex-1 min-w-0">
              <Text className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]">
                Tulis Diari Hari Ini
              </Text>
            </View>
          </View>

          <View className="flex-row items-center gap-1 shrink-0">
            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
              Buka
            </Text>
            <ArrowRight size={13} color={colors.icon} />
          </View>
        </Pressable>
      </ScrollView>

      <TaskCompleteCelebration
        visible={showCelebration}
        onFinish={() => setShowCelebration(false)}
      />
    </SafeAreaView>
  );
}
