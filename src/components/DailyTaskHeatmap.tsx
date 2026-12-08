import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Flame } from 'lucide-react-native';
import type { TaskCompletion } from '../types/models';
import {
  addDaysToIso,
  calculateDailyStreak,
  formatDisplayDate,
} from '../utils/formatters';
import { getLocalDateString } from '../utils/id';

const MONTH_SHORT = [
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

const WEEKDAY_LABELS = ['Isn', '', 'Rab', '', 'Jum', '', 'Aha'];

interface DailyTaskHeatmapProps {
  taskId: string;
  completions: TaskCompletion[];
  /** Number of weeks to render (default 14 weeks ~ 3.5 months) */
  weeksCount?: number;
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function calculateBestStreak(dates: Set<string>): number {
  if (dates.size === 0) return 0;
  const sorted = Array.from(dates).sort();
  let best = 1;
  let current = 1;
  for (let i = 1; i < sorted.length; i++) {
    const expectedNext = addDaysToIso(sorted[i - 1], 1);
    if (sorted[i] === expectedNext) {
      current += 1;
      if (current > best) best = current;
    } else {
      current = 1;
    }
  }
  return best;
}

export function DailyTaskHeatmap({
  taskId,
  completions,
  weeksCount = 14,
}: DailyTaskHeatmapProps) {
  const todayIso = getLocalDateString();
  const [selectedIso, setSelectedIso] = useState<string | null>(todayIso);

  const completedDates = useMemo(() => {
    const set = new Set<string>();
    for (const c of completions) {
      if (c.taskId === taskId && c.status === 'completed' && !c.deletedAt) {
        set.add(c.scheduledDate);
      }
    }
    return set;
  }, [taskId, completions]);

  const currentStreak = useMemo(
    () => calculateDailyStreak(taskId, completions, todayIso),
    [taskId, completions, todayIso]
  );

  const bestStreak = useMemo(
    () => calculateBestStreak(completedDates),
    [completedDates]
  );

  const { columns, monthHeaders } = useMemo(() => {
    const [ty, tm, td] = todayIso.split('-').map(Number);
    const todayDate = new Date(ty, tm - 1, td);
    // Monday = 0 .. Sunday = 6
    const todayDow = (todayDate.getDay() + 6) % 7;
    const currentWeekMonday = new Date(ty, tm - 1, td - todayDow);
    const startMonday = new Date(
      currentWeekMonday.getFullYear(),
      currentWeekMonday.getMonth(),
      currentWeekMonday.getDate() - (weeksCount - 1) * 7
    );

    const cols: { iso: string; isFuture: boolean; isToday: boolean }[][] = [];
    const headers: { colIdx: number; label: string }[] = [];
    let lastMonth = -1;

    for (let w = 0; w < weeksCount; w++) {
      const col: { iso: string; isFuture: boolean; isToday: boolean }[] = [];
      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(
          startMonday.getFullYear(),
          startMonday.getMonth(),
          startMonday.getDate() + w * 7 + d
        );
        const iso = toIso(cellDate);
        if (d === 0) {
          const m = cellDate.getMonth();
          if (m !== lastMonth) {
            headers.push({ colIdx: w, label: MONTH_SHORT[m] });
            lastMonth = m;
          }
        }
        col.push({
          iso,
          isFuture: iso > todayIso,
          isToday: iso === todayIso,
        });
      }
      cols.push(col);
    }

    return { columns: cols, monthHeaders: headers };
  }, [todayIso, weeksCount]);

  const monthByCol = useMemo(() => {
    const map = new Map<number, string>();
    for (const h of monthHeaders) {
      map.set(h.colIdx, h.label);
    }
    return map;
  }, [monthHeaders]);

  const selectedDone = selectedIso ? completedDates.has(selectedIso) : false;

  return (
    <View className="mb-4 bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3.5">
      {/* Header + Stats */}
      <View className="flex-row items-center justify-between mb-3">
        <Text className="text-xs font-semibold text-zinc-900 dark:text-[#F4F4F5]">
          Rekod Harian (Heatmap)
        </Text>

        <View className="flex-row items-center gap-1 px-2 py-0.5 rounded-md bg-orange-500/10 border border-orange-500/25">
          <Flame size={11} color="#F97316" strokeWidth={2.2} />
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-[11px] font-mono font-semibold text-orange-600 dark:text-orange-400"
          >
            {currentStreak} hari
          </Text>
        </View>
      </View>

      {/* 3 Compact Metrics */}
      <View className="flex-row gap-2 mb-3">
        <View className="flex-1 rounded-lg bg-white dark:bg-[#141416] border border-zinc-200/80 dark:border-[#242428] px-2.5 py-1.5">
          <Text className="text-[10px] text-zinc-500 dark:text-zinc-400">
            Streak Semasa
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-xs font-mono font-semibold text-orange-500 mt-0.5"
          >
            {currentStreak} hari
          </Text>
        </View>

        <View className="flex-1 rounded-lg bg-white dark:bg-[#141416] border border-zinc-200/80 dark:border-[#242428] px-2.5 py-1.5">
          <Text className="text-[10px] text-zinc-500 dark:text-zinc-400">
            Rekod Terbaik
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-xs font-mono font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
          >
            {bestStreak} hari
          </Text>
        </View>

        <View className="flex-1 rounded-lg bg-white dark:bg-[#141416] border border-zinc-200/80 dark:border-[#242428] px-2.5 py-1.5">
          <Text className="text-[10px] text-zinc-500 dark:text-zinc-400">
            Jumlah Siap
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-xs font-mono font-semibold text-emerald-500 mt-0.5"
          >
            {completedDates.size} hari
          </Text>
        </View>
      </View>

      {/* Heatmap Grid */}
      <View className="flex-row">
        {/* Weekday Axis Labels */}
        <View className="mr-1.5 pt-4 gap-[3px]">
          {WEEKDAY_LABELS.map((lbl, idx) => (
            <View key={idx} className="h-[14px] justify-center">
              <Text className="text-[9px] font-mono text-zinc-400 dark:text-zinc-500 w-5">
                {lbl}
              </Text>
            </View>
          ))}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="flex-1"
        >
          <View>
            {/* Month Labels */}
            <View className="flex-row gap-[3px] mb-1 h-3">
              {columns.map((_, colIdx) => (
                <View key={colIdx} className="w-[14px]">
                  {monthByCol.has(colIdx) ? (
                    <Text
                      numberOfLines={1}
                      className="text-[9px] font-mono text-zinc-400 dark:text-zinc-500 w-7"
                    >
                      {monthByCol.get(colIdx)}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>

            {/* 7 Rows x N Weeks */}
            <View className="flex-row gap-[3px]">
              {columns.map((col, colIdx) => (
                <View key={colIdx} className="gap-[3px]">
                  {col.map((cell) => {
                    if (cell.isFuture) {
                      return (
                        <View
                          key={cell.iso}
                          className="w-[14px] h-[14px] rounded-[3px] bg-zinc-200/30 dark:bg-[#18181D] opacity-30"
                        />
                      );
                    }

                    const isDone = completedDates.has(cell.iso);
                    const isSelected = selectedIso === cell.iso;

                    return (
                      <Pressable
                        key={cell.iso}
                        onPress={() => setSelectedIso(cell.iso)}
                        className={`w-[14px] h-[14px] rounded-[3px] ${
                          isDone
                            ? cell.isToday
                              ? 'bg-emerald-400'
                              : 'bg-emerald-500'
                            : 'bg-zinc-200/80 dark:bg-[#1C1C22]'
                        } ${
                          isSelected
                            ? 'border border-zinc-900 dark:border-white'
                            : cell.isToday
                            ? 'border border-zinc-500 dark:border-zinc-400'
                            : ''
                        }`}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>

      {/* Footer: Selected Date Info + Legend */}
      <View className="flex-row items-center justify-between mt-2.5 pt-2 border-t border-black/5 dark:border-white/5">
        <Text
          style={{ fontVariant: ['tabular-nums'] }}
          className="text-[10.5px] font-mono text-zinc-500 dark:text-zinc-400"
        >
          {selectedIso
            ? `${formatDisplayDate(selectedIso)} · ${
                selectedDone ? 'Selesai' : 'Belum selesai'
              }`
            : 'Tekan kotak untuk lihat tarikh'}
        </Text>

        <View className="flex-row items-center gap-2">
          <View className="flex-row items-center gap-1">
            <View className="w-2.5 h-2.5 rounded-[2px] bg-zinc-200/80 dark:bg-[#1C1C22]" />
            <Text className="text-[10px] text-zinc-400 dark:text-zinc-500">
              Belum
            </Text>
          </View>
          <View className="flex-row items-center gap-1">
            <View className="w-2.5 h-2.5 rounded-[2px] bg-emerald-500" />
            <Text className="text-[10px] text-zinc-400 dark:text-zinc-500">
              Selesai
            </Text>
          </View>
        </View>
      </View>
    </View>
  );
}
