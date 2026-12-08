import React, { useMemo, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { addDaysToIso, formatDisplayDate } from '../utils/formatters';
import { getLocalDateString } from '../utils/id';
import { useThemeColors } from '../theme/useTheme';

const MONTH_NAMES = [
  'Januari',
  'Februari',
  'Mac',
  'April',
  'Mei',
  'Jun',
  'Julai',
  'Ogos',
  'September',
  'Oktober',
  'November',
  'Disember',
];

const WEEKDAY_HEADERS = ['Isn', 'Sel', 'Rab', 'Kha', 'Jum', 'Sab', 'Aha'];

export interface DateRange {
  /** ISO date string YYYY-MM-DD */
  startDate: string;
  /** ISO date string YYYY-MM-DD (always >= startDate) */
  endDate: string;
}

interface DateRangePickerFieldProps {
  value: DateRange | null;
  onChange: (range: DateRange) => void;
  onClear?: () => void;
  label?: string;
  placeholder?: string;
  compact?: boolean;
  clearLabel?: string;
}

function parseIsoParts(iso: string | null): { year: number; month: number; day: number } {
  if (iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (match) {
      return {
        year: Number(match[1]),
        month: Number(match[2]) - 1,
        day: Number(match[3]),
      };
    }
  }
  const now = new Date();
  return {
    year: now.getFullYear(),
    month: now.getMonth(),
    day: now.getDate(),
  };
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function DateRangePickerField({
  value,
  onChange,
  onClear,
  label,
  placeholder = 'Pilih Tarikh',
  compact = false,
  clearLabel,
}: DateRangePickerFieldProps) {
  const { colors } = useThemeColors();
  const [open, setOpen] = useState(false);

  const initialParts = parseIsoParts(value?.startDate ?? null);
  const [viewYear, setViewYear] = useState(initialParts.year);
  const [viewMonth, setViewMonth] = useState(initialParts.month);

  const [draftStart, setDraftStart] = useState<string | null>(value?.startDate ?? null);
  const [draftEnd, setDraftEnd] = useState<string | null>(value?.endDate ?? null);

  const todayIso = getLocalDateString();

  const handleOpen = () => {
    const current = parseIsoParts(value?.startDate ?? null);
    setViewYear(current.year);
    setViewMonth(current.month);
    setDraftStart(value?.startDate ?? null);
    setDraftEnd(value?.endDate ?? null);
    setOpen(true);
  };

  const goPrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const calendarCells = useMemo(() => {
    const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: (number | null)[] = [];
    for (let i = 0; i < startOffset; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push(d);
    }
    while (cells.length % 7 !== 0) {
      cells.push(null);
    }
    return cells;
  }, [viewYear, viewMonth]);

  const weeks = useMemo(() => {
    const rows: (number | null)[][] = [];
    for (let i = 0; i < calendarCells.length; i += 7) {
      rows.push(calendarCells.slice(i, i + 7));
    }
    return rows;
  }, [calendarCells]);

  const handleSelectDay = (day: number) => {
    const clickedIso = toIsoDate(viewYear, viewMonth, day);

    if (!draftStart || (draftStart && draftEnd)) {
      setDraftStart(clickedIso);
      setDraftEnd(null);
      return;
    }

    if (clickedIso < draftStart) {
      setDraftEnd(draftStart);
      setDraftStart(clickedIso);
    } else {
      setDraftEnd(clickedIso);
    }
  };

  const applyRangeAndClose = (startDate: string, endDate: string) => {
    onChange({ startDate, endDate });
    setOpen(false);
  };

  const handleApply = () => {
    if (!draftStart) return;
    applyRangeAndClose(draftStart, draftEnd ?? draftStart);
  };

  const handlePresetToday = () => {
    applyRangeAndClose(todayIso, todayIso);
  };

  const handlePresetLast7Days = () => {
    applyRangeAndClose(addDaysToIso(todayIso, -6), todayIso);
  };

  const handlePresetThisMonth = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const lastDay = new Date(y, m + 1, 0).getDate();
    applyRangeAndClose(toIsoDate(y, m, 1), toIsoDate(y, m, lastDay));
  };

  const hasValue = Boolean(value?.startDate && value?.endDate);
  const displayText = hasValue && value
    ? value.startDate === value.endDate
      ? formatDisplayDate(value.startDate)
      : `${formatDisplayDate(value.startDate)} – ${formatDisplayDate(value.endDate)}`
    : placeholder;

  const effectiveEnd = draftEnd ?? draftStart;

  return (
    <View>
      {label ? (
        <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
          {label}
        </Text>
      ) : null}

      <View
        className={`border border-zinc-200 dark:border-[#242428] rounded-lg flex-row items-center justify-between ${
          compact
            ? 'px-3 h-9 md:h-10 bg-white dark:bg-[#141416]'
            : 'px-3 py-2.5 md:py-3 bg-zinc-50 dark:bg-[#101012]'
        }`}
      >
        <Pressable
          onPress={handleOpen}
          className="flex-row items-center gap-2 flex-1 min-w-0"
        >
          <Calendar size={compact ? 13 : 15} color={colors.icon} strokeWidth={1.8} />
          <Text
            numberOfLines={1}
            style={{ fontVariant: ['tabular-nums'] }}
            className={`${compact ? 'text-xs' : 'text-[13px]'} font-mono flex-1 ${
              hasValue
                ? 'text-zinc-900 dark:text-[#F4F4F5]'
                : 'text-zinc-400 dark:text-zinc-500'
            }`}
          >
            {displayText}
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

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <Pressable
          onPress={() => setOpen(false)}
          className="flex-1 justify-center items-center bg-black/55 px-5"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#141416] border border-zinc-200 dark:border-[#242428] rounded-xl p-4 shadow-xl"
          >
            {/* Modal Header */}
            <View className="flex-row items-center justify-between mb-3">
              <View>
                <Text className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                  Pilih Tarikh
                </Text>
                <Text className="text-[11px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                  {!draftStart
                    ? 'Pilih tarikh mula dan tarikh tamat'
                    : !draftEnd
                    ? 'Pilih tarikh tamat (atau tekan Guna untuk 1 hari)'
                    : 'Julat tarikh dipilih'}
                </Text>
              </View>
              <Pressable onPress={() => setOpen(false)} className="p-1">
                <X size={18} color={colors.icon} />
              </Pressable>
            </View>

            {/* Selected Range Preview Pills */}
            <View className="flex-row items-center gap-2 mb-3">
              <View className="flex-1 px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428]">
                <Text className="text-[10px] font-medium text-zinc-400 dark:text-zinc-500">
                  Mula
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-xs font-mono mt-0.5 ${
                    draftStart
                      ? 'text-zinc-900 dark:text-[#F4F4F5] font-semibold'
                      : 'text-zinc-400 dark:text-zinc-600'
                  }`}
                >
                  {draftStart ? formatDisplayDate(draftStart) : 'dd/mm/yyyy'}
                </Text>
              </View>

              <Text className="text-xs text-zinc-400 dark:text-zinc-500">–</Text>

              <View className="flex-1 px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428]">
                <Text className="text-[10px] font-medium text-zinc-400 dark:text-zinc-500">
                  Tamat
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-xs font-mono mt-0.5 ${
                    draftEnd
                      ? 'text-zinc-900 dark:text-[#F4F4F5] font-semibold'
                      : 'text-zinc-400 dark:text-zinc-600'
                  }`}
                >
                  {draftEnd ? formatDisplayDate(draftEnd) : 'dd/mm/yyyy'}
                </Text>
              </View>
            </View>

            {/* Quick Presets */}
            <View className="flex-row items-center gap-1.5 mb-3">
              <Pressable
                onPress={handlePresetToday}
                className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]"
              >
                <Text className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                  Hari Ini
                </Text>
              </Pressable>
              <Pressable
                onPress={handlePresetLast7Days}
                className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]"
              >
                <Text className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                  7 Hari
                </Text>
              </Pressable>
              <Pressable
                onPress={handlePresetThisMonth}
                className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]"
              >
                <Text className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                  Bulan Ini
                </Text>
              </Pressable>
            </View>

            {/* Month Navigation */}
            <View className="flex-row items-center justify-between mb-3">
              <Pressable
                onPress={goPrevMonth}
                className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center"
              >
                <ChevronLeft size={16} color={colors.iconStrong} />
              </Pressable>

              <Text className="text-[13.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                {MONTH_NAMES[viewMonth]} {viewYear}
              </Text>

              <Pressable
                onPress={goNextMonth}
                className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center"
              >
                <ChevronRight size={16} color={colors.iconStrong} />
              </Pressable>
            </View>

            {/* Weekday Header */}
            <View className="flex-row mb-1.5">
              {WEEKDAY_HEADERS.map((wd) => (
                <View key={wd} className="flex-1 items-center">
                  <Text className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                    {wd}
                  </Text>
                </View>
              ))}
            </View>

            {/* Calendar Grid */}
            <View className="gap-0.5">
              {weeks.map((week, rowIdx) => (
                <View key={rowIdx} className="flex-row">
                  {week.map((day, colIdx) => {
                    if (day === null) {
                      return <View key={colIdx} className="flex-1 h-9" />;
                    }

                    const cellIso = toIsoDate(viewYear, viewMonth, day);
                    const isStart = Boolean(draftStart && cellIso === draftStart);
                    const isEnd = Boolean(effectiveEnd && cellIso === effectiveEnd);
                    const isEndpoint = isStart || isEnd;
                    const isInRange = Boolean(
                      draftStart &&
                        effectiveEnd &&
                        draftStart !== effectiveEnd &&
                        cellIso > draftStart &&
                        cellIso < effectiveEnd
                    );
                    const isToday = cellIso === todayIso;
                    const hasSpan = Boolean(
                      draftStart && effectiveEnd && draftStart !== effectiveEnd
                    );

                    return (
                      <View
                        key={colIdx}
                        className="flex-1 items-center justify-center h-9 relative"
                      >
                        {/* Range connector band */}
                        {hasSpan && (isInRange || isStart || isEnd) ? (
                          <View
                            pointerEvents="none"
                            className={`absolute top-0.5 bottom-0.5 bg-zinc-200/80 dark:bg-[#27272E] ${
                              isStart
                                ? 'left-1/2 right-0'
                                : isEnd
                                ? 'left-0 right-1/2'
                                : 'left-0 right-0'
                            }`}
                          />
                        ) : null}

                        <Pressable
                          onPress={() => handleSelectDay(day)}
                          className={`w-8 h-8 rounded-lg items-center justify-center ${
                            isEndpoint
                              ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                              : isToday && !isInRange
                              ? 'bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-300 dark:border-[#32323A]'
                              : ''
                          }`}
                        >
                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className={`text-[13px] font-mono ${
                              isEndpoint
                                ? 'text-white dark:text-[#0A0A0B] font-semibold'
                                : isInRange
                                ? 'text-zinc-900 dark:text-[#F4F4F5] font-medium'
                                : isToday
                                ? 'text-zinc-900 dark:text-[#F4F4F5] font-semibold'
                                : 'text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            {day}
                          </Text>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              ))}
            </View>

            {/* Footer */}
            <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-zinc-200/80 dark:border-[#242428]">
              <View>
                {(hasValue || draftStart) && onClear ? (
                  <Pressable
                    onPress={() => {
                      onClear();
                      setOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-red-500/10"
                  >
                    <Text className="text-xs font-medium text-red-600 dark:text-red-400">
                      {clearLabel ?? (compact ? 'Semua Tarikh' : 'Kosongkan')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>

              <View className="flex-row items-center gap-2">
                <Pressable
                  onPress={() => setOpen(false)}
                  className="px-2.5 py-1.5 rounded-lg"
                >
                  <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                    Batal
                  </Text>
                </Pressable>

                <Pressable
                  onPress={handleApply}
                  disabled={!draftStart}
                  className={`px-3.5 py-1.5 rounded-lg ${
                    draftStart
                      ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                      : 'bg-zinc-200 dark:bg-[#242428]'
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      draftStart
                        ? 'text-white dark:text-[#0A0A0B]'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    Guna
                  </Text>
                </Pressable>
              </View>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
