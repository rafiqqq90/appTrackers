import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import { useAppStore } from '../store/useAppStore';

const WEB_PULL_THRESHOLD = 65;
const NATIVE_OVERSCROLL_THRESHOLD = 62;
const REFRESH_HOLD_HEIGHT = 46;

function triggerOverscrollHaptic() {
  try {
    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
    } else {
      // Crisp single Taptic Engine micro-tick (like Threads / iOS native pull-to-refresh)
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  } catch {
    // ignore if device does not support haptics
  }
}

/**
 * Provides unified Threads-like smooth pull-to-refresh:
 * - Tracks 0..1 pullProgress so the Snake Loader draws progressively following finger pull
 * - Fires a subtle haptic vibration once when crossing the overscroll threshold
 * - Supports native iOS/Android RefreshControl + elastic spring pull on Mobile Web
 * - Active-tab re-tap smoothly scrolls to top & triggers refresh
 */
export function useScreenRefresh(routeName: string) {
  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const triggerSync = useAppStore((s) => s.triggerSync);
  const tabRefreshTick = useAppStore((s) => s.tabRefreshTicks[routeName] ?? 0);

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pullProgress, setPullProgress] = useState(0);

  const refreshingRef = useRef(false);
  const prevTickRef = useRef(tabRefreshTick);
  const thresholdHapticFiredRef = useRef(false);

  // Smooth elastic pull height for Web / Mobile Web (0 -> REFRESH_HOLD_HEIGHT -> 0)
  const pullDistance = useRef(new Animated.Value(0)).current;
  const scrollYRef = useRef(0);
  const touchStartYRef = useRef<number | null>(null);
  const lastPullDeltaRef = useRef(0);

  const animatePullTo = useCallback(
    (toValue: number) => {
      Animated.spring(pullDistance, {
        toValue,
        friction: 9,
        tension: 110,
        useNativeDriver: false,
      }).start();
    },
    [pullDistance]
  );

  const handleRefresh = useCallback(async () => {
    if (refreshingRef.current) return;
    refreshingRef.current = true;
    setIsRefreshing(true);
    setPullProgress(1);
    if (Platform.OS === 'web') {
      animatePullTo(REFRESH_HOLD_HEIGHT);
    }
    try {
      await triggerSync();
    } finally {
      refreshingRef.current = false;
      thresholdHapticFiredRef.current = false;
      setIsRefreshing(false);
      setPullProgress(0);
      if (Platform.OS === 'web') {
        animatePullTo(0);
      }
    }
  }, [triggerSync, animatePullTo]);

  // Triggered when the user taps the already-active module in the navbar
  useEffect(() => {
    if (tabRefreshTick === prevTickRef.current) return;
    prevTickRef.current = tabRefreshTick;

    scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    void handleRefresh();
  }, [tabRefreshTick, handleRefresh]);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const y = e.nativeEvent.contentOffset.y;
    scrollYRef.current = y;

    // On Native iOS overscroll (negative contentOffset.y), track unclamped pull progress & fire haptic once
    if (Platform.OS !== 'web' && !refreshingRef.current) {
      if (y < 0) {
        const overscroll = Math.abs(y);
        const progress = overscroll / NATIVE_OVERSCROLL_THRESHOLD;
        setPullProgress(progress);
        if (overscroll >= NATIVE_OVERSCROLL_THRESHOLD && !thresholdHapticFiredRef.current) {
          thresholdHapticFiredRef.current = true;
          triggerOverscrollHaptic();
        }
      } else if (thresholdHapticFiredRef.current) {
        thresholdHapticFiredRef.current = false;
        setPullProgress(0);
      }
    }
  }, []);

  const webPullHandlers =
    Platform.OS === 'web'
      ? {
          onTouchStart: (e: any) => {
            if (refreshingRef.current) return;
            if (scrollYRef.current <= 2) {
              const y = e.nativeEvent?.touches?.[0]?.pageY ?? e.touches?.[0]?.clientY;
              if (typeof y === 'number') {
                touchStartYRef.current = y;
                lastPullDeltaRef.current = 0;
                thresholdHapticFiredRef.current = false;
              }
            } else {
              touchStartYRef.current = null;
            }
          },
          onTouchMove: (e: any) => {
            if (touchStartYRef.current === null || refreshingRef.current) return;
            if (scrollYRef.current > 2) {
              touchStartYRef.current = null;
              lastPullDeltaRef.current = 0;
              thresholdHapticFiredRef.current = false;
              setPullProgress(0);
              animatePullTo(0);
              return;
            }
            const y = e.nativeEvent?.touches?.[0]?.pageY ?? e.touches?.[0]?.clientY;
            if (typeof y !== 'number') return;
            const delta = y - touchStartYRef.current;
            if (delta > 0) {
              lastPullDeltaRef.current = delta;
              const progress = delta / WEB_PULL_THRESHOLD;
              setPullProgress(progress);

              // Fire single crisp haptic tick ONCE per pull when crossing overscroll threshold
              if (delta >= WEB_PULL_THRESHOLD && !thresholdHapticFiredRef.current) {
                thresholdHapticFiredRef.current = true;
                triggerOverscrollHaptic();
              }

              // Smooth rubber-band resistance like iOS / Threads
              const damped = Math.min(72, Math.pow(delta, 0.82) * 1.25);
              pullDistance.setValue(damped);
            } else {
              lastPullDeltaRef.current = 0;
              thresholdHapticFiredRef.current = false;
              setPullProgress(0);
              pullDistance.setValue(0);
            }
          },
          onTouchEnd: () => {
            if (touchStartYRef.current === null) return;
            const delta = lastPullDeltaRef.current;
            touchStartYRef.current = null;
            lastPullDeltaRef.current = 0;

            if (scrollYRef.current <= 2 && delta >= WEB_PULL_THRESHOLD) {
              void handleRefresh();
            } else {
              thresholdHapticFiredRef.current = false;
              setPullProgress(0);
              animatePullTo(0);
            }
          },
          onTouchCancel: () => {
            touchStartYRef.current = null;
            lastPullDeltaRef.current = 0;
            thresholdHapticFiredRef.current = false;
            if (!refreshingRef.current) {
              setPullProgress(0);
              animatePullTo(0);
            }
          },
        }
      : {};

  return {
    scrollViewRef,
    isRefreshing,
    pullDistance,
    pullProgress,
    handleRefresh,
    onScroll,
    webPullHandlers,
  };
}
