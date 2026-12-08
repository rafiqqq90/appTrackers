import React, { useEffect, useRef } from 'react';
import { Animated, Platform } from 'react-native';
import { SnakeLoader } from './SnakeLoader';

interface PullRefreshSpacerProps {
  pullDistance: Animated.Value;
  pullProgress: number;
  isRefreshing: boolean;
}

/**
 * Smooth elastic pull-to-refresh spacer for Mobile Web / Web:
 * - Before overscroll (0..1): SnakeLoader arc draws progressively following finger pull
 * - At overscroll threshold: subtle tactile spring pop + bright white snap
 * - Refreshing: transitions seamlessly into continuous SnakeLoader loop
 */
export function PullRefreshSpacer({
  pullDistance,
  pullProgress,
  isRefreshing,
}: PullRefreshSpacerProps) {
  const popScale = useRef(new Animated.Value(1)).current;
  const prevReachedRef = useRef(false);

  useEffect(() => {
    const reached = pullProgress >= 1 && !isRefreshing;
    if (reached && !prevReachedRef.current) {
      Animated.sequence([
        Animated.spring(popScale, {
          toValue: 1.18,
          friction: 5,
          tension: 260,
          useNativeDriver: true,
        }),
        Animated.spring(popScale, {
          toValue: 1,
          friction: 6,
          tension: 180,
          useNativeDriver: true,
        }),
      ]).start();
    }
    prevReachedRef.current = reached;
  }, [pullProgress, isRefreshing, popScale]);

  if (Platform.OS !== 'web') return null;

  const opacity = pullDistance.interpolate({
    inputRange: [0, 10, 36],
    outputRange: [0, 0.55, 1],
    extrapolate: 'clamp',
  });

  const baseScale = pullDistance.interpolate({
    inputRange: [0, 46, 72],
    outputRange: [0.7, 1, 1.06],
    extrapolate: 'clamp',
  });

  return (
    <Animated.View
      style={{
        height: pullDistance,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Animated.View
        style={{
          opacity,
          transform: [{ scale: baseScale }],
        }}
      >
        <Animated.View style={{ transform: [{ scale: popScale }] }}>
          <SnakeLoader
            size={21}
            strokeWidth={2.2}
            color={isRefreshing || pullProgress >= 1 ? '#FFFFFF' : '#71717A'}
            pullProgress={isRefreshing ? undefined : pullProgress}
          />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  );
}
