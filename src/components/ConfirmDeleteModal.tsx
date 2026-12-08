import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import { useThemeColors } from '../theme/useTheme';

interface ConfirmDeleteModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDeleteModal({
  visible,
  title,
  message,
  confirmLabel = 'Ya, Padam',
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const { colors } = useThemeColors();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <Pressable
        onPress={onCancel}
        className="flex-1 bg-black/70 justify-center items-center px-5"
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="w-full max-w-sm bg-white dark:bg-[#141416] border border-zinc-200 dark:border-[#242428] rounded-2xl p-5 shadow-2xl"
        >
          <View className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/25 items-center justify-center mb-3">
            <Trash2 size={18} color={colors.danger} />
          </View>

          <Text className="text-[15.5px] md:text-[16.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
            {title}
          </Text>
          <Text className="text-xs md:text-[13px] text-zinc-500 dark:text-zinc-400 mt-1.5 leading-5">
            {message}
          </Text>

          <View className="flex-row gap-2.5 mt-5">
            <Pressable
              onPress={onCancel}
              className="flex-1 py-2.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] items-center"
            >
              <Text className="text-xs md:text-[13px] font-semibold text-zinc-700 dark:text-zinc-300">
                Batal
              </Text>
            </Pressable>

            <Pressable
              onPress={onConfirm}
              className="flex-1 py-2.5 rounded-lg bg-red-600 items-center"
            >
              <Text className="text-xs md:text-[13px] font-semibold text-white">
                {confirmLabel}
              </Text>
            </Pressable>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
