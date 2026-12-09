import React, { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { FormModal } from './FormModal';
import { useThemeColors } from '../theme/useTheme';

export const MONTH_FULL_NAMES = [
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

const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mac',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Ogo',
  'Sep',
  'Okt',
  'Nov',
  'Dis',
];

interface MonthYearSelectorProps {
  year: number;
  month: number; // 0..11
  onChange: (year: number, month: number) => void;
  subtitle?: string;
}

export function MonthYearSelector({
  year,
  month,
  onChange,
  subtitle,
}: MonthYearSelectorProps) {
  const { colors } = useThemeColors();
  const [pickerVisible, setPickerVisible] = useState(false);
  const [pickerYear, setPickerYear] = useState(year);
  const [selectingYear, setSelectingYear] = useState(false);
  const [yearPageStart, setYearPageStart] = useState(year - 5);

  useEffect(() => {
    if (pickerVisible) {
      setPickerYear(year);
      setSelectingYear(false);
      setYearPageStart(year - 5);
    }
  }, [pickerVisible, year]);

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();

  const goPrevMonth = () => {
    if (month === 0) {
      onChange(year - 1, 11);
    } else {
      onChange(year, month - 1);
    }
  };

  const goNextMonth = () => {
    if (month === 11) {
      onChange(year + 1, 0);
    } else {
      onChange(year, month + 1);
    }
  };

  const handleSelectMonth = (mIdx: number) => {
    onChange(pickerYear, mIdx);
    setPickerVisible(false);
  };

  const handleSelectYear = (selectedY: number) => {
    setPickerYear(selectedY);
    setSelectingYear(false);
  };

  const handleJumpCurrent = () => {
    onChange(currentYear, currentMonth);
    setPickerVisible(false);
  };

  const toggleYearPicker = () => {
    if (!selectingYear) {
      setYearPageStart(pickerYear - 5);
    }
    setSelectingYear((prev) => !prev);
  };

  const yearGrid = Array.from({ length: 12 }, (_, idx) => yearPageStart + idx);

  return (
    <>
      <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-3 py-2 flex-row items-center justify-between">
        <Pressable
          onPress={goPrevMonth}
          accessibilityRole="button"
          accessibilityLabel="Bulan sebelumnya"
          className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A32] items-center justify-center"
        >
          <ChevronLeft size={16} color={colors.iconStrong} />
        </Pressable>

        <Pressable
          onPress={() => setPickerVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Pilih bulan dan tahun"
          className="items-center px-3 py-1 rounded-lg active:bg-zinc-100 dark:active:bg-[#1C1C1F]"
        >
          <View className="flex-row items-center gap-2">
            <Text className="text-[15.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
              {MONTH_FULL_NAMES[month]} {year}
            </Text>
            <Calendar size={15} color={colors.iconStrong} />
          </View>
          {subtitle ? (
            <Text className="text-[12.5px] text-zinc-500 dark:text-zinc-500 mt-0.5">
              {subtitle}
            </Text>
          ) : null}
        </Pressable>

        <Pressable
          onPress={goNextMonth}
          accessibilityRole="button"
          accessibilityLabel="Bulan seterusnya"
          className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A32] items-center justify-center"
        >
          <ChevronRight size={16} color={colors.iconStrong} />
        </Pressable>
      </View>

      <FormModal
        visible={pickerVisible}
        title={selectingYear ? 'Pilih Tahun' : 'Pilih Bulan & Tahun'}
        onClose={() => setPickerVisible(false)}
        fullHeight={false}
        scrollable={false}
      >
        {/* Year Header / Switcher (tap year to jump directly to any year) */}
        <View className="flex-row items-center justify-between bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3 py-2 mb-4">
          <Pressable
            onPress={() =>
              selectingYear
                ? setYearPageStart((s) => s - 12)
                : setPickerYear((y) => y - 1)
            }
            className="w-8 h-8 rounded-lg bg-white dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A32] items-center justify-center"
          >
            <ChevronLeft size={16} color={colors.iconStrong} />
          </Pressable>

          <Pressable
            onPress={toggleYearPicker}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Tukar mod pilih tahun"
            className="px-3 py-1"
          >
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-[17px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
            >
              {selectingYear
                ? `${yearPageStart} – ${yearPageStart + 11}`
                : String(pickerYear)}
            </Text>
          </Pressable>

          <Pressable
            onPress={() =>
              selectingYear
                ? setYearPageStart((s) => s + 12)
                : setPickerYear((y) => y + 1)
            }
            className="w-8 h-8 rounded-lg bg-white dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A32] items-center justify-center"
          >
            <ChevronRight size={16} color={colors.iconStrong} />
          </Pressable>
        </View>

        {selectingYear ? (
          /* 12-Year Direct Selection Grid (4 rows x 3 cols) */
          <View className="gap-2 mb-4">
            {[0, 3, 6, 9].map((rowStart) => (
              <View key={rowStart} className="flex-row gap-2">
                {yearGrid.slice(rowStart, rowStart + 3).map((yVal) => {
                  const isSelected = yVal === pickerYear;
                  const isCurrent = yVal === currentYear;
                  return (
                    <Pressable
                      key={yVal}
                      onPress={() => handleSelectYear(yVal)}
                      className={`flex-1 py-2.5 rounded-xl border items-center justify-center ${
                        isSelected
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : isCurrent
                          ? 'bg-zinc-100 dark:bg-[#1C1C20] border-zinc-400 dark:border-zinc-500'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className={`text-[14.5px] font-semibold ${
                          isSelected
                            ? 'text-white dark:text-[#0A0A0B]'
                            : 'text-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        {yVal}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        ) : (
          /* 12 Months Grid (4 rows x 3 cols) */
          <View className="gap-2 mb-4">
            {[0, 3, 6, 9].map((rowStart) => (
              <View key={rowStart} className="flex-row gap-2">
                {MONTH_SHORT_NAMES.slice(rowStart, rowStart + 3).map((label, offset) => {
                  const mIdx = rowStart + offset;
                  const isSelected = pickerYear === year && mIdx === month;
                  const isCurrent = pickerYear === currentYear && mIdx === currentMonth;
                  return (
                    <Pressable
                      key={label}
                      onPress={() => handleSelectMonth(mIdx)}
                      className={`flex-1 py-2.5 rounded-xl border items-center justify-center ${
                        isSelected
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : isCurrent
                          ? 'bg-zinc-100 dark:bg-[#1C1C20] border-zinc-400 dark:border-zinc-500'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        className={`text-[14.5px] font-semibold ${
                          isSelected
                            ? 'text-white dark:text-[#0A0A0B]'
                            : 'text-zinc-800 dark:text-zinc-200'
                        }`}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        )}

        {/* Quick Jump to Current Month */}
        <Pressable
          onPress={handleJumpCurrent}
          className="py-2.5 rounded-xl bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A32] items-center"
        >
          <Text className="text-[14px] font-medium text-zinc-700 dark:text-zinc-300">
            Bulan Ini ({MONTH_FULL_NAMES[currentMonth]} {currentYear})
          </Text>
        </Pressable>
      </FormModal>
    </>
  );
}
