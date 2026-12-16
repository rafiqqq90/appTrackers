import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  PanResponder,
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
  Archive,
  ArchiveX,
  BookOpen,
  Calendar,
  Check,
  Ellipsis,
  GripVertical,
  Pin,
  PinOff,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react-native';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { FormModal } from '../components/FormModal';
import { LeftSideDrawer } from '../components/LeftSideDrawer';
import { SyncStatusHeader } from '../components/SyncStatusHeader';
import { PullRefreshSpacer } from '../components/PullRefreshSpacer';
import { useScreenRefresh } from '../hooks/useScreenRefresh';
import { useAppStore } from '../store/useAppStore';
import type { DiaryEntry } from '../types/models';
import { formatDisplayDate } from '../utils/formatters';
import { getLocalDateString } from '../utils/id';
import { useLanguage } from '../i18n/useLanguage';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

const PIN_TAG = 'pinned';
const ARCHIVE_TAG = 'archived';
const LABEL_PREFIX = 'label:';
const ORDER_PREFIX = 'order:';
const DEFAULT_NOTE_LABELS = ['Personal', 'Work', 'Idea', 'Important'];
const PIN_ACTION_WIDTH = 72;
const BOTH_ACTIONS_WIDTH = 144;

function isNotePinned(entry: DiaryEntry): boolean {
  return Array.isArray(entry.tags) && entry.tags.includes(PIN_TAG);
}

function isNoteArchived(entry: DiaryEntry): boolean {
  return Array.isArray(entry.tags) && entry.tags.includes(ARCHIVE_TAG);
}

function getNoteLabels(entry: DiaryEntry): string[] {
  if (!Array.isArray(entry.tags)) return [];
  return entry.tags
    .filter((t) => t.startsWith(LABEL_PREFIX))
    .map((t) => t.slice(LABEL_PREFIX.length))
    .filter(Boolean);
}

function getNoteOrder(entry: DiaryEntry): number | null {
  if (!Array.isArray(entry.tags)) return null;
  const tag = entry.tags.find((t) => t.startsWith(ORDER_PREFIX));
  if (!tag) return null;
  const parsed = Number.parseInt(tag.slice(ORDER_PREFIX.length), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function withNoteOrder(tags: string[], order: number): string[] {
  const cleaned = tags.filter((t) => !t.startsWith(ORDER_PREFIX));
  return [...cleaned, `${ORDER_PREFIX}${order}`];
}

function moveArrayItem<T>(arr: T[], from: number, to: number): T[] {
  if (from === to) return arr;
  const copy = arr.slice();
  const [picked] = copy.splice(from, 1);
  copy.splice(to, 0, picked);
  return copy;
}

interface SwipeableNoteRowProps {
  entry: DiaryEntry;
  isPinned: boolean;
  labels: string[];
  showTopBorder: boolean;
  showDateMeta?: boolean;
  canDrag: boolean;
  isDragging: boolean;
  dragTranslateY?: Animated.Value;
  onMeasureHeight?: (id: string, height: number) => void;
  onDragHandleWebDown?: (e: any, id: string) => void;
  dragHandlePanHandlers?: any;
  isOpen: boolean;
  onSwipeOpen: (id: string) => void;
  onSwipeClose: (id: string) => void;
  onPress: () => void;
  onTogglePin: () => void;
  onOpenMore: () => void;
}

function SwipeableNoteRow({
  entry,
  isPinned,
  labels,
  showTopBorder,
  showDateMeta = false,
  canDrag,
  isDragging,
  dragTranslateY,
  onMeasureHeight,
  onDragHandleWebDown,
  dragHandlePanHandlers,
  isOpen,
  onSwipeOpen,
  onSwipeClose,
  onPress,
  onTogglePin,
  onOpenMore,
}: SwipeableNoteRowProps) {
  const { pick } = useLanguage();
  const { colors } = useThemeColors();
  const translateX = useRef(new Animated.Value(0)).current;
  const currentOffsetRef = useRef(0);
  const didDragRef = useRef(false);
  const [revealStage, setRevealStage] = useState<0 | 1 | 2>(0);

  const pinOpacity = translateX.interpolate({
    inputRange: [-36, -6, 0],
    outputRange: [1, 0.25, 0],
    extrapolate: 'clamp',
  });

  const pinScale = translateX.interpolate({
    inputRange: [-72, -16, 0],
    outputRange: [1, 0.88, 0.8],
    extrapolate: 'clamp',
  });

  const deleteOpacity = translateX.interpolate({
    inputRange: [-114, -80, -72, 0],
    outputRange: [1, 0.2, 0, 0],
    extrapolate: 'clamp',
  });

  const deleteScale = translateX.interpolate({
    inputRange: [-144, -84, -72, 0],
    outputRange: [1, 0.88, 0.8, 0.8],
    extrapolate: 'clamp',
  });

  const snapTo = (target: number) => {
    currentOffsetRef.current = target;
    setRevealStage(
      target <= -BOTH_ACTIONS_WIDTH ? 2 : target <= -PIN_ACTION_WIDTH ? 1 : 0
    );
    Animated.spring(translateX, {
      toValue: target,
      damping: 22,
      stiffness: 240,
      useNativeDriver: true,
    }).start();
    if (target < 0) {
      onSwipeOpen(entry.id);
    } else {
      onSwipeClose(entry.id);
    }
  };

  useEffect(() => {
    if (!isOpen && currentOffsetRef.current !== 0) {
      currentOffsetRef.current = 0;
      setRevealStage(0);
      Animated.spring(translateX, {
        toValue: 0,
        damping: 22,
        stiffness: 240,
        useNativeDriver: true,
      }).start();
    }
  }, [isOpen, translateX]);

  const clampDrag = (rawX: number) => {
    if (rawX > 0) return 0;
    if (rawX < -BOTH_ACTIONS_WIDTH) {
      const overflow = -rawX - BOTH_ACTIONS_WIDTH;
      return -(BOTH_ACTIONS_WIDTH + Math.min(20, overflow * 0.25));
    }
    return rawX;
  };

  const settleSwipe = (finalX: number, vx: number) => {
    const draggedLeft = -finalX;
    if (draggedLeft >= 108 || (vx < -0.55 && draggedLeft >= 68)) {
      snapTo(-BOTH_ACTIONS_WIDTH);
    } else if (draggedLeft >= 34 || (vx < -0.35 && draggedLeft >= 20)) {
      snapTo(-PIN_ACTION_WIDTH);
    } else {
      snapTo(0);
    }
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Platform.OS !== 'web' &&
        Math.abs(gs.dx) > 8 &&
        Math.abs(gs.dx) > Math.abs(gs.dy) * 1.25 &&
        (gs.dx < 0 || currentOffsetRef.current < 0),
      onPanResponderGrant: () => {
        didDragRef.current = true;
      },
      onPanResponderMove: (_evt, gs) => {
        const nextX = clampDrag(currentOffsetRef.current + gs.dx);
        translateX.setValue(nextX);
      },
      onPanResponderRelease: (_evt, gs) => {
        const finalX = clampDrag(currentOffsetRef.current + gs.dx);
        settleSwipe(finalX, gs.vx);
        setTimeout(() => {
          didDragRef.current = false;
        }, 50);
      },
      onPanResponderTerminate: () => {
        settleSwipe(currentOffsetRef.current, 0);
        didDragRef.current = false;
      },
    })
  ).current;

  const handleWebPointerDown = (e: any) => {
    if (Platform.OS !== 'web') return;
    if (typeof e.button === 'number' && e.button !== 0) return;
    if (e.target?.closest?.('[data-drag-handle="true"]')) return;

    const startX = e.clientX ?? e.nativeEvent?.pageX ?? 0;
    const startY = e.clientY ?? e.nativeEvent?.pageY ?? 0;
    const startOffset = currentOffsetRef.current;
    let tracking = true;
    let horizontalLocked = false;
    let lastX = startX;
    let lastTime = Date.now();
    let vx = 0;

    const onMove = (ev: PointerEvent) => {
      if (!tracking) return;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;

      if (!horizontalLocked) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
          tracking = false;
          return;
        }
        if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          if (dx < 0 || startOffset < 0) {
            horizontalLocked = true;
            didDragRef.current = true;
          } else {
            tracking = false;
            return;
          }
        } else {
          return;
        }
      }

      ev.preventDefault();
      const now = Date.now();
      const dt = Math.max(1, now - lastTime);
      vx = (ev.clientX - lastX) / dt;
      lastX = ev.clientX;
      lastTime = now;

      const nextX = clampDrag(startOffset + dx);
      translateX.setValue(nextX);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };

    const onUp = (ev: PointerEvent) => {
      cleanup();
      if (!horizontalLocked) return;
      const finalX = clampDrag(startOffset + (ev.clientX - startX));
      settleSwipe(finalX, vx);
      setTimeout(() => {
        didDragRef.current = false;
      }, 60);
    };

    const onCancel = () => {
      cleanup();
      if (!horizontalLocked) return;
      settleSwipe(startOffset, 0);
      didDragRef.current = false;
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const webSwipeProps: any =
    Platform.OS === 'web' ? { onPointerDown: handleWebPointerDown } : {};

  return (
    <Animated.View
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (h > 0) onMeasureHeight?.(entry.id, h);
      }}
      style={[
        {
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 16,
          borderWidth: 1,
          borderColor: isDragging ? colors.iconStrong : colors.border,
          backgroundColor: colors.card,
          zIndex: isDragging ? 50 : 1,
          elevation: isDragging ? 8 : 0,
        },
        isDragging && dragTranslateY
          ? {
              transform: [{ translateY: dragTranslateY }, { scale: 1.015 }],
              shadowColor: '#000',
              shadowOpacity: 0.24,
              shadowRadius: 12,
              shadowOffset: { width: 0, height: 6 },
            }
          : undefined,
      ]}
      className={`rounded-2xl border bg-white dark:bg-[#141416] ${
        isDragging
          ? 'border-zinc-400 dark:border-zinc-500'
          : 'border-zinc-200/90 dark:border-[#242428]'
      }`}
    >
      {/* Revealed Right Actions: hidden by default; Pin reveals first on short swipe, Delete reveals on deeper swipe */}
      <View
        pointerEvents={revealStage > 0 ? 'box-none' : 'none'}
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          right: 0,
          width: BOTH_ACTIONS_WIDTH,
          flexDirection: 'row',
        }}
      >
        <Animated.View
          pointerEvents={revealStage === 2 ? 'auto' : 'none'}
          style={{
            width: PIN_ACTION_WIDTH,
            opacity: deleteOpacity,
            transform: [{ scale: deleteScale }],
          }}
        >
          <Pressable
            onPress={() => {
              snapTo(0);
              onOpenMore();
            }}
            accessibilityRole="button"
            accessibilityLabel={pick('More note options', 'Lagi pilihan nota')}
            style={{ flex: 1, backgroundColor: '#52525B' }}
            className="items-center justify-center gap-1"
          >
            <Ellipsis size={19} color="#FFFFFF" strokeWidth={2.2} />
            <Text className="text-[11.5px] font-semibold text-white">
              {pick('More', 'Lagi')}
            </Text>
          </Pressable>
        </Animated.View>

        <Animated.View
          pointerEvents={revealStage >= 1 ? 'auto' : 'none'}
          style={{
            width: PIN_ACTION_WIDTH,
            opacity: pinOpacity,
            transform: [{ scale: pinScale }],
          }}
        >
          <Pressable
            onPress={() => {
              snapTo(0);
              onTogglePin();
            }}
            accessibilityRole="button"
            accessibilityLabel={
              isPinned ? pick('Unpin note', 'Nyahpin nota') : pick('Pin note', 'Pin nota')
            }
            style={{ flex: 1, backgroundColor: '#F59E0B' }}
            className="items-center justify-center gap-1"
          >
            {isPinned ? (
              <PinOff size={17} color="#FFFFFF" strokeWidth={2.1} />
            ) : (
              <Pin size={17} color="#FFFFFF" strokeWidth={2.1} />
            )}
            <Text className="text-[11.5px] font-semibold text-white">
              {isPinned ? pick('Unpin', 'Nyahpin') : pick('Pin', 'Pin')}
            </Text>
          </Pressable>
        </Animated.View>
      </View>

      {/* Foreground Sliding Note Card */}
      <Animated.View
        {...(Platform.OS !== 'web' ? panResponder.panHandlers : {})}
        {...webSwipeProps}
        style={{
          backgroundColor: colors.card,
          transform: [{ translateX }],
          ...(Platform.OS === 'web' ? ({ touchAction: 'pan-y' } as any) : {}),
        }}
        className="bg-white dark:bg-[#141416]"
      >
        <View className="flex-row items-center">
          {canDrag ? (
            <View
              {...(Platform.OS !== 'web' && dragHandlePanHandlers
                ? dragHandlePanHandlers
                : {})}
              {...(Platform.OS === 'web'
                ? ({
                    dataSet: { dragHandle: 'true' },
                    onPointerDown: (e: any) => {
                      e.stopPropagation?.();
                      onDragHandleWebDown?.(e, entry.id);
                    },
                  } as any)
                : {})}
              style={
                Platform.OS === 'web'
                  ? ({ cursor: isDragging ? 'grabbing' : 'grab', touchAction: 'none', userSelect: 'none' } as any)
                  : undefined
              }
              className="pl-3 pr-1 py-4 self-stretch items-center justify-center shrink-0"
            >
              <GripVertical size={16} color={colors.iconMuted} strokeWidth={2} />
            </View>
          ) : null}

          <Pressable
            onPress={() => {
              if (didDragRef.current || isDragging) return;
              if (currentOffsetRef.current < 0) {
                snapTo(0);
                return;
              }
              onPress();
            }}
            className={`flex-1 py-3.5 pr-4 min-w-0 ${canDrag ? 'pl-1.5' : 'pl-4'}`}
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
                {isPinned ? (
                  <Pin size={13} color="#F59E0B" strokeWidth={2.2} />
                ) : null}
                <Text
                  numberOfLines={1}
                  className="text-[16px] md:text-[17px] lg:text-[17.5px] font-medium text-zinc-900 dark:text-[#F4F4F5] flex-1"
                >
                  {entry.title}
                </Text>
              </View>
              {showDateMeta ? (
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[12.5px] text-zinc-400 dark:text-zinc-500 shrink-0"
                >
                  {formatDisplayDate(entry.entryDate)}
                </Text>
              ) : null}
            </View>

            {entry.content ? (
              <Text
                numberOfLines={3}
                className="text-[14.5px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed"
              >
                {entry.content}
              </Text>
            ) : null}

            {labels.length > 0 ? (
              <View className="flex-row items-center gap-1.5 flex-wrap mt-2">
                {labels.map((label) => (
                  <View
                    key={label}
                    className="px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] flex-row items-center gap-1"
                  >
                    <Tag size={10} color={colors.icon} strokeWidth={2} />
                    <Text className="text-[11.5px] font-medium text-zinc-600 dark:text-zinc-300">
                      {label}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </Pressable>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

export function DiaryScreen() {
  const { pick } = useLanguage();
  const { isDark, colors } = useThemeColors();
  const { isPhone, isDesktop, fabIcon, fabBottom, iconSm } = useResponsive();
  const [query, setQuery] = useState('');
  const {
    scrollViewRef,
    isRefreshing,
    pullDistance,
    pullProgress,
    handleRefresh,
    onScroll,
    webPullHandlers,
  } = useScreenRefresh('Notes');
  const [gridContainerWidth, setGridContainerWidth] = useState(0);
  const diaryCols = isDesktop ? 4 : isPhone ? 1 : 2;
  const diaryCardWidth =
    diaryCols > 1 && gridContainerWidth > 0
      ? Math.floor((gridContainerWidth - 12 * (diaryCols - 1)) / diaryCols)
      : undefined;
  const diaryCardStyle: any =
    diaryCols > 1
      ? diaryCardWidth
        ? { width: diaryCardWidth }
        : { width: diaryCols === 4 ? '24%' : '48.5%' }
      : undefined;
  const diaryEntries = useAppStore((s) => s.diaryEntries);
  const addDiaryEntry = useAppStore((s) => s.addDiaryEntry);
  const updateDiaryEntry = useAppStore((s) => s.updateDiaryEntry);
  const deleteDiaryEntry = useAppStore((s) => s.deleteDiaryEntry);

  const [modalVisible, setModalVisible] = useState(false);
  const [confirmDeleteVisible, setConfirmDeleteVisible] = useState(false);
  const [deleteTargetEntry, setDeleteTargetEntry] = useState<DiaryEntry | null>(null);
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [moreNoteId, setMoreNoteId] = useState<string | null>(null);
  const [moreMode, setMoreMode] = useState<'menu' | 'labels'>('menu');
  const [newLabelText, setNewLabelText] = useState('');
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'pinned' | 'archived' | string>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [entryDate, setEntryDate] = useState(getLocalDateString());
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [noteCardFocused, setNoteCardFocused] = useState(false);
  const [initialForm, setInitialForm] = useState({
    entryDate: getLocalDateString(),
    title: '',
    content: '',
  });

  const hasUnsavedChanges =
    modalVisible &&
    (entryDate !== initialForm.entryDate ||
      title !== initialForm.title ||
      content !== initialForm.content);

  const moreNote = useMemo(
    () => (moreNoteId ? diaryEntries.find((e) => e.id === moreNoteId) ?? null : null),
    [moreNoteId, diaryEntries]
  );

  const archivedCount = useMemo(
    () => diaryEntries.filter((e) => isNoteArchived(e)).length,
    [diaryEntries]
  );

  const pinnedCount = useMemo(
    () =>
      diaryEntries.filter((e) => !isNoteArchived(e) && isNotePinned(e)).length,
    [diaryEntries]
  );

  const activeNotesCount = diaryEntries.length - archivedCount;

  const labelCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of diaryEntries) {
      if (isNoteArchived(entry)) continue;
      for (const lbl of getNoteLabels(entry)) {
        map.set(lbl, (map.get(lbl) ?? 0) + 1);
      }
    }
    return map;
  }, [diaryEntries]);

  const allExistingLabels = useMemo(
    () => Array.from(labelCountMap.keys()).sort((a, b) => a.localeCompare(b)),
    [labelCountMap]
  );

  const availableLabelChoices = useMemo(() => {
    const set = new Set<string>(DEFAULT_NOTE_LABELS);
    for (const lbl of allExistingLabels) {
      set.add(lbl);
    }
    return Array.from(set);
  }, [allExistingLabels]);

  useEffect(() => {
    if (
      activeFilter !== 'all' &&
      activeFilter !== 'pinned' &&
      activeFilter !== 'archived' &&
      !allExistingLabels.includes(activeFilter)
    ) {
      setActiveFilter('all');
    }
  }, [activeFilter, allExistingLabels]);

  const filteredEntries = useMemo(() => {
    const q = query.trim().toLowerCase();
    return diaryEntries.filter((entry) => {
      const archived = isNoteArchived(entry);
      if (activeFilter === 'archived') {
        if (!archived) return false;
      } else if (activeFilter === 'pinned') {
        if (archived || !isNotePinned(entry)) return false;
      } else if (activeFilter === 'all') {
        if (archived) return false;
      } else {
        if (archived) return false;
        if (!getNoteLabels(entry).includes(activeFilter)) return false;
      }

      if (!q) return true;
      const labels = getNoteLabels(entry);
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.content.toLowerCase().includes(q) ||
        labels.some((l) => l.toLowerCase().includes(q))
      );
    });
  }, [diaryEntries, query, activeFilter]);

  const headerTitle =
    activeFilter === 'all'
      ? pick('Notes', 'Nota')
      : activeFilter === 'pinned'
      ? pick('Pinned', 'Dipin')
      : activeFilter === 'archived'
      ? pick('Archive', 'Arkib')
      : activeFilter;

  const sortedEntries = useMemo(() => {
    return filteredEntries.slice().sort((a, b) => {
      const pinDiff = Number(isNotePinned(b)) - Number(isNotePinned(a));
      if (pinDiff !== 0) return pinDiff;

      const orderA = getNoteOrder(a);
      const orderB = getNoteOrder(b);
      if (orderA !== null && orderB !== null && orderA !== orderB) {
        return orderA - orderB;
      }
      if (orderA !== null && orderB === null) return -1;
      if (orderA === null && orderB !== null) return 1;

      const dateDiff = b.entryDate.localeCompare(a.entryDate);
      if (dateDiff !== 0) return dateDiff;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [filteredEntries]);

  // --- Drag & Drop Priority Reorder State (Pinned strictly above Unpinned) ---
  const [orderedNotes, setOrderedNotes] = useState<DiaryEntry[]>(sortedEntries);
  const [draggingNoteId, setDraggingNoteId] = useState<string | null>(null);
  const dragTranslateY = useRef(new Animated.Value(0)).current;
  const orderedNotesRef = useRef<DiaryEntry[]>(sortedEntries);
  const rowHeightsRef = useRef<Map<string, number>>(new Map());
  const dragSessionRef = useRef<{
    id: string;
    originIndex: number;
    currentIndex: number;
    minIndex: number;
    maxIndex: number;
    baseList: DiaryEntry[];
  } | null>(null);

  useEffect(() => {
    if (!draggingNoteId) {
      setOrderedNotes(sortedEntries);
      orderedNotesRef.current = sortedEntries;
    }
  }, [sortedEntries, draggingNoteId]);

  const handleMeasureNoteHeight = (id: string, height: number) => {
    rowHeightsRef.current.set(id, height);
  };

  const getAverageRowHeight = (list: DiaryEntry[]) => {
    let sum = 0;
    let count = 0;
    for (const item of list) {
      const h = rowHeightsRef.current.get(item.id);
      if (h && h > 20) {
        sum += h;
        count += 1;
      }
    }
    return count > 0 ? sum / count : 76;
  };

  const startNoteDrag = (noteId: string) => {
    const list = orderedNotesRef.current;
    const originIdx = list.findIndex((n) => n.id === noteId);
    if (originIdx < 0) return;

    const noteIsPinned = isNotePinned(list[originIdx]);
    const pinnedCountInList = list.filter((n) => isNotePinned(n)).length;
    const minIndex = noteIsPinned ? 0 : pinnedCountInList;
    const maxIndex = noteIsPinned ? pinnedCountInList - 1 : list.length - 1;
    if (minIndex >= maxIndex) return;

    setOpenSwipeId(null);
    dragTranslateY.setValue(0);
    dragSessionRef.current = {
      id: noteId,
      originIndex: originIdx,
      currentIndex: originIdx,
      minIndex,
      maxIndex,
      baseList: list.slice(),
    };
    setDraggingNoteId(noteId);
  };

  const updateNoteDrag = (dy: number) => {
    const session = dragSessionRef.current;
    if (!session) return;

    const avgH = getAverageRowHeight(session.baseList) + 10;
    const deltaSlots = Math.round(dy / avgH);
    const nextIdx = Math.max(
      session.minIndex,
      Math.min(session.maxIndex, session.originIndex + deltaSlots)
    );

    if (nextIdx !== session.currentIndex) {
      session.currentIndex = nextIdx;
      const nextList = moveArrayItem(session.baseList, session.originIndex, nextIdx);
      orderedNotesRef.current = nextList;
      setOrderedNotes(nextList);
    }

    const slotShiftOffset = (session.currentIndex - session.originIndex) * avgH;
    dragTranslateY.setValue(dy - slotShiftOffset);
  };

  const finishNoteDrag = () => {
    const session = dragSessionRef.current;
    dragSessionRef.current = null;
    dragTranslateY.setValue(0);
    setDraggingNoteId(null);

    if (!session || session.currentIndex === session.originIndex) return;

    const finalList = orderedNotesRef.current;
    const groupSlice = finalList.slice(session.minIndex, session.maxIndex + 1);
    groupSlice.forEach((entry, idx) => {
      if (getNoteOrder(entry) !== idx) {
        updateDiaryEntry(entry.id, {
          entryDate: entry.entryDate,
          title: entry.title,
          content: entry.content,
          mood: entry.mood,
          tags: withNoteOrder(entry.tags, idx),
        });
      }
    });
  };

  const handleWebDragHandleDown = (e: any, noteId: string) => {
    if (Platform.OS !== 'web') return;
    if (typeof e.button === 'number' && e.button !== 0) return;

    const startY = e.clientY ?? e.nativeEvent?.pageY ?? 0;
    startNoteDrag(noteId);
    if (!dragSessionRef.current) return;

    const onMove = (ev: PointerEvent) => {
      ev.preventDefault();
      updateNoteDrag(ev.clientY - startY);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    const onUp = () => {
      cleanup();
      finishNoteDrag();
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const nativeDragRespondersRef = useRef<Map<string, ReturnType<typeof PanResponder.create>>>(
    new Map()
  );

  const getNativeDragPanHandlers = (noteId: string) => {
    if (Platform.OS === 'web') return undefined;
    let responder = nativeDragRespondersRef.current.get(noteId);
    if (!responder) {
      responder = PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          startNoteDrag(noteId);
        },
        onPanResponderMove: (_evt, gs) => {
          updateNoteDrag(gs.dy);
        },
        onPanResponderRelease: () => {
          finishNoteDrag();
        },
        onPanResponderTerminate: () => {
          finishNoteDrag();
        },
      });
      nativeDragRespondersRef.current.set(noteId, responder);
    }
    return responder.panHandlers;
  };

  const handleTogglePin = (entry: DiaryEntry) => {
    const currentlyPinned = isNotePinned(entry);
    const nextTags = currentlyPinned
      ? entry.tags.filter((t) => t !== PIN_TAG)
      : [...entry.tags, PIN_TAG];
    updateDiaryEntry(entry.id, {
      entryDate: entry.entryDate,
      title: entry.title,
      content: entry.content,
      mood: entry.mood,
      tags: nextTags,
    });
  };

  const handleToggleArchive = (entry: DiaryEntry) => {
    const currentlyArchived = isNoteArchived(entry);
    const nextTags = currentlyArchived
      ? entry.tags.filter((t) => t !== ARCHIVE_TAG)
      : [...entry.tags.filter((t) => t !== PIN_TAG), ARCHIVE_TAG];
    updateDiaryEntry(entry.id, {
      entryDate: entry.entryDate,
      title: entry.title,
      content: entry.content,
      mood: entry.mood,
      tags: nextTags,
    });
  };

  const handleToggleLabel = (entry: DiaryEntry, label: string) => {
    const trimmed = label.trim();
    if (!trimmed) return;
    const tagKey = `${LABEL_PREFIX}${trimmed}`;
    const hasLabel = entry.tags.includes(tagKey);
    const nextTags = hasLabel
      ? entry.tags.filter((t) => t !== tagKey)
      : [...entry.tags, tagKey];
    updateDiaryEntry(entry.id, {
      entryDate: entry.entryDate,
      title: entry.title,
      content: entry.content,
      mood: entry.mood,
      tags: nextTags,
    });
  };

  const handleAddCustomLabel = () => {
    if (!moreNote) return;
    const trimmed = newLabelText.trim();
    if (!trimmed) return;
    const tagKey = `${LABEL_PREFIX}${trimmed}`;
    if (!moreNote.tags.includes(tagKey)) {
      updateDiaryEntry(moreNote.id, {
        entryDate: moreNote.entryDate,
        title: moreNote.title,
        content: moreNote.content,
        mood: moreNote.mood,
        tags: [...moreNote.tags, tagKey],
      });
    }
    setNewLabelText('');
  };

  const openCreateModal = () => {
    const today = getLocalDateString();
    setEditingId(null);
    setEntryDate(today);
    setTitle('');
    setContent('');
    setInitialForm({ entryDate: today, title: '', content: '' });
    setModalVisible(true);
  };

  const openEditModal = (entry: DiaryEntry) => {
    setEditingId(entry.id);
    setEntryDate(entry.entryDate);
    setTitle(entry.title);
    setContent(entry.content);
    setInitialForm({
      entryDate: entry.entryDate,
      title: entry.title,
      content: entry.content,
    });
    setModalVisible(true);
  };

  const handleSave = () => {
    if (!title.trim() && !content.trim()) return;

    const existing = editingId
      ? diaryEntries.find((e) => e.id === editingId)
      : undefined;

    const payload = {
      entryDate: entryDate || getLocalDateString(),
      title: title.trim() || pick('Note', 'Nota'),
      content: content.trim(),
      mood: existing?.mood ?? null,
      tags: existing?.tags ?? [],
    };

    if (editingId) {
      updateDiaryEntry(editingId, payload);
    } else {
      addDiaryEntry(payload);
    }

    setEditingId(null);
    setTitle('');
    setContent('');
    setEntryDate(getLocalDateString());
    setModalVisible(false);
  };

  const fabIconColor = isDark ? '#0A0A0B' : '#FFFFFF';

  return (
    <SafeAreaView className="flex-1 bg-[#F7F7F8] dark:bg-[#0A0A0B]" edges={['top']}>
      <SyncStatusHeader
        title={headerTitle}
        subtitle={`${filteredEntries.length} ${pick('notes', 'nota')}`}
        onMenuPress={() => setDrawerVisible(true)}
      />

      <View
        style={{ width: isDesktop ? '80%' : '100%', alignSelf: 'center' }}
        className="px-4 md:px-6 pt-1.5 md:pt-2.5 pb-1.5"
      >
        <View className="flex-row items-center bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-4 py-3 md:py-3.5 min-h-[46px] md:min-h-[50px] gap-2.5">
          <Search size={iconSm} color={colors.icon} strokeWidth={1.8} />
          <TextInput
            placeholderTextColor={colors.placeholder}
            value={query}
            onChangeText={setQuery}
            placeholder={pick('Search', 'Cari')}
            className="flex-1 text-[15px] text-zinc-900 dark:text-[#F4F4F5] py-0"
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
        scrollEnabled={!draggingNoteId}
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
        contentContainerClassName="px-4 md:px-6 pt-2 pb-28 gap-3"
        contentContainerStyle={{
          width: isDesktop ? '80%' : '100%',
          alignSelf: 'center',
        }}
      >
        {filteredEntries.length === 0 ? (
          <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center mt-2">
            <Text className="text-[16px] md:text-[17px] lg:text-[17.5px] font-medium text-zinc-800 dark:text-zinc-200">
              {query ? pick('No matching notes', 'Tiada nota sepadan') : pick('No notes yet', 'Belum ada nota')}
            </Text>
            <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
              {pick('Tap + to add a note.', 'Tekan + untuk tambah nota.')}
            </Text>
          </View>
        ) : (
          <View className="gap-2.5">
            {(() => {
              const pinnedCountInView = orderedNotes.filter((n) =>
                isNotePinned(n)
              ).length;
              const unpinnedCountInView = orderedNotes.length - pinnedCountInView;

              return orderedNotes.map((entry) => {
                const pinned = isNotePinned(entry);
                const canDrag = pinned
                  ? pinnedCountInView > 1
                  : unpinnedCountInView > 1;
                return (
                  <SwipeableNoteRow
                    key={entry.id}
                    entry={entry}
                    isPinned={pinned}
                    labels={getNoteLabels(entry)}
                    showTopBorder={false}
                    showDateMeta
                    canDrag={canDrag}
                    isDragging={draggingNoteId === entry.id}
                    dragTranslateY={dragTranslateY}
                    onMeasureHeight={handleMeasureNoteHeight}
                    onDragHandleWebDown={handleWebDragHandleDown}
                    dragHandlePanHandlers={getNativeDragPanHandlers(entry.id)}
                    isOpen={openSwipeId === entry.id}
                    onSwipeOpen={(id) => setOpenSwipeId(id)}
                    onSwipeClose={(id) =>
                      setOpenSwipeId((prev) => (prev === id ? null : prev))
                    }
                    onPress={() => openEditModal(entry)}
                    onTogglePin={() => handleTogglePin(entry)}
                    onOpenMore={() => {
                      setMoreNoteId(entry.id);
                      setMoreMode('menu');
                      setNewLabelText('');
                    }}
                  />
                );
              });
            })()}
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

      {/* Left Drawer Menu Nota (Semua, Dipin, Label, Arkib) */}
      <LeftSideDrawer
        visible={drawerVisible}
        onClose={() => setDrawerVisible(false)}
      >
        <ScrollView
          className="flex-1 px-4"
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          {/* Drawer Header */}
          <View className="pb-4 mb-3 border-b border-black/5 dark:border-white/5">
            <Text className="text-[19px] font-bold tracking-tight text-zinc-900 dark:text-[#F4F4F5]">
              {pick('Notes', 'Nota')}
            </Text>
          </View>

          {/* Primary Views: All Notes, Pinned, Archive */}
          <View className="gap-1.5">
            <Pressable
              onPress={() => {
                setActiveFilter('all');
                setDrawerVisible(false);
              }}
              className={`flex-row items-center justify-between px-3.5 py-3 rounded-xl ${
                activeFilter === 'all'
                  ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                  : 'bg-transparent active:bg-zinc-100 dark:active:bg-[#1C1C1F]'
              }`}
            >
              <View className="flex-row items-center gap-3 flex-1 min-w-0">
                <BookOpen
                  size={17}
                  color={
                    activeFilter === 'all'
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.iconStrong
                  }
                  strokeWidth={1.9}
                />
                <Text
                  className={`text-[15px] font-medium ${
                    activeFilter === 'all'
                      ? 'text-white dark:text-[#0A0A0B] font-semibold'
                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                  }`}
                >
                  {pick('All Notes', 'Semua Nota')}
                </Text>
              </View>
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className={`text-[13px] ${
                  activeFilter === 'all'
                    ? 'text-zinc-300 dark:text-zinc-600 font-medium'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
              >
                {activeNotesCount}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setActiveFilter('pinned');
                setDrawerVisible(false);
              }}
              className={`flex-row items-center justify-between px-3.5 py-3 rounded-xl ${
                activeFilter === 'pinned'
                  ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                  : 'bg-transparent active:bg-zinc-100 dark:active:bg-[#1C1C1F]'
              }`}
            >
              <View className="flex-row items-center gap-3 flex-1 min-w-0">
                <Pin
                  size={17}
                  color={
                    activeFilter === 'pinned'
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.iconStrong
                  }
                  strokeWidth={1.9}
                />
                <Text
                  className={`text-[15px] font-medium ${
                    activeFilter === 'pinned'
                      ? 'text-white dark:text-[#0A0A0B] font-semibold'
                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                  }`}
                >
                  {pick('Pinned', 'Dipin')}
                </Text>
              </View>
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className={`text-[13px] ${
                  activeFilter === 'pinned'
                    ? 'text-zinc-300 dark:text-zinc-600 font-medium'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
              >
                {pinnedCount}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => {
                setActiveFilter('archived');
                setDrawerVisible(false);
              }}
              className={`flex-row items-center justify-between px-3.5 py-3 rounded-xl ${
                activeFilter === 'archived'
                  ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                  : 'bg-transparent active:bg-zinc-100 dark:active:bg-[#1C1C1F]'
              }`}
            >
              <View className="flex-row items-center gap-3 flex-1 min-w-0">
                <Archive
                  size={17}
                  color={
                    activeFilter === 'archived'
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.iconStrong
                  }
                  strokeWidth={1.9}
                />
                <Text
                  className={`text-[15px] font-medium ${
                    activeFilter === 'archived'
                      ? 'text-white dark:text-[#0A0A0B] font-semibold'
                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                  }`}
                >
                  {pick('Archive', 'Arkib')}
                </Text>
              </View>
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className={`text-[13px] ${
                  activeFilter === 'archived'
                    ? 'text-zinc-300 dark:text-zinc-600 font-medium'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
              >
                {archivedCount}
              </Text>
            </Pressable>
          </View>

          {/* Labels Section */}
          <View className="mt-5 pt-4 border-t border-black/5 dark:border-white/5">
            <Text className="text-[12.5px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500 px-3.5 mb-2">
              {pick('Labels', 'Label')}
            </Text>

            {allExistingLabels.length === 0 ? (
              <Text className="text-[13.5px] text-zinc-400 dark:text-zinc-500 px-3.5 py-2">
                {pick(
                  'No labels yet. Swipe a note left and tap More to add labels.',
                  'Tiada label lagi. Leret nota ke kiri dan tekan Lagi untuk tambah label.'
                )}
              </Text>
            ) : (
              <View className="gap-1">
                {allExistingLabels.map((lbl) => {
                  const active = activeFilter === lbl;
                  const count = labelCountMap.get(lbl) ?? 0;
                  return (
                    <Pressable
                      key={lbl}
                      onPress={() => {
                        setActiveFilter(lbl);
                        setDrawerVisible(false);
                      }}
                      className={`flex-row items-center justify-between px-3.5 py-2.5 rounded-xl ${
                        active
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                          : 'bg-transparent active:bg-zinc-100 dark:active:bg-[#1C1C1F]'
                      }`}
                    >
                      <View className="flex-row items-center gap-3 flex-1 min-w-0">
                        <Tag
                          size={16}
                          color={
                            active
                              ? isDark
                                ? '#0A0A0B'
                                : '#FFFFFF'
                              : colors.icon
                          }
                          strokeWidth={1.9}
                        />
                        <Text
                          numberOfLines={1}
                          className={`text-[15px] flex-1 ${
                            active
                              ? 'text-white dark:text-[#0A0A0B] font-semibold'
                              : 'text-zinc-800 dark:text-zinc-200 font-medium'
                          }`}
                        >
                          {lbl}
                        </Text>
                      </View>
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className={`text-[13px] ${
                          active
                            ? 'text-zinc-300 dark:text-zinc-600 font-medium'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      >
                        {count}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>
        </ScrollView>
      </LeftSideDrawer>

      {/* Add / Edit Note Modal */}
      <FormModal
        visible={modalVisible}
        title={editingId ? pick('Edit Note', 'Edit Nota') : pick('New Note', 'Nota Baharu')}
        onClose={() => setModalVisible(false)}
        onSave={handleSave}
        onDelete={editingId ? () => setConfirmDeleteVisible(true) : undefined}
        deleteLabel={pick('Delete Note', 'Padam Nota')}
        hasUnsavedChanges={hasUnsavedChanges}
      >
            <View
              pointerEvents="none"
              style={
                Platform.OS === 'web'
                  ? ({ userSelect: 'none', cursor: 'not-allowed' } as any)
                  : undefined
              }
              className="mb-4 opacity-60"
            >
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                {pick('Date', 'Tarikh')}
              </Text>
              <View className="bg-zinc-100/80 dark:bg-[#141418] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 flex-row items-center justify-between">
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[15px] text-zinc-500 dark:text-zinc-400"
                >
                  {formatDisplayDate(entryDate)}
                </Text>
                <Calendar size={15} color={colors.iconMuted} strokeWidth={1.8} />
              </View>
            </View>

            {/* Google Keep-style note card: Title + Content inside one border */}
            <View
              className={`bg-transparent border rounded-xl px-4 py-3.5 mb-5 ${
                noteCardFocused
                  ? 'border-zinc-400 dark:border-white/25'
                  : 'border-zinc-200 dark:border-[#242428]'
              }`}
            >
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={title}
                onChangeText={setTitle}
                onFocus={() => setNoteCardFocused(true)}
                onBlur={() => setNoteCardFocused(false)}
                placeholder={pick('Title', 'Tajuk')}
                returnKeyType="next"
                style={
                  Platform.OS === 'web'
                    ? ({ outlineStyle: 'none' } as any)
                    : undefined
                }
                className="text-[20px] md:text-[22px] font-bold tracking-tight text-zinc-900 dark:text-[#F4F4F5] py-0 mb-1"
              />

              <TextInput
                placeholderTextColor={colors.placeholder}
                value={content}
                onChangeText={setContent}
                onFocus={() => setNoteCardFocused(true)}
                onBlur={() => setNoteCardFocused(false)}
                multiline
                textAlignVertical="top"
                placeholder={pick('Write a note...', 'Tulis nota...')}
                style={
                  Platform.OS === 'web'
                    ? ({ outlineStyle: 'none' } as any)
                    : undefined
                }
                className="text-[15.5px] leading-6 text-zinc-800 dark:text-zinc-200 py-0 min-h-[240px]"
              />
            </View>
      </FormModal>

      {/* More Options Modal (... More): Archive, Labels & Delete */}
      <FormModal
        visible={Boolean(moreNote)}
        title={
          moreMode === 'labels'
            ? pick('Note Labels', 'Label Nota')
            : pick('Note Options', 'Pilihan Nota')
        }
        onBack={moreMode === 'labels' ? () => setMoreMode('menu') : undefined}
        onClose={() => {
          setMoreNoteId(null);
          setMoreMode('menu');
          setNewLabelText('');
        }}
        fullHeight={false}
      >
        {moreNote ? (
          moreMode === 'menu' ? (
            <View className="gap-2.5">
              <Text
                numberOfLines={1}
                className="text-[14px] text-zinc-500 dark:text-zinc-400 px-0.5 mb-1"
              >
                {moreNote.title}
              </Text>

              {/* 1. Archive / Unarchive */}
              <Pressable
                onPress={() => {
                  handleToggleArchive(moreNote);
                  setMoreNoteId(null);
                }}
                className="px-4 py-3.5 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] flex-row items-center gap-3"
              >
                {isNoteArchived(moreNote) ? (
                  <ArchiveX size={18} color={colors.iconStrong} strokeWidth={1.9} />
                ) : (
                  <Archive size={18} color={colors.iconStrong} strokeWidth={1.9} />
                )}
                <Text className="text-[15.5px] font-medium text-zinc-900 dark:text-[#F4F4F5]">
                  {isNoteArchived(moreNote)
                    ? pick('Unarchive', 'Nyaharkib')
                    : pick('Archive', 'Arkib')}
                </Text>
              </Pressable>

              {/* 2. Labels */}
              <Pressable
                onPress={() => setMoreMode('labels')}
                className="px-4 py-3.5 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] flex-row items-center justify-between gap-3"
              >
                <View className="flex-row items-center gap-3">
                  <Tag size={18} color={colors.iconStrong} strokeWidth={1.9} />
                  <Text className="text-[15.5px] font-medium text-zinc-900 dark:text-[#F4F4F5]">
                    {pick('Labels', 'Label')}
                  </Text>
                </View>
                {getNoteLabels(moreNote).length > 0 ? (
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[13px] text-zinc-500 dark:text-zinc-400"
                  >
                    {getNoteLabels(moreNote).length} {pick('selected', 'dipilih')}
                  </Text>
                ) : null}
              </Pressable>

              {/* 3. Delete */}
              <Pressable
                onPress={() => {
                  const target = moreNote;
                  setMoreNoteId(null);
                  setDeleteTargetEntry(target);
                  setConfirmDeleteVisible(true);
                }}
                className="px-4 py-3.5 rounded-xl bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] flex-row items-center gap-3"
              >
                <Trash2 size={18} color="#EF4444" strokeWidth={1.9} />
                <Text
                  style={{ color: '#EF4444' }}
                  className="text-[15.5px] font-medium"
                >
                  {pick('Delete', 'Padam')}
                </Text>
              </Pressable>
            </View>
          ) : (
            <View className="gap-3.5">
              {/* Add Custom Label */}
              <View className="flex-row items-center gap-2">
                <TextInput
                  placeholderTextColor={colors.placeholder}
                  value={newLabelText}
                  onChangeText={setNewLabelText}
                  onSubmitEditing={handleAddCustomLabel}
                  placeholder={pick('Add new label...', 'Tambah label baharu...')}
                  className="flex-1 bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5]"
                />
                <Pressable
                  onPress={handleAddCustomLabel}
                  className="px-3.5 py-2.5 rounded-lg bg-zinc-900 dark:bg-[#F4F4F5]"
                >
                  <Text className="text-[14px] font-semibold text-white dark:text-[#0A0A0B]">
                    {pick('Add', 'Tambah')}
                  </Text>
                </Pressable>
              </View>

              {/* Selectable Labels */}
              <View className="flex-row flex-wrap gap-2">
                {availableLabelChoices.map((lbl) => {
                  const selected = getNoteLabels(moreNote).includes(lbl);
                  return (
                    <Pressable
                      key={lbl}
                      onPress={() => handleToggleLabel(moreNote, lbl)}
                      className={`px-3 py-2 rounded-lg border flex-row items-center gap-1.5 ${
                        selected
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      {selected ? (
                        <Check
                          size={13}
                          color={isDark ? '#0A0A0B' : '#FFFFFF'}
                          strokeWidth={2.5}
                        />
                      ) : (
                        <Tag size={13} color={colors.icon} strokeWidth={2} />
                      )}
                      <Text
                        className={`text-[14px] font-medium ${
                          selected
                            ? 'text-white dark:text-[#0A0A0B]'
                            : 'text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {lbl}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          )
        ) : null}
      </FormModal>

      <ConfirmDeleteModal
        visible={confirmDeleteVisible}
        title={pick('Delete Note?', 'Padam Nota?')}
        message={pick(
          `Note "${(deleteTargetEntry?.title ?? title).trim() || 'this'}" will be permanently deleted. Are you sure?`,
          `Nota "${(deleteTargetEntry?.title ?? title).trim() || 'ini'}" akan dipadam secara kekal. Anda pasti?`
        )}
        onCancel={() => {
          setConfirmDeleteVisible(false);
          setDeleteTargetEntry(null);
        }}
        onConfirm={() => {
          const idToDelete = deleteTargetEntry?.id ?? editingId;
          if (idToDelete) {
            deleteDiaryEntry(idToDelete);
          }
          setConfirmDeleteVisible(false);
          setDeleteTargetEntry(null);
          if (!deleteTargetEntry) {
            setEditingId(null);
            setModalVisible(false);
          }
        }}
      />
    </SafeAreaView>
  );
}
