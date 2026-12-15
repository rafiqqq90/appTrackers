import type {
  BillingCycle,
  Debt,
  Expense,
  Income,
  Subscription,
} from '../types/models';
import {
  formatDisplayDate,
  getActiveSubscriptionsForMonth,
  normalizeMonthlyAmount,
} from './formatters';
import { getLocalDateString } from './id';

export type ExportPeriodType = 'months' | 'quarter' | 'year' | 'all' | 'custom';

export type FinanceExportPeriod =
  | { type: 'months'; year: number; months: number[] }
  | { type: 'quarter'; year: number; quarter: 1 | 2 | 3 | 4 }
  | { type: 'year'; year: number }
  | { type: 'all' }
  | { type: 'custom'; startDate: string; endDate: string };

export interface FinanceExportInput {
  incomes: Income[];
  subscriptions: Subscription[];
  expenses: Expense[];
  debts: Debt[];
}

export interface MonthlyBreakdownRow {
  monthKey: string;
  monthLabel: string;
  income: number;
  commitment: number;
  expense: number;
  outflow: number;
  net: number;
}

export interface FilteredFinanceReport {
  periodLabel: string;
  fileName: string;
  incomes: Income[];
  subscriptions: Subscription[];
  expenses: Expense[];
  debts: Debt[];
  monthlyBreakdown: MonthlyBreakdownRow[];
  totals: {
    incomeTotal: number;
    commitmentTotal: number;
    expenseTotal: number;
    outflowTotal: number;
    netBalance: number;
    debtGivenRemaining: number;
    debtTakenRemaining: number;
  };
}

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

const CYCLE_LABEL: Record<BillingCycle, string> = {
  weekly: 'Mingguan',
  monthly: 'Bulanan',
  quarterly: 'Suku Tahun',
  yearly: 'Tahunan',
};

function toYearMonth(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function formatMonthKeyLabel(monthKey: string): string {
  const [yStr, mStr] = monthKey.split('-');
  const mIdx = Number(mStr) - 1;
  if (mIdx >= 0 && mIdx < 12) {
    return `${MONTH_FULL_NAMES[mIdx]} ${yStr}`;
  }
  return monthKey;
}

function enumerateMonthKeysBetween(startIso: string, endIso: string): string[] {
  const [sy, sm] = startIso.split('-').map(Number);
  const [ey, em] = endIso.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];

  const keys: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 240) {
    keys.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return keys;
}

export function filterFinanceForExport(
  data: FinanceExportInput,
  period: FinanceExportPeriod
): FilteredFinanceReport {
  let periodLabel = '';
  let fileSlug = '';
  let monthKeys: string[] = [];

  let matchDate: (isoDate: string) => boolean;

  if (period.type === 'months') {
    const sortedMonths = Array.from(new Set(period.months))
      .filter((m) => m >= 0 && m <= 11)
      .sort((a, b) => a - b);
    const effectiveMonths =
      sortedMonths.length > 0 ? sortedMonths : [new Date().getMonth()];
    monthKeys = effectiveMonths.map((m) => toYearMonth(period.year, m));
    const keySet = new Set(monthKeys);
    matchDate = (iso) => keySet.has(iso.slice(0, 7));

    if (effectiveMonths.length === 1) {
      periodLabel = `${MONTH_FULL_NAMES[effectiveMonths[0]]} ${period.year}`;
      fileSlug = toYearMonth(period.year, effectiveMonths[0]);
    } else {
      periodLabel = `${effectiveMonths.map((m) => MONTH_SHORT_NAMES[m]).join(', ')} ${period.year}`;
      fileSlug = `${period.year}-bulan-${effectiveMonths.map((m) => m + 1).join('-')}`;
    }
  } else if (period.type === 'quarter') {
    const startMonth = (period.quarter - 1) * 3;
    const qMonths = [startMonth, startMonth + 1, startMonth + 2];
    monthKeys = qMonths.map((m) => toYearMonth(period.year, m));
    const keySet = new Set(monthKeys);
    matchDate = (iso) => keySet.has(iso.slice(0, 7));
    periodLabel = `Suku Tahun Q${period.quarter} ${period.year} (${MONTH_SHORT_NAMES[startMonth]}–${MONTH_SHORT_NAMES[startMonth + 2]})`;
    fileSlug = `${period.year}-Q${period.quarter}`;
  } else if (period.type === 'year') {
    monthKeys = Array.from({ length: 12 }, (_, m) => toYearMonth(period.year, m));
    const yearPrefix = `${period.year}-`;
    matchDate = (iso) => iso.startsWith(yearPrefix);
    periodLabel = `Tahun ${period.year}`;
    fileSlug = `${period.year}`;
  } else if (period.type === 'custom') {
    const start =
      period.startDate <= period.endDate ? period.startDate : period.endDate;
    const end =
      period.startDate <= period.endDate ? period.endDate : period.startDate;
    monthKeys = enumerateMonthKeysBetween(start, end);
    matchDate = (iso) => iso >= start && iso <= end;
    periodLabel = `${formatDisplayDate(start)} – ${formatDisplayDate(end)}`;
    fileSlug = `${start}_${end}`;
  } else {
    // 'all'
    matchDate = () => true;
    const allMonthSet = new Set<string>();
    for (const i of data.incomes) {
      if (i.incomeDate) allMonthSet.add(i.incomeDate.slice(0, 7));
    }
    for (const e of data.expenses) {
      if (e.expenseDate) allMonthSet.add(e.expenseDate.slice(0, 7));
    }
    for (const d of data.debts) {
      if (d.debtDate) allMonthSet.add(d.debtDate.slice(0, 7));
    }
    if (allMonthSet.size === 0) {
      allMonthSet.add(getLocalDateString().slice(0, 7));
    }
    monthKeys = Array.from(allMonthSet).sort();
    periodLabel = 'Semua Rekod';
    fileSlug = `semua-${getLocalDateString()}`;
  }

  const filteredIncomes = data.incomes
    .filter((inc) => matchDate(inc.incomeDate))
    .slice()
    .sort((a, b) => a.incomeDate.localeCompare(b.incomeDate));

  const filteredExpenses = data.expenses
    .filter((exp) => matchDate(exp.expenseDate))
    .slice()
    .sort((a, b) => a.expenseDate.localeCompare(b.expenseDate));

  const filteredDebts = data.debts
    .filter((debt) => matchDate(debt.debtDate))
    .slice()
    .sort((a, b) => a.debtDate.localeCompare(b.debtDate));

  // Collect unique active subscriptions across all covered months + compute monthly breakdown
  const subById = new Map<string, Subscription>();
  const monthlyBreakdown: MonthlyBreakdownRow[] = [];

  for (const mk of monthKeys) {
    const incSum = filteredIncomes
      .filter((i) => i.incomeDate.startsWith(mk))
      .reduce((s, i) => s + i.amount, 0);
    const expSum = filteredExpenses
      .filter((e) => e.expenseDate.startsWith(mk))
      .reduce((s, e) => s + e.amount, 0);
    const activeSubs = getActiveSubscriptionsForMonth(data.subscriptions, mk);
    for (const sub of activeSubs) {
      subById.set(sub.id, sub);
    }
    const commitSum = activeSubs.reduce(
      (s, sub) => s + normalizeMonthlyAmount(sub.amount, sub.billingCycle),
      0
    );
    const outflow = commitSum + expSum;
    monthlyBreakdown.push({
      monthKey: mk,
      monthLabel: formatMonthKeyLabel(mk),
      income: incSum,
      commitment: commitSum,
      expense: expSum,
      outflow,
      net: incSum - outflow,
    });
  }

  const filteredSubs = Array.from(subById.values()).sort((a, b) =>
    a.serviceName.localeCompare(b.serviceName)
  );

  const incomeTotal = filteredIncomes.reduce((s, i) => s + i.amount, 0);
  const expenseTotal = filteredExpenses.reduce((s, e) => s + e.amount, 0);
  const commitmentTotal = monthlyBreakdown.reduce((s, m) => s + m.commitment, 0);
  const outflowTotal = commitmentTotal + expenseTotal;
  const netBalance = incomeTotal - outflowTotal;

  let debtGivenRemaining = 0;
  let debtTakenRemaining = 0;
  for (const d of filteredDebts) {
    if (d.isSettled) continue;
    const rem = Math.max(0, d.amount - d.paidAmount);
    if (d.debtType === 'given') debtGivenRemaining += rem;
    else debtTakenRemaining += rem;
  }

  return {
    periodLabel,
    fileName: `laporan-kewangan-${fileSlug}.xls`,
    incomes: filteredIncomes,
    subscriptions: filteredSubs,
    expenses: filteredExpenses,
    debts: filteredDebts,
    monthlyBreakdown,
    totals: {
      incomeTotal,
      commitmentTotal,
      expenseTotal,
      outflowTotal,
      netBalance,
      debtGivenRemaining,
      debtTakenRemaining,
    },
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

type CellSpec =
  | { type: 'String'; value: string; style?: string }
  | { type: 'Number'; value: number; style?: string };

function renderRow(cells: CellSpec[]): string {
  const inner = cells
    .map((cell) => {
      const styleAttr = cell.style ? ` ss:StyleID="${cell.style}"` : '';
      if (cell.type === 'Number') {
        const safeNum = Number.isFinite(cell.value) ? cell.value : 0;
        return `<Cell${styleAttr}><Data ss:Type="Number">${safeNum.toFixed(2)}</Data></Cell>`;
      }
      return `<Cell${styleAttr}><Data ss:Type="String">${escapeXml(cell.value)}</Data></Cell>`;
    })
    .join('');
  return `<Row>${inner}</Row>`;
}

function renderWorksheet(
  name: string,
  colWidths: number[],
  rows: CellSpec[][]
): string {
  const cols = colWidths
    .map((w) => `<Column ss:AutoFitWidth="0" ss:Width="${w}"/>`)
    .join('');
  const body = rows.map((r) => renderRow(r)).join('\n');
  return `<Worksheet ss:Name="${escapeXml(name)}"><Table>${cols}${body}</Table></Worksheet>`;
}

/**
 * Generates a multi-sheet Excel SpreadsheetML (.xls) workbook compatible with
 * Microsoft Excel, Google Sheets, LibreOffice Calc, and Apple Numbers.
 */
export function buildFinanceExcelXml(report: FilteredFinanceReport): string {
  const exportedDate = formatDisplayDate(getLocalDateString());

  // 1. Ringkasan Sheet
  const summaryRows: CellSpec[][] = [
    [{ type: 'String', value: 'LAPORAN KEWANGAN — BolehBoss', style: 'Title' }],
    [
      { type: 'String', value: 'Tempoh', style: 'Label' },
      { type: 'String', value: report.periodLabel },
    ],
    [
      { type: 'String', value: 'Tarikh Eksport', style: 'Label' },
      { type: 'String', value: exportedDate },
    ],
    [],
    [
      { type: 'String', value: 'Ringkasan Keseluruhan', style: 'Header' },
      { type: 'String', value: 'Jumlah (RM)', style: 'HeaderRight' },
    ],
    [
      { type: 'String', value: 'Jumlah Pendapatan' },
      { type: 'Number', value: report.totals.incomeTotal, style: 'Currency' },
    ],
    [
      { type: 'String', value: 'Anggaran Komitmen Tetap' },
      { type: 'Number', value: report.totals.commitmentTotal, style: 'Currency' },
    ],
    [
      { type: 'String', value: 'Jumlah Perbelanjaan' },
      { type: 'Number', value: report.totals.expenseTotal, style: 'Currency' },
    ],
    [
      { type: 'String', value: 'Jumlah Pengeluaran (Komitmen + Perbelanjaan)' },
      { type: 'Number', value: report.totals.outflowTotal, style: 'Currency' },
    ],
    [
      { type: 'String', value: 'Baki Bersih', style: 'TotalLabel' },
      { type: 'Number', value: report.totals.netBalance, style: 'TotalCurrency' },
    ],
    [],
    [
      { type: 'String', value: 'Baki Memberi Hutang (Belum Selesai)' },
      { type: 'Number', value: report.totals.debtGivenRemaining, style: 'Currency' },
    ],
    [
      { type: 'String', value: 'Baki Berhutang (Belum Selesai)' },
      { type: 'Number', value: report.totals.debtTakenRemaining, style: 'Currency' },
    ],
    [],
    [
      { type: 'String', value: 'Bulan', style: 'Header' },
      { type: 'String', value: 'Pendapatan (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Komitmen (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Perbelanjaan (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Pengeluaran (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Baki Bersih (RM)', style: 'HeaderRight' },
    ],
    ...report.monthlyBreakdown.map((m): CellSpec[] => [
      { type: 'String', value: m.monthLabel },
      { type: 'Number', value: m.income, style: 'Currency' },
      { type: 'Number', value: m.commitment, style: 'Currency' },
      { type: 'Number', value: m.expense, style: 'Currency' },
      { type: 'Number', value: m.outflow, style: 'Currency' },
      { type: 'Number', value: m.net, style: 'Currency' },
    ]),
  ];

  // 2. Pendapatan Sheet
  const incomeRows: CellSpec[][] = [
    [
      { type: 'String', value: 'Tarikh', style: 'Header' },
      { type: 'String', value: 'Sumber', style: 'Header' },
      { type: 'String', value: 'Kategori', style: 'Header' },
      { type: 'String', value: 'Jumlah (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Catatan', style: 'Header' },
    ],
    ...report.incomes.map((inc): CellSpec[] => [
      { type: 'String', value: formatDisplayDate(inc.incomeDate) },
      { type: 'String', value: inc.sourceName },
      { type: 'String', value: inc.category },
      { type: 'Number', value: inc.amount, style: 'Currency' },
      { type: 'String', value: inc.notes ?? '' },
    ]),
    [
      { type: 'String', value: 'JUMLAH', style: 'TotalLabel' },
      { type: 'String', value: '', style: 'TotalLabel' },
      { type: 'String', value: '', style: 'TotalLabel' },
      { type: 'Number', value: report.totals.incomeTotal, style: 'TotalCurrency' },
      { type: 'String', value: '', style: 'TotalLabel' },
    ],
  ];

  // 3. Komitmen Sheet
  const subRows: CellSpec[][] = [
    [
      { type: 'String', value: 'Nama Komitmen', style: 'Header' },
      { type: 'String', value: 'Kitaran', style: 'Header' },
      { type: 'String', value: 'Jumlah Bil (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Anggaran Bulanan (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Tarikh Mula', style: 'Header' },
      { type: 'String', value: 'Tarikh Tamat', style: 'Header' },
      { type: 'String', value: 'Kaedah Bayaran', style: 'Header' },
      { type: 'String', value: 'Status', style: 'Header' },
    ],
    ...report.subscriptions.map((sub): CellSpec[] => [
      { type: 'String', value: sub.serviceName },
      { type: 'String', value: CYCLE_LABEL[sub.billingCycle] ?? sub.billingCycle },
      { type: 'Number', value: sub.amount, style: 'Currency' },
      {
        type: 'Number',
        value: normalizeMonthlyAmount(sub.amount, sub.billingCycle),
        style: 'Currency',
      },
      {
        type: 'String',
        value: sub.startDate ? formatDisplayDate(sub.startDate) : 'Sentiasa ada',
      },
      {
        type: 'String',
        value: sub.endDate ? formatDisplayDate(sub.endDate) : 'Tiada tamat',
      },
      { type: 'String', value: sub.paymentMethod ?? '' },
      {
        type: 'String',
        value:
          sub.status === 'active'
            ? 'Aktif'
            : sub.status === 'paused'
            ? 'Dijeda'
            : 'Dibatalkan',
      },
    ]),
  ];

  // 4. Perbelanjaan Sheet
  const expenseRows: CellSpec[][] = [
    [
      { type: 'String', value: 'Tarikh', style: 'Header' },
      { type: 'String', value: 'Perkara', style: 'Header' },
      { type: 'String', value: 'Kategori', style: 'Header' },
      { type: 'String', value: 'Jumlah (RM)', style: 'HeaderRight' },
    ],
    ...report.expenses.map((exp): CellSpec[] => [
      { type: 'String', value: formatDisplayDate(exp.expenseDate) },
      { type: 'String', value: exp.itemName },
      { type: 'String', value: exp.category },
      { type: 'Number', value: exp.amount, style: 'Currency' },
    ]),
    [
      { type: 'String', value: 'JUMLAH', style: 'TotalLabel' },
      { type: 'String', value: '', style: 'TotalLabel' },
      { type: 'String', value: '', style: 'TotalLabel' },
      { type: 'Number', value: report.totals.expenseTotal, style: 'TotalCurrency' },
    ],
  ];

  // 5. Hutang Sheet
  const debtRows: CellSpec[][] = [
    [
      { type: 'String', value: 'Tarikh', style: 'Header' },
      { type: 'String', value: 'Jenis', style: 'Header' },
      { type: 'String', value: 'Nama', style: 'Header' },
      { type: 'String', value: 'Perkara', style: 'Header' },
      { type: 'String', value: 'Jumlah (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Sudah Dibayar (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Baki (RM)', style: 'HeaderRight' },
      { type: 'String', value: 'Tarikh Jangka Bayar', style: 'Header' },
      { type: 'String', value: 'Status', style: 'Header' },
      { type: 'String', value: 'Catatan', style: 'Header' },
    ],
    ...report.debts.map((debt): CellSpec[] => [
      { type: 'String', value: formatDisplayDate(debt.debtDate) },
      {
        type: 'String',
        value: debt.debtType === 'given' ? 'Memberi Hutang' : 'Berhutang',
      },
      { type: 'String', value: debt.personName },
      { type: 'String', value: debt.title ?? '' },
      { type: 'Number', value: debt.amount, style: 'Currency' },
      { type: 'Number', value: debt.paidAmount, style: 'Currency' },
      {
        type: 'Number',
        value: Math.max(0, debt.amount - debt.paidAmount),
        style: 'Currency',
      },
      {
        type: 'String',
        value: debt.dueDate ? formatDisplayDate(debt.dueDate) : '',
      },
      { type: 'String', value: debt.isSettled ? 'Selesai' : 'Belum Selesai' },
      { type: 'String', value: debt.notes ?? '' },
    ]),
  ];

  return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Default" ss:Name="Normal">
   <Font ss:FontName="Calibri" ss:Size="11"/>
  </Style>
  <Style ss:ID="Title">
   <Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1"/>
  </Style>
  <Style ss:ID="Label">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1"/>
  </Style>
  <Style ss:ID="Header">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#18181B" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="HeaderRight">
   <Alignment ss:Horizontal="Right"/>
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/>
   <Interior ss:Color="#18181B" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="Currency">
   <NumberFormat ss:Format="&quot;RM &quot;#,##0.00"/>
  </Style>
  <Style ss:ID="TotalLabel">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1"/>
   <Interior ss:Color="#F4F4F5" ss:Pattern="Solid"/>
  </Style>
  <Style ss:ID="TotalCurrency">
   <Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1"/>
   <Interior ss:Color="#F4F4F5" ss:Pattern="Solid"/>
   <NumberFormat ss:Format="&quot;RM &quot;#,##0.00"/>
  </Style>
 </Styles>
 ${renderWorksheet('Ringkasan', [240, 120, 120, 120, 120, 120], summaryRows)}
 ${renderWorksheet('Pendapatan', [95, 180, 120, 110, 200], incomeRows)}
 ${renderWorksheet('Komitmen', [180, 95, 110, 130, 95, 95, 120, 85], subRows)}
 ${renderWorksheet('Perbelanjaan', [95, 200, 120, 110], expenseRows)}
 ${renderWorksheet('Hutang', [95, 110, 140, 150, 100, 110, 100, 110, 95, 180], debtRows)}
</Workbook>`;
}

function csvEscape(value: string | number): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/**
 * Clean CSV fallback used for native Share Sheet on iOS/Android.
 */
export function buildFinanceCsv(report: FilteredFinanceReport): string {
  const lines: string[] = [
    `Laporan Kewangan,${csvEscape(report.periodLabel)}`,
    `Jumlah Pendapatan,RM ${report.totals.incomeTotal.toFixed(2)}`,
    `Anggaran Komitmen,RM ${report.totals.commitmentTotal.toFixed(2)}`,
    `Jumlah Perbelanjaan,RM ${report.totals.expenseTotal.toFixed(2)}`,
    `Jumlah Pengeluaran,RM ${report.totals.outflowTotal.toFixed(2)}`,
    `Baki Bersih,RM ${report.totals.netBalance.toFixed(2)}`,
    '',
    'PENDAPATAN',
    'Tarikh,Sumber,Kategori,Jumlah (RM),Catatan',
    ...report.incomes.map((i) =>
      [
        formatDisplayDate(i.incomeDate),
        i.sourceName,
        i.category,
        i.amount.toFixed(2),
        i.notes ?? '',
      ]
        .map(csvEscape)
        .join(',')
    ),
    '',
    'PERBELANJAAN',
    'Tarikh,Perkara,Kategori,Jumlah (RM)',
    ...report.expenses.map((e) =>
      [
        formatDisplayDate(e.expenseDate),
        e.itemName,
        e.category,
        e.amount.toFixed(2),
      ]
        .map(csvEscape)
        .join(',')
    ),
    '',
    'KOMITMEN',
    'Nama,Kitaran,Jumlah (RM),Anggaran Bulanan (RM),Status',
    ...report.subscriptions.map((s) =>
      [
        s.serviceName,
        CYCLE_LABEL[s.billingCycle] ?? s.billingCycle,
        s.amount.toFixed(2),
        normalizeMonthlyAmount(s.amount, s.billingCycle).toFixed(2),
        s.status,
      ]
        .map(csvEscape)
        .join(',')
    ),
    '',
    'HUTANG',
    'Tarikh,Jenis,Nama,Perkara,Jumlah (RM),Dibayar (RM),Baki (RM),Status',
    ...report.debts.map((d) =>
      [
        formatDisplayDate(d.debtDate),
        d.debtType === 'given' ? 'Memberi Hutang' : 'Berhutang',
        d.personName,
        d.title ?? '',
        d.amount.toFixed(2),
        d.paidAmount.toFixed(2),
        Math.max(0, d.amount - d.paidAmount).toFixed(2),
        d.isSettled ? 'Selesai' : 'Belum Selesai',
      ]
        .map(csvEscape)
        .join(',')
    ),
  ];

  return lines.join('\n');
}
