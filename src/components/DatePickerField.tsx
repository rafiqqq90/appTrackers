import React, { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { FormModal } from './FormModal';
import { formatDisplayDate } from '../utils/formatters';
import { getLocalDateString } from '../utils/id';
import { useThemeColors } from '../theme/useTheme';

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SHORT_MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

interface DatePickerFieldProps {
  /** ISO date string YYYY-MM-DD, or empty/null when unselected in filter mode */
  value: string | null;
  /** Callback receives ISO date string YYYY-MM-DD */
  onChange: (isoDate: string) => void;
  label?: string;
  placeholder?: string;
  compact?: boolean;
  onClear?: () => void;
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

export function DatePickerField({
  value,
  onChange,
  label,
  placeholder = 'dd/mm/yyyy',
  compact = false,
  onClear,
  clearLabel,
}: DatePickerFieldProps) {
  const { colors } = useThemeColors();
  const [open, setOpen] = useState(false);
  const [showMonthYearPicker, setShowMonthYearPicker] = useState(false);
  const parsed = parseIsoParts(value);
  const [viewYear, setViewYear] = useState(parsed.year);
  const [viewMonth, setViewMonth] = useState(parsed.month);

  const todayIso = getLocalDateString();

  const yearOptions = useMemo(() => {
    const currentYear = new Date().getFullYear();
    const minYear = Math.min(currentYear - 35, viewYear - 10);
    const maxYear = Math.max(currentYear + 35, viewYear + 10);
    const years: number[] = [];
    for (let y = minYear; y <= maxYear; y++) {
      years.push(y);
    }
    return years;
  }, [viewYear]);

  const handleOpen = () => {
    const current = parseIsoParts(value);
    setViewYear(current.year);
    setViewMonth(current.month);
    setShowMonthYearPicker(false);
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
    onChange(toIsoDate(viewYear, viewMonth, day));
    setOpen(false);
  };

  const handleSelectToday = () => {
    onChange(todayIso);
    setOpen(false);
  };

  const hasValue = Boolean(value && value.trim().length > 0);

  return (
    <View>
      {label ? (
        <Text
          numberOfLines={1}
          className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5"
        >
          {label}
        </Text>
      ) : null}

      <View
        className={`border border-zinc-200 dark:border-[#242428] rounded-lg flex-row items-center justify-between ${
          compact
            ? 'px-2.5 h-8 bg-white dark:bg-[#141416]'
            : 'px-3 py-2.5 bg-zinc-50 dark:bg-[#101012]'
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
            className={`flex-1 ${compact ? 'text-[14px]' : 'text-[15px]'} ${
              hasValue
                ? 'text-zinc-900 dark:text-[#F4F4F5]'
                : 'text-zinc-400 dark:text-zinc-500'
            }`}
          >
            {hasValue && value ? formatDisplayDate(value) : placeholder}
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

      <FormModal
        visible={open}
        title="Select Date"
        onClose={() => setOpen(false)}
        fullHeight={false}
        scrollable={false}
      >

            {/* Month / Year Navigation */}
            <View className="flex-row items-center justify-between mb-3">
              <Pressable
                onPress={() => {
                  if (showMonthYearPicker) {
                    setViewYear((y) => y - 1);
                  } else {
                    goPrevMonth();
                  }
                }}
                className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center"
              >
                <ChevronLeft size={16} color={colors.iconStrong} />
              </Pressable>

              <Pressable
                onPress={() => setShowMonthYearPicker((prev) => !prev)}
                className="px-3 py-1.5 rounded-lg bg-zinc-100/80 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]"
              >
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[15.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                >
                  {MONTH_NAMES[viewMonth]} {viewYear}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  if (showMonthYearPicker) {
                    setViewYear((y) => y + 1);
                  } else {
                    goNextMonth();
                  }
                }}
                className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A30] items-center justify-center"
              >
                <ChevronRight size={16} color={colors.iconStrong} />
              </Pressable>
            </View>

            {showMonthYearPicker ? (
              <View className="gap-3">
                {/* Year Grid (Scrollable for distant years) */}
                <View>
                  <Text className="text-[12.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Year
                  </Text>
                  <ScrollView
                    className="max-h-[132px] rounded-xl border border-zinc-200/80 dark:border-[#242428] bg-zinc-50/70 dark:bg-[#101012] p-1.5"
                    showsVerticalScrollIndicator
                    nestedScrollEnabled
                  >
                    <View className="flex-row flex-wrap gap-1.5">
                      {yearOptions.map((y) => {
                        const selected = y === viewYear;
                        return (
                          <Pressable
                            key={y}
                            onPress={() => setViewYear(y)}
                            style={{ width: '23.5%' }}
                            className={`py-2 rounded-lg items-center justify-center border ${
                              selected
                                ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                                : 'bg-white dark:bg-[#18181C] border-zinc-200/70 dark:border-[#2A2A30]'
                            }`}
                          >
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className={`text-[13.5px] font-semibold ${
                                selected
                                  ? 'text-white dark:text-[#0A0A0B]'
                                  : 'text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              {y}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                </View>

                {/* Month Grid */}
                <View>
                  <Text className="text-[12.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Month
                  </Text>
                  <View className="flex-row flex-wrap gap-1.5">
                    {SHORT_MONTH_NAMES.map((mName, mIdx) => {
                      const selected = mIdx === viewMonth;
                      return (
                        <Pressable
                          key={mName}
                          onPress={() => {
                            setViewMonth(mIdx);
                            setShowMonthYearPicker(false);
                          }}
                          style={{ width: '23.5%' }}
                          className={`py-2 rounded-lg items-center justify-center border ${
                            selected
                              ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                              : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200/80 dark:border-[#242428]'
                          }`}
                        >
                          <Text
                            className={`text-[13.5px] font-semibold ${
                              selected
                                ? 'text-white dark:text-[#0A0A0B]'
                                : 'text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            {mName}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            ) : (
              <>
            {/* Weekday Header */}
            <View className="flex-row mb-1.5">
              {WEEKDAY_HEADERS.map((wd) => (
                <View key={wd} className="flex-1 items-center">
                  <Text className="text-[13px] font-medium text-zinc-400 dark:text-zinc-500">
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
                    const isSelected = Boolean(value && cellIso === value);
                    const isToday = cellIso === todayIso;

                    return (
                      <View
                        key={colIdx}
                        className="flex-1 items-center justify-center h-9"
                      >
                        <Pressable
                          onPress={() => handleSelectDay(day)}
                          className={`w-8 h-8 rounded-lg items-center justify-center ${
                            isSelected
                              ? 'bg-zinc-900 dark:bg-[#F4F4F5]'
                              : isToday
                              ? 'bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-300 dark:border-[#32323A]'
                              : ''
                          }`}
                        >
                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className={`text-[15px] ${
                              isSelected
                                ? 'text-white dark:text-[#0A0A0B] font-semibold'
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
              </>
            )}

            {/* Footer */}
            <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-zinc-200/80 dark:border-[#242428]">
              <Pressable
                onPress={handleSelectToday}
                className="px-2.5 py-1.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F]"
              >
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200"
                >
                  Today ({formatDisplayDate(todayIso)})
                </Text>
              </Pressable>

              <View className="flex-row items-center gap-2">
                {hasValue && onClear ? (
                  <Pressable
                    onPress={() => {
                      onClear();
                      setOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-red-500/10"
                  >
                    <Text className="text-[14px] font-medium text-red-600 dark:text-red-400">
                      {clearLabel ?? (compact ? 'All Dates' : 'Clear')}
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={() => setOpen(false)}
                  className="px-2.5 py-1.5 rounded-lg"
                >
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                    Close
                  </Text>
                </Pressable>
              </View>
            </View>
      </FormModal>
    </View>
  );
}
