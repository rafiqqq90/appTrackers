import React, { useEffect, useRef } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import {
  useModalBackdropStore,
  type ActiveConfirmDialog,
} from '../theme/useModalBackdrop';
import { useLanguage } from '../i18n/useLanguage';
import { useThemeColors } from '../theme/useTheme';

interface ConfirmDeleteModalProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Shared confirmation card rendered either inside an active FormModal
 * (when a Bottom Sheet is open, avoiding iOS/Web stacked Modal z-index bugs)
 * or inside its own standalone Modal when no Bottom Sheet is open.
 */
export function ConfirmDeleteCard({
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
}: ActiveConfirmDialog) {
  const { colors } = useThemeColors();
  const { pick } = useLanguage();

  return (
    <Pressable
      onPress={onCancel}
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        zIndex: 9999,
        elevation: 30,
        backgroundColor: 'rgba(0, 0, 0, 0.72)',
        justifyContent: 'center',
        alignItems: 'center',
        paddingHorizontal: 20,
      }}
    >
      <Pressable
        onPress={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 384,
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: 16,
          padding: 20,
        }}
      >
        <Text className="text-[17.5px] md:text-[18.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
          {title}
        </Text>
        <Text className="text-[14px] md:text-[15px] text-zinc-500 dark:text-zinc-400 mt-1.5 leading-5">
          {message}
        </Text>

        <View className="flex-row gap-2.5 mt-5">
          <Pressable
            onPress={onCancel}
            className="flex-1 py-2.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] items-center"
          >
            <Text className="text-[14px] md:text-[15px] font-semibold text-zinc-700 dark:text-zinc-300">
              {pick('Cancel', 'Batal')}
            </Text>
          </Pressable>

          <Pressable
            onPress={onConfirm}
            className="flex-1 py-2.5 rounded-lg bg-red-600 items-center"
          >
            <Text className="text-[14px] md:text-[15px] font-semibold text-white">
              {confirmLabel}
            </Text>
          </Pressable>
        </View>
      </Pressable>
    </Pressable>
  );
}

export function ConfirmDeleteModal({
  visible,
  title,
  message,
  confirmLabel,
  onCancel,
  onConfirm,
}: ConfirmDeleteModalProps) {
  const { pick } = useLanguage();
  const resolvedConfirmLabel = confirmLabel ?? pick('Yes, Delete', 'Ya, Padam');
  const openCount = useModalBackdropStore((s) => s.openCount);
  const setActiveConfirm = useModalBackdropStore((s) => s.setActiveConfirm);

  const onCancelRef = useRef(onCancel);
  const onConfirmRef = useRef(onConfirm);
  onCancelRef.current = onCancel;
  onConfirmRef.current = onConfirm;

  // When a FormModal Bottom Sheet is open, host the confirm dialog inside FormModal's portal
  const hostInsideSheet = openCount > 0;

  useEffect(() => {
    if (visible && hostInsideSheet) {
      setActiveConfirm({
        title,
        message,
        confirmLabel: resolvedConfirmLabel,
        onCancel: () => onCancelRef.current(),
        onConfirm: () => onConfirmRef.current(),
      });
      return () => {
        setActiveConfirm(null);
      };
    }
    if (!visible) {
      setActiveConfirm(null);
    }
      }, [visible, hostInsideSheet, title, message, resolvedConfirmLabel, setActiveConfirm]);

  if (!visible || hostInsideSheet) {
    return null;
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      <ConfirmDeleteCard
        title={title}
        message={message}
        confirmLabel={resolvedConfirmLabel}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />
    </Modal>
  );
}
