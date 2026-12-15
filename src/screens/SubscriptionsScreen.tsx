import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useRoute } from '@react-navigation/native';
import * as ImagePicker from 'expo-image-picker';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Eye,
  FileImage,
  Funnel,
  HandCoins,
  History,
  Pencil,
  Plus,
  Receipt,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react-native';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { DatePickerField } from '../components/DatePickerField';
import type { DateRange } from '../components/DateRangePickerField';
import { FinanceAnalyticsView } from '../components/FinanceAnalyticsView';
import { FormModal } from '../components/FormModal';
import { MONTH_FULL_NAMES, MonthYearSelector } from '../components/MonthYearSelector';
import { SyncStatusHeader } from '../components/SyncStatusHeader';
import { useAppStore } from '../store/useAppStore';
import { PullRefreshSpacer } from '../components/PullRefreshSpacer';
import { useScreenRefresh } from '../hooks/useScreenRefresh';
import { useModalBackdropStore } from '../theme/useModalBackdrop';
import type {
  BillingCycle,
  Debt,
  DebtHistoryEntry,
  DebtType,
  Expense,
  Income,
  Subscription,
  SubscriptionStatus,
} from '../types/models';
import {
  addDaysToIso,
  calculateSubscriptionTotals,
  calculateSubscriptionTotalsForRange,
  daysUntilDate,
  formatCurrency,
  formatDisplayDate,
  formatDisplayDateTime,
  getNextBillingDateForSub,
  getSubscriptionCycleKey,
  isSubscriptionActiveInRange,
  isSubscriptionExpired,
} from '../utils/formatters';
import { getLocalDateString, nowIsoUtc } from '../utils/id';
import { useResponsive } from '../theme/useResponsive';
import { useThemeColors } from '../theme/useTheme';

type ActiveSection = 'pendapatan' | 'perbelanjaan' | 'hutang' | 'analitik';
type ActiveExpenseSubTab = 'komitmen' | 'perbelanjaan';
type ActiveDebtSubTab = 'memberi' | 'berhutang';
type DebtStatusFilter = 'all' | 'unsettled' | 'settled';

function isDateInRange(
  dateIso: string | null | undefined,
  range: DateRange | null
): boolean {
  if (!range) return true;
  if (!dateIso) return false;
  return dateIso >= range.startDate && dateIso <= range.endDate;
}

function formatDateRangeLabel(range: DateRange): string {
  const [yStr, mStr] = range.startDate.split('-');
  const mIdx = Number.parseInt(mStr, 10) - 1;
  if (MONTH_FULL_NAMES[mIdx] && yStr) {
    return `${MONTH_FULL_NAMES[mIdx]} ${yStr}`;
  }
  if (range.startDate === range.endDate) {
    return formatDisplayDate(range.startDate);
  }
  return `${formatDisplayDate(range.startDate)} – ${formatDisplayDate(range.endDate)}`;
}

const CYCLE_OPTIONS: { value: BillingCycle; label: string }[] = [
  { value: 'monthly', label: 'Bulanan' },
  { value: 'yearly', label: 'Tahunan' },
  { value: 'quarterly', label: 'Suku Tahun' },
  { value: 'weekly', label: 'Mingguan' },
];

const STATUS_OPTIONS: { value: SubscriptionStatus; label: string }[] = [
  { value: 'active', label: 'Aktif' },
  { value: 'paused', label: 'Dijeda' },
  { value: 'cancelled', label: 'Batal' },
];

const INCOME_CATEGORIES = [
  'Gaji',
  'Freelance',
  'Bisnes',
  'Pelaburan',
  'Bonus',
  'Lain-lain',
];

const EXPENSE_CATEGORIES = [
  'Makanan',
  'Pengangkutan',
  'Barangan',
  'Bil & Utiliti',
  'Kesihatan',
  'Hiburan',
  'Lain-lain',
];

const CUSTOM_EXPENSE_CATEGORIES_KEY = 'myrutin_custom_expense_categories';

/**
 * Compresses web image Data URLs to <=1000px JPEG so offline localStorage never hits quota limits.
 */
async function compressWebImageUri(uri: string): Promise<string> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return uri;
  return new Promise((resolve) => {
    const img = new window.Image();
    img.onload = () => {
      try {
        const maxDim = 1000;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(uri);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      } catch {
        resolve(uri);
      }
    };
    img.onerror = () => resolve(uri);
    img.src = uri;
  });
}

export function SubscriptionsScreen() {
  const { isDark, colors } = useThemeColors();
  const { isDesktop, fabIcon, fabBottom } = useResponsive();
  const route = useRoute<any>();

  // Store state & actions
  const incomes = useAppStore((s) => s.incomes);
  const addIncome = useAppStore((s) => s.addIncome);
  const updateIncome = useAppStore((s) => s.updateIncome);
  const deleteIncome = useAppStore((s) => s.deleteIncome);

  const subscriptions = useAppStore((s) => s.subscriptions);
  const addSubscription = useAppStore((s) => s.addSubscription);
  const updateSubscription = useAppStore((s) => s.updateSubscription);
  const deleteSubscription = useAppStore((s) => s.deleteSubscription);

  const expenses = useAppStore((s) => s.expenses);
  const addExpense = useAppStore((s) => s.addExpense);
  const updateExpense = useAppStore((s) => s.updateExpense);
  const deleteExpense = useAppStore((s) => s.deleteExpense);

  const debts = useAppStore((s) => s.debts);
  const addDebt = useAppStore((s) => s.addDebt);
  const updateDebt = useAppStore((s) => s.updateDebt);
  const updateDebtHistory = useAppStore((s) => s.updateDebtHistory);
  const deleteDebt = useAppStore((s) => s.deleteDebt);

  // Top-level section, Perbelanjaan sub-tab & Hutang sub-tab
  const [activeSection, setActiveSection] = useState<ActiveSection>('perbelanjaan');
  const [activeSubTab, setActiveSubTab] = useState<ActiveExpenseSubTab>('perbelanjaan');
  const [activeDebtTab, setActiveDebtTab] = useState<ActiveDebtSubTab>('memberi');
  const [debtStatusFilter, setDebtStatusFilter] = useState<DebtStatusFilter>('all');

  const initialNow = new Date();
  const [viewYear, setViewYear] = useState(initialNow.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialNow.getMonth()); // 0..11

  const handleChangeMonthYear = (nextYear: number, nextMonth: number) => {
    setViewYear(nextYear);
    setViewMonth(nextMonth);
  };

  const selectedDateRange = useMemo<DateRange>(() => {
    const mm = String(viewMonth + 1).padStart(2, '0');
    const lastDay = new Date(viewYear, viewMonth + 1, 0).getDate();
    return {
      startDate: `${viewYear}-${mm}-01`,
      endDate: `${viewYear}-${mm}-${String(lastDay).padStart(2, '0')}`,
    };
  }, [viewYear, viewMonth]);

  const selectedMonthRefIso = useMemo(() => {
    const todayIso = getLocalDateString();
    if (
      todayIso >= selectedDateRange.startDate &&
      todayIso <= selectedDateRange.endDate
    ) {
      return todayIso;
    }
    return selectedDateRange.startDate;
  }, [selectedDateRange]);

  const {
    scrollViewRef,
    isRefreshing,
    pullDistance,
    pullProgress,
    handleRefresh,
    onScroll,
    webPullHandlers,
  } = useScreenRefresh('Kewangan');

  // Shared Category Filters
  const [selectedIncomeCategoryFilter, setSelectedIncomeCategoryFilter] =
    useState<string>('Semua');
  const [selectedCategoryFilter, setSelectedCategoryFilter] =
    useState<string>('Semua');
  const [categoryFilterModalVisible, setCategoryFilterModalVisible] =
    useState(false);
  const [savedCustomExpenseCategories, setSavedCustomExpenseCategories] =
    useState<string[]>([]);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(CUSTOM_EXPENSE_CATEGORIES_KEY)
      .then((raw) => {
        if (!mounted || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const valid = parsed
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean);
          setSavedCustomExpenseCategories(Array.from(new Set(valid)));
        }
      })
      .catch(() => {
        // ignore storage read error
      });
    return () => {
      mounted = false;
    };
  }, []);

  const persistCustomExpenseCategory = (categoryName: string) => {
    const trimmed = categoryName.trim();
    if (!trimmed || trimmed === 'Lain-lain' || EXPENSE_CATEGORIES.includes(trimmed)) {
      return;
    }
    setSavedCustomExpenseCategories((prev) => {
      if (prev.includes(trimmed)) return prev;
      const next = [...prev, trimmed];
      void AsyncStorage.setItem(
        CUSTOM_EXPENSE_CATEGORIES_KEY,
        JSON.stringify(next)
      ).catch(() => {
        // ignore storage write error
      });
      return next;
    });
  };

  useEffect(() => {
    const requestedSection = route.params?.section;
    const requestedTab = route.params?.tab;
    const requestedDebtTab = route.params?.debtTab;

    if (
      requestedSection === 'pendapatan' ||
      requestedSection === 'perbelanjaan' ||
      requestedSection === 'hutang' ||
      requestedSection === 'analitik'
    ) {
      setActiveSection(requestedSection);
    }

    if (requestedTab === 'komitmen' || requestedTab === 'perbelanjaan') {
      setActiveSection('perbelanjaan');
      setActiveSubTab(requestedTab);
    }

    if (requestedDebtTab === 'memberi' || requestedDebtTab === 'berhutang') {
      setActiveSection('hutang');
      setActiveDebtTab(requestedDebtTab);
    }
  }, [route.params?.section, route.params?.tab, route.params?.debtTab]);

  // --- Pendapatan Modal State ---
  const [incModalVisible, setIncModalVisible] = useState(false);
  const [editingIncId, setEditingIncId] = useState<string | null>(null);
  const [sourceName, setSourceName] = useState('');
  const [incAmountText, setIncAmountText] = useState('');
  const [incCategory, setIncCategory] = useState('Gaji');
  const [customIncCategory, setCustomIncCategory] = useState('');
  const [incomeDate, setIncomeDate] = useState(getLocalDateString());
  const [incNotes, setIncNotes] = useState('');
  const [incReceiptUri, setIncReceiptUri] = useState<string | null>(null);
  const [incReceiptName, setIncReceiptName] = useState<string | null>(null);
  const [initialIncForm, setInitialIncForm] = useState('');

  // --- Senarai Komitmen Modal State ---
  const [subModalVisible, setSubModalVisible] = useState(false);
  const [editingSubId, setEditingSubId] = useState<string | null>(null);
  const [serviceName, setServiceName] = useState('');
  const [amountText, setAmountText] = useState('');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [subStartDate, setSubStartDate] = useState<string | null>(null);
  const [subEndDate, setSubEndDate] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState('');
  const [status, setStatus] = useState<SubscriptionStatus>('active');
  const [subEditMode, setSubEditMode] = useState<'forward' | 'all'>('forward');
  const [subEffectiveDate, setSubEffectiveDate] = useState<string>(getLocalDateString());
  const [confirmEditAllVisible, setConfirmEditAllVisible] = useState(false);
  const [subViewMode, setSubViewMode] = useState<'view' | 'edit'>('view');
  const [subCyclePaid, setSubCyclePaid] = useState(false);
  const [subReceiptUri, setSubReceiptUri] = useState<string | null>(null);
  const [subReceiptName, setSubReceiptName] = useState<string | null>(null);
  const [initialSubForm, setInitialSubForm] = useState('');

  // --- Senarai Perbelanjaan Modal State ---
  const [expModalVisible, setExpModalVisible] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [expAmountText, setExpAmountText] = useState('');
  const [expCategory, setExpCategory] = useState('Makanan');
  const [customCategory, setCustomCategory] = useState('');
  const [expenseDate, setExpenseDate] = useState(getLocalDateString());
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [receiptName, setReceiptName] = useState<string | null>(null);
  const [initialExpForm, setInitialExpForm] = useState('');

  // --- Hutang (Memberi Hutang & Berhutang) Modal State ---
  const [debtModalVisible, setDebtModalVisible] = useState(false);
  const [debtViewMode, setDebtViewMode] = useState<'view' | 'edit'>('view');
  const [editingDebtId, setEditingDebtId] = useState<string | null>(null);
  const [debtType, setDebtType] = useState<DebtType>('given');
  const [personName, setPersonName] = useState('');
  const [debtTitle, setDebtTitle] = useState('');
  const [debtAmountText, setDebtAmountText] = useState('');
  const [debtPaidAmountText, setDebtPaidAmountText] = useState('');
  const [debtDate, setDebtDate] = useState(getLocalDateString());
  const [debtDueDate, setDebtDueDate] = useState<string | null>(null);
  const [debtNotes, setDebtNotes] = useState('');
  const [debtReceiptUri, setDebtReceiptUri] = useState<string | null>(null);
  const [debtReceiptName, setDebtReceiptName] = useState<string | null>(null);
  const [initialDebtForm, setInitialDebtForm] = useState('');

  const editingDebt = useMemo(
    () => (editingDebtId ? debts.find((d) => d.id === editingDebtId) ?? null : null),
    [editingDebtId, debts]
  );

  // --- Debt History Detail & Latest-Only Edit State ---
  const [selectedHistoryId, setSelectedHistoryId] = useState<string | null>(null);
  const selectedHistoryEntry = useMemo(
    () =>
      selectedHistoryId && editingDebt?.history
        ? editingDebt.history.find((h) => h.id === selectedHistoryId) ?? null
        : null,
    [selectedHistoryId, editingDebt]
  );
  const isLatestHistoryEntry = Boolean(
    selectedHistoryEntry &&
      editingDebt?.history &&
      editingDebt.history[0]?.id === selectedHistoryEntry.id
  );
  const [latestEditNewText, setLatestEditNewText] = useState('');
  const [latestEditNote, setLatestEditNote] = useState('');
  const [latestEditReceiptUri, setLatestEditReceiptUri] = useState<string | null>(null);
  const [latestEditReceiptName, setLatestEditReceiptName] = useState<string | null>(null);

  const hasUnsavedIncChanges =
    incModalVisible &&
    JSON.stringify({
      sourceName,
      incAmountText,
      incCategory,
      customIncCategory,
      incomeDate,
      incNotes,
      incReceiptUri,
      incReceiptName,
    }) !== initialIncForm;

  const hasUnsavedSubChanges =
    subModalVisible &&
    JSON.stringify({
      serviceName,
      amountText,
      billingCycle,
      subStartDate,
      subEndDate,
      paymentMethod,
      status,
      subCyclePaid,
      subReceiptUri,
      subReceiptName,
    }) !== initialSubForm;

  const hasUnsavedExpChanges =
    expModalVisible &&
    JSON.stringify({
      itemName,
      expAmountText,
      expCategory,
      customCategory,
      expenseDate,
      receiptUri,
      receiptName,
    }) !== initialExpForm;

  const hasUnsavedDebtChanges =
    debtModalVisible &&
    (selectedHistoryEntry && isLatestHistoryEntry
      ? latestEditNewText !== String(selectedHistoryEntry.newValue) ||
        latestEditNote !== (selectedHistoryEntry.note ?? '') ||
        latestEditReceiptUri !== (selectedHistoryEntry.receiptUri ?? null) ||
        latestEditReceiptName !== (selectedHistoryEntry.receiptName ?? null)
      : !selectedHistoryEntry &&
        JSON.stringify({
          debtType,
          personName,
          debtTitle,
          debtAmountText,
          debtPaidAmountText,
          debtDate,
          debtDueDate,
          debtNotes,
          debtReceiptUri,
          debtReceiptName,
        }) !== initialDebtForm);

  // --- Receipt Fullscreen Viewer State ---
  const [previewReceipt, setPreviewReceipt] = useState<{
    uri: string;
    title: string;
    date: string;
  } | null>(null);

  const openSheetCount = useModalBackdropStore((s) => s.openCount);
  const setActiveReceiptPreview = useModalBackdropStore(
    (s) => s.setActiveReceiptPreview
  );

  // Render receipt preview inside the active Bottom Sheet's Modal portal
  // so it always appears on top of FormModal on iOS/Web.
  useEffect(() => {
    if (previewReceipt && openSheetCount > 0) {
      setActiveReceiptPreview({
        ...previewReceipt,
        onClose: () => setPreviewReceipt(null),
      });
      return () => {
        setActiveReceiptPreview(null);
      };
    }
    setActiveReceiptPreview(null);
  }, [previewReceipt, openSheetCount, setActiveReceiptPreview]);

  // --- Shared Delete Confirmation State ---
  const [pendingDelete, setPendingDelete] = useState<{
    title: string;
    message: string;
    onConfirm: () => void;
  } | null>(null);

  // ================= FILTERED DATA & KPI CALCULATIONS =================

  // 1. Pendapatan
  const filteredIncomes = useMemo(() => {
    return incomes.filter((inc) => {
      if (selectedDateRange && !isDateInRange(inc.incomeDate, selectedDateRange)) {
        return false;
      }
      if (
        selectedIncomeCategoryFilter !== 'Semua' &&
        inc.category !== selectedIncomeCategoryFilter
      ) {
        return false;
      }
      return true;
    });
  }, [incomes, selectedDateRange, selectedIncomeCategoryFilter]);

  const groupedIncomesByDate = useMemo(() => {
    const map = new Map<string, Income[]>();
    for (const inc of filteredIncomes) {
      const list = map.get(inc.incomeDate);
      if (list) {
        list.push(inc);
      } else {
        map.set(inc.incomeDate, [inc]);
      }
    }
    return Array.from(map.entries())
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([dateIso, items]) => ({
        dateIso,
        items,
        dayTotal: items.reduce((sum, item) => sum + item.amount, 0),
      }));
  }, [filteredIncomes]);

  const incomeMetrics = useMemo(() => {
    const currentMonthPrefix = getLocalDateString().slice(0, 7); // YYYY-MM
    const monthTotal = incomes
      .filter((inc) => inc.incomeDate.startsWith(currentMonthPrefix))
      .reduce((sum, inc) => sum + inc.amount, 0);
    const filteredTotal = filteredIncomes.reduce((sum, inc) => sum + inc.amount, 0);
    return { monthTotal, filteredTotal };
  }, [incomes, filteredIncomes]);

  const usedIncomeCategories = useMemo(() => {
    const set = new Set<string>(['Semua']);
    for (const inc of incomes) {
      if (inc.category) set.add(inc.category);
    }
    return Array.from(set);
  }, [incomes]);

  // 2. Komitmen
  const todayIsoForSubs = getLocalDateString();

  const activeCurrentSubscriptions = useMemo(
    () =>
      subscriptions.filter(
        (s) => s.status === 'active' && !isSubscriptionExpired(s, todayIsoForSubs)
      ),
    [subscriptions, todayIsoForSubs]
  );

  const historicalOrInactiveSubscriptions = useMemo(
    () =>
      subscriptions
        .filter(
          (s) => s.status !== 'active' || isSubscriptionExpired(s, todayIsoForSubs)
        )
        .slice()
        .sort((a, b) => (b.endDate ?? '').localeCompare(a.endDate ?? '')),
    [subscriptions, todayIsoForSubs]
  );

  const filteredSubscriptions = useMemo(() => {
    if (!selectedDateRange) return activeCurrentSubscriptions;
    return subscriptions.filter((s) =>
      isSubscriptionActiveInRange(s, selectedDateRange.startDate, selectedDateRange.endDate)
    );
  }, [subscriptions, activeCurrentSubscriptions, selectedDateRange]);

  const { monthlyTotal, yearlyTotal } = useMemo(
    () =>
      selectedDateRange
        ? calculateSubscriptionTotalsForRange(
            subscriptions,
            selectedDateRange.startDate,
            selectedDateRange.endDate
          )
        : calculateSubscriptionTotals(subscriptions, todayIsoForSubs, false),
    [subscriptions, selectedDateRange, todayIsoForSubs]
  );

  // 3. Perbelanjaan
  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (selectedDateRange && !isDateInRange(e.expenseDate, selectedDateRange)) {
        return false;
      }
      if (selectedCategoryFilter !== 'Semua' && e.category !== selectedCategoryFilter) {
        return false;
      }
      return true;
    });
  }, [expenses, selectedDateRange, selectedCategoryFilter]);

  const groupedExpensesByDate = useMemo(() => {
    const map = new Map<string, Expense[]>();
    for (const exp of filteredExpenses) {
      const list = map.get(exp.expenseDate);
      if (list) {
        list.push(exp);
      } else {
        map.set(exp.expenseDate, [exp]);
      }
    }
    return Array.from(map.entries())
      .sort(([dateA], [dateB]) => dateB.localeCompare(dateA))
      .map(([dateIso, items]) => ({
        dateIso,
        items,
        dayTotal: items.reduce((sum, item) => sum + item.amount, 0),
      }));
  }, [filteredExpenses]);

  const expenseMetrics = useMemo(() => {
    const currentMonthPrefix = getLocalDateString().slice(0, 7); // YYYY-MM
    const monthTotal = expenses
      .filter((e) => e.expenseDate.startsWith(currentMonthPrefix))
      .reduce((sum, e) => sum + e.amount, 0);
    const filteredTotal = filteredExpenses.reduce((sum, e) => sum + e.amount, 0);
    return { monthTotal, filteredTotal };
  }, [expenses, filteredExpenses]);

  const allExpenseCategories = useMemo(() => {
    const baseWithoutOther = EXPENSE_CATEGORIES.filter((c) => c !== 'Lain-lain');
    const customSet = new Set<string>();
    for (const c of savedCustomExpenseCategories) {
      if (c && c !== 'Lain-lain' && !baseWithoutOther.includes(c)) {
        customSet.add(c);
      }
    }
    for (const e of expenses) {
      const c = e.category?.trim();
      if (c && c !== 'Lain-lain' && !baseWithoutOther.includes(c)) {
        customSet.add(c);
      }
    }
    return [...baseWithoutOther, ...Array.from(customSet), 'Lain-lain'];
  }, [savedCustomExpenseCategories, expenses]);

  const expensesInDateRange = useMemo(
    () =>
      expenses.filter((e) =>
        selectedDateRange ? isDateInRange(e.expenseDate, selectedDateRange) : true
      ),
    [expenses, selectedDateRange]
  );

  const expenseCategoryCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expensesInDateRange) {
      if (e.category) {
        map.set(e.category, (map.get(e.category) ?? 0) + 1);
      }
    }
    return map;
  }, [expensesInDateRange]);

  const filterableExpenseCategories = useMemo(() => {
    return Array.from(expenseCategoryCountMap.keys()).sort((a, b) =>
      a.localeCompare(b)
    );
  }, [expenseCategoryCountMap]);

  useEffect(() => {
    if (
      selectedCategoryFilter !== 'Semua' &&
      !expenseCategoryCountMap.has(selectedCategoryFilter)
    ) {
      setSelectedCategoryFilter('Semua');
    }
  }, [selectedCategoryFilter, expenseCategoryCountMap]);

  // 4. Hutang (Memberi Hutang & Berhutang)
  const targetDebtType: DebtType = activeDebtTab === 'memberi' ? 'given' : 'taken';

  const unsettledGivenCount = useMemo(
    () => debts.filter((d) => d.debtType === 'given' && !d.isSettled).length,
    [debts]
  );

  const unsettledTakenCount = useMemo(
    () => debts.filter((d) => d.debtType === 'taken' && !d.isSettled).length,
    [debts]
  );

  const debtsByCurrentType = useMemo(
    () => debts.filter((d) => d.debtType === targetDebtType),
    [debts, targetDebtType]
  );

  const filteredDebts = useMemo(() => {
    return debtsByCurrentType
      .filter((d) => {
        if (
          selectedDateRange &&
          !isDateInRange(d.debtDate, selectedDateRange) &&
          !isDateInRange(d.dueDate, selectedDateRange)
        ) {
          return false;
        }
        if (debtStatusFilter === 'unsettled' && d.isSettled) return false;
        if (debtStatusFilter === 'settled' && !d.isSettled) return false;
        return true;
      })
      .slice()
      .sort((a, b) => {
        if (a.isSettled !== b.isSettled) return a.isSettled ? 1 : -1;
        return b.debtDate.localeCompare(a.debtDate);
      });
  }, [debtsByCurrentType, selectedDateRange, debtStatusFilter]);

  const debtMetrics = useMemo(() => {
    const dateScoped = selectedDateRange
      ? debtsByCurrentType.filter(
          (d) =>
            isDateInRange(d.debtDate, selectedDateRange) ||
            isDateInRange(d.dueDate, selectedDateRange)
        )
      : debtsByCurrentType;

    const remainingTotal = dateScoped
      .filter((d) => !d.isSettled)
      .reduce((sum, d) => sum + Math.max(0, d.amount - d.paidAmount), 0);

    const grossTotal = dateScoped.reduce((sum, d) => sum + d.amount, 0);
    return { remainingTotal, grossTotal };
  }, [debtsByCurrentType, selectedDateRange]);

  const getDefaultDateForNewEntry = () => {
    const today = getLocalDateString();
    if (!selectedDateRange) return today;
    if (today >= selectedDateRange.startDate && today <= selectedDateRange.endDate) {
      return today;
    }
    return selectedDateRange.startDate;
  };

  // ================= HANDLERS: PENDAPATAN =================
  const openCreateIncModal = () => {
    const defaultDate = getDefaultDateForNewEntry();
    setEditingIncId(null);
    setSourceName('');
    setIncAmountText('');
    setIncCategory('Gaji');
    setCustomIncCategory('');
    setIncomeDate(defaultDate);
    setIncNotes('');
    setIncReceiptUri(null);
    setIncReceiptName(null);
    setInitialIncForm(
      JSON.stringify({
        sourceName: '',
        incAmountText: '',
        incCategory: 'Gaji',
        customIncCategory: '',
        incomeDate: defaultDate,
        incNotes: '',
        incReceiptUri: null,
        incReceiptName: null,
      })
    );
    setIncModalVisible(true);
  };

  const openEditIncModal = (inc: Income) => {
    const initCat = INCOME_CATEGORIES.includes(inc.category)
      ? inc.category
      : 'Lain-lain';
    const initCustomCat = INCOME_CATEGORIES.includes(inc.category)
      ? ''
      : inc.category;
    const initNotes = inc.notes ?? '';
    setEditingIncId(inc.id);
    setSourceName(inc.sourceName);
    setIncAmountText(String(inc.amount));
    setIncCategory(initCat);
    setCustomIncCategory(initCustomCat);
    setIncomeDate(inc.incomeDate);
    setIncNotes(initNotes);
    setIncReceiptUri(inc.receiptUri);
    setIncReceiptName(inc.receiptName);
    setInitialIncForm(
      JSON.stringify({
        sourceName: inc.sourceName,
        incAmountText: String(inc.amount),
        incCategory: initCat,
        customIncCategory: initCustomCat,
        incomeDate: inc.incomeDate,
        incNotes: initNotes,
        incReceiptUri: inc.receiptUri,
        incReceiptName: inc.receiptName,
      })
    );
    setIncModalVisible(true);
  };

  const handlePickIncReceipt = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        base64: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const finalUri = await compressWebImageUri(asset.uri);
        setIncReceiptUri(finalUri);
        setIncReceiptName(asset.fileName ?? `slip-${formatDisplayDate(incomeDate)}.jpg`);
      }
    } catch {
      // ignore cancelled picker
    }
  };

  const handleSaveInc = () => {
    const amount = Number.parseFloat(incAmountText);
    if (!sourceName.trim() || Number.isNaN(amount) || amount <= 0) return;

    const resolvedCategory =
      incCategory === 'Lain-lain' && customIncCategory.trim()
        ? customIncCategory.trim()
        : incCategory;

    const payload = {
      sourceName: sourceName.trim(),
      amount,
      currency: 'MYR',
      category: resolvedCategory,
      incomeDate: incomeDate || getLocalDateString(),
      notes: incNotes.trim() || null,
      receiptUri: incReceiptUri,
      receiptName: incReceiptName,
    };

    if (editingIncId) {
      updateIncome(editingIncId, payload);
    } else {
      addIncome(payload);
    }

    setEditingIncId(null);
    setIncModalVisible(false);
  };

  // ================= HANDLERS: SENARAI KOMITMEN =================
  const openCreateSubModal = () => {
    setEditingSubId(null);
    setServiceName('');
    setAmountText('');
    setBillingCycle('monthly');
    setSubStartDate(null);
    setSubEndDate(null);
    setPaymentMethod('');
    setStatus('active');
    setSubEditMode('forward');
    setSubEffectiveDate(getLocalDateString());
    setConfirmEditAllVisible(false);
    setSubViewMode('edit');
    setSubCyclePaid(false);
    setSubReceiptUri(null);
    setSubReceiptName(null);
    setInitialSubForm(
      JSON.stringify({
        serviceName: '',
        amountText: '',
        billingCycle: 'monthly',
        subStartDate: null,
        subEndDate: null,
        paymentMethod: '',
        status: 'active',
        subCyclePaid: false,
        subReceiptUri: null,
        subReceiptName: null,
      })
    );
    setSubModalVisible(true);
  };

  const openEditSubModal = (sub: Subscription) => {
    const seriesKey = sub.seriesId ?? sub.id;
    const siblingSubs = subscriptions.filter(
      (s) => (s.seriesId ?? s.id) === seriesKey
    );
    const hasOngoingOrigin = siblingSubs.some((s) => s.startDate === null);
    const earliestSiblingStart = hasOngoingOrigin
      ? null
      : siblingSubs
          .map((s) => s.startDate)
          .filter((d): d is string => Boolean(d))
          .sort()[0] ?? sub.startDate ?? null;

    const cycleKey = getSubscriptionCycleKey(sub, selectedMonthRefIso);
    const currentCyclePayment = sub.paidCycles?.[cycleKey];
    const initEndDate = sub.endDate ?? null;
    const initPaymentMethod = sub.paymentMethod ?? '';
    const initPaid = Boolean(currentCyclePayment);
    const initReceiptUri = currentCyclePayment?.receiptUri ?? null;
    const initReceiptName = currentCyclePayment?.receiptName ?? null;

    setEditingSubId(sub.id);
    setServiceName(sub.serviceName);
    setAmountText(String(sub.amount));
    setBillingCycle(sub.billingCycle);
    setSubStartDate(earliestSiblingStart);
    setSubEndDate(initEndDate);
    setPaymentMethod(initPaymentMethod);
    setStatus(sub.status);
    setSubEditMode('forward');
    setSubEffectiveDate(getLocalDateString());
    setConfirmEditAllVisible(false);
    setSubViewMode('view');
    setSubCyclePaid(initPaid);
    setSubReceiptUri(initReceiptUri);
    setSubReceiptName(initReceiptName);
    setInitialSubForm(
      JSON.stringify({
        serviceName: sub.serviceName,
        amountText: String(sub.amount),
        billingCycle: sub.billingCycle,
        subStartDate: earliestSiblingStart,
        subEndDate: initEndDate,
        paymentMethod: initPaymentMethod,
        status: sub.status,
        subCyclePaid: initPaid,
        subReceiptUri: initReceiptUri,
        subReceiptName: initReceiptName,
      })
    );
    setSubModalVisible(true);
  };

  const handlePickSubReceipt = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        base64: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const finalUri = await compressWebImageUri(asset.uri);
        setSubReceiptUri(finalUri);
        setSubReceiptName(
          asset.fileName ?? `resit-komitmen-${getLocalDateString()}.jpg`
        );
      }
    } catch {
      // ignore cancelled picker
    }
  };

  const handleSaveSubPayment = () => {
    if (!editingSubId) return;
    const targetSub = subscriptions.find((s) => s.id === editingSubId);
    if (!targetSub) return;

    const cycleKey = getSubscriptionCycleKey(targetSub, selectedMonthRefIso);
    const nextPaidCycles = { ...(targetSub.paidCycles ?? {}) };
    if (subCyclePaid) {
      nextPaidCycles[cycleKey] = {
        paidAt: nowIsoUtc(),
        receiptUri: subReceiptUri,
        receiptName: subReceiptName,
      };
    } else {
      delete nextPaidCycles[cycleKey];
    }

    updateSubscription(targetSub.id, {
      seriesId: targetSub.seriesId ?? targetSub.id,
      serviceName: targetSub.serviceName,
      amount: targetSub.amount,
      currency: targetSub.currency,
      billingCycle: targetSub.billingCycle,
      startDate: targetSub.startDate,
      endDate: targetSub.endDate,
      paymentMethod: targetSub.paymentMethod,
      status: targetSub.status,
      paidCycles: nextPaidCycles,
    });

    setEditingSubId(null);
    setSubModalVisible(false);
  };

  const executeEditAllSub = () => {
    if (!editingSubId) return;
    const amount = Number.parseFloat(amountText);
    if (!serviceName.trim() || Number.isNaN(amount) || amount <= 0) return;

    let normalizedStart = subStartDate?.trim() || null;
    let normalizedEnd = subEndDate?.trim() || null;
    if (normalizedStart && normalizedEnd && normalizedEnd < normalizedStart) {
      const tmp = normalizedStart;
      normalizedStart = normalizedEnd;
      normalizedEnd = tmp;
    }

    const targetSub = subscriptions.find((s) => s.id === editingSubId);
    const seriesKey = targetSub?.seriesId ?? editingSubId;

    // Consolidate any older split segments in the same series so all history reflects this edit
    for (const sibling of subscriptions) {
      if (sibling.id !== editingSubId && (sibling.seriesId ?? sibling.id) === seriesKey) {
        deleteSubscription(sibling.id);
      }
    }

    updateSubscription(editingSubId, {
      seriesId: seriesKey,
      serviceName: serviceName.trim(),
      amount,
      currency: 'MYR',
      billingCycle,
      startDate: normalizedStart,
      endDate: normalizedEnd,
      nextBillingDate: normalizedStart,
      alertDaysBefore: [7, 3, 1],
      paymentMethod: paymentMethod.trim() || null,
      status,
    });

    setConfirmEditAllVisible(false);
    setEditingSubId(null);
    setSubModalVisible(false);
  };

  const handleSaveSub = () => {
    const amount = Number.parseFloat(amountText);
    if (!serviceName.trim() || Number.isNaN(amount) || amount <= 0) return;

    if (!editingSubId) {
      let normalizedStart = subStartDate?.trim() || null;
      let normalizedEnd = subEndDate?.trim() || null;
      if (normalizedStart && normalizedEnd && normalizedEnd < normalizedStart) {
        const tmp = normalizedStart;
        normalizedStart = normalizedEnd;
        normalizedEnd = tmp;
      }

      addSubscription({
        serviceName: serviceName.trim(),
        amount,
        currency: 'MYR',
        billingCycle,
        startDate: normalizedStart,
        endDate: normalizedEnd,
        nextBillingDate: normalizedStart,
        alertDaysBefore: [7, 3, 1],
        paymentMethod: paymentMethod.trim() || null,
      });

      setSubModalVisible(false);
      return;
    }

    // Editing existing commitment: check chosen mode
    if (subEditMode === 'all') {
      setConfirmEditAllVisible(true);
      return;
    }

    // Forward-only update ("Kemaskini ke hadapan sahaja — kekalkan bil lama")
    const oldSub = subscriptions.find((s) => s.id === editingSubId);
    const effectiveIso = subEffectiveDate?.trim() || getLocalDateString();
    let forwardEnd = subEndDate?.trim() || null;
    if (forwardEnd && forwardEnd < effectiveIso) {
      forwardEnd = null;
    }

    if (!oldSub || (oldSub.startDate && oldSub.startDate >= effectiveIso)) {
      // No billing period existed prior to effectiveIso; update directly starting at effectiveIso
      updateSubscription(editingSubId, {
        seriesId: oldSub?.seriesId ?? editingSubId,
        serviceName: serviceName.trim(),
        amount,
        currency: 'MYR',
        billingCycle,
        startDate: effectiveIso,
        endDate: forwardEnd,
        nextBillingDate: effectiveIso,
        alertDaysBefore: [7, 3, 1],
        paymentMethod: paymentMethod.trim() || null,
        status,
      });
    } else {
      // Preserve old bill record up to the day before effectiveIso
      const prevDayIso = addDaysToIso(effectiveIso, -1);
      const seriesKey = oldSub.seriesId ?? oldSub.id;

      updateSubscription(oldSub.id, {
        seriesId: seriesKey,
        serviceName: oldSub.serviceName,
        amount: oldSub.amount,
        currency: oldSub.currency,
        billingCycle: oldSub.billingCycle,
        startDate: oldSub.startDate,
        endDate:
          oldSub.endDate && oldSub.endDate < prevDayIso
            ? oldSub.endDate
            : prevDayIso,
        nextBillingDate: oldSub.startDate,
        alertDaysBefore: oldSub.alertDaysBefore,
        paymentMethod: oldSub.paymentMethod,
        status: oldSub.status,
      });

      // Create the new forward commitment starting from effectiveIso
      addSubscription({
        seriesId: seriesKey,
        serviceName: serviceName.trim(),
        amount,
        currency: 'MYR',
        billingCycle,
        startDate: effectiveIso,
        endDate: forwardEnd,
        nextBillingDate: effectiveIso,
        alertDaysBefore: [7, 3, 1],
        paymentMethod: paymentMethod.trim() || null,
        status,
      });
    }

    setEditingSubId(null);
    setSubModalVisible(false);
  };

  // ================= HANDLERS: SENARAI PERBELANJAAN =================
  const openCreateExpModal = () => {
    const defaultDate = getDefaultDateForNewEntry();
    setEditingExpId(null);
    setItemName('');
    setExpAmountText('');
    setExpCategory('Makanan');
    setCustomCategory('');
    setExpenseDate(defaultDate);
    setReceiptUri(null);
    setReceiptName(null);
    setInitialExpForm(
      JSON.stringify({
        itemName: '',
        expAmountText: '',
        expCategory: 'Makanan',
        customCategory: '',
        expenseDate: defaultDate,
        receiptUri: null,
        receiptName: null,
      })
    );
    setExpModalVisible(true);
  };

  const openEditExpModal = (exp: Expense) => {
    const knownInList = allExpenseCategories.includes(exp.category);
    const initCat = knownInList ? exp.category : 'Lain-lain';
    const initCustomCat = knownInList ? '' : exp.category;
    setEditingExpId(exp.id);
    setItemName(exp.itemName);
    setExpAmountText(String(exp.amount));
    setExpCategory(initCat);
    setCustomCategory(initCustomCat);
    setExpenseDate(exp.expenseDate);
    setReceiptUri(exp.receiptUri);
    setReceiptName(exp.receiptName);
    setInitialExpForm(
      JSON.stringify({
        itemName: exp.itemName,
        expAmountText: String(exp.amount),
        expCategory: initCat,
        customCategory: initCustomCat,
        expenseDate: exp.expenseDate,
        receiptUri: exp.receiptUri,
        receiptName: exp.receiptName,
      })
    );
    setExpModalVisible(true);
  };

  const handlePickReceipt = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        base64: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const finalUri = await compressWebImageUri(asset.uri);
        setReceiptUri(finalUri);
        setReceiptName(asset.fileName ?? `resit-${formatDisplayDate(expenseDate)}.jpg`);
      }
    } catch {
      // ignore cancelled picker
    }
  };

  const handleSaveExp = () => {
    const amount = Number.parseFloat(expAmountText);
    if (!itemName.trim() || Number.isNaN(amount) || amount <= 0) return;

    const resolvedCategory =
      expCategory === 'Lain-lain' && customCategory.trim()
        ? customCategory.trim()
        : expCategory;

    persistCustomExpenseCategory(resolvedCategory);

    const payload = {
      itemName: itemName.trim(),
      amount,
      currency: 'MYR',
      category: resolvedCategory,
      expenseDate: expenseDate || getLocalDateString(),
      isPaid: true,
      dueDate: null,
      dueTime: null,
      receiptUri,
      receiptName,
    };

    if (editingExpId) {
      updateExpense(editingExpId, payload);
    } else {
      addExpense(payload);
    }

    setEditingExpId(null);
    setExpModalVisible(false);
  };

  // ================= HANDLERS: HUTANG (MEMBERI HUTANG & BERHUTANG) =================
  const openCreateDebtModal = () => {
    const defaultDate = getDefaultDateForNewEntry();
    const initType: DebtType = activeDebtTab === 'memberi' ? 'given' : 'taken';
    setEditingDebtId(null);
    setDebtType(initType);
    setPersonName('');
    setDebtTitle('');
    setDebtAmountText('');
    setDebtPaidAmountText('');
    setDebtDate(defaultDate);
    setDebtDueDate(null);
    setDebtNotes('');
    setDebtReceiptUri(null);
    setDebtReceiptName(null);
    setSelectedHistoryId(null);
    setDebtViewMode('edit');
    setInitialDebtForm(
      JSON.stringify({
        debtType: initType,
        personName: '',
        debtTitle: '',
        debtAmountText: '',
        debtPaidAmountText: '',
        debtDate: defaultDate,
        debtDueDate: null,
        debtNotes: '',
        debtReceiptUri: null,
        debtReceiptName: null,
      })
    );
    setDebtModalVisible(true);
  };

  const openEditDebtModal = (debt: Debt) => {
    const initTitle = debt.title ?? '';
    const initPaidText = debt.paidAmount > 0 ? String(debt.paidAmount) : '';
    const initDueDate = debt.dueDate ?? null;
    const initNotes = debt.notes ?? '';
    setEditingDebtId(debt.id);
    setDebtType(debt.debtType);
    setPersonName(debt.personName);
    setDebtTitle(initTitle);
    setDebtAmountText(String(debt.amount));
    setDebtPaidAmountText(initPaidText);
    setDebtDate(debt.debtDate);
    setDebtDueDate(initDueDate);
    setDebtNotes(initNotes);
    // Start fresh so user can upload a new receipt/proof for each update save
    setDebtReceiptUri(null);
    setDebtReceiptName(null);
    setSelectedHistoryId(null);
    setDebtViewMode('view');
    setInitialDebtForm(
      JSON.stringify({
        debtType: debt.debtType,
        personName: debt.personName,
        debtTitle: initTitle,
        debtAmountText: String(debt.amount),
        debtPaidAmountText: initPaidText,
        debtDate: debt.debtDate,
        debtDueDate: initDueDate,
        debtNotes: initNotes,
        debtReceiptUri: null,
        debtReceiptName: null,
      })
    );
    setDebtModalVisible(true);
  };

  const openHistoryDetail = (entry: DebtHistoryEntry) => {
    setSelectedHistoryId(entry.id);
    setLatestEditNewText(String(entry.newValue));
    setLatestEditNote(entry.note ?? '');
    setLatestEditReceiptUri(entry.receiptUri ?? null);
    setLatestEditReceiptName(entry.receiptName ?? null);
  };

  const handlePickLatestHistoryReceipt = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        base64: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const finalUri = await compressWebImageUri(asset.uri);
        setLatestEditReceiptUri(finalUri);
        setLatestEditReceiptName(
          asset.fileName ?? `bukti-hutang-${getLocalDateString()}.jpg`
        );
      }
    } catch {
      // ignore cancelled picker
    }
  };

  const handleSaveLatestHistoryEntry = (entry: DebtHistoryEntry) => {
    if (!editingDebt) return;
    if (editingDebt.history?.[0]?.id !== entry.id) return;

    const parsedNew = Number.parseFloat(latestEditNewText);
    if (Number.isNaN(parsedNew) || parsedNew < 0) return;

    const safeNew =
      entry.field === 'payment'
        ? Math.min(editingDebt.amount, Number(parsedNew.toFixed(2)))
        : Math.max(0.01, Number(parsedNew.toFixed(2)));
    const safeDelta = Number((safeNew - entry.previousValue).toFixed(2));

    const nextHistory = (editingDebt.history ?? []).map((item) =>
      item.id === entry.id
        ? {
            ...item,
            newValue: safeNew,
            delta: safeDelta,
            note: latestEditNote.trim() || null,
            receiptUri: latestEditReceiptUri,
            receiptName: latestEditReceiptName,
          }
        : item
    );

    const syncValues =
      entry.field === 'payment' ? { paidAmount: safeNew } : { amount: safeNew };
    updateDebtHistory(editingDebt.id, nextHistory, syncValues);

    if (entry.field === 'payment') {
      setDebtPaidAmountText(safeNew > 0 ? String(safeNew) : '');
    } else {
      setDebtAmountText(String(safeNew));
    }

    setSelectedHistoryId(null);
  };

  const handleDeleteLatestHistoryEntry = (entry: DebtHistoryEntry) => {
    if (!editingDebt) return;
    if (editingDebt.history?.[0]?.id !== entry.id) return;

    const nextHistory = (editingDebt.history ?? []).filter(
      (item) => item.id !== entry.id
    );
    const syncValues =
      entry.field === 'payment'
        ? { paidAmount: entry.previousValue }
        : { amount: Math.max(0.01, entry.previousValue) };

    updateDebtHistory(editingDebt.id, nextHistory, syncValues);

    if (entry.field === 'payment') {
      setDebtPaidAmountText(
        entry.previousValue > 0 ? String(entry.previousValue) : ''
      );
    } else {
      setDebtAmountText(String(Math.max(0.01, entry.previousValue)));
    }

    setSelectedHistoryId(null);
  };

  const handlePickDebtReceipt = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        base64: false,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0];
        const finalUri = await compressWebImageUri(asset.uri);
        setDebtReceiptUri(finalUri);
        setDebtReceiptName(asset.fileName ?? `bukti-hutang-${formatDisplayDate(debtDate)}.jpg`);
      }
    } catch {
      // ignore cancelled picker
    }
  };

  const handleSaveDebt = () => {
    const amount = Number.parseFloat(debtAmountText);
    if (!personName.trim() || Number.isNaN(amount) || amount <= 0) return;

    const parsedPaid = Number.parseFloat(debtPaidAmountText);
    const paidAmount =
      Number.isNaN(parsedPaid) || parsedPaid < 0 ? 0 : Math.min(amount, parsedPaid);

    const existingTarget = editingDebtId
      ? debts.find((d) => d.id === editingDebtId) ?? null
      : null;

    const payload = {
      debtType,
      personName: personName.trim(),
      title: debtTitle.trim() || null,
      amount,
      paidAmount,
      currency: 'MYR',
      debtDate: debtDate || getLocalDateString(),
      dueDate: debtDueDate?.trim() || null,
      notes: debtNotes.trim() || null,
      receiptUri: debtReceiptUri ?? existingTarget?.receiptUri ?? null,
      receiptName: debtReceiptUri
        ? debtReceiptName
        : existingTarget?.receiptName ?? null,
      historyReceiptUri: debtReceiptUri,
      historyReceiptName: debtReceiptName,
      historyNote: debtNotes.trim() || null,
    };

    if (editingDebtId) {
      updateDebt(editingDebtId, payload);
    } else {
      addDebt(payload);
    }

    setActiveDebtTab(debtType === 'given' ? 'memberi' : 'berhutang');
    setSelectedHistoryId(null);
    setEditingDebtId(null);
    setDebtModalVisible(false);
  };

  const fabIconColor = isDark ? '#0A0A0B' : '#FFFFFF';

  const headerSubtitle =
    activeSection === 'pendapatan'
      ? `${incomes.length} pendapatan`
      : activeSection === 'analitik'
      ? 'Analitik aliran tunai'
      : activeSection === 'hutang'
      ? activeDebtTab === 'memberi'
        ? `${unsettledGivenCount} memberi hutang belum selesai`
        : `${unsettledTakenCount} berhutang belum selesai`
      : activeSubTab === 'komitmen'
      ? `${activeCurrentSubscriptions.length} komitmen aktif`
      : `${expenses.length} perbelanjaan`;

  const handlePressFab = () => {
    if (activeSection === 'pendapatan') {
      openCreateIncModal();
    } else if (activeSection === 'hutang') {
      openCreateDebtModal();
    } else if (activeSubTab === 'komitmen') {
      openCreateSubModal();
    } else {
      openCreateExpModal();
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#F7F7F8] dark:bg-[#0A0A0B]" edges={['top']}>
      <SyncStatusHeader title="Kewangan" subtitle={headerSubtitle} />

      <PullRefreshSpacer
        pullDistance={pullDistance}
        pullProgress={pullProgress}
        isRefreshing={isRefreshing}
      />

      <ScrollView
        ref={scrollViewRef}
        className="flex-1"
        bounces
        decelerationRate="normal"
        overScrollMode="always"
        showsVerticalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        {...webPullHandlers}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.icon}
            colors={[colors.iconStrong]}
          />
        }
        contentContainerClassName="px-4 md:px-6 pt-1.5 md:pt-2.5 pb-28 gap-3.5"
        contentContainerStyle={{
          width: isDesktop ? '80%' : '100%',
          alignSelf: 'center',
        }}
      >
        {/* 1. Top-Level 4-Tab Switcher: Pendapatan | Perbelanjaan | Hutang | Analitik */}
        <View className="flex-row p-1 rounded-xl bg-zinc-200/75 dark:bg-[#141416] border border-zinc-200/90 dark:border-[#242428]">
          <Pressable
            onPress={() => setActiveSection('pendapatan')}
            className={`flex-1 py-2 px-1.5 rounded-lg items-center justify-center flex-row gap-1 ${
              activeSection === 'pendapatan'
                ? 'bg-white dark:bg-[#222227]'
                : ''
            }`}
          >
            <Text
              numberOfLines={1}
              className={`text-[13.5px] font-semibold ${
                activeSection === 'pendapatan'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Pendapatan
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveSection('perbelanjaan')}
            className={`flex-1 py-2 px-1.5 rounded-lg items-center justify-center flex-row gap-1 ${
              activeSection === 'perbelanjaan'
                ? 'bg-white dark:bg-[#222227]'
                : ''
            }`}
          >
            <Text
              numberOfLines={1}
              className={`text-[13.5px] font-semibold ${
                activeSection === 'perbelanjaan'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Pengeluaran
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setActiveSection('hutang')}
            className={`flex-1 py-2 px-1.5 rounded-lg items-center justify-center flex-row gap-1 ${
              activeSection === 'hutang'
                ? 'bg-white dark:bg-[#222227]'
                : ''
            }`}
          >
            <Text
              numberOfLines={1}
              className={`text-[13.5px] font-semibold ${
                activeSection === 'hutang'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Hutang
            </Text>
            {unsettledGivenCount + unsettledTakenCount > 0 ? (
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[11.5px] text-zinc-400 dark:text-zinc-500"
              >
                {unsettledGivenCount + unsettledTakenCount}
              </Text>
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => setActiveSection('analitik')}
            className={`flex-1 py-2 px-1.5 rounded-lg items-center justify-center ${
              activeSection === 'analitik'
                ? 'bg-white dark:bg-[#222227]'
                : ''
            }`}
          >
            <Text
              numberOfLines={1}
              className={`text-[13.5px] font-semibold ${
                activeSection === 'analitik'
                  ? 'text-zinc-900 dark:text-[#F4F4F5]'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              Analitik
            </Text>
          </Pressable>
        </View>

        {/* 2. Month & Year Selector Bar — top of Pendapatan, Pengeluaran & Hutang (matches Analitik) */}
        {activeSection === 'pendapatan' ||
        activeSection === 'perbelanjaan' ||
        activeSection === 'hutang' ? (
          <MonthYearSelector
            year={viewYear}
            month={viewMonth}
            onChange={handleChangeMonthYear}
          />
        ) : null}

        {/* 2A. Combined Total Card (Jumlah Pengeluaran) & Sub-Tabs under Perbelanjaan */}
        {activeSection === 'perbelanjaan' ? (
          <>
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] px-4 py-3 items-center">
              <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                Jumlah Pengeluaran
              </Text>

              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[21px] md:text-[23px] lg:text-[25px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-0.5"
              >
                {formatCurrency(monthlyTotal + expenseMetrics.filteredTotal)}
              </Text>
            </View>

            <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428]">
              <Pressable
                onPress={() => setActiveSubTab('perbelanjaan')}
                className={`flex-1 py-1.5 px-3 rounded-lg items-center justify-center flex-row gap-1.5 ${
                  activeSubTab === 'perbelanjaan'
                    ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                    : ''
                }`}
              >
                <Text
                  className={`text-[13.5px] font-semibold ${
                    activeSubTab === 'perbelanjaan'
                      ? 'text-zinc-900 dark:text-[#F4F4F5]'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Perbelanjaan
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[12px] text-zinc-400 dark:text-zinc-500"
                >
                  {expenses.length}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setActiveSubTab('komitmen')}
                className={`flex-1 py-1.5 px-3 rounded-lg items-center justify-center flex-row gap-1.5 ${
                  activeSubTab === 'komitmen'
                    ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                    : ''
                }`}
              >
                <Text
                  className={`text-[13.5px] font-semibold ${
                    activeSubTab === 'komitmen'
                      ? 'text-zinc-900 dark:text-[#F4F4F5]'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  Komitmen
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[12px] text-zinc-400 dark:text-zinc-500"
                >
                  {activeCurrentSubscriptions.length}
                </Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {/* 2B. Sub-Tabs under Hutang: Memberi Hutang | Berhutang */}
        {activeSection === 'hutang' ? (
          <View className="flex-row p-1 rounded-xl bg-zinc-100 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428]">
            <Pressable
              onPress={() => setActiveDebtTab('memberi')}
              className={`flex-1 py-1.5 px-3 rounded-lg items-center justify-center flex-row gap-1.5 ${
                activeDebtTab === 'memberi'
                  ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                  : ''
              }`}
            >
              <Text
                className={`text-[13.5px] font-semibold ${
                  activeDebtTab === 'memberi'
                    ? 'text-zinc-900 dark:text-[#F4F4F5]'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Memberi Hutang
              </Text>
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[12px] text-zinc-400 dark:text-zinc-500"
              >
                {unsettledGivenCount}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => setActiveDebtTab('berhutang')}
              className={`flex-1 py-1.5 px-3 rounded-lg items-center justify-center flex-row gap-1.5 ${
                activeDebtTab === 'berhutang'
                  ? 'bg-white dark:bg-[#1C1C20] border border-zinc-200/80 dark:border-[#2A2A30]'
                  : ''
              }`}
            >
              <Text
                className={`text-[13.5px] font-semibold ${
                  activeDebtTab === 'berhutang'
                    ? 'text-zinc-900 dark:text-[#F4F4F5]'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Berhutang
              </Text>
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-[12px] text-zinc-400 dark:text-zinc-500"
              >
                {unsettledTakenCount}
              </Text>
            </Pressable>
          </View>
        ) : null}

        {/* ================= SECTION 1: PENDAPATAN ================= */}
        {activeSection === 'pendapatan' ? (
          <>
            {/* Dual-Metric Income Summary */}
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] flex-row overflow-hidden">
              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? selectedDateRange.startDate === selectedDateRange.endDate
                      ? `Pada ${formatDateRangeLabel(selectedDateRange)}`
                      : formatDateRangeLabel(selectedDateRange)
                    : selectedIncomeCategoryFilter !== 'Semua'
                    ? `Kategori: ${selectedIncomeCategoryFilter}`
                    : 'Jumlah Pendapatan'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-emerald-600 dark:text-emerald-400 mt-1"
                >
                  {formatCurrency(incomeMetrics.filteredTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  Pendapatan Bulan Ini
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-1"
                >
                  {formatCurrency(incomeMetrics.monthTotal)}
                </Text>
              </View>
            </View>

            {/* Income Category Quick Filter Pills */}
            {incomes.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-1.5 py-0.5"
              >
                {usedIncomeCategories.map((cat) => {
                  const active = selectedIncomeCategoryFilter === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setSelectedIncomeCategoryFilter(cat)}
                      className={`px-2.5 py-1 rounded-lg border ${
                        active
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        className={`text-[13.5px] font-medium ${
                          active
                            ? 'text-white dark:text-[#0A0A0B]'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            {/* Senarai Pendapatan Grouped by Date */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? `Pendapatan (${formatDateRangeLabel(selectedDateRange)})`
                    : 'Pendapatan'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13px] text-zinc-400 dark:text-zinc-500"
                >
                  {filteredIncomes.length}
                </Text>
              </View>

              {filteredIncomes.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <Text className="text-[16px] font-medium text-zinc-800 dark:text-zinc-200">
                    {selectedDateRange
                      ? `Tiada pendapatan pada ${formatDateRangeLabel(selectedDateRange)}`
                      : 'Belum ada pendapatan direkodkan'}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    Tekan + untuk tambah pendapatan.
                  </Text>
                </View>
              ) : (
                <View className="gap-3">
                  {groupedIncomesByDate.map((group) => {
                    const isToday = group.dateIso === getLocalDateString();
                    return (
                      <View
                        key={group.dateIso}
                        className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden"
                      >
                        {/* Date Card Header */}
                        <View className="px-4 py-2 bg-zinc-50/90 dark:bg-[#101012] border-b border-black/5 dark:border-white/5 flex-row items-center justify-between">
                          <View className="flex-row items-center gap-2">
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[14px] font-semibold text-zinc-700 dark:text-zinc-300"
                            >
                              {formatDisplayDate(group.dateIso)}
                            </Text>
                            {isToday ? (
                              <View className="px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-[#1C1C1F]">
                                <Text className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                                  Hari Ini
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-[14px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                          >
                            {formatCurrency(group.dayTotal)}
                          </Text>
                        </View>

                        {/* Income Items for this Date */}
                        {group.items.map((inc, idx) => (
                          <Pressable
                            key={inc.id}
                            onPress={() => openEditIncModal(inc)}
                            className={`py-3 px-4 flex-row items-center justify-between gap-3 ${
                              idx > 0
                                ? 'border-t border-black/5 dark:border-white/5'
                                : ''
                            }`}
                          >
                            <View className="flex-1 min-w-0 pr-2">
                              <View className="flex-row items-center gap-2 flex-wrap">
                                <Text
                                  numberOfLines={1}
                                  className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                                >
                                  {inc.sourceName}
                                </Text>

                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                                    {inc.category}
                                  </Text>
                                </View>

                                {inc.receiptUri ? (
                                  <Pressable
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      setPreviewReceipt({
                                        uri: inc.receiptUri!,
                                        title: inc.sourceName,
                                        date: formatDisplayDate(inc.incomeDate),
                                      });
                                    }}
                                    hitSlop={6}
                                    className="flex-row items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25"
                                  >
                                    <Receipt size={10} color={colors.success} />
                                    <Text className="text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                                      Slip
                                    </Text>
                                  </Pressable>
                                ) : null}
                              </View>

                              {inc.notes ? (
                                <Text
                                  numberOfLines={1}
                                  className="text-[13.5px] text-zinc-500 dark:text-zinc-400 mt-0.5"
                                >
                                  {inc.notes}
                                </Text>
                              ) : null}
                            </View>

                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[15px] font-medium text-zinc-900 dark:text-[#F4F4F5] shrink-0"
                            >
                              {formatCurrency(inc.amount, inc.currency)}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        ) : activeSection === 'analitik' ? (
          /* ================= SECTION 4: ANALITIK ================= */
          <FinanceAnalyticsView
            incomes={incomes}
            subscriptions={subscriptions}
            expenses={expenses}
            debts={debts}
          />
        ) : activeSection === 'hutang' ? (
          /* ================= SECTION 3: HUTANG (MEMBERI HUTANG & BERHUTANG) ================= */
          <>
            {/* Dual-Metric Debt Summary */}
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] flex-row overflow-hidden">
              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  {activeDebtTab === 'memberi'
                    ? 'Baki Belum Dikutip'
                    : 'Baki Perlu Dibayar'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-[19px] md:text-[21px] lg:text-[23px] font-semibold mt-1 ${
                    debtMetrics.remainingTotal > 0
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-zinc-900 dark:text-[#F4F4F5]'
                  }`}
                >
                  {formatCurrency(debtMetrics.remainingTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  {activeDebtTab === 'memberi'
                    ? 'Jumlah Memberi Hutang'
                    : 'Jumlah Berhutang'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-600 dark:text-zinc-300 mt-1"
                >
                  {formatCurrency(debtMetrics.grossTotal)}
                </Text>
              </View>
            </View>

            {/* Status Filter Chips: Semua | Belum Selesai | Selesai */}
            {debtsByCurrentType.length > 0 ? (
              <View className="flex-row items-center gap-1.5">
                {(
                  [
                    { key: 'all', label: 'Semua' },
                    { key: 'unsettled', label: 'Belum Selesai' },
                    { key: 'settled', label: 'Selesai' },
                  ] as { key: DebtStatusFilter; label: string }[]
                ).map((opt) => {
                  const active = debtStatusFilter === opt.key;
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => setDebtStatusFilter(opt.key)}
                      className={`px-2.5 py-1 rounded-lg border ${
                        active
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        className={`text-[13.5px] font-medium ${
                          active
                            ? 'text-white dark:text-[#0A0A0B]'
                            : 'text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}

            {/* Senarai Memberi Hutang / Berhutang */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {activeDebtTab === 'memberi'
                    ? 'Memberi Hutang'
                    : 'Berhutang'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13px] text-zinc-400 dark:text-zinc-500"
                >
                  {filteredDebts.length}
                </Text>
              </View>

              {filteredDebts.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <Text className="text-[16px] font-medium text-zinc-800 dark:text-zinc-200">
                    {activeDebtTab === 'memberi'
                      ? 'Tiada rekod memberi hutang'
                      : 'Tiada rekod berhutang'}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    Tekan + untuk tambah rekod.
                  </Text>
                </View>
              ) : (
                <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
                  {filteredDebts.map((debt, idx) => {
                    const remaining = Math.max(0, debt.amount - debt.paidAmount);
                    const hasPartial = !debt.isSettled && debt.paidAmount > 0 && remaining > 0;
                    const paidRatio =
                      debt.amount > 0
                        ? Math.min(100, Math.round((debt.paidAmount / debt.amount) * 100))
                        : 0;
                    const dueDays =
                      !debt.isSettled && debt.dueDate ? daysUntilDate(debt.dueDate) : null;
                    const isDueUrgent = dueDays !== null && dueDays <= 0;
                    const isDueSoon = dueDays !== null && dueDays > 0 && dueDays <= 3;

                    return (
                      <View
                        key={debt.id}
                        className={`flex-row items-center ${
                          idx > 0
                            ? 'border-t border-black/5 dark:border-white/5'
                            : ''
                        } ${debt.isSettled ? 'opacity-65' : ''}`}
                      >
                        <Pressable
                          onPress={() => openEditDebtModal(debt)}
                          className="flex-1 py-3 px-4 flex-row items-center justify-between gap-3"
                        >
                          <View className="flex-1 min-w-0 pr-2">
                            <View className="flex-row items-center gap-2 flex-wrap">
                              <Text
                                numberOfLines={1}
                                className={`text-[16px] md:text-[16.5px] lg:text-[17px] font-medium ${
                                  debt.isSettled
                                    ? 'line-through text-zinc-400 dark:text-zinc-500'
                                    : 'text-zinc-900 dark:text-[#F4F4F5]'
                                }`}
                              >
                                {debt.personName}
                              </Text>

                              {debt.isSettled ? (
                                <View className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25">
                                  <Text className="text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                                    Selesai
                                  </Text>
                                </View>
                              ) : null}
                            </View>

                            {debt.notes ? (
                              <Text
                                numberOfLines={1}
                                className="text-[13px] text-zinc-500 dark:text-zinc-500 mt-0.5"
                              >
                                {debt.notes}
                              </Text>
                            ) : null}

                            {!debt.isSettled && debt.dueDate ? (
                              <View className="flex-row items-center gap-1 mt-1">
                                <Clock
                                  size={10.5}
                                  color={
                                    isDueUrgent
                                      ? colors.danger
                                      : isDueSoon
                                      ? colors.warning
                                      : colors.icon
                                  }
                                />
                                <Text
                                  style={{ fontVariant: ['tabular-nums'] }}
                                  className={`text-[12.5px] ${
                                    isDueUrgent
                                      ? 'text-red-600 dark:text-red-400 font-medium'
                                      : isDueSoon
                                      ? 'text-amber-700 dark:text-amber-400 font-medium'
                                      : 'text-zinc-500 dark:text-zinc-400'
                                  }`}
                                >
                                  Jangka bayar: {formatDisplayDate(debt.dueDate)}
                                  {dueDays !== null
                                    ? dueDays < 0
                                      ? ` (Lewat ${Math.abs(dueDays)}h)`
                                      : dueDays === 0
                                      ? ' (Hari ini)'
                                      : ` (${dueDays}h lagi)`
                                    : ''}
                                </Text>
                              </View>
                            ) : null}

                            {hasPartial ? (
                              <View className="mt-1.5">
                                <View className="h-1 w-full rounded-full bg-zinc-100 dark:bg-[#242428] overflow-hidden">
                                  <View
                                    style={{ width: `${paidRatio}%` }}
                                    className="h-full rounded-full bg-emerald-500"
                                  />
                                </View>
                                <Text
                                  style={{ fontVariant: ['tabular-nums'] }}
                                  className="text-[12px] text-zinc-400 dark:text-zinc-500 mt-0.5"
                                >
                                  Dibayar {formatCurrency(debt.paidAmount)} / {formatCurrency(debt.amount)}
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <View className="items-end shrink-0">
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className={`text-[15px] font-medium ${
                                debt.isSettled
                                  ? 'text-zinc-500 dark:text-zinc-400'
                                  : 'text-zinc-900 dark:text-[#F4F4F5]'
                              }`}
                            >
                              {formatCurrency(debt.isSettled ? debt.amount : remaining, debt.currency)}
                            </Text>
                            {hasPartial ? (
                              <Text className="text-[12px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                                Baki
                              </Text>
                            ) : null}
                          </View>
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        ) : activeSubTab === 'komitmen' ? (
          /* ================= SECTION 2A: SENARAI KOMITMEN ================= */
          <>
            {/* Dual-Metric Commitment Summary */}
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] flex-row overflow-hidden">
              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  Komitmen Bulanan
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-1"
                >
                  {formatCurrency(monthlyTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  Anggaran Tahunan
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-600 dark:text-zinc-300 mt-1"
                >
                  {formatCurrency(yearlyTotal)}
                </Text>
              </View>
            </View>

            {/* Senarai Komitmen List */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? `Komitmen (${formatDateRangeLabel(selectedDateRange)})`
                    : 'Komitmen'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13px] text-zinc-400 dark:text-zinc-500"
                >
                  {filteredSubscriptions.length}
                </Text>
              </View>

              {filteredSubscriptions.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <Text className="text-[16px] font-medium text-zinc-800 dark:text-zinc-200">
                    {selectedDateRange
                      ? `Tiada bil komitmen pada ${formatDateRangeLabel(selectedDateRange)}`
                      : 'Tiada komitmen direkodkan'}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    {selectedDateRange
                      ? 'Tukar bulan atau tekan +.'
                      : 'Tekan + untuk tambah komitmen.'}
                  </Text>
                </View>
              ) : (
                <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden">
                  {filteredSubscriptions.map((sub, idx) => {
                    const todayIso = getLocalDateString();
                    const isInactive = sub.status !== 'active';
                    const isExpired = !isInactive && isSubscriptionExpired(sub, todayIso);
                    const nextDueIso = getNextBillingDateForSub(sub, todayIso);
                    const days = nextDueIso ? daysUntilDate(nextDueIso) : null;
                    const cycleKey = getSubscriptionCycleKey(sub, selectedMonthRefIso);
                    const cyclePayment = sub.paidCycles?.[cycleKey];
                    const isPaidThisCycle = Boolean(cyclePayment);

                    const dotClass =
                      isInactive || isExpired
                        ? 'bg-zinc-400 dark:bg-zinc-600'
                        : isPaidThisCycle
                        ? 'bg-emerald-500'
                        : days !== null && days <= 0
                        ? 'bg-red-500'
                        : days !== null && days <= 7
                        ? 'bg-amber-500'
                        : 'bg-emerald-500';

                    const periodLabel =
                      sub.startDate && sub.endDate
                        ? `${formatDisplayDate(sub.startDate)} – ${formatDisplayDate(sub.endDate)}`
                        : sub.startDate
                        ? `Mula ${formatDisplayDate(sub.startDate)} · Berterusan`
                        : sub.endDate
                        ? `Hingga ${formatDisplayDate(sub.endDate)}`
                        : 'Sentiasa ada';

                    return (
                      <Pressable
                        key={sub.id}
                        onPress={() => openEditSubModal(sub)}
                        className={`py-3 px-4 flex-row items-center justify-between gap-3 ${
                          idx > 0
                            ? 'border-t border-black/5 dark:border-white/5'
                            : ''
                        } ${isInactive || isExpired ? 'opacity-65' : ''}`}
                      >
                        <View className="flex-row items-center gap-3 flex-1 min-w-0 pr-2">
                          <View className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} />

                          <View className="flex-1 min-w-0">
                            <View className="flex-row items-center gap-2 flex-wrap">
                              <Text
                                numberOfLines={1}
                                className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {sub.serviceName}
                              </Text>

                              {isPaidThisCycle ? (
                                <View className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 flex-row items-center gap-1">
                                  <Check size={10} color="#10B981" strokeWidth={2.6} />
                                  <Text className="text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                                    Dibayar
                                  </Text>
                                </View>
                              ) : isInactive ? (
                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                                    {sub.status === 'paused' ? 'Dijeda' : 'Batal'}
                                  </Text>
                                </View>
                              ) : isExpired ? (
                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                                    Tamat
                                  </Text>
                                </View>
                              ) : days === 0 ? (
                                <View className="px-1.5 py-0.5 rounded bg-red-500/10 border border-red-500/20">
                                  <Text className="text-[12px] font-medium text-red-600 dark:text-red-400">
                                    Hari ini
                                  </Text>
                                </View>
                              ) : days !== null && days > 0 && days <= 3 ? (
                                <View className="px-1.5 py-0.5 rounded bg-amber-500/10 border border-amber-500/20">
                                  <Text className="text-[12px] font-medium text-amber-700 dark:text-amber-400">
                                    {days} hari lagi
                                  </Text>
                                </View>
                              ) : null}
                            </View>

                            <Text
                              numberOfLines={1}
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[13.5px] text-zinc-500 dark:text-zinc-500 mt-0.5"
                            >
                              {periodLabel}
                              {sub.paymentMethod ? ` · ${sub.paymentMethod}` : ''}
                            </Text>
                          </View>
                        </View>

                        <View className="items-end shrink-0">
                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-[15px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                          >
                            {formatCurrency(sub.amount, sub.currency)}
                          </Text>
                          <Text className="text-[12.5px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                            {CYCLE_OPTIONS.find((c) => c.value === sub.billingCycle)
                              ?.label ?? sub.billingCycle}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>

            {/* Rekod Bil Lama / Tidak Aktif (shown under Semua Tarikh when historical versions exist) */}
            {!selectedDateRange && historicalOrInactiveSubscriptions.length > 0 ? (
              <View>
                <View className="flex-row items-center justify-between px-0.5 mb-2">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                    Rekod Bil Lama / Tamat
                  </Text>
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[13px] text-zinc-400 dark:text-zinc-500"
                  >
                    {historicalOrInactiveSubscriptions.length}
                  </Text>
                </View>

                <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden opacity-75">
                  {historicalOrInactiveSubscriptions.map((sub, idx) => {
                    const isInactive = sub.status !== 'active';
                    const periodLabel =
                      sub.startDate && sub.endDate
                        ? `${formatDisplayDate(sub.startDate)} – ${formatDisplayDate(sub.endDate)}`
                        : sub.endDate
                        ? `Sehingga ${formatDisplayDate(sub.endDate)}`
                        : sub.startDate
                        ? `Mula ${formatDisplayDate(sub.startDate)}`
                        : 'Sentiasa ada';

                    return (
                      <Pressable
                        key={sub.id}
                        onPress={() => openEditSubModal(sub)}
                        className={`py-2.5 px-4 flex-row items-center justify-between gap-3 ${
                          idx > 0
                            ? 'border-t border-black/5 dark:border-white/5'
                            : ''
                        }`}
                      >
                        <View className="flex-row items-center gap-3 flex-1 min-w-0 pr-2">
                          <View className="w-1.5 h-1.5 rounded-full shrink-0 bg-zinc-400 dark:bg-zinc-600" />
                          <View className="flex-1 min-w-0">
                            <View className="flex-row items-center gap-2 flex-wrap">
                              <Text
                                numberOfLines={1}
                                className="text-[15px] font-medium text-zinc-700 dark:text-zinc-300"
                              >
                                {sub.serviceName}
                              </Text>
                              <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30]">
                                <Text className="text-[12px] font-medium text-zinc-500 dark:text-zinc-400">
                                  {isInactive
                                    ? sub.status === 'paused'
                                      ? 'Dijeda'
                                      : 'Batal'
                                    : 'Bil Lama'}
                                </Text>
                              </View>
                            </View>
                            <Text
                              numberOfLines={1}
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[13px] text-zinc-500 dark:text-zinc-500 mt-0.5"
                            >
                              {periodLabel}
                              {sub.paymentMethod ? ` · ${sub.paymentMethod}` : ''}
                            </Text>
                          </View>
                        </View>

                        <View className="items-end shrink-0">
                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-[14.5px] font-medium text-zinc-600 dark:text-zinc-400"
                          >
                            {formatCurrency(sub.amount, sub.currency)}
                          </Text>
                          <Text className="text-[12px] text-zinc-400 dark:text-zinc-500 mt-0.5">
                            {CYCLE_OPTIONS.find((c) => c.value === sub.billingCycle)
                              ?.label ?? sub.billingCycle}
                          </Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </>
        ) : (
          /* ================= SECTION 2B: SENARAI PERBELANJAAN ================= */
          <>
            {/* Dual-Metric Expense Summary */}
            <View className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] flex-row overflow-hidden">
              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? selectedDateRange.startDate === selectedDateRange.endDate
                      ? `Pada ${formatDateRangeLabel(selectedDateRange)}`
                      : formatDateRangeLabel(selectedDateRange)
                    : selectedCategoryFilter !== 'Semua'
                    ? `Kategori: ${selectedCategoryFilter}`
                    : 'Jumlah Perbelanjaan'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-900 dark:text-[#F4F4F5] mt-1"
                >
                  {formatCurrency(expenseMetrics.filteredTotal)}
                </Text>
              </View>

              <View className="w-[1px] bg-black/5 dark:bg-white/5" />

              <View className="flex-1 px-4 py-3.5">
                <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                  Perbelanjaan Bulan Ini
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[19px] md:text-[21px] lg:text-[23px] font-semibold text-zinc-600 dark:text-zinc-300 mt-1"
                >
                  {formatCurrency(expenseMetrics.monthTotal)}
                </Text>
              </View>
            </View>

            {/* Category Filter Bar: Semua + Funnel Button */}
            <View className="flex-row items-center gap-1.5 py-0.5">
              <Pressable
                onPress={() => setSelectedCategoryFilter('Semua')}
                className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 shrink-0 ${
                  selectedCategoryFilter === 'Semua'
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                    : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
                }`}
              >
                <Text
                  className={`text-[13.5px] font-semibold ${
                    selectedCategoryFilter === 'Semua'
                      ? 'text-white dark:text-[#0A0A0B]'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Semua
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-[12px] ${
                    selectedCategoryFilter === 'Semua'
                      ? 'text-zinc-300 dark:text-zinc-600'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  {expensesInDateRange.length}
                </Text>
              </Pressable>

              <Pressable
                onPress={() => setCategoryFilterModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Tapis mengikut kategori perbelanjaan"
                className={`px-3 py-1.5 rounded-lg border flex-row items-center gap-1.5 flex-shrink min-w-0 ${
                  selectedCategoryFilter !== 'Semua'
                    ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                    : 'bg-white dark:bg-[#141416] border-zinc-200 dark:border-[#242428]'
                }`}
              >
                <Funnel
                  size={13}
                  color={
                    selectedCategoryFilter !== 'Semua'
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.iconStrong
                  }
                  strokeWidth={2}
                />
                <Text
                  numberOfLines={1}
                  className={`text-[13.5px] font-semibold flex-shrink ${
                    selectedCategoryFilter !== 'Semua'
                      ? 'text-white dark:text-[#0A0A0B]'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {selectedCategoryFilter !== 'Semua'
                    ? selectedCategoryFilter
                    : 'Kategori'}
                </Text>
                {selectedCategoryFilter !== 'Semua' ? (
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[12px] text-zinc-300 dark:text-zinc-600 shrink-0"
                  >
                    {filteredExpenses.length}
                  </Text>
                ) : null}
                <ChevronDown
                  size={13}
                  color={
                    selectedCategoryFilter !== 'Semua'
                      ? isDark
                        ? '#0A0A0B'
                        : '#FFFFFF'
                      : colors.icon
                  }
                  strokeWidth={2}
                />
              </Pressable>
            </View>

            {/* Senarai Perbelanjaan List */}
            <View>
              <View className="flex-row items-center justify-between px-0.5 mb-2">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                  {selectedDateRange
                    ? `Perbelanjaan (${formatDateRangeLabel(selectedDateRange)})`
                    : 'Perbelanjaan'}
                </Text>
                <Text
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-[13px] text-zinc-400 dark:text-zinc-500"
                >
                  {filteredExpenses.length}
                </Text>
              </View>

              {filteredExpenses.length === 0 ? (
                <View className="bg-white dark:bg-[#141416] rounded-xl p-5 border border-zinc-200/90 dark:border-[#242428] items-center">
                  <Text className="text-[16px] font-medium text-zinc-800 dark:text-zinc-200">
                    {selectedDateRange
                      ? `Tiada perbelanjaan pada ${formatDateRangeLabel(selectedDateRange)}`
                      : 'Belum ada perbelanjaan direkodkan'}
                  </Text>
                  <Text className="text-[14px] text-zinc-500 dark:text-zinc-500 mt-1 text-center">
                    Tekan + untuk tambah perbelanjaan.
                  </Text>
                </View>
              ) : (
                <View className="gap-3">
                  {groupedExpensesByDate.map((group) => {
                    const isToday = group.dateIso === getLocalDateString();
                    return (
                      <View
                        key={group.dateIso}
                        className="bg-white dark:bg-[#141416] rounded-xl border border-zinc-200/90 dark:border-[#242428] overflow-hidden"
                      >
                        {/* Date Card Header */}
                        <View className="px-4 py-2 bg-zinc-50/90 dark:bg-[#101012] border-b border-black/5 dark:border-white/5 flex-row items-center justify-between">
                          <View className="flex-row items-center gap-2">
                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[14px] font-semibold text-zinc-700 dark:text-zinc-300"
                            >
                              {formatDisplayDate(group.dateIso)}
                            </Text>
                            {isToday ? (
                              <View className="px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-[#1C1C1F]">
                                <Text className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                                  Hari Ini
                                </Text>
                              </View>
                            ) : null}
                          </View>

                          <Text
                            style={{ fontVariant: ['tabular-nums'] }}
                            className="text-[14px] font-semibold text-zinc-600 dark:text-zinc-300"
                          >
                            {formatCurrency(group.dayTotal)}
                          </Text>
                        </View>

                        {/* Expense Items for this Date */}
                        {group.items.map((exp, idx) => (
                          <Pressable
                            key={exp.id}
                            onPress={() => openEditExpModal(exp)}
                            className={`py-3 px-4 flex-row items-center justify-between gap-3 ${
                              idx > 0
                                ? 'border-t border-black/5 dark:border-white/5'
                                : ''
                            }`}
                          >
                            <View className="flex-1 min-w-0 pr-2">
                              <View className="flex-row items-center gap-2 flex-wrap">
                                <Text
                                  numberOfLines={1}
                                  className="text-[16px] md:text-[16.5px] lg:text-[17px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                                >
                                  {exp.itemName}
                                </Text>

                                <View className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200/70 dark:border-[#2A2A30]">
                                  <Text className="text-[12px] font-medium text-zinc-600 dark:text-zinc-400">
                                    {exp.category}
                                  </Text>
                                </View>

                                {exp.receiptUri ? (
                                  <Pressable
                                    onPress={(e) => {
                                      e.stopPropagation();
                                      setPreviewReceipt({
                                        uri: exp.receiptUri!,
                                        title: exp.itemName,
                                        date: formatDisplayDate(exp.expenseDate),
                                      });
                                    }}
                                    hitSlop={6}
                                    className="flex-row items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/25"
                                  >
                                    <Receipt size={10} color={colors.success} />
                                    <Text className="text-[12px] font-medium text-emerald-600 dark:text-emerald-400">
                                      Resit
                                    </Text>
                                  </Pressable>
                                ) : null}
                              </View>
                            </View>

                            <Text
                              style={{ fontVariant: ['tabular-nums'] }}
                              className="text-[15px] font-medium text-zinc-900 dark:text-[#F4F4F5] shrink-0"
                            >
                              {formatCurrency(exp.amount, exp.currency)}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </>
        )}
      </ScrollView>

      {/* Minimalist FAB — Hidden on Analitik so charts remain unobstructed */}
      {activeSection !== 'analitik' ? (
        <Pressable
          onPress={handlePressFab}
          style={{ bottom: fabBottom }}
          className="absolute right-4 md:right-7 lg:right-8 w-12 h-12 md:w-13 md:h-13 lg:w-14 lg:h-14 rounded-2xl bg-zinc-900 dark:bg-[#F4F4F5] items-center justify-center shadow-lg"
        >
          <Plus size={fabIcon} color={fabIconColor} />
        </Pressable>
      ) : null}

      {/* ================= MODAL 0: TAMBAH / KEMAS KINI PENDAPATAN ================= */}
      <FormModal
        visible={incModalVisible}
        title={editingIncId ? 'Kemas Kini Pendapatan' : 'Rekod Pendapatan Baru'}
        onClose={() => setIncModalVisible(false)}
        onSave={handleSaveInc}
        onDelete={
          editingIncId
            ? () =>
                setPendingDelete({
                  title: 'Padam Rekod Pendapatan?',
                  message: `Rekod pendapatan "${sourceName.trim() || 'ini'}" akan dipadam. Adakah anda pasti?`,
                  onConfirm: () => {
                    deleteIncome(editingIncId);
                    setEditingIncId(null);
                    setIncModalVisible(false);
                  },
                })
            : undefined
        }
        deleteLabel="Padam Pendapatan"
        hasUnsavedChanges={hasUnsavedIncChanges}
      >
              {/* 1. Sumber Pendapatan */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Sumber Pendapatan
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={sourceName}
                onChangeText={setSourceName}
                placeholder="Cth: Gaji Bulanan, Projek Web, Dividen ASB"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 2. Jumlah & Tarikh (dd/mm/yyyy) */}
              <View className="flex-row gap-3 mb-3">
                <View className="flex-1">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Jumlah (RM)
                  </Text>
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={incAmountText}
                    onChangeText={setIncAmountText}
                    keyboardType="decimal-pad"
                    placeholder="3500.00"
                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5]"
                  />
                </View>

                <View className="flex-1">
                  <DatePickerField
                    label="Tarikh"
                    value={incomeDate}
                    onChange={setIncomeDate}
                  />
                </View>
              </View>

              {/* 3. Kategori */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Kategori
              </Text>
              <View className="flex-row gap-1.5 mb-3 flex-wrap">
                {INCOME_CATEGORIES.map((cat) => {
                  const active = incCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setIncCategory(cat)}
                      className={`px-3 py-1.5 rounded-lg border ${
                        active
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        className={`text-[14px] font-medium ${
                          active
                            ? 'text-white dark:text-[#0A0A0B]'
                            : 'text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {incCategory === 'Lain-lain' ? (
                <TextInput
                  placeholderTextColor={colors.placeholder}
                  value={customIncCategory}
                  onChangeText={setCustomIncCategory}
                  placeholder="Nama kategori tersuai (pilihan)..."
                  className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                />
              ) : null}

              {/* 4. Catatan (Pilihan) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Catatan (Pilihan)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={incNotes}
                onChangeText={setIncNotes}
                placeholder="Cth: Masuk akaun Maybank / klien ABC"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 5. Slip / Bukti Resit (Pilihan) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Slip / Bukti Terimaan (Pilihan)
              </Text>

              {incReceiptUri ? (
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 mb-5 flex-row items-center justify-between gap-3">
                  <Pressable
                    onPress={() =>
                      setPreviewReceipt({
                        uri: incReceiptUri,
                        title: sourceName || 'Pratonton Slip',
                        date: formatDisplayDate(incomeDate),
                      })
                    }
                    className="flex-row items-center gap-3 flex-1 min-w-0"
                  >
                    <Image
                      source={{ uri: incReceiptUri }}
                      className="w-12 h-12 rounded-lg bg-zinc-200 dark:bg-[#1C1C1F]"
                      resizeMode="cover"
                    />
                    <View className="flex-1 min-w-0">
                      <Text
                        numberOfLines={1}
                        className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {incReceiptName || 'Slip dilampirkan'}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                          Tekan untuk lihat penuh
                        </Text>
                      </View>
                    </View>
                  </Pressable>

                  <View className="flex-row items-center gap-1.5">
                    <Pressable
                      onPress={() => void handlePickIncReceipt()}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F]"
                    >
                      <Text className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                        Tukar
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setIncReceiptUri(null);
                        setIncReceiptName(null);
                      }}
                      className="p-1.5 rounded-lg bg-red-500/10"
                    >
                      <Trash2 size={14} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  onPress={() => void handlePickIncReceipt()}
                  className="bg-zinc-50 dark:bg-[#101012] border border-dashed border-zinc-300 dark:border-[#2E2E36] rounded-xl py-3.5 px-4 mb-5 flex-row items-center justify-center gap-2"
                >
                  <Upload size={15} color={colors.iconStrong} />
                  <Text className="text-[14px] font-medium text-zinc-600 dark:text-zinc-300">
                    Muat Naik Slip / Gambar Bukti
                  </Text>
                </Pressable>
              )}
      </FormModal>

      {/* ================= MODAL 1: BUTIRAN / TAMBAH / KEMAS KINI KOMITMEN ================= */}
      <FormModal
        visible={subModalVisible}
        title={
          editingSubId
            ? subViewMode === 'view'
              ? 'Komitmen'
              : 'Kemas Kini Komitmen'
            : 'Komitmen Baru'
        }
        onClose={() => setSubModalVisible(false)}
        onSave={
          editingSubId && subViewMode === 'view'
            ? handleSaveSubPayment
            : handleSaveSub
        }
        onBack={
          editingSubId && subViewMode === 'edit'
            ? () => setSubViewMode('view')
            : undefined
        }
        onEdit={
          editingSubId && subViewMode === 'view'
            ? () => setSubViewMode('edit')
            : undefined
        }
        editLabel="Kemas Kini"
        onDelete={
          editingSubId
            ? () =>
                setPendingDelete({
                  title: 'Padam Komitmen?',
                  message: `Rekod komitmen "${serviceName.trim() || 'ini'}" akan dipadam. Adakah anda pasti?`,
                  onConfirm: () => {
                    deleteSubscription(editingSubId);
                    setEditingSubId(null);
                    setSubModalVisible(false);
                  },
                })
            : undefined
        }
        deleteLabel="Padam Komitmen"
        hasUnsavedChanges={hasUnsavedSubChanges}
      >
        {editingSubId && subViewMode === 'view' ? (
          /* ================= MOD PAPARAN & BAYARAN KOMITMEN (READ-ONLY) ================= */
          <View>
            {/* 1–4. Disabled Form Fields (standard border, non-interactive) */}
            <View
              pointerEvents="none"
              style={
                Platform.OS === 'web'
                  ? ({ userSelect: 'none', cursor: 'not-allowed' } as any)
                  : undefined
              }
            >
              {/* 1. Atas sekali: Tarikh Mula & Tarikh Tamat */}
              <View className="flex-row gap-3 mb-3.5 opacity-60">
                <View className="flex-1">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Tarikh Mula
                  </Text>
                  <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[15px] text-zinc-500 dark:text-zinc-400"
                    >
                      {subStartDate ? formatDisplayDate(subStartDate) : 'Sentiasa ada'}
                    </Text>
                  </View>
                </View>

                <View className="flex-1">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Tarikh Tamat
                  </Text>
                  <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[15px] text-zinc-500 dark:text-zinc-400"
                    >
                      {subEndDate ? formatDisplayDate(subEndDate) : 'Tiada tamat'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* 2. Nama Komitmen */}
              <View className="mb-3 opacity-60">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Nama Komitmen
                </Text>
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                  <Text className="text-[15.5px] text-zinc-500 dark:text-zinc-400">
                    {serviceName || '-'}
                  </Text>
                </View>
              </View>

              {/* 3. Harga (RM) */}
              <View className="mb-3 opacity-60">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Harga (RM)
                </Text>
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                  <Text
                    style={{ fontVariant: ['tabular-nums'] }}
                    className="text-[15px] text-zinc-500 dark:text-zinc-400"
                  >
                    {formatCurrency(Number.parseFloat(amountText) || 0)}
                  </Text>
                </View>
              </View>

              {/* 4. Kitaran Bil (show yang dipilih sahaja) */}
              <View className="mb-5 opacity-60">
                <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                  Kitaran Bil
                </Text>
                <View className="flex-row">
                  <View className="px-3.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428]">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                      {CYCLE_OPTIONS.find((o) => o.value === billingCycle)?.label ??
                        billingCycle}
                    </Text>
                  </View>
                </View>
              </View>
            </View>

            {/* 5. Checkbox Dibayar */}
            <Pressable
              onPress={() => setSubCyclePaid((prev) => !prev)}
              className={`rounded-xl px-4 py-3.5 mb-4 border flex-row items-center justify-between ${
                subCyclePaid
                  ? 'bg-emerald-500/10 border-emerald-500/35'
                  : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
              }`}
            >
              <View className="flex-row items-center gap-3">
                <View
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: 6,
                    borderWidth: 1.75,
                    borderColor: subCyclePaid
                      ? '#10B981'
                      : isDark
                      ? '#52525B'
                      : '#A1A1AA',
                    backgroundColor: subCyclePaid ? '#10B981' : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  {subCyclePaid ? (
                    <Check size={14} color="#FFFFFF" strokeWidth={3} />
                  ) : null}
                </View>
                <Text className="text-[15.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                  Dibayar
                </Text>
              </View>
              <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400">
                {subCyclePaid ? 'Sudah dibayar' : 'Belum dibayar'}
              </Text>
            </Pressable>

            {/* 6. Upload Resit */}
            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
              Resit Pembayaran (Pilihan)
            </Text>
            {subReceiptUri ? (
              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-2.5 mb-5 flex-row items-center gap-3">
                <Pressable
                  onPress={() =>
                    setPreviewReceipt({
                      uri: subReceiptUri,
                      title: serviceName.trim() || 'Resit Komitmen',
                      date: formatDisplayDate(getLocalDateString()),
                    })
                  }
                >
                  <Image
                    source={{ uri: subReceiptUri }}
                    className="w-12 h-12 rounded-lg bg-zinc-200 dark:bg-[#1C1C1F]"
                    resizeMode="cover"
                  />
                </Pressable>

                <View className="flex-1 min-w-0">
                  <Text
                    numberOfLines={1}
                    className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                  >
                    {subReceiptName ?? 'Resit dilampirkan'}
                  </Text>
                  <Pressable
                    onPress={() =>
                      setPreviewReceipt({
                        uri: subReceiptUri,
                        title: serviceName.trim() || 'Resit Komitmen',
                        date: formatDisplayDate(getLocalDateString()),
                      })
                    }
                    className="flex-row items-center gap-1 mt-0.5"
                  >
                    <Eye size={12} color={colors.icon} />
                    <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                      Lihat resit
                    </Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => void handlePickSubReceipt()}
                  className="px-2.5 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F]"
                >
                  <Text className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                    Tukar
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setSubReceiptUri(null);
                    setSubReceiptName(null);
                  }}
                  hitSlop={6}
                  className="p-1.5 rounded-lg bg-red-600"
                >
                  <Trash2 size={14} color="#FFFFFF" />
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() => void handlePickSubReceipt()}
                className="bg-zinc-50 dark:bg-[#101012] border border-dashed border-zinc-300 dark:border-[#2E2E36] rounded-xl py-3.5 px-4 mb-5 flex-row items-center justify-center gap-2"
              >
                <Upload size={15} color={colors.iconStrong} />
                <Text className="text-[14px] font-medium text-zinc-600 dark:text-zinc-300">
                  Muat Naik Resit
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <>
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Nama Komitmen
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={serviceName}
                onChangeText={setServiceName}
                placeholder="Cth: Sewa Rumah, Unifi, Insurans, Netflix"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Harga (RM)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
                placeholder="55.00"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Kitaran Bil
              </Text>
              <View className="flex-row gap-1.5 mb-3.5 flex-wrap">
                {CYCLE_OPTIONS.map((opt) => {
                  const active = billingCycle === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setBillingCycle(opt.value)}
                      className={`px-3 py-1.5 rounded-lg border ${
                        active
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        className={`text-[14px] font-medium ${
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

              {/* Tempoh Bil Pilihan: berbeza mengikut Komitmen Baru vs Sunting (Ke Hadapan / Semua) */}
              {!editingSubId || subEditMode === 'all' ? (
                <View className="mb-3.5">
                  <View className="flex-row gap-3">
                    <View className="flex-1">
                      <DatePickerField
                        label="Tarikh Mula Bil (Pilihan)"
                        placeholder="Sentiasa ada"
                        value={subStartDate}
                        onChange={setSubStartDate}
                        onClear={() => setSubStartDate(null)}
                        clearLabel="Kosongkan"
                      />
                    </View>
                    <View className="flex-1">
                      <DatePickerField
                        label="Tarikh Tamat (Pilihan)"
                        placeholder="Tiada tamat"
                        value={subEndDate}
                        onChange={setSubEndDate}
                        onClear={() => setSubEndDate(null)}
                        clearLabel="Kosongkan"
                      />
                    </View>
                  </View>
                  <Text className="text-[13px] text-zinc-400 dark:text-zinc-500 mt-1.5">
                    Kosongkan jika berterusan.
                  </Text>
                </View>
              ) : (
                <View className="mb-3.5">
                  <View className="flex-row gap-3">
                    <View className="flex-1">
                      <DatePickerField
                        label="Kuat Kuasa Mulai"
                        value={subEffectiveDate}
                        onChange={setSubEffectiveDate}
                      />
                    </View>
                    <View className="flex-1">
                      <DatePickerField
                        label="Tarikh Tamat (Pilihan)"
                        placeholder="Tiada tamat"
                        value={subEndDate}
                        onChange={setSubEndDate}
                        onClear={() => setSubEndDate(null)}
                        clearLabel="Kosongkan"
                      />
                    </View>
                  </View>
                  <Text className="text-[13px] text-zinc-400 dark:text-zinc-500 mt-1.5">
                    Rekod bil sebelum {formatDisplayDate(subEffectiveDate)} kekal seperti asal.
                  </Text>
                </View>
              )}

              {editingSubId ? (
                <View className="mb-3.5">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Status Komitmen
                  </Text>
                  <View className="flex-row gap-1.5">
                    {STATUS_OPTIONS.map((opt) => {
                      const active = status === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          onPress={() => setStatus(opt.value)}
                          className={`px-3 py-1.5 rounded-lg border ${
                            active
                              ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                              : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                          }`}
                        >
                          <Text
                            className={`text-[14px] font-medium ${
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
              ) : null}

              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Kaedah Pembayaran (Pilihan)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={paymentMethod}
                onChangeText={setPaymentMethod}
                placeholder="Cth: Maybank Debit / ShopeePay"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-4"
              />

              {/* Pilihan Mod Kemaskini apabila menyunting Komitmen */}
              {editingSubId ? (
                <View className="mb-5">
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                    Pilihan Kemaskini Bil
                  </Text>
                  <View className="gap-2">
                    <Pressable
                      onPress={() => setSubEditMode('forward')}
                      className={`p-3 rounded-xl border flex-row items-start gap-2.5 ${
                        subEditMode === 'forward'
                          ? 'bg-zinc-100/90 dark:bg-[#1C1C20] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <View
                        className={`w-4 h-4 rounded-full border mt-0.5 items-center justify-center shrink-0 ${
                          subEditMode === 'forward'
                            ? 'border-zinc-900 dark:border-[#F4F4F5]'
                            : 'border-zinc-400 dark:border-zinc-600'
                        }`}
                      >
                        {subEditMode === 'forward' ? (
                          <View className="w-2 h-2 rounded-full bg-zinc-900 dark:bg-[#F4F4F5]" />
                        ) : null}
                      </View>
                      <View className="flex-1">
                        <Text className="text-[14.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                          Kemaskini ke hadapan sahaja
                        </Text>
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-4">
                          Bil lama kekal, tukar bil baru sahaja.
                        </Text>
                      </View>
                    </Pressable>

                    <Pressable
                      onPress={() => setSubEditMode('all')}
                      className={`p-3 rounded-xl border flex-row items-start gap-2.5 ${
                        subEditMode === 'all'
                          ? 'bg-amber-500/10 border-amber-500/50'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <View
                        className={`w-4 h-4 rounded-full border mt-0.5 items-center justify-center shrink-0 ${
                          subEditMode === 'all'
                            ? 'border-amber-500'
                            : 'border-zinc-400 dark:border-zinc-600'
                        }`}
                      >
                        {subEditMode === 'all' ? (
                          <View className="w-2 h-2 rounded-full bg-amber-500" />
                        ) : null}
                      </View>
                      <View className="flex-1">
                        <Text className="text-[14.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
                          Edit semua sekali terus
                        </Text>
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-4">
                          Tukar semua termasuk bil lama.
                        </Text>
                      </View>
                    </Pressable>
                  </View>
                </View>
              ) : null}

          </>
        )}
      </FormModal>

      {/* ================= MODAL PENGESAHAN: EDIT SEMUA SEKALI ================= */}
      <Modal
        visible={confirmEditAllVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmEditAllVisible(false)}
      >
        <Pressable
          onPress={() => setConfirmEditAllVisible(false)}
          className="flex-1 bg-black/70 justify-center items-center px-5"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-[#141416] border border-zinc-200 dark:border-[#242428] rounded-2xl p-5 shadow-xl"
          >
            <View className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/25 items-center justify-center mb-3">
              <AlertTriangle size={18} color={colors.warning} />
            </View>

            <Text className="text-[17px] font-semibold text-zinc-900 dark:text-[#F4F4F5]">
              Sahkan Edit Semua Sekali?
            </Text>
            <Text className="text-[14px] text-zinc-500 dark:text-zinc-400 mt-1.5 leading-5">
              Ubah semua rekod{' '}
              <Text className="font-semibold text-zinc-800 dark:text-zinc-200">
                {serviceName.trim() || 'ini'}
              </Text>{' '}
              termasuk bil lama?
            </Text>

            <View className="flex-row gap-2.5 mt-5">
              <Pressable
                onPress={() => setConfirmEditAllVisible(false)}
                className="flex-1 py-2.5 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] border border-zinc-200 dark:border-[#2A2A30] items-center"
              >
                <Text className="text-[14px] font-semibold text-zinc-700 dark:text-zinc-300">
                  Batal
                </Text>
              </Pressable>

              <Pressable
                onPress={executeEditAllSub}
                className="flex-1 py-2.5 rounded-lg bg-amber-500 items-center"
              >
                <Text className="text-[14px] font-semibold text-[#0A0A0B]">
                  Ya, Edit Semua
                </Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* ================= MODAL 2: TAMBAH / KEMAS KINI PERBELANJAAN ================= */}
      <FormModal
        visible={expModalVisible}
        title={editingExpId ? 'Kemas Kini Perbelanjaan' : 'Rekod Perbelanjaan Baru'}
        onClose={() => setExpModalVisible(false)}
        onSave={handleSaveExp}
        onDelete={
          editingExpId
            ? () =>
                setPendingDelete({
                  title: 'Padam Perbelanjaan?',
                  message: `Rekod perbelanjaan "${itemName.trim() || 'ini'}" akan dipadam. Adakah anda pasti?`,
                  onConfirm: () => {
                    deleteExpense(editingExpId);
                    setEditingExpId(null);
                    setExpModalVisible(false);
                  },
                })
            : undefined
        }
        deleteLabel="Padam Perbelanjaan"
        hasUnsavedChanges={hasUnsavedExpChanges}
      >
              {/* 1. Tarikh (atas sekali) */}
              <View className="mb-3">
                <DatePickerField
                  label="Tarikh"
                  value={expenseDate}
                  onChange={setExpenseDate}
                />
              </View>

              {/* 2. Item Apa */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Item Perbelanjaan
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={itemName}
                onChangeText={setItemName}
                placeholder="Cth: Makan Tengah Hari, Minyak RON95, Barang Dapur"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 3. Harga (RM) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Harga (RM)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={expAmountText}
                onChangeText={setExpAmountText}
                keyboardType="decimal-pad"
                placeholder="15.50"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 4. Kategori */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Kategori
              </Text>
              <View className="flex-row gap-1.5 mb-3 flex-wrap">
                {allExpenseCategories.map((cat) => {
                  const active = expCategory === cat;
                  return (
                    <Pressable
                      key={cat}
                      onPress={() => setExpCategory(cat)}
                      className={`px-3 py-1.5 rounded-lg border ${
                        active
                          ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                          : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
                      }`}
                    >
                      <Text
                        className={`text-[14px] font-medium ${
                          active
                            ? 'text-white dark:text-[#0A0A0B]'
                            : 'text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {cat}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {expCategory === 'Lain-lain' ? (
                <TextInput
                  placeholderTextColor={colors.placeholder}
                  value={customCategory}
                  onChangeText={setCustomCategory}
                  placeholder="Nama kategori tersuai (pilihan)..."
                  className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                />
              ) : null}

              {/* 5. Lampiran Resit */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Resit (Gambar / Lampiran)
              </Text>

              {receiptUri ? (
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 mb-3.5 flex-row items-center justify-between gap-3">
                  <Pressable
                    onPress={() =>
                      setPreviewReceipt({
                        uri: receiptUri,
                        title: itemName || 'Pratonton Resit',
                        date: formatDisplayDate(expenseDate),
                      })
                    }
                    className="flex-row items-center gap-3 flex-1 min-w-0"
                  >
                    <Image
                      source={{ uri: receiptUri }}
                      className="w-12 h-12 rounded-lg bg-zinc-200 dark:bg-[#1C1C1F]"
                      resizeMode="cover"
                    />
                    <View className="flex-1 min-w-0">
                      <Text
                        numberOfLines={1}
                        className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {receiptName || 'Resit dilampirkan'}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                          Tekan untuk lihat penuh
                        </Text>
                      </View>
                    </View>
                  </Pressable>

                  <View className="flex-row items-center gap-1.5">
                    <Pressable
                      onPress={() => void handlePickReceipt()}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F]"
                    >
                      <Text className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                        Tukar
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setReceiptUri(null);
                        setReceiptName(null);
                      }}
                      className="p-1.5 rounded-lg bg-red-500/10"
                    >
                      <Trash2 size={14} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  onPress={() => void handlePickReceipt()}
                  className="bg-zinc-50 dark:bg-[#101012] border border-dashed border-zinc-300 dark:border-[#2E2E36] rounded-xl py-3.5 px-4 mb-5 flex-row items-center justify-center gap-2"
                >
                  <Upload size={15} color={colors.iconStrong} />
                  <Text className="text-[14px] font-medium text-zinc-600 dark:text-zinc-300">
                    Muat Naik Gambar Resit
                  </Text>
                </Pressable>
              )}
      </FormModal>

      {/* ================= MODAL 3: TAMBAH / KEMAS KINI HUTANG ================= */}
      <FormModal
        visible={debtModalVisible}
        title={
          selectedHistoryEntry
            ? 'Butiran Kemaskini'
            : editingDebtId
            ? debtViewMode === 'view'
              ? debtType === 'given'
                ? 'Memberi Hutang'
                : 'Berhutang'
              : debtType === 'given'
              ? 'Kemas Kini Memberi Hutang'
              : 'Kemas Kini Berhutang'
            : debtType === 'given'
            ? 'Rekod Memberi Hutang'
            : 'Rekod Berhutang'
        }
        onClose={() => {
          setSelectedHistoryId(null);
          setDebtModalVisible(false);
        }}
        onSave={
          selectedHistoryEntry
            ? isLatestHistoryEntry
              ? () => handleSaveLatestHistoryEntry(selectedHistoryEntry)
              : undefined
            : editingDebtId && debtViewMode === 'view'
            ? undefined
            : handleSaveDebt
        }
        onBack={
          selectedHistoryEntry
            ? () => setSelectedHistoryId(null)
            : editingDebtId && debtViewMode === 'edit'
            ? () => setDebtViewMode('view')
            : undefined
        }
        onEdit={
          !selectedHistoryEntry && editingDebtId && debtViewMode === 'view'
            ? () => setDebtViewMode('edit')
            : undefined
        }
        editLabel="Kemas Kini"
        onDelete={
          selectedHistoryEntry
            ? isLatestHistoryEntry
              ? () =>
                  setPendingDelete({
                    title: 'Padam Sejarah Kemaskini?',
                    message: `Rekod sejarah "${formatCurrency(
                      selectedHistoryEntry.previousValue,
                      editingDebt?.currency ?? 'MYR'
                    )} → ${formatCurrency(
                      selectedHistoryEntry.newValue,
                      editingDebt?.currency ?? 'MYR'
                    )}" akan dipadam. Adakah anda pasti?`,
                    onConfirm: () =>
                      handleDeleteLatestHistoryEntry(selectedHistoryEntry),
                  })
              : undefined
            : editingDebtId
            ? () =>
                setPendingDelete({
                  title: 'Padam Rekod Hutang?',
                  message: `Rekod hutang "${personName.trim() || 'ini'}" akan dipadam. Adakah anda pasti?`,
                  onConfirm: () => {
                    deleteDebt(editingDebtId);
                    setSelectedHistoryId(null);
                    setEditingDebtId(null);
                    setDebtModalVisible(false);
                  },
                })
            : undefined
        }
        deleteLabel={selectedHistoryEntry ? 'Padam Sejarah' : 'Padam Hutang'}
        hasUnsavedChanges={hasUnsavedDebtChanges}
      >
              {selectedHistoryEntry && editingDebt ? (
                /* ================= BUTIRAN KEMASKINI (LATEST BOLEH EDIT, LAMA READ-ONLY) ================= */
                (() => {
                  const previewNewVal = isLatestHistoryEntry
                    ? (() => {
                        const n = Number.parseFloat(latestEditNewText);
                        return Number.isNaN(n) || n < 0
                          ? selectedHistoryEntry.newValue
                          : n;
                      })()
                    : selectedHistoryEntry.newValue;
                  const previewDelta =
                    previewNewVal - selectedHistoryEntry.previousValue;

                  return (
                    <View className="gap-3.5">
                      {/* Perubahan Jumlah */}
                      <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-4">
                        <Text className="text-[13px] font-medium text-zinc-500 dark:text-zinc-400 mb-1">
                          {selectedHistoryEntry.field === 'amount'
                            ? 'Jumlah Hutang'
                            : 'Bayaran'}
                        </Text>
                        <Text
                          style={{ fontVariant: ['tabular-nums'] }}
                          className="text-[19px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                        >
                          {formatCurrency(
                            selectedHistoryEntry.previousValue,
                            editingDebt.currency
                          )}{' '}
                          →{' '}
                          <Text
                            className={
                              previewDelta >= 0
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-red-600 dark:text-red-400'
                            }
                          >
                            {formatCurrency(previewNewVal, editingDebt.currency)}
                          </Text>
                        </Text>
                        <Text
                          style={{ fontVariant: ['tabular-nums'] }}
                          className="text-[13px] text-zinc-500 dark:text-zinc-400 mt-1.5"
                        >
                          {formatDisplayDateTime(selectedHistoryEntry.createdAt)}
                        </Text>
                      </View>

                      {isLatestHistoryEntry ? (
                        <>
                          {/* Nilai Baharu (RM) — hanya boleh edit jika ini sejarah terkini */}
                          <View>
                            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                              {selectedHistoryEntry.field === 'amount'
                                ? 'Jumlah Hutang Baharu (RM)'
                                : 'Sudah Dibayar (RM)'}
                            </Text>
                            <TextInput
                              placeholderTextColor={colors.placeholder}
                              value={latestEditNewText}
                              onChangeText={setLatestEditNewText}
                              keyboardType="decimal-pad"
                              placeholder="0.00"
                              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5]"
                            />
                          </View>

                          {/* Catatan */}
                          <View>
                            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                              Catatan (Pilihan)
                            </Text>
                            <TextInput
                              placeholderTextColor={colors.placeholder}
                              value={latestEditNote}
                              onChangeText={setLatestEditNote}
                              placeholder="Tulis catatan kemaskini..."
                              className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5]"
                            />
                          </View>

                          {/* Bukti / Resit */}
                          <View>
                            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                              Bukti / Resit (Pilihan)
                            </Text>
                            {latestEditReceiptUri ? (
                              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 flex-row items-center justify-between gap-3">
                                <Pressable
                                  onPress={() =>
                                    setPreviewReceipt({
                                      uri: latestEditReceiptUri,
                                      title: `${editingDebt.personName} · ${formatCurrency(
                                        selectedHistoryEntry.previousValue,
                                        editingDebt.currency
                                      )} → ${formatCurrency(
                                        previewNewVal,
                                        editingDebt.currency
                                      )}`,
                                      date: formatDisplayDateTime(
                                        selectedHistoryEntry.createdAt
                                      ),
                                    })
                                  }
                                  className="flex-row items-center gap-3 flex-1 min-w-0"
                                >
                                  <Image
                                    source={{ uri: latestEditReceiptUri }}
                                    className="w-12 h-12 rounded-lg bg-zinc-200 dark:bg-[#1C1C1F]"
                                    resizeMode="cover"
                                  />
                                  <View className="flex-1 min-w-0">
                                    <Text
                                      numberOfLines={1}
                                      className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                                    >
                                      {latestEditReceiptName || 'Bukti dilampirkan'}
                                    </Text>
                                    <View className="flex-row items-center gap-1 mt-1">
                                      <Eye size={12} color={colors.icon} />
                                      <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                                        Tekan untuk lihat penuh
                                      </Text>
                                    </View>
                                  </View>
                                </Pressable>

                                <View className="flex-row items-center gap-1.5">
                                  <Pressable
                                    onPress={() => void handlePickLatestHistoryReceipt()}
                                    className="px-2.5 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F]"
                                  >
                                    <Text className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                                      Tukar
                                    </Text>
                                  </Pressable>
                                  <Pressable
                                    onPress={() => {
                                      setLatestEditReceiptUri(null);
                                      setLatestEditReceiptName(null);
                                    }}
                                    className="p-1.5 rounded-lg bg-red-500/10"
                                  >
                                    <Trash2 size={14} color={colors.danger} />
                                  </Pressable>
                                </View>
                              </View>
                            ) : (
                              <Pressable
                                onPress={() => void handlePickLatestHistoryReceipt()}
                                className="bg-zinc-50 dark:bg-[#101012] border border-dashed border-zinc-300 dark:border-[#2E2E36] rounded-xl py-3.5 px-4 flex-row items-center justify-center gap-2"
                              >
                                <Upload size={15} color={colors.iconStrong} />
                                <Text className="text-[14px] font-medium text-zinc-600 dark:text-zinc-300">
                                  Muat Naik Gambar Resit / Bukti
                                </Text>
                              </Pressable>
                            )}
                          </View>
                        </>
                      ) : (
                        <>
                          {/* Sejarah terdahulu — paparan sahaja (tidak boleh diubah) */}
                          {selectedHistoryEntry.note ? (
                            <View>
                              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                                Catatan
                              </Text>
                              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3.5 py-3">
                                <Text className="text-[15px] text-zinc-900 dark:text-[#F4F4F5]">
                                  {selectedHistoryEntry.note}
                                </Text>
                              </View>
                            </View>
                          ) : null}

                          <View>
                            <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                              Bukti / Resit
                            </Text>
                            {selectedHistoryEntry.receiptUri ? (
                              <Pressable
                                onPress={() =>
                                  setPreviewReceipt({
                                    uri: selectedHistoryEntry.receiptUri!,
                                    title: `${editingDebt.personName} · ${formatCurrency(
                                      selectedHistoryEntry.previousValue,
                                      editingDebt.currency
                                    )} → ${formatCurrency(
                                      selectedHistoryEntry.newValue,
                                      editingDebt.currency
                                    )}`,
                                    date: formatDisplayDateTime(
                                      selectedHistoryEntry.createdAt
                                    ),
                                  })
                                }
                                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 items-center"
                              >
                                <Image
                                  source={{ uri: selectedHistoryEntry.receiptUri }}
                                  style={{
                                    width: '100%',
                                    height: 240,
                                    borderRadius: 10,
                                  }}
                                  resizeMode="contain"
                                />
                                <View className="flex-row items-center gap-1.5 mt-2.5">
                                  <Eye size={13} color={colors.icon} />
                                  <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                                    Tekan untuk lihat penuh
                                  </Text>
                                </View>
                              </Pressable>
                            ) : (
                              <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl px-3.5 py-3">
                                <Text className="text-[14px] text-zinc-400 dark:text-zinc-500">
                                  Tiada resit dilampirkan
                                </Text>
                              </View>
                            )}
                          </View>
                        </>
                      )}
                    </View>
                  );
                })()
              ) : (
                <>
              {editingDebtId && debtViewMode === 'view' ? (
                /* Mod Lihat (Disabled UI — tidak boleh ditekan) */
                <View
                  pointerEvents="none"
                  style={
                    Platform.OS === 'web'
                      ? ({ userSelect: 'none', cursor: 'not-allowed' } as any)
                      : undefined
                  }
                >
                  {/* 1. Tarikh */}
                  <View className="mb-3 opacity-60">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                      Tarikh
                    </Text>
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-[15px] text-zinc-500 dark:text-zinc-400"
                      >
                        {formatDisplayDate(debtDate)}
                      </Text>
                    </View>
                  </View>

                  {/* 2. Nama Pemberi / Peminjam */}
                  <View className="mb-3 opacity-60">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                      {debtType === 'given'
                        ? 'Nama Peminjam (Siapa Berhutang)'
                        : 'Nama Pemberi'}
                    </Text>
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                      <Text className="text-[15.5px] text-zinc-500 dark:text-zinc-400">
                        {personName || '-'}
                      </Text>
                    </View>
                  </View>

                  {/* 3. Tujuan (tunjuk jika ada, hide jika kosong) */}
                  {debtTitle.trim() ? (
                    <View className="mb-3 opacity-60">
                      <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                        Tujuan
                      </Text>
                      <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                        <Text className="text-[15.5px] text-zinc-500 dark:text-zinc-400">
                          {debtTitle.trim()}
                        </Text>
                      </View>
                    </View>
                  ) : null}

                  {/* 4. Jumlah Hutang (RM) */}
                  <View className="mb-3 opacity-60">
                    <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                      Jumlah Hutang (RM)
                    </Text>
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                      <Text
                        style={{ fontVariant: ['tabular-nums'] }}
                        className="text-[15px] text-zinc-500 dark:text-zinc-400"
                      >
                        {formatCurrency(Number.parseFloat(debtAmountText) || 0)}
                      </Text>
                    </View>
                  </View>

                  {/* 5. Jangka Bayar (tunjuk jika ada, hide jika kosong) */}
                  {debtDueDate ? (
                    <View className="mb-3 opacity-60">
                      <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                        Jangka Bayar
                      </Text>
                      <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5">
                        <Text
                          style={{ fontVariant: ['tabular-nums'] }}
                          className="text-[15px] text-zinc-500 dark:text-zinc-400"
                        >
                          {formatDisplayDate(debtDueDate)}
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : (
                <>
                  {/* 1. Tarikh */}
                  <View className="mb-3">
                    <DatePickerField
                      label="Tarikh"
                      value={debtDate}
                      onChange={setDebtDate}
                    />
                  </View>

                  {/* 2. Nama Individu / Pihak */}
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    {debtType === 'given'
                      ? 'Nama Peminjam (Siapa Berhutang)'
                      : 'Nama Pemberi'}
                  </Text>
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={personName}
                    onChangeText={setPersonName}
                    placeholder={
                      debtType === 'given'
                        ? 'Cth: Ahmad, Rakan Pejabat, Adik'
                        : 'Cth: Kak Long, Kawan, Kedai'
                    }
                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                  />

                  {/* 3. Tujuan */}
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Tujuan (Pilihan)
                  </Text>
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={debtTitle}
                    onChangeText={setDebtTitle}
                    placeholder="Cth: Pinjam kecemasan, Kongsi bil makan, Modal"
                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                  />

                  {/* 4. Jumlah Hutang (RM) */}
                  <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Jumlah Hutang (RM)
                  </Text>
                  <TextInput
                    placeholderTextColor={colors.placeholder}
                    value={debtAmountText}
                    onChangeText={setDebtAmountText}
                    keyboardType="decimal-pad"
                    placeholder="100.00"
                    className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
                  />
                </>
              )}

              {editingDebtId && debtViewMode === 'view' ? (
                <View className="h-[1px] bg-zinc-200 dark:bg-[#242428] mt-1 mb-4" />
              ) : null}

              {/* 5. Sudah Dibayar (RM) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Sudah Dibayar (RM)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={debtPaidAmountText}
                onChangeText={setDebtPaidAmountText}
                keyboardType="decimal-pad"
                placeholder="0.00"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15px] text-zinc-900 dark:text-[#F4F4F5] mb-2"
              />

              {/* Auto-Settled Status Hint */}
              {(() => {
                const parsedAmt = Number.parseFloat(debtAmountText);
                const parsedPaid = Number.parseFloat(debtPaidAmountText);
                if (Number.isNaN(parsedAmt) || parsedAmt <= 0) return null;
                const safePaid =
                  Number.isNaN(parsedPaid) || parsedPaid < 0 ? 0 : parsedPaid;
                const autoSettled = safePaid >= parsedAmt;
                const remainingVal = Math.max(0, parsedAmt - safePaid);
                return (
                  <View
                    className={`rounded-lg px-3 py-2 mb-3 flex-row items-center justify-between border ${
                      autoSettled
                        ? 'bg-emerald-500/10 border-emerald-500/25'
                        : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200/80 dark:border-[#242428]'
                    }`}
                  >
                    <Text
                      className={`text-[13.5px] font-medium ${
                        autoSettled
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {autoSettled
                        ? 'Status: Selesai (Dibayar penuh)'
                        : 'Baki belum dibayar'}
                    </Text>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className={`text-[14px] font-semibold ${
                        autoSettled
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {autoSettled ? 'RM 0.00' : formatCurrency(remainingVal)}
                    </Text>
                  </View>
                );
              })()}

              {/* 6. Tarikh Jangka Bayar (Pilihan) — hanya dalam mod tambah / kemas kini */}
              {!editingDebtId || debtViewMode === 'edit' ? (
                <View className="mb-3">
                  <DatePickerField
                    label="Jangka Bayar (Pilihan)"
                    placeholder="Tiada tarikh"
                    value={debtDueDate}
                    onChange={setDebtDueDate}
                    onClear={() => setDebtDueDate(null)}
                    clearLabel="Kosongkan"
                  />
                </View>
              ) : null}

              {/* 5. Catatan (Pilihan) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Catatan (Pilihan)
              </Text>
              <TextInput
                placeholderTextColor={colors.placeholder}
                value={debtNotes}
                onChangeText={setDebtNotes}
                placeholder="Cth: Bayar ansuran hujung bulan / No. akaun"
                className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-lg px-3 py-2.5 text-[15.5px] text-zinc-900 dark:text-[#F4F4F5] mb-3"
              />

              {/* 6. Bukti / Resit (Pilihan) */}
              <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                Bukti / Resit (Pilihan)
              </Text>

              {debtReceiptUri ? (
                <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl p-3 mb-3.5 flex-row items-center justify-between gap-3">
                  <Pressable
                    onPress={() =>
                      setPreviewReceipt({
                        uri: debtReceiptUri,
                        title: personName || 'Pratonton Bukti',
                        date: formatDisplayDate(debtDate),
                      })
                    }
                    className="flex-row items-center gap-3 flex-1 min-w-0"
                  >
                    <Image
                      source={{ uri: debtReceiptUri }}
                      className="w-12 h-12 rounded-lg bg-zinc-200 dark:bg-[#1C1C1F]"
                      resizeMode="cover"
                    />
                    <View className="flex-1 min-w-0">
                      <Text
                        numberOfLines={1}
                        className="text-[14px] font-medium text-zinc-900 dark:text-[#F4F4F5]"
                      >
                        {debtReceiptName || 'Bukti dilampirkan'}
                      </Text>
                      <View className="flex-row items-center gap-1 mt-1">
                        <Eye size={12} color={colors.icon} />
                        <Text className="text-[13px] text-zinc-500 dark:text-zinc-400">
                          Tekan untuk lihat penuh
                        </Text>
                      </View>
                    </View>
                  </Pressable>

                  <View className="flex-row items-center gap-1.5">
                    <Pressable
                      onPress={() => void handlePickDebtReceipt()}
                      className="px-2.5 py-1.5 rounded-lg bg-zinc-200/70 dark:bg-[#1C1C1F]"
                    >
                      <Text className="text-[13px] font-medium text-zinc-700 dark:text-zinc-300">
                        Tukar
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        setDebtReceiptUri(null);
                        setDebtReceiptName(null);
                      }}
                      className="p-1.5 rounded-lg bg-red-500/10"
                    >
                      <Trash2 size={14} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              ) : (
                <Pressable
                  onPress={() => void handlePickDebtReceipt()}
                  className="bg-zinc-50 dark:bg-[#101012] border border-dashed border-zinc-300 dark:border-[#2E2E36] rounded-xl py-3.5 px-4 mb-3.5 flex-row items-center justify-center gap-2"
                >
                  <Upload size={15} color={colors.iconStrong} />
                  <Text className="text-[14px] font-medium text-zinc-600 dark:text-zinc-300">
                    Muat Naik Gambar Resit / Bukti
                  </Text>
                </Pressable>
              )}

              {/* 7. Sejarah Kemaskini Penambahan / Pengurangan Hutang */}
              {editingDebt ? (
                <View className="mb-5">
                  <View className="flex-row items-center justify-between mb-2">
                    <View className="flex-row items-center gap-1.5">
                      <History size={13} color={colors.icon} />
                      <Text className="text-[14px] font-medium text-zinc-500 dark:text-zinc-400">
                        Sejarah Kemaskini
                      </Text>
                    </View>
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className="text-[13px] text-zinc-400 dark:text-zinc-500"
                    >
                      {editingDebt.history?.length ?? 0}
                    </Text>
                  </View>

                  {!editingDebt.history || editingDebt.history.length === 0 ? (
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428] rounded-xl px-3.5 py-3">
                      <Text className="text-[14px] text-zinc-400 dark:text-zinc-500">
                        Belum ada sejarah penambahan atau pengurangan hutang.
                      </Text>
                    </View>
                  ) : (
                    <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200/80 dark:border-[#242428] rounded-xl overflow-hidden">
                      {editingDebt.history.map((entry, idx) => {
                        const isIncrease = entry.delta >= 0;
                        return (
                          <Pressable
                            key={entry.id}
                            onPress={() => openHistoryDetail(entry)}
                            className={`px-3.5 py-3 flex-row items-center justify-between gap-2 active:bg-zinc-100 dark:active:bg-[#18181C] ${
                              idx > 0
                                ? 'border-t border-black/5 dark:border-white/5'
                                : ''
                            }`}
                          >
                            <View className="flex-1 min-w-0">
                              <Text
                                style={{ fontVariant: ['tabular-nums'] }}
                                className="text-[14.5px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                              >
                                {formatCurrency(entry.previousValue, editingDebt.currency)} →{' '}
                                <Text
                                  className={
                                    isIncrease
                                      ? 'text-emerald-600 dark:text-emerald-400'
                                      : 'text-red-600 dark:text-red-400'
                                  }
                                >
                                  {formatCurrency(entry.newValue, editingDebt.currency)}
                                </Text>
                              </Text>
                              <Text
                                style={{ fontVariant: ['tabular-nums'] }}
                                className="text-[12px] text-zinc-400 dark:text-zinc-500 mt-0.5"
                              >
                                {formatDisplayDateTime(entry.createdAt)}
                              </Text>
                            </View>

                            <ChevronRight size={15} color={colors.icon} />
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              ) : null}

                </>
              )}
      </FormModal>

      {/* ================= MODAL TAPIS KATEGORI PERBELANJAAN ================= */}
      <FormModal
        visible={categoryFilterModalVisible}
        title="Tapis Kategori"
        onClose={() => setCategoryFilterModalVisible(false)}
        fullHeight={false}
      >
        <View className="gap-3">
          <Pressable
            onPress={() => {
              setSelectedCategoryFilter('Semua');
              setCategoryFilterModalVisible(false);
            }}
            className={`px-3.5 py-3 rounded-xl border flex-row items-center justify-between gap-3 ${
              selectedCategoryFilter === 'Semua'
                ? 'bg-zinc-900 dark:bg-[#F4F4F5] border-zinc-900 dark:border-[#F4F4F5]'
                : 'bg-zinc-50 dark:bg-[#101012] border-zinc-200 dark:border-[#242428]'
            }`}
          >
            <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
              <Funnel
                size={15}
                color={
                  selectedCategoryFilter === 'Semua'
                    ? isDark
                      ? '#0A0A0B'
                      : '#FFFFFF'
                    : colors.iconStrong
                }
                strokeWidth={2}
              />
              <Text
                className={`text-[15px] font-semibold ${
                  selectedCategoryFilter === 'Semua'
                    ? 'text-white dark:text-[#0A0A0B]'
                    : 'text-zinc-900 dark:text-[#F4F4F5]'
                }`}
              >
                Semua Kategori
              </Text>
            </View>
            <View className="flex-row items-center gap-2 shrink-0">
              <Text
                style={{ fontVariant: ['tabular-nums'] }}
                className={`text-[13px] font-medium ${
                  selectedCategoryFilter === 'Semua'
                    ? 'text-zinc-300 dark:text-zinc-600'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {expensesInDateRange.length}
              </Text>
              {selectedCategoryFilter === 'Semua' ? (
                <Check
                  size={15}
                  color={isDark ? '#0A0A0B' : '#FFFFFF'}
                  strokeWidth={2.5}
                />
              ) : null}
            </View>
          </Pressable>

          {filterableExpenseCategories.length > 0 ? (
          <View className="bg-zinc-50 dark:bg-[#101012] border border-zinc-200 dark:border-[#242428] rounded-xl overflow-hidden">
            {filterableExpenseCategories.map((cat, idx) => {
              const isSelected = selectedCategoryFilter === cat;
              const count = expenseCategoryCountMap.get(cat) ?? 0;
              return (
                <Pressable
                  key={cat}
                  onPress={() => {
                    setSelectedCategoryFilter(cat);
                    setCategoryFilterModalVisible(false);
                  }}
                  className={`px-3.5 py-3 flex-row items-center justify-between gap-3 ${
                    idx > 0 ? 'border-t border-black/5 dark:border-white/5' : ''
                  } ${isSelected ? 'bg-zinc-900 dark:bg-[#F4F4F5]' : ''}`}
                >
                  <View className="flex-row items-center gap-2.5 flex-1 min-w-0">
                    <Tag
                      size={14}
                      color={
                        isSelected
                          ? isDark
                            ? '#0A0A0B'
                            : '#FFFFFF'
                          : colors.iconStrong
                      }
                      strokeWidth={1.9}
                    />
                    <Text
                      numberOfLines={1}
                      className={`text-[15px] flex-1 ${
                        isSelected
                          ? 'font-semibold text-white dark:text-[#0A0A0B]'
                          : 'font-medium text-zinc-900 dark:text-[#F4F4F5]'
                      }`}
                    >
                      {cat}
                    </Text>
                  </View>

                  <View className="flex-row items-center gap-2 shrink-0">
                    <Text
                      style={{ fontVariant: ['tabular-nums'] }}
                      className={`text-[13px] font-medium ${
                        isSelected
                          ? 'text-zinc-300 dark:text-zinc-600'
                          : 'text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {count}
                    </Text>
                    {isSelected ? (
                      <Check
                        size={15}
                        color={isDark ? '#0A0A0B' : '#FFFFFF'}
                        strokeWidth={2.5}
                      />
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          ) : (
            <Text className="text-[13.5px] text-zinc-400 dark:text-zinc-500 text-center py-2">
              Tiada kategori dengan rekod dalam tempoh ini.
            </Text>
          )}
        </View>
      </FormModal>

      <ConfirmDeleteModal
        visible={Boolean(pendingDelete)}
        title={pendingDelete?.title ?? 'Sahkan Padam'}
        message={pendingDelete?.message ?? ''}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          pendingDelete?.onConfirm();
          setPendingDelete(null);
        }}
      />

      {/* ================= MODAL 3: PRATONTON GAMBAR RESIT / SLIP ================= */}
      <Modal
        visible={Boolean(previewReceipt) && openSheetCount === 0}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewReceipt(null)}
      >
        <Pressable
          onPress={() => setPreviewReceipt(null)}
          className="flex-1 bg-black/80 justify-center items-center p-5"
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#141416] border border-zinc-200 dark:border-[#242428] rounded-2xl p-4"
          >
            <View className="flex-row items-center justify-between mb-3">
              <View className="flex-1 pr-3">
                <Text
                  numberOfLines={1}
                  className="text-[16px] font-semibold text-zinc-900 dark:text-[#F4F4F5]"
                >
                  {previewReceipt?.title}
                </Text>
                <Text className="text-[13px] text-zinc-500 mt-0.5">
                  {previewReceipt?.date}
                </Text>
              </View>

              <Pressable
                onPress={() => setPreviewReceipt(null)}
                className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-[#1C1C1F] items-center justify-center"
              >
                <X size={16} color={colors.iconStrong} />
              </Pressable>
            </View>

            {previewReceipt?.uri ? (
              <Image
                source={{ uri: previewReceipt.uri }}
                style={{ width: '100%', height: 380, borderRadius: 10 }}
                resizeMode="contain"
              />
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
