import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Dimensions,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useThemeColors } from '../theme/useTheme';

export function getLeftDrawerWidth(): number {
  const windowWidth = Dimensions.get('window').width || 390;
  return Math.min(300, Math.round(windowWidth * 0.78));
}

interface LeftSideDrawerProps {
  visible: boolean;
  onClose: () => void;
  /** Fired after the drawer close animation & native Modal teardown finish (safe to open another Modal on iOS) */
  onDismissComplete?: () => void;
  /** Optional shared Animated.Value (-drawerWidth..0) for 1:1 finger-tracking swipe-to-open */
  externalTranslateX?: Animated.Value;
  /** True while the user is actively dragging the drawer open from the parent screen */
  isExternalDragging?: boolean;
  children: React.ReactNode;
}

/**
 * Threads-style left slide-in drawer modal:
 * - Supports 1:1 finger-tracking swipe-right-to-open (via externalTranslateX)
 * - Supports 1:1 finger-tracking swipe-left-to-close (Native PanResponder & Web Pointer/Touch)
 * - Springs open/closed smoothly & closes on backdrop tap
 */
export function LeftSideDrawer({
  visible,
  onClose,
  onDismissComplete,
  externalTranslateX,
  isExternalDragging = false,
  children,
}: LeftSideDrawerProps) {
  const { colors } = useThemeColors();
  const insets = useSafeAreaInsets();
  const drawerWidth = getLeftDrawerWidth();

  const internalTranslateX = useRef(new Animated.Value(-drawerWidth)).current;
  const translateX = externalTranslateX ?? internalTranslateX;

  const [rendered, setRendered] = useState(visible || isExternalDragging);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onDismissCompleteRef = useRef(onDismissComplete);
  onDismissCompleteRef.current = onDismissComplete;
  const isClosingRef = useRef(false);
  const wasExternalDraggingRef = useRef(false);

  useEffect(() => {
    if (isExternalDragging) {
      wasExternalDraggingRef.current = true;
      isClosingRef.current = false;
      setRendered(true);
      return;
    }

    if (visible) {
      isClosingRef.current = false;
      setRendered(true);
      // If we didn't just finish an interactive drag-open, start from off-screen left
      if (!wasExternalDraggingRef.current) {
        translateX.setValue(-drawerWidth);
      }
      wasExternalDraggingRef.current = false;
      Animated.spring(translateX, {
        toValue: 0,
        damping: 26,
        stiffness: 290,
        mass: 0.85,
        useNativeDriver: true,
      }).start();
    } else if (rendered) {
      wasExternalDraggingRef.current = false;
      Animated.timing(translateX, {
        toValue: -drawerWidth,
        duration: 210,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished) {
          setRendered(false);
          // Give iOS UIKit time to finish dismissing the native Modal before opening another Modal
          const teardownDelay = Platform.OS === 'ios' ? 280 : 60;
          setTimeout(() => {
            onDismissCompleteRef.current?.();
          }, teardownDelay);
        }
      });
    }
  }, [visible, isExternalDragging, rendered, drawerWidth, translateX]);

  const animateClose = () => {
    if (isClosingRef.current) return;
    isClosingRef.current = true;
    Animated.timing(translateX, {
      toValue: -drawerWidth,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      isClosingRef.current = false;
      onCloseRef.current();
    });
  };

  const snapOpen = () => {
    Animated.spring(translateX, {
      toValue: 0,
      damping: 26,
      stiffness: 300,
      mass: 0.8,
      useNativeDriver: true,
    }).start();
  };

  // Native swipe-left-to-close gesture anywhere on the drawer
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponderCapture: (_, gs) =>
          visible && gs.dx < -10 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
        onMoveShouldSetPanResponder: (_, gs) =>
          visible && gs.dx < -10 && Math.abs(gs.dx) > Math.abs(gs.dy) * 1.2,
        onPanResponderMove: (_, gs) => {
          const clamped = Math.max(-drawerWidth, Math.min(0, gs.dx));
          translateX.setValue(clamped);
        },
        onPanResponderRelease: (_, gs) => {
          if (gs.dx < -drawerWidth * 0.25 || gs.vx < -0.5) {
            animateClose();
          } else {
            snapOpen();
          }
        },
        onPanResponderTerminate: () => {
          snapOpen();
        },
      }),
    [visible, drawerWidth, translateX]
  );

  // Web pointer + touch drag-left-to-close support attached to window while open
  useEffect(() => {
    if (
      Platform.OS !== 'web' ||
      !visible ||
      isExternalDragging ||
      typeof window === 'undefined'
    ) {
      return;
    }

    let tracking = false;
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let lastDx = 0;

    const onStart = (x: number, y: number) => {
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
        if (dx < -8 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          dragging = true;
        } else {
          return;
        }
      }
      lastDx = Math.max(-drawerWidth, Math.min(0, dx));
      translateX.setValue(lastDx);
    };

    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (!dragging) return;
      dragging = false;
      if (lastDx < -drawerWidth * 0.25) {
        animateClose();
      } else {
        snapOpen();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      onStart(e.clientX, e.clientY);
    };
    const handlePointerMove = (e: PointerEvent) => onMove(e.clientX, e.clientY);
    const handleTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      onStart(e.touches[0].clientX, e.touches[0].clientY);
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
  }, [visible, isExternalDragging, drawerWidth, translateX]);

  if (!rendered) return null;

  const backdropOpacity = translateX.interpolate({
    inputRange: [-drawerWidth, 0],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });

  const drawerContent = (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      {/* Dimmed Backdrop */}
      <Animated.View
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          backgroundColor: 'rgba(0,0,0,0.58)',
          opacity: backdropOpacity,
        }}
      >
        <Pressable
          onPress={animateClose}
          accessibilityRole="button"
          accessibilityLabel="Tutup menu"
          style={{ flex: 1 }}
        />
      </Animated.View>

      {/* Sliding Left Drawer Panel */}
      <Animated.View
        {...(Platform.OS !== 'web' ? panResponder.panHandlers : {})}
        style={{
          width: drawerWidth,
          height: '100%',
          backgroundColor: colors.card,
          borderRightWidth: 1,
          borderRightColor: colors.border,
          paddingTop: Math.max(insets.top, 16) + 8,
          paddingBottom: Math.max(insets.bottom, 16) + 12,
          transform: [{ translateX }],
          shadowColor: '#000',
          shadowOffset: { width: 4, height: 0 },
          shadowOpacity: 0.28,
          shadowRadius: 16,
          elevation: 16,
        }}
      >
        {children}
      </Animated.View>
    </View>
  );

  // During active native finger drag-to-open, render inline overlay so iOS/Android
  // never interrupts the active PanResponder touch stream; switch to Modal on release.
  if (Platform.OS !== 'web' && isExternalDragging && !visible) {
    return (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 999,
        }}
      >
        {drawerContent}
      </View>
    );
  }

  return (
    <Modal
      visible={rendered}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={animateClose}
    >
      {drawerContent}
    </Modal>
  );
}
