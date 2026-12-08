import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { X } from 'lucide-react-native';
import { useThemeColors } from '../theme/useTheme';

interface FormModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  /** Whether the modal body scrolls when content exceeds viewport height (default: true) */
  scrollable?: boolean;
}

export function FormModal({
  visible,
  title,
  onClose,
  children,
  scrollable = true,
}: FormModalProps) {
  const { colors } = useThemeColors();

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1"
      >
        <Pressable
          onPress={onClose}
          className="flex-1 justify-center items-center bg-black/55 px-4 py-5"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[82%] bg-white dark:bg-[#141416] border border-zinc-200 dark:border-[#242428] rounded-2xl overflow-hidden shadow-2xl"
          >
            {/* Modal Header */}
            <View className="flex-row items-center justify-between px-5 pt-4 pb-3 border-b border-black/5 dark:border-white/5">
              <Text
                numberOfLines={1}
                className="text-base font-semibold text-zinc-900 dark:text-[#F4F4F5] flex-1 pr-3"
              >
                {title}
              </Text>
              <Pressable
                onPress={onClose}
                hitSlop={8}
                className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
              >
                <X size={16} color={colors.iconStrong} />
              </Pressable>
            </View>

            {/* Modal Body */}
            {visible ? (
              scrollable ? (
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  automaticallyAdjustKeyboardInsets
                  showsVerticalScrollIndicator={false}
                  contentContainerClassName="p-5"
                >
                  {children}
                </ScrollView>
              ) : (
                <View className="p-5">{children}</View>
              )
            ) : null}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
