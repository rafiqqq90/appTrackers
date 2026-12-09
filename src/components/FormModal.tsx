import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Image,
  Keyboard,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, MoreVertical, Pencil, Trash2, X } from 'lucide-react-native';
import { ConfirmDeleteCard } from './ConfirmDeleteModal';
import { useModalBackdropStore } from '../theme/useModalBackdrop';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

interface FormModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** When provided (edit mode), replaces the header (X) with a 3-dot menu containing Close & Delete */
  onDelete?: () => void;
  deleteLabel?: string;
  /** Optional edit action inside the 3-dot menu (e.g. switching from read-only view to edit mode) */
  onEdit?: () => void;
  editLabel?: string;
  /** Optional back button (<) on the left of the header title */
  onBack?: () => void;
  children: React.ReactNode;
  /** Whether the modal body scrolls when content exceeds viewport height (default: true) */
  scrollable?: boolean;
  /** Whether the sheet rises to full screen height like Threads compose (default: true) */
  fullHeight?: boolean;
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
  onDelete,
  deleteLabel = 'Padam',
  onEdit,
  editLabel = 'Kemas Kini',
  onBack,
  children,
  scrollable = true,
  fullHeight = true,
}: FormModalProps) {
  const { colors } = useThemeColors();
  const { iconMd } = useResponsive();
  const insets = useSafeAreaInsets();
  const openSheet = useModalBackdropStore((s) => s.openSheet);
  const closeSheet = useModalBackdropStore((s) => s.closeSheet);
  const activeConfirm = useModalBackdropStore((s) => s.activeConfirm);
  const activeReceiptPreview = useModalBackdropStore(
    (s) => s.activeReceiptPreview
  );

  const [menuOpen, setMenuOpen] = useState(false);
  const [rendered, setRendered] = useState(visible);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  useEffect(() => {
    if (!visible) {
      setKeyboardHeight(0);
      return;
    }
    const showEvent =
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent =
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      setKeyboardHeight(e.endCoordinates?.height ?? 0);
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      setKeyboardHeight(0);
    });

    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, [visible]);

  const windowHeight = Dimensions.get('window').height || 800;
  const topOffset = Math.max(insets.top, 16) + 12;
  const sheetHeight = Math.max(420, windowHeight - topOffset);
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
      setMenuOpen(false);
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
      setMenuOpen(false);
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
    setMenuOpen(false);
    onCloseRef.current();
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
    }
  };

  // Native (iOS / Android) drag up & down handler on the top handle / header
  const dragPanResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_evt, gs) =>
        Platform.OS !== 'web' &&
        Math.abs(gs.dy) > 4 &&
        Math.abs(gs.dy) > Math.abs(gs.dx),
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
        <View className="flex-1 justify-end items-center">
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
              accessibilityLabel="Tutup"
            />
          </Animated.View>

          {/* Full-Screen / Auto-Height Threads-style Bottom Sheet Card */}
          <Animated.View
            style={{
              ...(fullHeight ? { height: sheetHeight } : { maxHeight: sheetHeight }),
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
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                if (menuOpen) setMenuOpen(false);
              }}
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
                            setMenuOpen(false);
                            onBack();
                          }}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Kembali"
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

                  {onDelete ? (
                    <View
                      {...(Platform.OS === 'web'
                        ? ({ dataSet: { sheetBtn: 'true' } } as any)
                        : {})}
                    >
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setMenuOpen((prev) => !prev);
                        }}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Pilihan lanjut"
                        className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
                      >
                        <MoreVertical size={iconMd} color={colors.iconStrong} />
                      </Pressable>
                    </View>
                  ) : (
                    <View
                      {...(Platform.OS === 'web'
                        ? ({ dataSet: { sheetBtn: 'true' } } as any)
                        : {})}
                    >
                      <Pressable
                        onPress={handleClose}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Tutup"
                        className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
                      >
                        <X size={iconMd} color={colors.iconStrong} />
                      </Pressable>
                    </View>
                  )}
                </View>

                {/* 3-Dot Dropdown Menu */}
                {onDelete && menuOpen ? (
                  <View className="absolute right-5 top-14 z-50 w-44 rounded-xl p-1.5 bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#2A2A32] shadow-2xl gap-1">
                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        handleClose();
                      }}
                      className="rounded-lg px-3 py-2 flex-row items-center gap-2 bg-zinc-100 dark:bg-[#222228]"
                    >
                      <X size={14} color={colors.iconStrong} />
                      <Text className="text-[14px] font-medium text-zinc-700 dark:text-zinc-300">
                        Tutup
                      </Text>
                    </Pressable>

                    {onEdit ? (
                      <Pressable
                        onPress={(e) => {
                          e.stopPropagation();
                          setMenuOpen(false);
                          onEdit();
                        }}
                        className="rounded-lg px-3 py-2 flex-row items-center gap-2 bg-zinc-100 dark:bg-[#222228]"
                      >
                        <Pencil size={14} color={colors.iconStrong} />
                        <Text className="text-[14px] font-medium text-zinc-700 dark:text-zinc-200">
                          {editLabel}
                        </Text>
                      </Pressable>
                    ) : null}

                    <Pressable
                      onPress={(e) => {
                        e.stopPropagation();
                        setMenuOpen(false);
                        onDelete();
                      }}
                      className="bg-red-600 active:bg-red-700 rounded-lg px-3 py-2 flex-row items-center gap-2"
                    >
                      <Trash2 size={14} color="#FFFFFF" />
                      <Text className="text-[14px] font-semibold text-white">
                        {deleteLabel}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
              </View>

              {/* Sheet Body */}
              {scrollable ? (
                <ScrollView
                  className="flex-1"
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                  contentContainerStyle={{
                    padding: 20,
                    paddingBottom: bottomPad + 24 + keyboardHeight,
                  }}
                >
                  {children}
                </ScrollView>
              ) : (
                <View className="flex-1" style={{ padding: 20, paddingBottom: bottomPad + 24 }}>
                  {children}
                </View>
              )}
            </Pressable>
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
