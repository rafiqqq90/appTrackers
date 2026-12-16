import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Image,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Pencil, Trash2, X } from 'lucide-react-native';
import { ConfirmDeleteCard } from './ConfirmDeleteModal';
import { useLanguage } from '../i18n/useLanguage';
import { useModalBackdropStore } from '../theme/useModalBackdrop';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

interface FormModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Optional primary save action rendered at the bottom of the sheet (side-by-side with delete icon when onDelete is set) */
  onSave?: () => void;
  saveLabel?: string;
  /** When provided (edit mode), renders a red trash icon button beside Simpan (or a subtle red delete button if no onSave) */
  onDelete?: () => void;
  deleteLabel?: string;
  /** Optional edit action button shown beside the close (X) button in the header */
  onEdit?: () => void;
  editLabel?: string;
  /** Optional back button (<) on the left of the header title */
  onBack?: () => void;
  children: React.ReactNode;
  /** Whether the modal body scrolls when content exceeds viewport height (default: true) */
  scrollable?: boolean;
  /** Whether the sheet rises to full screen height like Threads compose (default: true) */
  fullHeight?: boolean;
  /** When true, attempting to close (X, backdrop, or swipe-down) shows a "Kekalkan perubahan?" prompt */
  hasUnsavedChanges?: boolean;
}

const DISMISS_DRAG_THRESHOLD = 95;

/**
 * Threads / iOS-style Bottom Sheet with:
 * - Slide-Up with Spring Physics
 * - Synchronized Background Scale-Down via useModalBackdropStore
 * - Interactive drag-down-to-dismiss on the top handle & header
 */
export function FormModal({
  visible,
  title,
  onClose,
  onSave,
  saveLabel,
  onDelete,
  deleteLabel,
  onEdit,
  editLabel,
  onBack,
  children,
  scrollable = true,
  fullHeight = true,
  hasUnsavedChanges = false,
}: FormModalProps) {
  const { colors } = useThemeColors();
  const { pick } = useLanguage();
  const resolvedSaveLabel = saveLabel ?? pick('Save', 'Simpan');
  const resolvedDeleteLabel = deleteLabel ?? pick('Delete', 'Padam');
  const resolvedEditLabel = editLabel ?? pick('Edit', 'Kemas Kini');
  const { iconMd } = useResponsive();
  const insets = useSafeAreaInsets();
  const openSheet = useModalBackdropStore((s) => s.openSheet);
  const closeSheet = useModalBackdropStore((s) => s.closeSheet);
  const activeConfirm = useModalBackdropStore((s) => s.activeConfirm);
  const activeReceiptPreview = useModalBackdropStore(
    (s) => s.activeReceiptPreview
  );

  const [rendered, setRendered] = useState(visible);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const { height: rawWindowHeight } = useWindowDimensions();

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      return;
    }

    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.visualViewport) return;
      const vv = window.visualViewport;
      const updateWebKeyboard = () => {
        const diff = Math.round(window.innerHeight - vv.height - vv.offsetTop);
        // Ignore small browser chrome / address-bar shifts (< 80px)
        setKeyboardHeight(diff > 80 ? diff : 0);
      };
      updateWebKeyboard();
      vv.addEventListener('resize', updateWebKeyboard);
      vv.addEventListener('scroll', updateWebKeyboard);
      return () => {
        vv.removeEventListener('resize', updateWebKeyboard);
        vv.removeEventListener('scroll', updateWebKeyboard);
      };
    }

    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(Math.max(0, Math.round(e.endCoordinates?.height ?? 0)));
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });
    const changeSub =
      Platform.OS === 'ios'
        ? Keyboard.addListener('keyboardWillChangeFrame', (e) => {
            const screenH = rawWindowHeight || 800;
            const nextH = Math.max(
              0,
              Math.round(screenH - (e.endCoordinates?.screenY ?? screenH))
            );
            setKeyboardHeight(nextH);
          })
        : null;

    return () => {
      showSub.remove();
      hideSub.remove();
      changeSub?.remove();
    };
  }, [visible, rawWindowHeight]);

  const windowHeight = rawWindowHeight || 800;
  const topOffset = Math.max(insets.top, 16) + 12;
  const availableSheetHeight = Math.max(
    240,
    windowHeight - topOffset - keyboardHeight
  );
  const offscreenY = windowHeight;

  const sheetTranslateY = useRef(new Animated.Value(offscreenY)).current;
  const backdropOpacity = useRef(new Animated.Value(0)).current;
  const registeredBackdropRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Register / unregister with global Background Scale-Down store
  useEffect(() => {
    if (visible && !registeredBackdropRef.current) {
      registeredBackdropRef.current = true;
      openSheet();
    } else if (!visible && registeredBackdropRef.current) {
      registeredBackdropRef.current = false;
      closeSheet();
    }
  }, [visible, openSheet, closeSheet]);

  useEffect(() => {
    return () => {
      if (registeredBackdropRef.current) {
        registeredBackdropRef.current = false;
        closeSheet();
      }
    };
  }, [closeSheet]);

  // Slide-Up with Spring Physics on open; smooth slide-down on close
  useEffect(() => {
    if (visible) {
      scrollOffsetYRef.current = 0;
      setRendered(true);
      sheetTranslateY.setValue(offscreenY);
      backdropOpacity.setValue(0);

      Animated.parallel([
        Animated.spring(sheetTranslateY, {
          toValue: 0,
          damping: 22,
          stiffness: 210,
          mass: 0.88,
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 1,
          duration: 220,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]).start();
    } else if (rendered) {
      Animated.parallel([
        Animated.timing(sheetTranslateY, {
          toValue: offscreenY,
          duration: 200,
          easing: Easing.in(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(backdropOpacity, {
          toValue: 0,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setRendered(false);
        }
      });
    }
  }, [visible, rendered, offscreenY, sheetTranslateY, backdropOpacity]);

  const handleClose = () => {
    onCloseRef.current();
  };

  const snapSheetBack = () => {
    Animated.parallel([
      Animated.spring(sheetTranslateY, {
        toValue: 0,
        damping: 20,
        stiffness: 240,
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: 160,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const applyDragDelta = (dy: number) => {
    if (dy >= 0) {
      sheetTranslateY.setValue(dy);
      const nextOpacity = Math.max(0.15, 1 - dy / Math.max(1, offscreenY));
      backdropOpacity.setValue(nextOpacity);
    } else {
      // Smooth elastic upward rubber-band stretch when dragging up
      const upStretch = -Math.min(28, Math.pow(Math.abs(dy), 0.72));
      sheetTranslateY.setValue(upStretch);
      backdropOpacity.setValue(1);
    }
  };

  const settleDrag = (dy: number, vy: number) => {
    if (dy > DISMISS_DRAG_THRESHOLD || vy > 0.65) {
      handleClose();
    } else {
      snapSheetBack();
    }
  };

  // Native (iOS / Android) drag up & down handler on the top handle / header
  const dragPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_evt, gs) =>
        Platform.OS !== 'web' &&
        Math.abs(gs.dy) > 4 &&
        Math.abs(gs.dy) > Math.abs(gs.dx),
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Platform.OS !== 'web' &&
        Math.abs(gs.dy) > 4 &&
        Math.abs(gs.dy) > Math.abs(gs.dx),
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gs) => {
        applyDragDelta(gs.dy);
      },
      onPanResponderRelease: (_evt, gs) => {
        settleDrag(gs.dy, gs.vy);
      },
      onPanResponderTerminate: () => {
        settleDrag(0, 0);
      },
    })
  ).current;

  // Native (iOS / Android) pull-down-to-dismiss from sheet body when ScrollView is at top
  const scrollOffsetYRef = useRef(0);
  const bodyDragPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponderCapture: (_evt, gs) =>
        Platform.OS !== 'web' &&
        scrollOffsetYRef.current <= 0 &&
        gs.dy > 10 &&
        gs.dy > Math.abs(gs.dx) * 1.4,
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Platform.OS !== 'web' &&
        scrollOffsetYRef.current <= 0 &&
        gs.dy > 10 &&
        gs.dy > Math.abs(gs.dx) * 1.4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_evt, gs) => {
        if (gs.dy > 0) {
          applyDragDelta(gs.dy);
        }
      },
      onPanResponderRelease: (_evt, gs) => {
        settleDrag(Math.max(0, gs.dy), Math.max(0, gs.vy));
      },
      onPanResponderTerminate: () => {
        settleDrag(0, 0);
      },
    })
  ).current;

  // Web (mouse & touch) drag up & down handler on the top handle / header
  const handleWebHeaderPointerDown = (e: any) => {
    if (Platform.OS !== 'web') return;
    if (typeof e.button === 'number' && e.button !== 0) return;
    if (e.target?.closest?.('[data-sheet-btn="true"]')) return;

    const startY = e.clientY ?? e.nativeEvent?.pageY ?? 0;
    let lastY = startY;
    let lastTime = Date.now();
    let velocityY = 0;
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const currY = ev.clientY;
      const dy = currY - startY;
      if (!moved && Math.abs(dy) > 3) {
        moved = true;
      }
      if (!moved) return;
      ev.preventDefault();

      const now = Date.now();
      const dt = Math.max(1, now - lastTime);
      velocityY = (currY - lastY) / dt;
      lastY = currY;
      lastTime = now;

      applyDragDelta(dy);
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
    };

    const onUp = (ev: PointerEvent) => {
      cleanup();
      if (!moved) return;
      settleDrag(ev.clientY - startY, velocityY);
    };

    const onCancel = () => {
      cleanup();
      if (!moved) return;
      settleDrag(0, 0);
    };

    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  const headerDragProps: any =
    Platform.OS === 'web'
      ? { onPointerDown: handleWebHeaderPointerDown }
      : dragPanResponder.panHandlers;

  if (!rendered) return null;

  const bottomPad = Math.max(insets.bottom, 14);

  return (
    <Modal
      visible={rendered}
      animationType="none"
      transparent
      statusBarTranslucent
      onRequestClose={handleClose}
    >
        <View
          className="flex-1 justify-end items-center"
          style={{ paddingBottom: keyboardHeight }}
        >
          {/* Dimmed animated backdrop */}
          <Animated.View
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: 'rgba(0, 0, 0, 0.62)',
              opacity: backdropOpacity,
            }}
          >
            <Pressable
              onPress={handleClose}
              style={{ flex: 1 }}
              accessibilityRole="button"
              accessibilityLabel="Close"
            />
          </Animated.View>

          {/* Full-Screen / Auto-Height Threads-style Bottom Sheet Card */}
          <Animated.View
            style={{
              ...(fullHeight
                ? { height: availableSheetHeight }
                : { maxHeight: availableSheetHeight }),
              width: '100%',
              maxWidth: 672,
              backgroundColor: colors.card,
              borderTopLeftRadius: 26,
              borderTopRightRadius: 26,
              borderTopWidth: 1,
              borderLeftWidth: 1,
              borderRightWidth: 1,
              borderColor: colors.border,
              overflow: 'hidden',
              transform: [{ translateY: sheetTranslateY }],
            }}
          >
            <View
              {...(Platform.OS !== 'web' ? bodyDragPanResponder.panHandlers : {})}
              className={fullHeight ? 'flex-1 w-full' : 'w-full'}
            >
              {/* Drag Grabber Handle + Header (supports drag up & down) */}
              <View
                {...headerDragProps}
                style={
                  Platform.OS === 'web'
                    ? ({ cursor: 'grab', touchAction: 'none', userSelect: 'none' } as any)
                    : undefined
                }
                className="relative z-30 border-b border-black/5 dark:border-white/5"
              >
                <View className="items-center pt-2.5 pb-1">
                  <View className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600/80" />
                </View>

                <View className="flex-row items-center justify-between px-5 md:px-6 pt-1.5 pb-3">
                  <View className="flex-row items-center gap-2 flex-1 pr-3 min-w-0">
                    {onBack ? (
                      <View
                        {...(Platform.OS === 'web'
                          ? ({ dataSet: { sheetBtn: 'true' } } as any)
                          : {})}
                      >
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            onBack();
                          }}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Back"
                          className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center shrink-0"
                        >
                          <ChevronLeft size={iconMd} color={colors.iconStrong} />
                        </Pressable>
                      </View>
                    ) : null}

                    <Text
                      numberOfLines={1}
                      className="text-[18px] md:text-[19px] lg:text-[20px] font-semibold text-zinc-900 dark:text-[#F4F4F5] flex-1"
                    >
                      {title}
                    </Text>
                  </View>

                  <View
                    className="flex-row items-center gap-2 shrink-0"
                    {...(Platform.OS === 'web'
                      ? ({ dataSet: { sheetBtn: 'true' } } as any)
                      : {})}
                  >
                    {onEdit ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          onEdit();
                        }}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={resolvedEditLabel}
                        className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
                      >
                        <Pencil size={iconMd - 1} color={colors.iconStrong} />
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={handleClose}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Close"
                      className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
                    >
                      <X size={iconMd} color={colors.iconStrong} />
                    </Pressable>
                  </View>
                </View>
              </View>

              {/* Sheet Body */}
              {scrollable || keyboardHeight > 0 ? (
                <ScrollView
                  className={fullHeight ? 'flex-1' : undefined}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="interactive"
                  showsVerticalScrollIndicator={false}
                  scrollEventThrottle={16}
                  onScroll={(e) => {
                    scrollOffsetYRef.current = e.nativeEvent.contentOffset.y;
                  }}
                  contentContainerStyle={{
                    padding: 20,
                    paddingBottom: keyboardHeight > 0 ? 20 : bottomPad + 24,
                  }}
                >
                  {children}
                  {onSave ? (
                    <View className="flex-row items-center gap-2.5 mt-1">
                      {onDelete ? (
                        <Pressable
                          onPress={onDelete}
                          accessibilityRole="button"
                          accessibilityLabel={resolvedDeleteLabel}
                          hitSlop={8}
                          className="w-11 h-12 items-center justify-center shrink-0"
                        >
                          <Trash2 size={20} color="#EF4444" strokeWidth={2} />
                        </Pressable>
                      ) : null}

                      <Pressable
                        onPress={onSave}
                        className="flex-1 h-12 rounded-xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center"
                      >
                        <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[15.5px]">
                          {resolvedSaveLabel}
                        </Text>
                      </Pressable>
                    </View>
                  ) : onDelete ? (
                    <Pressable
                      onPress={onDelete}
                      accessibilityRole="button"
                      accessibilityLabel={resolvedDeleteLabel}
                      className="mt-2.5 h-11 flex-row items-center justify-center gap-2"
                    >
                      <Trash2 size={16} color="#EF4444" strokeWidth={2} />
                      <Text
                        style={{ color: '#EF4444' }}
                        className="font-medium text-[15px]"
                      >
                        {resolvedDeleteLabel}
                      </Text>
                    </Pressable>
                  ) : null}
                </ScrollView>
              ) : (
                <View
                  className={fullHeight ? 'flex-1' : undefined}
                  style={{ padding: 20, paddingBottom: bottomPad + 24 }}
                >
                  {children}
                  {onSave ? (
                    <View className="flex-row items-center gap-2.5 mt-1">
                      {onDelete ? (
                        <Pressable
                          onPress={onDelete}
                          accessibilityRole="button"
                          accessibilityLabel={resolvedDeleteLabel}
                          hitSlop={8}
                          className="w-11 h-12 items-center justify-center shrink-0"
                        >
                          <Trash2 size={20} color="#EF4444" strokeWidth={2} />
                        </Pressable>
                      ) : null}

                      <Pressable
                        onPress={onSave}
                        className="flex-1 h-12 rounded-xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center"
                      >
                        <Text className="text-white dark:text-[#0A0A0B] font-semibold text-[15.5px]">
                          {resolvedSaveLabel}
                        </Text>
                      </Pressable>
                    </View>
                  ) : onDelete ? (
                    <Pressable
                      onPress={onDelete}
                      accessibilityRole="button"
                      accessibilityLabel={resolvedDeleteLabel}
                      className="mt-2.5 h-11 flex-row items-center justify-center gap-2"
                    >
                      <Trash2 size={16} color="#EF4444" strokeWidth={2} />
                      <Text
                        style={{ color: '#EF4444' }}
                        className="font-medium text-[15px]"
                      >
                        {resolvedDeleteLabel}
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              )}
            </View>
          </Animated.View>

          {activeConfirm ? <ConfirmDeleteCard {...activeConfirm} /> : null}

          {activeReceiptPreview ? (
            <Pressable
              onPress={activeReceiptPreview.onClose}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
                zIndex: 9998,
                backgroundColor: 'rgba(0,0,0,0.82)',
                justifyContent: 'center',
                alignItems: 'center',
                padding: 20,
              }}
            >
              <Pressable
                onPress={(e) => e.stopPropagation()}
                style={{
                  width: '100%',
                  maxWidth: 448,
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  borderWidth: 1,
                  borderRadius: 16,
                  padding: 16,
                }}
              >
                <View className="flex-row items-center justify-between mb-3">
                  <View className="flex-1 pr-3">
                    <Text
                      numberOfLines={1}
                      className="text-[16px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                    >
                      {activeReceiptPreview.title}
                    </Text>
                    <Text className="text-[13px] text-zinc-500 mt-0.5">
                      {activeReceiptPreview.date}
                    </Text>
                  </View>

                  <Pressable
                    onPress={activeReceiptPreview.onClose}
                    className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
                  >
                    <X size={16} color={colors.iconStrong} />
                  </Pressable>
                </View>

                <Image
                  source={{ uri: activeReceiptPreview.uri }}
                  style={{ width: '100%', height: 380, borderRadius: 10 }}
                  resizeMode="contain"
                />
              </Pressable>
            </Pressable>
          ) : null}
        </View>
    </Modal>
  );
}
