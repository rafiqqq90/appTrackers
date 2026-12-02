import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Clock, X } from 'lucide-react-native';
import { useThemeColors } from '../theme/useTheme';

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const MINUTES = Array.from({ length: 60 }, (_, i) => i);

const ITEM_HEIGHT = 44;
const VISIBLE_ITEMS = 5;
const WHEEL_HEIGHT = ITEM_HEIGHT * VISIBLE_ITEMS; // 220px
const WHEEL_PADDING = ITEM_HEIGHT * Math.floor(VISIBLE_ITEMS / 2); // 88px

interface TimePickerFieldProps {
  /** Time string in HH:mm format, or empty/null when unset */
  value: string | null;
  /** Callback receives HH:mm string */
  onChange: (time: string) => void;
  label?: string;
  placeholder?: string;
  onClear?: () => void;
  clearLabel?: string;
}

function parseTimeParts(val: string | null): { hour: number; minute: number } {
  if (val) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(val.trim());
    if (match) {
      const h = Math.min(23, Math.max(0, Number(match[1])));
      const m = Math.min(59, Math.max(0, Number(match[2])));
      return { hour: h, minute: m };
    }
  }
  const now = new Date();
  return { hour: now.getHours(), minute: now.getMinutes() };
}

function formatTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

type ScrollViewRef = React.ComponentRef<typeof ScrollView>;

interface WheelColumnProps {
  items: number[];
  selectedValue: number;
  onSelect: (value: number) => void;
  scrollRef: React.RefObject<ScrollViewRef | null>;
}

function WheelColumn({
  items,
  selectedValue,
  onSelect,
  scrollRef,
}: WheelColumnProps) {
  const maxIndex = items.length - 1;

  const syncFromOffset = (offsetY: number) => {
    const idx = Math.min(maxIndex, Math.max(0, Math.round(offsetY / ITEM_HEIGHT)));
    if (items[idx] !== selectedValue) {
      onSelect(items[idx]);
    }
  };

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    syncFromOffset(e.nativeEvent.contentOffset.y);
  };

  const handleTapItem = (idx: number) => {
    onSelect(items[idx]);
    scrollRef.current?.scrollTo({
      y: idx * ITEM_HEIGHT,
      animated: true,
    });
  };

  return (
    <View style={{ height: WHEEL_HEIGHT }} className="flex-1">
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        snapToInterval={ITEM_HEIGHT}
        decelerationRate="fast"
        scrollEventThrottle={16}
        onScroll={handleScroll}
        onMomentumScrollEnd={handleScroll}
        contentContainerStyle={{
          paddingTop: WHEEL_PADDING,
          paddingBottom: WHEEL_PADDING,
        }}
      >
        {items.map((item, idx) => {
          const distance = Math.abs(item - selectedValue);
          const isSelected = distance === 0;
          const isNear = distance === 1;

          return (
            <Pressable
              key={item}
              onPress={() => handleTapItem(idx)}
              style={{ height: ITEM_HEIGHT }}
              className="items-center justify-center"
            >
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className={`font-mono ${
                  isSelected
                    ? 'text-[22px] font-bold text-zinc-900 dark:text-[#F4F4F5]'
                    : isNear
                    ? 'text-[16px] font-medium text-zinc-400 dark:text-zinc-500'
                    : 'text-[13px] text-zinc-300 dark:text-zinc-700'
                }`}
              >
                {String(item).padStart(2, '0')}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

export function TimePickerField({
  value,
  onChange,
  label,
  placeholder = 'Pilih masa',
  onClear,
  clearLabel = 'Kosongkan',
}: TimePickerFieldProps) {
  const { colors } = useThemeColors();
  const [open, setOpen] = useState(false);

  const initial = parseTimeParts(value);
  const [draftHour, setDraftHour] = useState(initial.hour);
  const [draftMinute, setDraftMinute] = useState(initial.minute);

  const hourScrollRef = useRef<ScrollViewRef | null>(null);
  const minuteScrollRef = useRef<ScrollViewRef | null>(null);

  const handleOpen = () => {
    const current = parseTimeParts(value);
    setDraftHour(current.hour);
    setDraftMinute(current.minute);
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      hourScrollRef.current?.scrollTo({
        y: draftHour * ITEM_HEIGHT,
        animated: false,
      });
      minuteScrollRef.current?.scrollTo({
        y: draftMinute * ITEM_HEIGHT,
        animated: false,
      });
    }, 40);
    return () => clearTimeout(timer);
    // Only snap on modal open
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handleNow = () => {
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    setDraftHour(h);
    setDraftMinute(m);
    hourScrollRef.current?.scrollTo({ y: h * ITEM_HEIGHT, animated: true });
    minuteScrollRef.current?.scrollTo({ y: m * ITEM_HEIGHT, animated: true });
  };

  const handleApply = () => {
    onChange(formatTime(draftHour, draftMinute));
    setOpen(false);
  };

  const hasValue = Boolean(value && value.trim().length > 0);

  return (
    <View>
      {label ? (
        <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
          {label}
        </Text>
      ) : null}

      <View className="border border-zinc-200 dark:border-[#242428] rounded-lg flex-row items-center justify-between px-3 py-2.5 bg-zinc-50 dark:bg-[#101012]">
        <Pressable
          onPress={handleOpen}
          className="flex-row items-center gap-2 flex-1"
        >
          <Clock size={15} color={colors.icon} strokeWidth={1.8} />
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className={`text-[13px] font-mono ${
              hasValue
                ? 'text-zinc-900 dark:text-[#F4F4F5]'
                : 'text-zinc-400 dark:text-zinc-500'
            }`}
          >
            {hasValue && value ? value : placeholder}
          </Text>
        </Pressable>

        {hasValue && onClear ? (
          <Pressable
            onPress={onClear}
            hitSlop={8}
            className="ml-1.5 pl-1.5 border-l border-zinc-200 dark:border-[#242428]"
          >
            <X size={13} color={colors.icon} />
          </Pressable>
        ) : null}
      </View>

      {/* Mobile Bottom-Sheet Wheel Time Picker */}
      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          onPress={() => setOpen(false)}
          className="flex-1 justify-end bg-black/50"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="bg-white dark:bg-[#141416] border-t border-zinc-200 dark:border-[#242428] rounded-t-2xl px-5 pt-2.5 pb-7 max-w-2xl w-full self-center"
          >
            {/* Bottom-sheet grabber pill */}
            <View className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700 self-center mb-3.5" />

            {/* Header */}
            <View className="flex-row items-center justify-between mb-3">
              <View>
                <Text className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                  {label ? `Pilih ${label}` : 'Pilih Masa'}
                </Text>
                <Text className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                  Tatal atau tekan untuk pilih jam &amp; minit
                </Text>
              </View>

              <Pressable
                onPress={handleNow}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30]"
              >
                <Text className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                  Sekarang
                </Text>
              </Pressable>
            </View>

            {/* Column Labels */}
            <View className="flex-row items-center mb-1 px-4">
              <Text className="flex-1 text-center text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                Jam
              </Text>
              <View className="w-6" />
              <Text className="flex-1 text-center text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                Minit
              </Text>
            </View>

            {/* Wheel Container with Center Selection Highlight Band */}
            <View
              style={{ height: WHEEL_HEIGHT }}
              className="relative flex-row items-center px-4 mb-3.5 overflow-hidden"
            >
              {/* Center Selection Highlight Bar */}
              <View
                pointerEvents="none"
                style={{
                  top: WHEEL_PADDING,
                  height: ITEM_HEIGHT,
                }}
                className="absolute left-2 right-2 rounded-xl bg-zinc-100 dark:bg-[#1E1E24] border border-zinc-200/90 dark:border-[#2E2E38]"
              />

              <WheelColumn
                items={HOURS}
                selectedValue={draftHour}
                onSelect={setDraftHour}
                scrollRef={hourScrollRef}
              />

              <View className="w-6 items-center justify-center">
                <Text className="text-xl font-bold font-mono text-zinc-900 dark:text-[#F4F4F5]">
                  :
                </Text>
              </View>

              <WheelColumn
                items={MINUTES}
                selectedValue={draftMinute}
                onSelect={setDraftMinute}
                scrollRef={minuteScrollRef}
              />
            </View>

            {/* Thumb-friendly Bottom Action Row */}
            <View className="flex-row items-center gap-2">
              {hasValue && onClear ? (
                <Pressable
                  onPress={() => {
                    onClear();
                    setOpen(false);
                  }}
                  className="px-3.5 py-3 rounded-xl bg-red-500/10 border border-red-500/20 items-center justify-center"
                >
                  <Text className="text-xs font-semibold text-red-600 dark:text-red-400">
                    {clearLabel}
                  </Text>
                </Pressable>
              ) : (
                <Pressable
                  onPress={() => setOpen(false)}
                  className="px-4 py-3 rounded-xl bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
                >
                  <Text className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                    Batal
                  </Text>
                </Pressable>
              )}

              <Pressable
                onPress={handleApply}
                className="flex-1 py-3 rounded-xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center"
              >
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13.5px] font-semibold text-white dark:text-[#0A0A0B]"
                >
                  Pilih {formatTime(draftHour, draftMinute)}
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
