import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { Check } from 'lucide-react-native';
import Svg, { Circle } from 'react-native-svg';
import { useThemeColors } from '../theme/useTheme';

interface ProgressRingProps {
  /** Progress ratio between 0 and 1 */
  progress: number;
  size?: number;
}

/**
 * Things 3 style dual-ring pie progress indicator:
 * An outer hairline ring + an inner sweeping pie wedge that fills cleanly as tasks complete.
 * When 100% complete, displays a filled emerald ✅ with a smooth concentric wave animation.
 */
export function ProgressRing({ progress, size = 34 }: ProgressRingProps) {
  const { isDark } = useThemeColors();
  const clamped = Math.max(0, Math.min(1, progress));
  const center = size / 2;
  const outerRadius = center - 2;
  const pieRadius = (outerRadius - 2.5) / 2;
  const circumference = 2 * Math.PI * pieRadius;
  const strokeDashoffset = circumference * (1 - clamped);

  const ringStroke = isDark ? '#2E2E36' : '#D4D4D8';
  const fillStroke = '#10B981';
  const isComplete = clamped >= 1;

  const badgeScale = useRef(new Animated.Value(1)).current;
  const wave1 = useRef(new Animated.Value(0)).current;
  const wave2 = useRef(new Animated.Value(0)).current;
  const prevCompleteRef = useRef(isComplete);

  useEffect(() => {
    if (!isComplete) {
      prevCompleteRef.current = false;
      wave1.stopAnimation();
      wave2.stopAnimation();
      wave1.setValue(0);
      wave2.setValue(0);
      badgeScale.setValue(1);
      return;
    }

    // Only play spring pop + single wave burst once when transitioning from incomplete -> 100% complete
    if (!prevCompleteRef.current) {
      prevCompleteRef.current = true;
      badgeScale.setValue(0.72);
      wave1.setValue(0);
      wave2.setValue(0);

      Animated.spring(badgeScale, {
        toValue: 1,
        friction: 4.5,
        tension: 200,
        useNativeDriver: true,
      }).start();

      const singleWave1 = Animated.timing(wave1, {
        toValue: 1,
        duration: 950,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      });

      const singleWave2 = Animated.sequence([
        Animated.delay(220),
        Animated.timing(wave2, {
          toValue: 1,
          duration: 950,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]);

      singleWave1.start();
      singleWave2.start();
    }
  }, [isComplete, badgeScale, wave1, wave2]);

  const wave1Scale = wave1.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.85],
  });
  const wave1Opacity = wave1.interpolate({
    inputRange: [0, 0.08, 0.3, 1],
    outputRange: [0, 0.55, 0.35, 0],
  });

  const wave2Scale = wave2.interpolate({
    inputRange: [0, 1],
    outputRange: [1, 1.85],
  });
  const wave2Opacity = wave2.interpolate({
    inputRange: [0, 0.08, 0.3, 1],
    outputRange: [0, 0.45, 0.28, 0],
  });

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'visible',
      }}
    >
      {isComplete ? (
        <>
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size - 4,
              height: size - 4,
              borderRadius: (size - 4) / 2,
              borderWidth: 1.75,
              borderColor: fillStroke,
              opacity: wave1Opacity,
              transform: [{ scale: wave1Scale }],
            }}
          />
          <Animated.View
            pointerEvents="none"
            style={{
              position: 'absolute',
              width: size - 4,
              height: size - 4,
              borderRadius: (size - 4) / 2,
              borderWidth: 1.5,
              borderColor: fillStroke,
              opacity: wave2Opacity,
              transform: [{ scale: wave2Scale }],
            }}
          />
        </>
      ) : null}

      <Animated.View
        style={{
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ scale: badgeScale }],
        }}
      >
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={center}
            cy={center}
            r={outerRadius}
            fill={isComplete ? fillStroke : 'none'}
            stroke={isComplete ? fillStroke : ringStroke}
            strokeWidth={1.5}
          />
          {clamped > 0 && !isComplete ? (
            <Circle
              cx={center}
              cy={center}
              r={pieRadius}
              fill="none"
              stroke={fillStroke}
              strokeWidth={pieRadius * 2}
              strokeDasharray={`${circumference} ${circumference}`}
              strokeDashoffset={strokeDashoffset}
              transform={`rotate(-90 ${center} ${center})`}
            />
          ) : null}
        </Svg>
        {isComplete ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Check size={Math.round(size * 0.52)} color="#FFFFFF" strokeWidth={3} />
          </View>
        ) : null}
      </Animated.View>
    </View>
  );
}
