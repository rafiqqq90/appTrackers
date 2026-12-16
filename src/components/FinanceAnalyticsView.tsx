import React, { useMemo, useState } from 'react';
import { Platform, Pressable, Share, Text, View } from 'react-native';
import Svg, { Circle, Line, Rect, Text as SvgText } from 'react-native-svg';
import {
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  PieChart,
} from 'lucide-react-native';
import { DatePickerField } from './DatePickerField';
import { FormModal } from './FormModal';
import { MonthYearSelector } from './MonthYearSelector';
import type { Debt, Expense, Income, Subscription } from '../types/models';
import {
  buildFinanceCsv,
  buildFinanceExcelXml,
  filterFinanceForExport,
  type ExportPeriodType,
  type FinanceExportPeriod,
} from '../utils/financeExcelExport';
import {
  formatCurrency,
  getActiveSubscriptionsForMonth,
  normalizeMonthlyAmount,
} from '../utils/formatters';
import { useLanguage } from '../i18n/useLanguage';
import { getLocalDateString } from '../utils/id';
import { useThemeColors } from '../theme/useTheme';

const MONTH_SHORT_NAMES_EN = [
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

const MONTH_SHORT_NAMES_MS = [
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
  const { isMs, pick } = useLanguage();
  const { isDark, colors } = useThemeColors();
  const monthShortNames = isMs ? MONTH_SHORT_NAMES_MS : MONTH_SHORT_NAMES_EN;

  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth()); // 0..11
  const [donutScope, setDonutScope] = useState<DonutScope>('combined');

  // --- Export Excel Modal State ---
  const [exportModalVisible, setExportModalVisible] = useState(false);
  const [exportPeriodType, setExportPeriodType] =
    useState<ExportPeriodType>('months');
  const [exportYear, setExportYear] = useState(now.getFullYear());
  const [exportMonths, setExportMonths] = useState<number[]>([now.getMonth()]);
  const [exportQuarter, setExportQuarter] = useState<1 | 2 | 3 | 4>(
    (Math.floor(now.getMonth() / 3) + 1) as 1 | 2 | 3 | 4
  );
  const [exportCustomStart, setExportCustomStart] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`
  );
  const [exportCustomEnd, setExportCustomEnd] = useState(getLocalDateString());
  const [exportStatus, setExportStatus] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const openExportModal = () => {
    setExportYear(viewYear);
    setExportMonths([viewMonth]);
    setExportQuarter((Math.floor(viewMonth / 3) + 1) as 1 | 2 | 3 | 4);
    const monthStartIso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(viewYear, viewMonth + 1, 0).getDate();
    const monthEndIso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(
      lastDay
    ).padStart(2, '0')}`;
    setExportCustomStart(monthStartIso);
    setExportCustomEnd(monthEndIso);
    setExportStatus(null);
    setExportModalVisible(true);
  };

  const toggleExportMonth = (monthIdx: number) => {
    setExportMonths((prev) => {
      if (prev.includes(monthIdx)) {
        return prev.length > 1 ? prev.filter((m) => m !== monthIdx) : prev;
      }
      return [...prev, monthIdx].sort((a, b) => a - b);
    });
  };

  const exportPeriod = useMemo<FinanceExportPeriod>(() => {
    if (exportPeriodType === 'months') {
      return { type: 'months', year: exportYear, months: exportMonths };
    }
    if (exportPeriodType === 'quarter') {
      return { type: 'quarter', year: exportYear, quarter: exportQuarter };
    }
    if (exportPeriodType === 'year') {
      return { type: 'year', year: exportYear };
    }
    if (exportPeriodType === 'custom') {
      return {
        type: 'custom',
        startDate: exportCustomStart || getLocalDateString(),
        endDate: exportCustomEnd || getLocalDateString(),
      };
    }
    return { type: 'all' };
  }, [
    exportPeriodType,
    exportYear,
    exportMonths,
    exportQuarter,
    exportCustomStart,
    exportCustomEnd,
  ]);

  const exportPreviewReport = useMemo(
    () =>
      filterFinanceForExport(
        { incomes, subscriptions, expenses, debts },
        exportPeriod
      ),
    [incomes, subscriptions, expenses, debts, exportPeriod]
  );

  const handleExportExcel = async () => {
    setExportStatus(null);
    try {
      const report = exportPreviewReport;
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        const xml = buildFinanceExcelXml(report);
        const blob = new Blob([xml], {
          type: 'application/vnd.ms-excel;charset=utf-8',
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = report.fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        setExportStatus({
          type: 'success',
          text: pick(`Downloaded: ${report.fileName}`, `Dimuat turun: ${report.fileName}`),
        });
      } else {
        const csv = buildFinanceCsv(report);
        await Share.share({
          title: report.fileName.replace(/\.xls$/, '.csv'),
          message: csv,
        });
        setExportStatus({
          type: 'success',
          text: pick(
            'Finance report exported successfully.',
            'Laporan kewangan berjaya dieksport.'
          ),
        });
      }
    } catch {
      setExportStatus({
        type: 'error',
        text: pick(
          'Failed to export report. Please try again.',
          'Gagal mengeksport laporan. Sila cuba lagi.'
        ),
      });
    }
  };

  const handleChangeMonthYear = (nextYear: number, nextMonth: number) => {
    setViewYear(nextYear);
    setViewMonth(nextMonth);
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
      const cat = exp.category || pick('Other', 'Lain-lain');
      catTotals.set(cat, (catTotals.get(cat) ?? 0) + exp.amount);
    }

    const rawItems: { label: string; amount: number; isCommitment?: boolean }[] = [];
    if (donutScope === 'combined' && monthlyCommitmentTotal > 0) {
      rawItems.push({
        label: pick('Monthly Commitments', 'Komitmen Bulanan'),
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
  }, [monthExpenses, monthlyCommitmentTotal, donutScope, isMs]);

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
        shortLabel: monthShortNames[m],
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
  }, [viewYear, viewMonth, incomes, expenses, subscriptions, monthShortNames]);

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
      <MonthYearSelector
        year={viewYear}
        month={viewMonth}
        onChange={handleChangeMonthYear}
      />

      {/* 2. Net Cashflow KPI Card */}
      <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl p-4">
        <View className="flex-row items-baseline justify-between">
          <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
            {pick('Net Balance', 'Baki Bersih')} ({monthShortNames[viewMonth]})
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-[13px] text-zinc-400 dark:text-zinc-500"
          >
            {monthIncomeTotal > 0
              ? pick(
                  `${outflowRatio}% of income`,
                  `${outflowRatio}% daripada pendapatan`
                )
              : pick('No income records', 'Tiada rekod pendapatan')}
          </Text>
        </View>

        <Text
          style={{ fontVariant: ['tabular-nums'] }}
          className={`text-[22px] md:text-[26px] lg:text-[28px] font-bold mt-1 ${
            netBalance >= 0
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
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
            <Text className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
              {pick('Income', 'Pendapatan')}
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-[14.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {formatCurrency(monthIncomeTotal)}
            </Text>
          </View>

          <View className="flex-1 items-end">
            <Text className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
              {pick('Spending', 'Perbelanjaan')}
            </Text>
            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-[14.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
            >
              {formatCurrency(totalOutflow)}
            </Text>
          </View>
        </View>
      </View>

      {/* 3. Donut Chart Card: Pecahan Komitmen & Perbelanjaan */}
      <View className="bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] rounded-xl p-4">
        <View className="flex-row items-center justify-between gap-2 mb-3">
          <Text className="text-[15.5px] md:text-[16.5px] lg:text-[17px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
            {pick('Spending Breakdown', 'Pecahan Perbelanjaan')}
          </Text>

          {/* Scope Toggle: All vs Categories */}
          <View className="flex-row p-0.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/80 dark:border-[#2A2A32]">
            <Pressable
              onPress={() => setDonutScope('combined')}
              className={`px-2 py-1 rounded-md ${
                donutScope === 'combined' ? 'bg-white dark:bg-[#2A2A32]' : ''
              }`}
            >
              <Text
                className={`text-[12.5px] font-medium ${
                  donutScope === 'combined'
                    ? 'text-zinc-900 dark:text-[#F4F4F5]'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {pick('All', 'Semua')}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setDonutScope('expenses_only')}
              className={`px-2 py-1 rounded-md ${
                donutScope === 'expenses_only' ? 'bg-white dark:bg-[#2A2A32]' : ''
              }`}
            >
              <Text
                className={`text-[12.5px] font-medium ${
                  donutScope === 'expenses_only'
                    ? 'text-zinc-900 dark:text-[#F4F4F5]'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {pick('Categories', 'Kategori')}
              </Text>
            </Pressable>
          </View>
        </View>

        {breakdownSegments.total <= 0 ? (
          <View className="py-6 items-center">
            <PieChart size={22} color={colors.icon} />
            <Text className="text-[14px] text-zinc-500 dark:text-zinc-400 mt-2 text-center">
              {pick('No spending yet', 'Tiada perbelanjaan lagi')}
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
                  <Text className="text-[12px] text-zinc-500 dark:text-zinc-400">
                    {pick('Total', 'Jumlah')}
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[14px] font-bold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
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
                        className="text-[14px] font-medium text-zinc-800 dark:text-zinc-200 flex-1"
                      >
                        {seg.label}
                      </Text>
                    </View>

                    <View className="flex-row items-center gap-2 shrink-0">
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-[13px] text-zinc-400 dark:text-zinc-500"
                      >
                        {seg.percentage.toFixed(1)}%
                      </Text>
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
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
          <Text className="text-[15.5px] md:text-[16.5px] lg:text-[17px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
            {pick('6-Month Trend', 'Trend 6 Bulan')}
          </Text>

          <View className="flex-row items-center gap-3">
            <View className="flex-row items-center gap-1.5">
              <View className="w-2 h-2 rounded-sm bg-emerald-500" />
              <Text className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
                {pick('Income', 'Pendapatan')}
              </Text>
            </View>
            <View className="flex-row items-center gap-1.5">
              <View className="w-2 h-2 rounded-sm bg-[#6366F1]" />
              <Text className="text-[12.5px] text-zinc-500 dark:text-zinc-400">
                {pick('Spending', 'Perbelanjaan')}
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
          <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
            {pick('Lent (Uncollected)', 'Memberi (Belum Dibayar)')}
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-[17px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1"
          >
            {formatCurrency(debtSummary.givenRemaining)}
          </Text>
        </View>

        <View className="w-[1px] bg-black/5 dark:bg-white/5" />

        <View className="flex-1 px-4 py-3.5">
          <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
            {pick('Owed (To Pay)', 'Berhutang (Perlu Dibayar)')}
          </Text>
          <Text
            style={{ fontVariant: ['tabular-nums'] }}
            className={`text-[17px] font-semibold mt-1 ${
              debtSummary.takenRemaining > 0
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-zinc-900 dark:text-[#F4F4F5]'
            }`}
          >
            {formatCurrency(debtSummary.takenRemaining)}
          </Text>
        </View>
      </View>

      {/* 6. Export Excel Report Button (Bottom) */}
      <Pressable
        onPress={openExportModal}
        accessibilityRole="button"
        accessibilityLabel={pick(
          'Export finance report to Excel',
          'Eksport laporan kewangan ke Excel'
        )}
        className="py-3.5 px-4 rounded-xl bg-white dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428] flex-row items-center justify-center gap-2"
      >
        <FileSpreadsheet size={17} color="#10B981" strokeWidth={2} />
        <Text className="text-[15px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
          {pick('Export Excel Report', 'Eksport Laporan Excel')}
        </Text>
      </Pressable>

      {/* 7. Export Excel Report Modal */}
      <FormModal
        visible={exportModalVisible}
        title={pick('Export Excel Report', 'Eksport Laporan Excel')}
        onClose={() => setExportModalVisible(false)}
        onSave={() => void handleExportExcel()}
        saveLabel={
          Platform.OS === 'web'
            ? pick('Download Excel (.xls)', 'Muat Turun Excel (.xls)')
            : pick('Share Report (.csv)', 'Kongsi Laporan (.csv)')
        }
      >
        <View className="gap-4 mb-4">
          {/* Period Type Selector */}
          <View>
            <Text className="text-[13.5px] font-medium text-zinc-500 dark:text-zinc-400 mb-2">
              {pick('Select Report Period', 'Pilih Tempoh Laporan')}
            </Text>
            <View className="flex-row flex-wrap gap-1.5">
              {(
                [
                  { key: 'months', label: pick('Monthly', 'Bulanan') },
                  { key: 'quarter', label: pick('Quarterly', 'Suku Tahun') },
                  { key: 'year', label: pick('Yearly', 'Tahunan') },
                  { key: 'all', label: pick('All', 'Semua') },
                  { key: 'custom', label: pick('Custom', 'Tersuai') },
                ] as { key: ExportPeriodType; label: string }[]
              ).map((opt) => {
                const active = exportPeriodType === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => {
                      setExportPeriodType(opt.key);
                      setExportStatus(null);
                    }}
                    className={`px-3 py-2 rounded-lg border ${
                      active
                        ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                        : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                    }`}
                  >
                    <Text
                      className={`text-[13.5px] font-semibold ${
                        active
                          ? 'text-white dark:text-[#0A0A0B]'
                          : 'text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Year Stepper (for Bulanan, Suku Tahun, Tahunan) */}
          {exportPeriodType === 'months' ||
          exportPeriodType === 'quarter' ||
          exportPeriodType === 'year' ? (
            <View className="flex-row items-center justify-between bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3 py-2">
              <Pressable
                onPress={() => setExportYear((y) => y - 1)}
                hitSlop={8}
                className="w-8 h-8 rounded-lg bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#2A2A30] items-center justify-center"
              >
                <ChevronLeft size={15} color={colors.iconStrong} />
              </Pressable>
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[16px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
              >
                {exportYear}
              </Text>
              <Pressable
                onPress={() => setExportYear((y) => y + 1)}
                hitSlop={8}
                className="w-8 h-8 rounded-lg bg-white dark:bg-[#18181C] border border-zinc-200 dark:border-[#2A2A30] items-center justify-center"
              >
                <ChevronRight size={15} color={colors.iconStrong} />
              </Pressable>
            </View>
          ) : null}

          {/* Bulanan: Multi-select months grid */}
          {exportPeriodType === 'months' ? (
            <View>
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-[13.5px] font-medium text-zinc-500 dark:text-zinc-400">
                  {pick('Select Months (multi-select)', 'Pilih Bulan (berbilang)')}
                </Text>
                <Pressable
                  onPress={() =>
                    setExportMonths((prev) =>
                      prev.length === 12
                        ? [viewMonth]
                        : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
                    )
                  }
                >
                  <Text className="text-[12.5px] font-semibold text-zinc-600 dark:text-zinc-300">
                    {exportMonths.length === 12
                      ? pick('Reset', 'Set Semula')
                      : pick('All Months', 'Semua Bulan')}
                  </Text>
                </Pressable>
              </View>
              <View className="flex-row flex-wrap gap-1.5">
                {monthShortNames.map((label, mIdx) => {
                  const selected = exportMonths.includes(mIdx);
                  return (
                    <Pressable
                      key={label}
                      onPress={() => toggleExportMonth(mIdx)}
                      style={{ width: '23.5%' }}
                      className={`py-2 rounded-lg border items-center ${
                        selected
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        className={`text-[13.5px] font-medium ${
                          selected
                            ? 'text-white dark:text-[#0A0A0B] font-semibold'
                            : 'text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ) : null}

          {/* Suku Tahun: Q1 - Q4 selector */}
          {exportPeriodType === 'quarter' ? (
            <View className="flex-row flex-wrap gap-2">
              {(
                [
                  { q: 1, title: 'Q1', range: pick('Jan – Mar', 'Jan – Mac') },
                  { q: 2, title: 'Q2', range: 'Apr – Jun' },
                  { q: 3, title: 'Q3', range: 'Jul – Sep' },
                  { q: 4, title: 'Q4', range: pick('Oct – Dec', 'Okt – Dis') },
                ] as { q: 1 | 2 | 3 | 4; title: string; range: string }[]
              ).map((item) => {
                const active = exportQuarter === item.q;
                return (
                  <Pressable
                    key={item.q}
                    onPress={() => setExportQuarter(item.q)}
                    style={{ width: '48.5%' }}
                    className={`px-3.5 py-2.5 rounded-xl border ${
                      active
                        ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                        : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                    }`}
                  >
                    <Text
                      className={`text-[15px] font-semibold ${
                        active
                          ? 'text-white dark:text-[#0A0A0B]'
                          : 'text-zinc-900 dark:text-[#F4F4F5]'
                      }`}
                    >
                      {item.title}
                    </Text>
                    <Text
                      className={`text-[12.5px] mt-0.5 ${
                        active
                          ? 'text-zinc-300 dark:text-zinc-600'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {item.range}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Lain-lain: Custom Date Range */}
          {exportPeriodType === 'custom' ? (
            <View className="flex-row gap-3">
              <View className="flex-1">
                <DatePickerField
                  label={pick('Start Date', 'Tarikh Mula')}
                  value={exportCustomStart}
                  onChange={setExportCustomStart}
                />
              </View>
              <View className="flex-1">
                <DatePickerField
                  label={pick('End Date', 'Tarikh Tamat')}
                  value={exportCustomEnd}
                  onChange={setExportCustomEnd}
                />
              </View>
            </View>
          ) : null}

          {/* Live Report Preview Box */}
          <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3.5 gap-2.5">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-[13px] font-semibold text-zinc-700 dark:text-zinc-300">
                {pick('Report Preview', 'Pratonton Laporan')}
              </Text>
              <Text
                numberOfLines={1}
                className="text-[12.5px] text-zinc-500 dark:text-zinc-400 flex-1 text-right"
              >
                {exportPreviewReport.periodLabel}
              </Text>
            </View>

            <View className="flex-row gap-2 pt-1">
              <View className="flex-1">
                <Text className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                  {pick('Income', 'Pendapatan')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
                >
                  {formatCurrency(exportPreviewReport.totals.incomeTotal)}
                </Text>
              </View>
              <View className="flex-1">
                <Text className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                  {pick('Spending', 'Perbelanjaan')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
                >
                  {formatCurrency(exportPreviewReport.totals.outflowTotal)}
                </Text>
              </View>
              <View className="flex-1 items-end">
                <Text className="text-[11.5px] text-zinc-500 dark:text-zinc-400">
                  {pick('Net Balance', 'Baki Bersih')}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-[13.5px] font-semibold mt-0.5 ${
                    exportPreviewReport.totals.netBalance >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatCurrency(exportPreviewReport.totals.netBalance)}
                </Text>
              </View>
            </View>

            <Text
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-[12px] text-zinc-500 dark:text-zinc-400 pt-2 border-t border-black/5 dark:border-white/5"
            >
              {exportPreviewReport.incomes.length} {pick('income', 'pendapatan')} ·{' '}
              {exportPreviewReport.subscriptions.length} {pick('commitments', 'komitmen')} ·{' '}
              {exportPreviewReport.expenses.length} {pick('expenses', 'perbelanjaan')} ·{' '}
              {exportPreviewReport.debts.length} {pick('debts', 'hutang')}
            </Text>
          </View>

          {exportStatus ? (
            <View
              className={`px-3.5 py-2.5 rounded-xl border ${
                exportStatus.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-red-500/10 border-red-500/30'
              }`}
            >
              <Text
                className={`text-[13px] font-medium ${
                  exportStatus.type === 'success'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-600 dark:text-red-400'
                }`}
              >
                {exportStatus.text}
              </Text>
            </View>
          ) : null}
        </View>
      </FormModal>
    </View>
  );
}
