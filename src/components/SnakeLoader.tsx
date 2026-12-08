import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useThemeColors } from '../theme/useTheme';

interface SnakeLoaderProps {
  size?: number;
  strokeWidth?: number;
  color?: string;
  /**
   * Optional 0..1 finger-driven pull progress before overscroll release.
   * When provided, the snake arc draws & rotates directly with the user's pull.
   * When omitted, runs the continuous Path Trim / Snake Loader loop.
   */
  pullProgress?: number;
}

/**
 * Path Trim / Snake Loader (Garisan Mengejar Ekor):
 * - Pull phase (pullProgress 0..1): arc draws progressively following finger pull
 * - Refreshing phase: SVG stroke arc whose head extends and tail chases it around the ring
 */
export function SnakeLoader({
  size = 19,
  strokeWidth = 2.2,
  color,
  pullProgress,
}: SnakeLoaderProps) {
  const { isDark } = useThemeColors();
  const isPulling = typeof pullProgress === 'number';
  const rawPull = isPulling ? Math.max(0, pullProgress) : 0;
  const clampedFill = Math.min(1, rawPull);

  const strokeColor =
    color ?? (isPulling && rawPull < 1 ? '#71717A' : '#FFFFFF');
  const trackColor = isDark ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';

  const center = size / 2;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  const spinAnim = useRef(new Animated.Value(0)).current;
  const [dashState, setDashState] = useState({
    length: circumference * 0.14,
    offset: 0,
  });

  // Continuous rotation loop (active only during refreshing phase)
  useEffect(() => {
    if (isPulling) {
      spinAnim.stopAnimation();
      spinAnim.setValue(0);
      return;
    }

    spinAnim.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spinAnim, {
        toValue: 1,
        duration: 1200,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [spinAnim, isPulling]);

  // Smooth Path Trim (active only during refreshing phase)
  useEffect(() => {
    if (isPulling) return;

    let rafId = 0;
    const cycleMs = 1350;
    const startTime = Date.now();

    const easeInOutCubic = (t: number) =>
      t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

    const tick = () => {
      const elapsed = (Date.now() - startTime) % cycleMs;
      const phase = elapsed / cycleMs;

      if (phase < 0.5) {
        const p = easeInOutCubic(phase * 2);
        const length = circumference * (0.1 + 0.64 * p);
        const offset = -circumference * (0.12 * p);
        setDashState({ length, offset });
      } else {
        const p = easeInOutCubic((phase - 0.5) * 2);
        const length = circumference * (0.74 - 0.64 * p);
        const offset = -circumference * (0.12 + 0.88 * p);
        setDashState({ length, offset });
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [circumference, isPulling]);

  const rotate = spinAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  // Finger-driven arc length (fills up to 1.0) & continuous rotation (keeps spinning past 1.0 as user pulls further)
  const activeLength = isPulling
    ? circumference * (0.06 + 0.78 * clampedFill)
    : dashState.length;
  const activeOffset = isPulling ? 0 : dashState.offset;
  const pullRotationDeg = isPulling ? -90 + rawPull * 300 : -90;

  return (
    <View
      style={{ width: size, height: size }}
      className="items-center justify-center shrink-0"
    >
      <Animated.View
        style={{
          width: size,
          height: size,
          transform: isPulling ? [] : [{ rotate }],
        }}
      >
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={trackColor}
            strokeWidth={strokeWidth}
          />
          <Circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${activeLength} ${circumference}`}
            strokeDashoffset={activeOffset}
            transform={`rotate(${pullRotationDeg} ${center} ${center})`}
          />
        </Svg>
      </Animated.View>
    </View>
  );
}
