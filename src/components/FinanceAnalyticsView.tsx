import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import { ChevronLeft, ChevronRight, PieChart } from 'lucide-react-native';
import type { Debt, Expense, Income, Subscription } from '../types/models';
import {
  formatCurrency,
  getActiveSubscriptionsForMonth,
  normalizeMonthlyAmount,
} from '../utils/formatters';
import { useThemeColors } from '../theme/useTheme';

const MONTH_FULL_NAMES = [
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

const SEGMENT_COLORS = [
  '#6366F1', // Indigo (Komitmen Tetap)
  '#10B981', // Emerald
  '#F59E0B', // Amber
  '#38BDF8', // Sky
  '#EC4899', // Pink
  '#A855F7', // Purple
  '#F97316', // Orange
  '#14B8A6', // Teal
];

interface FinanceAnalyticsViewProps {
  incomes: Income[];
  subscriptions: Subscription[];
  expenses: Expense[];
  debts?: Debt[];
}

type DonutScope = 'combined' | 'expenses_only';

function toYearMonthPrefix(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

export function FinanceAnalyticsView({
  incomes,
  subscriptions,
  expenses,
  debts = [],
}: FinanceAnalyticsViewProps) {
  const { isDark, colors } = useThemeColors();

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11
  const [donutScope, setDonutScope] = useState<DonutScope>('combined');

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

  const selectedPrefix = toYearMonthPrefix(viewYear, viewMonth);

  const monthlyCommitmentTotal = useMemo(
    () =>
      getActiveSubscriptionsForMonth(subscriptions, selectedPrefix).reduce(
        (sum, s) => sum + normalizeMonthlyAmount(s.amount, s.billingCycle),
        0
      ),
    [subscriptions, selectedPrefix]
  );

  const monthIncomeTotal = useMemo(
    () =>
      incomes
        .filter((inc) => inc.incomeDate.startsWith(selectedPrefix))
        .reduce((sum, inc) => sum + inc.amount, 0),
    [incomes, selectedPrefix]
  );

  const monthExpenses = useMemo(
    () => expenses.filter((exp) => exp.expenseDate.startsWith(selectedPrefix)),
    [expenses, selectedPrefix]
  );

  const monthExpenseTotal = useMemo(
    () => monthExpenses.reduce((sum, exp) => sum + exp.amount, 0),
    [monthExpenses]
  );

  const totalOutflow = monthlyCommitmentTotal + monthExpenseTotal;
  const netBalance = monthIncomeTotal - totalOutflow;
  const outflowRatio =
    monthIncomeTotal > 0
      ? Math.min(100, Math.round((totalOutflow / monthIncomeTotal) * 100))
      : totalOutflow > 0
      ? 100
      : 0;

  // Build segments for Donut Chart (Komitmen + Perbelanjaan by Category)
  const breakdownSegments = useMemo(() => {
    const catTotals = new Map<string, number>();
    for (const exp of monthExpenses) {
      const cat = exp.category || 'Lain-lain';
      catTotals.set(cat, (catTotals.get(cat) ?? 0) + exp.amount);
    }

    const rawItems: { label: string; amount: number; isCommitment?: boolean }[] = [];
    if (donutScope === 'combined' && monthlyCommitmentTotal > 0) {
      rawItems.push({
        label: 'Komitmen Bulanan',
        amount: monthlyCommitmentTotal,
        isCommitment: true,
      });
    }

    const sortedCats = Array.from(catTotals.entries())
      .filter(([, val]) => val > 0)
      .sort((a, b) => b[1] - a[1]);

    for (const [cat, val] of sortedCats) {
      rawItems.push({ label: cat, amount: val });
    }

    const total = rawItems.reduce((s, item) => s + item.amount, 0);
    let cumulativeFraction = 0;

    return {
      total,
      items: rawItems.map((item, idx) => {
        const fraction = total > 0 ? item.amount / total : 0;
        const startFraction = cumulativeFraction;
        cumulativeFraction += fraction;
        const color = item.isCommitment
          ? SEGMENT_COLORS[0]
          : SEGMENT_COLORS[(idx + (donutScope === 'combined' ? 0 : 1)) % SEGMENT_COLORS.length];

        return {
          ...item,
          color,
          fraction,
          percentage: fraction * 100,
          startFraction,
        };
      }),
    };
  }, [monthExpenses, monthlyCommitmentTotal, donutScope]);

  // Build 6-month trend data ending at (viewYear, viewMonth)
  const trendMonths = useMemo(() => {
    const points: {
      key: string;
      shortLabel: string;
      income: number;
      outflow: number;
      commitment: number;
      expense: number;
    }[] = [];

    for (let offset = 5; offset >= 0; offset--) {
      const d = new Date(viewYear, viewMonth - offset, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const prefix = toYearMonthPrefix(y, m);

      const incSum = incomes
        .filter((i) => i.incomeDate.startsWith(prefix))
        .reduce((s, i) => s + i.amount, 0);
      const expSum = expenses
        .filter((e) => e.expenseDate.startsWith(prefix))
        .reduce((s, e) => s + e.amount, 0);
      const subSum = getActiveSubscriptionsForMonth(subscriptions, prefix).reduce(
        (sum, s) => sum + normalizeMonthlyAmount(s.amount, s.billingCycle),
        0
      );

      points.push({
        key: prefix,
        shortLabel: MONTH_SHORT_NAMES[m],
        income: incSum,
        commitment: subSum,
        expense: expSum,
        outflow: subSum + expSum,
      });
    }

    const maxVal = Math.max(
      1,
      ...points.map((p) => Math.max(p.income, p.outflow))
    );

    return { points, maxVal };
  }, [viewYear, viewMonth, incomes, expenses, subscriptions]);

  const debtSummary = useMemo(() => {
    let givenRemaining = 0;
    let takenRemaining = 0;
    for (const d of debts) {
      if (d.isSettled) continue;
      const rem = Math.max(0, d.amount - d.paidAmount);
      if (d.debtType === 'given') givenRemaining += rem;
      else takenRemaining += rem;
    }
    return { givenRemaining, takenRemaining };
  }, [debts]);

  // SVG Donut constants
  const donutSize = 156;
  const donutCenter = donutSize / 2;
  const donutRadius = 56;
  const donutStroke = 18;
  const donutCircumference = 2 * Math.PI * donutRadius;
  const trackStroke = isDark ? '#222228' : '#E4E4E7';

  // SVG Bar Chart constants
  const chartWidth = 320;
  const chartHeight = 148;
  const plotTop = 12;
  const plotBottom = 118;
  const plotHeight = plotBottom - plotTop;
  const gridStroke = isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
  const axisLabelColor = isDark ? '#71717A' : '#71717A';

  return (
    <View className="gap-3.5">
      {/* 1. Month Selector Bar */}
      <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl px-3 py-2 flex-row items-center justify-between">
        <Pressable
          onPress={goPrevMonth}
          className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A32] items-center justify-center"
        >
          <ChevronLeft size={16} color={colors.iconStrong} />
        </Pressable>

        <View className="items-center">
          <Text className="text-[13.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
            {MONTH_FULL_NAMES[viewMonth]} {viewYear}
          </Text>
          <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-500">
            Ringkasan Aliran Tunai
          </Text>
        </View>

        <Pressable
          onPress={goNextMonth}
          className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A32] items-center justify-center"
        >
          <ChevronRight size={16} color={colors.iconStrong} />
        </Pressable>
      </View>

      {/* 2. Net Cashflow KPI Card */}
      <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl p-4">
        <View className="flex-row items-baseline justify-between">
          <Text className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Baki Bersih ({MONTH_SHORT_NAMES[viewMonth]})
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500"
          >
            {monthIncomeTotal > 0
              ? `${outflowRatio}% daripada pendapatan`
              : 'Tiada rekod pendapatan'}
          </Text>
        </View>

        <Text
          style={{ fontVariant: ['tabular-nums'] }}
          className={`text-xl md:text-2xl lg:text-[26px] font-bold font-mono mt-1 ${
            netBalance >= 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
          {netBalance >= 0 ? '+' : '-'}
          {formatCurrency(Math.abs(netBalance))}
        </Text>

        {/* Outflow vs Income Ratio Bar */}
        <View className="mt-3 h-1.5 w-full rounded-full bg-zinc-100 dark:bg-[#222228] overflow-hidden">
          <View
            style={{ width: `${outflowRatio}%` }}
            className={`h-full rounded-full ${
              netBalance >= 0 ? 'bg-emerald-500' : 'bg-red-500'
            }`}
          />
        </View>

        {/* 2-Column Sub-Breakdown: Pendapatan & Perbelanjaan (Komitmen + Perbelanjaan) */}
        <View className="flex-row mt-3.5 pt-3 border-t border-black/5 dark:border-white/5 gap-2">
          <View className="flex-1">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Pendapatan
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-[12.5px] font-mono font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5"
            >
              {formatCurrency(monthIncomeTotal)}
            </Text>
          </View>

          <View className="flex-1 items-end">
            <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
              Perbelanjaan
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-[12.5px] font-mono font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {formatCurrency(totalOutflow)}
            </Text>
          </View>
        </View>
      </View>

      {/* 3. Donut Chart Card: Pecahan Komitmen & Perbelanjaan */}
      <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl p-4">
        <View className="flex-row items-center justify-between gap-2 mb-3">
          <Text className="text-[13.5px] md:text-[14.5px] lg:text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
            Carta Pecahan Belanja
          </Text>

          {/* Scope Toggle: Gabungan vs Perbelanjaan Sahaja */}
          <View className="flex-row p-0.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A32]">
            <Pressable
              onPress={() => setDonutScope('combined')}
              className={`px-2 py-1 rounded-md ${
                donutScope === 'combined' ? 'bg-white dark:bg-[#2A2A32]' : ''
              }`}
            >
              <Text
                className={`text-[10.5px] font-medium ${
                  donutScope === 'combined'
                    ? 'text-zinc-900 dark:text-[#F4F4F5]'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Semua
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setDonutScope('expenses_only')}
              className={`px-2 py-1 rounded-md ${
                donutScope === 'expenses_only' ? 'bg-white dark:bg-[#2A2A32]' : ''
              }`}
            >
              <Text
                className={`text-[10.5px] font-medium ${
                  donutScope === 'expenses_only'
                    ? 'text-zinc-900 dark:text-[#F4F4F5]'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Kategori
              </Text>
            </Pressable>
          </View>
        </View>

        {breakdownSegments.total <= 0 ? (
          <View className="py-6 items-center">
            <PieChart size={22} color={colors.icon} />
            <Text className="text-xs text-zinc-500 dark:text-zinc-400 mt-2 text-center">
              Belum ada rekod {donutScope === 'combined' ? 'komitmen atau perbelanjaan' : 'perbelanjaan'} pada bulan ini.
            </Text>
          </View>
        ) : (
          <>
            {/* Centered SVG Donut */}
            <View className="items-center justify-center my-2">
              <View
                style={{ width: donutSize, height: donutSize }}
                className="items-center justify-center"
              >
                <Svg
                  width={donutSize}
                  height={donutSize}
                  viewBox={`0 0 ${donutSize} ${donutSize}`}
                >
                  <Circle
                    cx={donutCenter}
                    cy={donutCenter}
                    r={donutRadius}
                    fill="none"
                    stroke={trackStroke}
                    strokeWidth={donutStroke}
                  />
                  {breakdownSegments.items.map((seg) => {
                    const segLength = Math.max(0, seg.fraction * donutCircumference);
                    const dashOffset = -seg.startFraction * donutCircumference;
                    return (
                      <Circle
                        key={seg.label}
                        cx={donutCenter}
                        cy={donutCenter}
                        r={donutRadius}
                        fill="none"
                        stroke={seg.color}
                        strokeWidth={donutStroke}
                        strokeDasharray={`${segLength} ${donutCircumference}`}
                        strokeDashoffset={dashOffset}
                        transform={`rotate(-90 ${donutCenter} ${donutCenter})`}
                      />
                    );
                  })}
                </Svg>

                {/* Center Total Label */}
                <View className="absolute items-center justify-center px-2">
                  <Text className="text-[10px] text-zinc-500 dark:text-zinc-400">
                    Jumlah
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-xs font-mono font-bold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
                  >
                    {formatCurrency(breakdownSegments.total)}
                  </Text>
                </View>
              </View>
            </View>

            {/* Segment Legend List */}
            <View className="mt-3 pt-3 border-t border-black/5 dark:border-white/5 gap-2.5">
              {breakdownSegments.items.map((seg) => (
                <View key={seg.label} className="gap-1">
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center gap-2 flex-1 min-w-0">
                      <View
                        style={{ backgroundColor: seg.color }}
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                      />
                      <Text
                        numberOfLines={1}
                        className="text-xs font-medium text-zinc-800 dark:text-zinc-200 flex-1"
                      >
                        {seg.label}
                      </Text>
                    </View>

                    <View className="flex-row items-center gap-2 shrink-0">
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500"
                      >
                        {seg.percentage.toFixed(1)}%
                      </Text>
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-xs font-mono font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {formatCurrency(seg.amount)}
                      </Text>
                    </View>
                  </View>

                  <View className="h-1 w-full rounded-full bg-zinc-100 dark:bg-[#222228] overflow-hidden">
                    <View
                      style={{
                        width: `${Math.max(2, Math.round(seg.percentage))}%`,
                        backgroundColor: seg.color,
                      }}
                      className="h-full rounded-full"
                    />
                  </View>
                </View>
              ))}
            </View>
          </>
        )}
      </View>

      {/* 4. 6-Month Bar Chart Card: Pendapatan vs Komitmen + Perbelanjaan */}
      <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl p-4">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-[13.5px] md:text-[14.5px] lg:text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
            Trend 6 Bulan
          </Text>

          <View className="flex-row items-center gap-3">
            <View className="flex-row items-center gap-1.5">
              <View className="w-2 h-2 rounded-sm bg-emerald-500" />
              <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                Pendapatan
              </Text>
            </View>
            <View className="flex-row items-center gap-1.5">
              <View className="w-2 h-2 rounded-sm bg-[#6366F1]" />
              <Text className="text-[10.5px] text-zinc-500 dark:text-zinc-400">
                Perbelanjaan
              </Text>
            </View>
          </View>
        </View>

        <View className="items-center mt-1">
          <Svg
            width="100%"
            height={chartHeight}
            viewBox={`0 0 ${chartWidth} ${chartHeight}`}
          >
            {/* Subtle horizontal reference lines */}
            {[0, 0.5, 1].map((ratio, i) => {
              const y = plotBottom - ratio * plotHeight;
              return (
                <Line
                  key={i}
                  x1={8}
                  y1={y}
                  x2={chartWidth - 8}
                  y2={y}
                  stroke={gridStroke}
                  strokeWidth={1}
                />
              );
            })}

            {trendMonths.points.map((pt, idx) => {
              const groupWidth = (chartWidth - 16) / 6;
              const groupCenterX = 8 + idx * groupWidth + groupWidth / 2;
              const barWidth = 11;
              const incHeight = Math.max(
                pt.income > 0 ? 3 : 0,
                (pt.income / trendMonths.maxVal) * plotHeight
              );
              const outHeight = Math.max(
                pt.outflow > 0 ? 3 : 0,
                (pt.outflow / trendMonths.maxVal) * plotHeight
              );

              return (
                <React.Fragment key={pt.key}>
                  {/* Income Bar */}
                  <Rect
                    x={groupCenterX - barWidth - 1.5}
                    y={plotBottom - incHeight}
                    width={barWidth}
                    height={incHeight}
                    rx={3}
                    ry={3}
                    fill="#10B981"
                  />

                  {/* Outflow (Commitment + Expense) Bar */}
                  <Rect
                    x={groupCenterX + 1.5}
                    y={plotBottom - outHeight}
                    width={barWidth}
                    height={outHeight}
                    rx={3}
                    ry={3}
                    fill="#6366F1"
                  />

                    {/* Month Label */}
                  <SvgText
                    x={groupCenterX}
                    y={chartHeight - 10}
                    fontSize={10}
                    fill={axisLabelColor}
                    textAnchor="middle"
                  >
                    {pt.shortLabel}
                  </SvgText>
                </React.Fragment>
              );
            })}
          </Svg>
        </View>
      </View>

      {/* 5. Ringkasan Kedudukan Hutang Semasa */}
      <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl flex-row overflow-hidden">
        <View className="flex-1 px-4 py-3.5">
          <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Memberi Hutang (Belum Dikutip)
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-[15px] font-semibold font-mono text-emerald-600 dark:text-emerald-400 mt-1"
          >
            {formatCurrency(debtSummary.givenRemaining)}
          </Text>
        </View>

        <View className="w-[1px] bg-black/5 dark:bg-white/5" />

        <View className="flex-1 px-4 py-3.5">
          <Text className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
            Berhutang (Perlu Dibayar)
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className={`text-[15px] font-semibold font-mono mt-1 ${
              debtSummary.takenRemaining > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-zinc-900 dark:text-[#F4F4F5]'
            }`}
          >
            {formatCurrency(debtSummary.takenRemaining)}
          </Text>
        </View>
      </View>
    </View>
  );
}
