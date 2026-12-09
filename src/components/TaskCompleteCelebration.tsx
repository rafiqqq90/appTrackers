import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Modal, Pressable, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useThemeColors } from '../theme/useTheme';

interface TaskCompleteCelebrationProps {
  visible: boolean;
  onFinish: () => void;
}

/**
 * Centered celebration overlay with a bouncy emerald ✅ checkmark,
 * expanding glow ring, and smooth fade-out when all daily tasks are completed.
 */
export function TaskCompleteCelebration({
  visible,
  onFinish,
}: TaskCompleteCelebrationProps) {
  const { colors } = useThemeColors();
  const containerOpacity = useRef(new Animated.Value(0)).current;
  const badgeScale = useRef(new Animated.Value(0.3)).current;
  const checkScale = useRef(new Animated.Value(0.2)).current;
  const ringScale = useRef(new Animated.Value(0.7)).current;
  const ringOpacity = useRef(new Animated.Value(0.7)).current;

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    if (!visible) return;

    containerOpacity.setValue(0);
    badgeScale.setValue(0.3);
    checkScale.setValue(0.2);
    ringScale.setValue(0.75);
    ringOpacity.setValue(0.75);

    const anim = Animated.sequence([
      Animated.parallel([
        Animated.timing(containerOpacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.spring(badgeScale, {
          toValue: 1,
          damping: 11,
          stiffness: 220,
          mass: 0.75,
          useNativeDriver: true,
        }),
        Animated.sequence([
          Animated.delay(70),
          Animated.spring(checkScale, {
            toValue: 1,
            damping: 10,
            stiffness: 260,
            useNativeDriver: true,
          }),
        ]),
        Animated.parallel([
          Animated.timing(ringScale, {
            toValue: 1.95,
            duration: 680,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(ringOpacity, {
            toValue: 0,
            duration: 680,
            easing: Easing.out(Easing.quad),
            useNativeDriver: true,
          }),
        ]),
      ]),
      Animated.delay(750),
      Animated.timing(containerOpacity, {
        toValue: 0,
        duration: 240,
        useNativeDriver: true,
      }),
    ]);

    anim.start(({ finished }) => {
      if (finished) {
        onFinishRef.current();
      }
    });

    return () => anim.stop();
  }, [visible, containerOpacity, badgeScale, checkScale, ringScale, ringOpacity]);

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onFinish}
    >
      <Pressable
        onPress={onFinish}
        className="flex-1 items-center justify-center px-6"
        style={{ backgroundColor: 'rgba(0, 0, 0, 0.45)' }}
      >
        <Animated.View
          style={{
            opacity: containerOpacity,
            transform: [{ scale: badgeScale }],
            backgroundColor: colors.card,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: 24,
            paddingHorizontal: 28,
            paddingVertical: 24,
            alignItems: 'center',
          }}
        >
          <View className="w-20 h-20 items-center justify-center">
            {/* Expanding emerald pulse ring */}
            <Animated.View
              pointerEvents="none"
              style={{
                position: 'absolute',
                width: 68,
                height: 68,
                borderRadius: 34,
                borderWidth: 2.5,
                borderColor: '#10B981',
                opacity: ringOpacity,
                transform: [{ scale: ringScale }],
              }}
            />

            {/* Solid emerald checkmark circle */}
            <View
              style={{
                width: 68,
                height: 68,
                borderRadius: 34,
                backgroundColor: '#10B981',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Animated.View style={{ transform: [{ scale: checkScale }] }}>
                <Check size={34} color="#FFFFFF" strokeWidth={3.2} />
              </Animated.View>
            </View>
          </View>

          <Text className="text-[17px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-3">
            Semua Tugasan Selesai
          </Text>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}
