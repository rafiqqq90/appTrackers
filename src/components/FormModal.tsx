import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { MoreVertical, Trash2, X } from 'lucide-react-native';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

interface FormModalProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** When provided (edit mode), replaces the header (X) with a 3-dot menu containing Delete & Close */
  onDelete?: () => void;
  deleteLabel?: string;
  children: React.ReactNode;
  /** Whether the modal body scrolls when content exceeds viewport height (default: true) */
  scrollable?: boolean;
}

export function FormModal({
  visible,
  title,
  onClose,
  onDelete,
  deleteLabel = 'Padam',
  children,
  scrollable = true,
}: FormModalProps) {
  const { colors } = useThemeColors();
  const { iconMd } = useResponsive();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!visible) setMenuOpen(false);
  }, [visible]);

  const handleClose = () => {
    setMenuOpen(false);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="fade"
      transparent
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        className="flex-1"
      >
        <Pressable
          onPress={handleClose}
          className="flex-1 justify-center items-center bg-black/55 px-4 py-5"
        >
          <Pressable
            onPress={(e) => {
              e.stopPropagation();
              if (menuOpen) setMenuOpen(false);
            }}
            className="w-full max-w-lg md:max-w-xl max-h-[82%] bg-white dark:bg-[#141416] border border-zinc-200 dark:border-[#242428] rounded-2xl overflow-hidden shadow-2xl"
          >
            {/* Modal Header */}
            <View className="relative z-30 flex-row items-center justify-between px-5 md:px-6 pt-4 pb-3 border-b border-black/5 dark:border-white/5">
              <Text
                numberOfLines={1}
                className="text-[16px] md:text-[17px] lg:text-[18px] font-semibold text-zinc-900 dark:text-[#F4F4F5] flex-1 pr-3"
              >
                {title}
              </Text>

              {onDelete ? (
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
              ) : (
                <Pressable
                  onPress={handleClose}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Tutup"
                  className="w-8 h-8 md:w-9 md:h-9 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
                >
                  <X size={iconMd} color={colors.iconStrong} />
                </Pressable>
              )}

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
                    <Text className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Tutup
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      setMenuOpen(false);
                      onDelete();
                    }}
                    className="bg-red-600 active:bg-red-700 rounded-lg px-3 py-2 flex-row items-center gap-2"
                  >
                    <Trash2 size={14} color="#FFFFFF" />
                    <Text className="text-xs font-semibold text-white">
                      {deleteLabel}
                    </Text>
                  </Pressable>
                </View>
              ) : null}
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
